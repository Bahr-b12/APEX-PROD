import './style.css';
import { renderIcons } from './icons.js';
import { createSimulator, MAX_SPEED } from './simulation.js';
import { parseLocal, interpretCommand } from './commands.js';
import { track } from './track.js';

const $ = (id) => document.getElementById(id);
renderIcons();

const speed = $('speed');
const gear = $('gear');
const surface = $('surface');
const speedBar = $('speed-bar');
const mapCar = $('map-car');
const laneButton = $('lane-assist');
const laneStatus = $('lane-assist-state');
const laneLabels = { off: 'Off', standby: 'Standby', active: 'Steering', override: 'Override' };
const minX = Math.min(...track.map(({ x }) => x));
const maxX = Math.max(...track.map(({ x }) => x));
const minZ = Math.min(...track.map(({ z }) => z));
const maxZ = Math.max(...track.map(({ z }) => z));
const scale = Math.min(102 / (maxX - minX), 82 / (maxZ - minZ));
const mapX = (x) => 60 + (x - (minX + maxX) / 2) * scale;
const mapY = (z) => 50 + (z - (minZ + maxZ) / 2) * scale;
$('map-track').setAttribute('d', track.filter((_, i) => i % 4 === 0).map(({ x, z }, i) => `${i === 0 ? 'M' : 'L'}${mapX(x).toFixed(2)} ${mapY(z).toFixed(2)}`).join(' ') + ' Z');

function updateTelemetry({ kmh, gear: currentGear, offTrack, laneAssist = 'off', x, z }) {
  speed.textContent = String(kmh).padStart(3, '0');
  gear.textContent = currentGear;
  surface.textContent = offTrack ? 'OFF TRACK' : 'ON TRACK';
  surface.dataset.offTrack = offTrack;
  speedBar.style.setProperty('--speed', `${Math.min(kmh / MAX_SPEED, 1) * 100}%`);
  mapCar.setAttribute('cx', Math.max(4, Math.min(116, mapX(x))));
  mapCar.setAttribute('cy', Math.max(4, Math.min(96, mapY(z))));
  if (laneButton.dataset.state !== laneAssist) {
    laneButton.dataset.state = laneAssist;
    laneButton.setAttribute('aria-pressed', String(laneAssist !== 'off'));
    laneStatus.textContent = laneLabels[laneAssist];
  }
}

updateTelemetry({ kmh: 0, gear: 'N', offTrack: false, x: track[0].x, z: track[0].z });
let simulator;
try {
  simulator = createSimulator($('scene'), updateTelemetry);
  const canvas = $('scene').querySelector('canvas');
  canvas.addEventListener('webglcontextlost', () => { $('graphics-error').hidden = false; });
  canvas.addEventListener('webglcontextrestored', () => { $('graphics-error').hidden = true; });
} catch (error) {
  $('graphics-error').hidden = false;
  laneButton.disabled = true;
  console.error('Could not start the simulator', error);
}

const mic = $('mic');
const settings = $('settings');
const keyField = $('api-key');
const commandInput = $('command-input');
const transcript = $('transcript');
const commandResult = $('command-result');
const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
let apiKey = '';
let apiRequest = null;
let recognition = null;
let micState = 'ready';
let restartTimer = null;
let networkRetries = 0;

const voiceLabels = {
  ready: 'Ready to listen',
  starting: 'Starting microphone…',
  listening: 'Hands-free listening',
  reconnecting: 'Reconnecting microphone…',
  unavailable: 'Microphone unavailable in this browser',
};

function showResult(message = '', error = false) {
  commandResult.textContent = message;
  commandResult.dataset.error = error;
  commandResult.hidden = !message;
}

function updateVoiceStatus() {
  const active = micState !== 'ready';
  const state = Recognition ? micState : 'unavailable';
  const processing = apiRequest && (state === 'listening' || state === 'ready' || state === 'unavailable');
  const label = processing ? (active ? 'Listening · Interpreting command…' : 'Interpreting command…') : voiceLabels[state];
  $('voice-status').dataset.state = processing ? 'processing' : state;
  if ($('voice-state').textContent !== label) $('voice-state').textContent = label;
  $('mic-label').textContent = active ? 'Stop listening' : 'Start listening';
  mic.setAttribute('aria-pressed', String(active));
  mic.disabled = !Recognition;
}

function cancelRequest() {
  if (!apiRequest) return;
  apiRequest.controller.abort();
  apiRequest = null;
  showResult('Command canceled');
  updateVoiceStatus();
}

function stopListening() {
  if (micState === 'ready') return;
  const current = recognition;
  recognition = null;
  micState = 'ready';
  clearTimeout(restartTimer);
  current?.abort();
  if (apiRequest?.fromSpeech) cancelRequest();
  updateVoiceStatus();
}

async function runCommand(value, { fromSpeech = false } = {}) {
  const commandText = value.trim().slice(0, 160);
  if (!commandText) return;
  cancelRequest();
  transcript.textContent = `“${commandText}”`;
  showResult();
  if (/^(?:please\s+)?(?:stop listening|microphone off|turn off (?:the )?microphone)[.!?]*$/i.test(commandText)) {
    stopListening();
    showResult('Microphone off');
    return;
  }
  if (!simulator) {
    showResult('The 3D simulator is unavailable.', true);
    return;
  }

  let command = parseLocal(commandText);
  let source = 'Built-in';
  if (!command && apiKey) {
    const request = { controller: new AbortController(), fromSpeech };
    apiRequest = request;
    updateVoiceStatus();
    try {
      command = await interpretCommand(commandText, apiKey, request.controller.signal);
      if (apiRequest !== request) return;
      source = 'OpenRouter';
    } catch (error) {
      if (apiRequest === request) showResult(error.message, true);
      return;
    } finally {
      if (apiRequest === request) {
        apiRequest = null;
        updateVoiceStatus();
      }
    }
  }
  if (!command) {
    showResult(apiKey ? 'Try one driving action at a time.' : 'Try “brake” or “drive at 40”, or add an OpenRouter key.', true);
    return;
  }
  const result = simulator.apply(command);
  if (command.action === 'reset') clearDrivingInputs();
  $('camera-label').textContent = simulator.camera;
  showResult(`${result} · ${source}`);
}

function startRecognition() {
  if (micState === 'ready') return;
  const session = new Recognition();
  session.lang = 'en-US';
  session.continuous = true;
  session.interimResults = false;
  recognition = session;
  let restartDelay = 450;

  function reconnect() {
    if (recognition !== session) return;
    recognition = null;
    micState = 'reconnecting';
    updateVoiceStatus();
    restartTimer = setTimeout(startRecognition, restartDelay);
  }

  session.onstart = () => {
    if (recognition !== session) return;
    micState = 'listening';
    updateVoiceStatus();
  };
  session.onresult = ({ results, resultIndex }) => {
    for (let i = resultIndex; i < results.length && recognition === session; i++) {
      const result = results[i];
      if (!result.isFinal) continue;
      networkRetries = 0;
      void runCommand(result[0]?.transcript ?? '', { fromSpeech: true });
    }
  };
  session.onerror = ({ error }) => {
    if (recognition !== session || error === 'no-speech') return;
    if (error === 'network' && networkRetries < 2) {
      restartDelay = 1000 * ++networkRetries;
      return;
    }
    const errors = {
      'not-allowed': 'Allow microphone access in this browser, then start listening again.',
      'service-not-allowed': 'Speech recognition is unavailable. Try Chrome or type a command.',
      'audio-capture': 'No microphone detected. Connect one or type a command.',
      network: 'The browser’s speech service is unavailable. Try again or type a command.',
    };
    stopListening();
    showResult(errors[error] ?? 'Speech recognition ended. Start listening again.', true);
  };
  session.onend = reconnect;
  try {
    session.start();
  } catch {
    stopListening();
    showResult('Microphone could not start. Try typing a command.', true);
  }
}

function toggleMic() {
  if (micState !== 'ready') {
    stopListening();
    return;
  }
  if (!Recognition) return;
  micState = 'starting';
  networkRetries = 0;
  showResult();
  updateVoiceStatus();
  startRecognition();
}

updateVoiceStatus();
mic.addEventListener('click', toggleMic);
$('command-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!commandInput.value.trim()) return;
  void runCommand(commandInput.value);
  commandInput.value = '';
});
for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('click', () => void runCommand(button.dataset.command));
}

function updateKeyStatus() {
  $('api-status').textContent = apiKey ? 'Free router enabled' : 'AI commands optional';
  $('open-settings').textContent = apiKey ? 'Settings' : 'Add key';
  $('disconnect').hidden = !apiKey;
}
$('open-settings').addEventListener('click', () => {
  clearDrivingInputs();
  keyField.value = '';
  keyField.placeholder = apiKey ? 'Enter a replacement key' : 'sk-or-v1-…';
  settings.showModal();
  keyField.focus();
});
$('settings-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const key = keyField.value.trim();
  if (!key) return;
  cancelRequest();
  apiKey = key;
  updateKeyStatus();
  settings.close();
});
$('close-settings').addEventListener('click', () => settings.close());
settings.addEventListener('close', () => { keyField.value = ''; });
$('disconnect').addEventListener('click', () => {
  cancelRequest();
  apiKey = '';
  updateKeyStatus();
  settings.close();
});

$('reset').addEventListener('click', () => void runCommand('Reset car'));
function toggleLaneAssist() {
  if (simulator) void runCommand(`Lane assist ${simulator.laneAssistEnabled ? 'off' : 'on'}`);
}
laneButton.addEventListener('click', toggleLaneAssist);
function cycleCamera() {
  if (simulator) $('camera-label').textContent = simulator.setCamera();
}
$('camera').addEventListener('click', cycleCamera);
const viewport = $('viewport');
const fullscreen = $('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await viewport.requestFullscreen();
  } catch { showResult('Fullscreen is unavailable in this window.', true); }
});
document.addEventListener('fullscreenchange', () => {
  const label = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
  fullscreen.setAttribute('aria-label', label);
  fullscreen.title = label;
});

const drivingKeys = new Map([['KeyW', 'KeyW'], ['ArrowUp', 'KeyW'], ['KeyS', 'KeyS'], ['ArrowDown', 'KeyS'], ['KeyA', 'KeyA'], ['ArrowLeft', 'KeyA'], ['KeyD', 'KeyD'], ['ArrowRight', 'KeyD'], ['Space', 'Space']]);
const heldButtons = [...document.querySelectorAll('[data-hold]')];
const activeInputs = new Map();
function refreshDrivingInputs() {
  simulator?.keys.clear();
  for (const code of activeInputs.values()) simulator?.keys.add(code);
  for (const button of heldButtons) button.classList.toggle('is-held', simulator?.keys.has(button.dataset.hold) ?? false);
}

function clearDrivingInputs() {
  activeInputs.clear();
  refreshDrivingInputs();
}

function hold(input, code) {
  cancelRequest();
  activeInputs.set(input, code);
  refreshDrivingInputs();
}

function release(input) {
  if (activeInputs.delete(input)) refreshDrivingInputs();
}

window.addEventListener('keydown', (event) => {
  if (settings.open || event.ctrlKey || event.altKey || event.metaKey || event.target.matches?.('input, textarea, select, [contenteditable]')) return;
  const code = drivingKeys.get(event.code);
  if (code) {
    if (event.code === 'Space' && event.target.closest?.('button, a')) return;
    event.preventDefault();
    if (!event.repeat) hold(event.code, code);
  } else if (!event.repeat) {
    if (event.code === 'KeyV') toggleMic();
    if (event.code === 'KeyC') cycleCamera();
    if (event.code === 'KeyL') toggleLaneAssist();
    if (event.code === 'KeyR') void runCommand('Reset car');
  }
});
window.addEventListener('keyup', (event) => release(event.code));
window.addEventListener('blur', clearDrivingInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearDrivingInputs();
    stopListening();
  }
});
for (const button of heldButtons) {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    hold(`pointer-${event.pointerId}`, button.dataset.hold);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, (event) => release(`pointer-${event.pointerId}`));
  }
  button.addEventListener('click', (event) => {
    if (event.detail !== 0) return;
    const input = Symbol(button.dataset.hold);
    hold(input, button.dataset.hold);
    setTimeout(() => release(input), 280);
  });
}
