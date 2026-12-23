import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import './app.css';
import { registerSW } from 'virtual:pwa-register';
import { renderIcons } from '../icons.js';
import { createSimulator } from '../simulation.js';
import { parseLocal } from '../commands.js';
import { THEMES, themeById } from '../themes.js';
import { listCars, pairCar, rekeyCar, removeCar, saveCar, secretsFile, supabase } from './cloud.js';
import { CarLink } from './link.js';
import { createPad, Driver, mix, tune } from './driver.js';
import { createListener } from './voice.js';

const $ = (id) => document.getElementById(id);
const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* Private browsing. */ } },
};
renderIcons();
// An update waits until the app is next opened, so it never reloads while driving.
registerSW();

const driver = new Driver();
let cars = [];
let car = null; // null means practice
let link = null;
let mode = 'loading'; // loading | gate | drive

// ---------- 3D view ----------
const VIEW_TOP_SPEED = 24; // m/s on screen at full power
let view = null;
try {
  view = createSimulator($('scene'), () => {});
  view.setLive({ speed: 0, steer: 0, yawRate: 0 });
} catch (error) {
  console.error('3D view unavailable', error);
}
function showMotors(l, r) {
  const forward = (l + r) / 200;
  const turn = (r - l) / 200; // positive turns left
  view?.setLive({
    speed: forward * VIEW_TOP_SPEED,
    steer: Math.max(-1, Math.min(1, turn * 2 * (Math.sign(forward) || 1))),
    yawRate: turn * 2.4,
  });
}
for (const { id, name } of THEMES) $('set-theme').append(new Option(name, id));
function setTheme(id) {
  const theme = themeById(id);
  view?.setTheme(theme.id);
  $('set-theme').value = theme.id;
  storage.set('apex-theme', theme.id);
  return theme;
}
setTheme(storage.get('apex-theme'));
$('set-theme').addEventListener('change', (event) => setTheme(event.target.value));

// ---------- Screens ----------
function showGate(id, message = '') {
  mode = 'gate';
  driver.release();
  $('cockpit').hidden = true;
  $('gate').hidden = false;
  for (const name of ['login', 'pair', 'key']) $(name).hidden = name !== id;
  gateMessage(message);
}
function gateMessage(text, ok = false) {
  $('gate-message').textContent = text;
  $('gate-message').dataset.ok = ok;
}
async function openCar(next) {
  const previous = link;
  link = null;
  driver.release();
  await previous?.close();
  car = next;
  if (car) {
    storage.set('apex-car', car.id);
    link = new CarLink(supabase, car.id, (telemetry) => showMotors(telemetry.l, telemetry.r));
    void link.connect().catch((error) => console.error('Could not open the car channel', error));
  }
  showMotors(0, 0);
  mode = 'drive';
  $('gate').hidden = true;
  $('cockpit').hidden = false;
  measurePads();
  void keepAwake();
}
async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    showGate('login');
    return;
  }
  try {
    cars = await listCars();
  } catch (error) {
    await openCar(null);
    say(error.message, true);
    return;
  }
  if (!cars.length) showGate('pair');
  else await openCar(cars.find(({ id }) => id === storage.get('apex-car')) ?? cars[0]);
}

async function busy(button, task, report) {
  button.disabled = true;
  try { await task(); } catch (error) { report(error.message); } finally { button.disabled = false; }
}

let creating = false;
$('login-switch').addEventListener('click', () => {
  creating = !creating;
  $('login-title').textContent = creating ? 'Create your account' : 'Sign in to drive';
  $('login-submit').textContent = creating ? 'Create account' : 'Sign in';
  $('login-switch').textContent = creating ? 'I have an account' : 'Create an account';
  $('password').autocomplete = creating ? 'new-password' : 'current-password';
  gateMessage('');
});
$('login').addEventListener('submit', (event) => {
  event.preventDefault();
  gateMessage('');
  void busy($('login-submit'), async () => {
    const credentials = { email: $('email').value.trim(), password: $('password').value };
    if (creating) {
      const { data, error } = await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: `${location.origin}${location.pathname}` } });
      if (error) throw error;
      if (!data.session) {
        $('login-switch').click();
        gateMessage('Open the link we emailed you, then sign in here.', true);
        return;
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword(credentials);
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That email and password don’t match.' : error.message);
    }
    $('password').value = '';
    await start();
  }, gateMessage);
});
for (const id of ['practice', 'pair-practice']) $(id).addEventListener('click', () => void openCar(null));
async function signOut() {
  $('settings').close();
  await openCar(null);
  cars = [];
  showGate('login'); // before the server replies, which can be slow on a weak signal
  await supabase.auth.signOut({ scope: 'local' });
}
$('pair-signout').addEventListener('click', () => void signOut());

function showKey(carId, device) {
  $('secrets').textContent = secretsFile(carId, device);
  $('copy-key').textContent = 'Copy file';
  showGate('key');
}
$('pair').addEventListener('submit', (event) => {
  event.preventDefault();
  gateMessage('');
  void busy($('pair-submit'), async () => {
    const { car: added, device } = await pairCar($('pair-name').value);
    cars.push(added);
    storage.set('apex-car', added.id);
    showKey(added.id, device);
  }, gateMessage);
});
$('copy-key').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('secrets').textContent);
    $('copy-key').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('secrets'));
    gateMessage('Copying is blocked here. The text is selected, so copy it yourself.');
  }
});
$('key-done').addEventListener('click', () => {
  $('secrets').textContent = '';
  void start();
});

// ---------- Settings ----------
const settings = $('settings');
function settingsMessage(text, ok = false) {
  $('settings-message').textContent = text;
  $('settings-message').dataset.ok = ok;
}
function fillSettings() {
  $('car-settings').hidden = !car;
  $('sign-out').textContent = cars.length || car ? 'Sign out' : 'Go to sign in';
  if (!car) return;
  $('car-pick').replaceChildren(...cars.map(({ id, name }) => new Option(name, id, false, id === car.id)));
  $('car-pick-label').hidden = cars.length < 2;
  $('set-name').value = car.name;
  $('set-power').value = car.max_power;
  $('set-trim').value = car.trim;
  showTuning();
}
function showTuning() {
  const trim = Number($('set-trim').value);
  $('power-out').textContent = `${$('set-power').value}%`;
  $('trim-out').textContent = trim === 0 ? 'Centred' : `${Math.abs(trim)} ${trim < 0 ? 'left' : 'right'}`;
}
function openSettings() {
  driver.release();
  settingsMessage('');
  fillSettings();
  settings.showModal();
}
$('open-settings').addEventListener('click', openSettings);
$('car-button').addEventListener('click', openSettings);
$('close-settings').addEventListener('click', () => settings.close());
$('install-hint').hidden = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function tuneCar(changes) {
  if (!car) return;
  const target = car;
  const before = Object.fromEntries(Object.keys(changes).map((key) => [key, target[key]]));
  Object.assign(target, changes);
  try {
    await saveCar(target.id, changes);
    settingsMessage('Saved', true);
  } catch (error) {
    Object.assign(target, before);
    fillSettings();
    settingsMessage(error.message);
  }
}
for (const id of ['set-power', 'set-trim']) $(id).addEventListener('input', showTuning);
$('set-power').addEventListener('change', (event) => void tuneCar({ max_power: Number(event.target.value) }));
$('set-trim').addEventListener('change', (event) => void tuneCar({ trim: Number(event.target.value) }));
$('set-name').addEventListener('change', (event) => {
  const name = event.target.value.trim();
  if (name) void tuneCar({ name });
  else event.target.value = car.name;
});
$('car-pick').addEventListener('change', async (event) => {
  await openCar(cars.find(({ id }) => id === event.target.value));
  fillSettings();
});
$('rekey').addEventListener('click', () => {
  if (!confirm('Make a new file? The one on the car stops working, so you will need to upload again.')) return;
  void busy($('rekey'), async () => {
    const { device } = await rekeyCar(car.id);
    settings.close();
    showKey(car.id, device);
  }, settingsMessage);
});
$('add-car').addEventListener('click', () => {
  settings.close();
  showGate('pair');
});
$('remove-car').addEventListener('click', () => {
  if (!confirm(`Remove ${car.name}? Its Wi-Fi board can no longer connect. This can’t be undone.`)) return;
  void busy($('remove-car'), async () => {
    await removeCar(car.id);
    settings.close();
    await openCar(null);
    await start();
  }, settingsMessage);
});
$('sign-out').addEventListener('click', () => void signOut());

// ---------- Controls ----------
function measurePads() {
  $('steer').style.setProperty('--pad-w', `${$('steer').clientWidth}px`);
  $('throttle').style.setProperty('--pad-h', `${$('throttle').clientHeight}px`);
}
new ResizeObserver(measurePads).observe($('steer'));
new ResizeObserver(measurePads).observe($('throttle'));
const pads = [
  createPad($('steer'), 'x', (value) => driver.setPad('steer', value)),
  createPad($('throttle'), 'y', (value) => driver.setPad('throttle', value)),
];
function stopNow() {
  driver.stop(performance.now());
  tick();
}
// pointerdown, not click: stopping must not wait for the finger to lift.
$('stop').addEventListener('pointerdown', stopNow);
$('stop').addEventListener('click', stopNow);
$('horn').addEventListener('pointerdown', (event) => {
  $('horn').setPointerCapture(event.pointerId);
  driver.horn(true);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) $('horn').addEventListener(name, () => driver.horn(false));
$('camera').addEventListener('click', () => view?.setCamera());

const keys = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
addEventListener('keydown', (event) => {
  if (mode !== 'drive' || settings.open || event.ctrlKey || event.altKey || event.metaKey || event.target.matches?.('input, select')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) stopNow();
  } else if (keys[event.code]) {
    event.preventDefault();
    if (!event.repeat) driver.setKey(keys[event.code], true);
  }
});
addEventListener('keyup', (event) => { if (keys[event.code]) driver.setKey(keys[event.code], false); });

function letGo() {
  for (const pad of pads) pad.release();
  driver.release();
  tick();
}
addEventListener('blur', letGo);
addEventListener('pagehide', letGo);
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    letGo();
    listener.stop();
    return;
  }
  if (Date.now() - hiddenAt > 3000) void link?.restart().catch((error) => console.error('Reconnect failed', error));
  void keepAwake();
});
let wakeLock = null;
async function keepAwake() {
  if (mode !== 'drive' || document.hidden || (wakeLock && !wakeLock.released)) return;
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* Low power mode refuses this. */ }
}

// ---------- Commands ----------
function say(text, error = false) {
  $('command-result').textContent = text;
  $('command-result').dataset.error = error;
  if (error && text) toggleCommands(true);
}
function toggleCommands(open) {
  $('command-bar').hidden = !open;
  $('talk').setAttribute('aria-expanded', String(open));
}
function runCommand(text) {
  const spoken = text.trim();
  if (!spoken) return;
  if (/^(?:please\s+)?stop listening[.!?]*$/i.test(spoken)) {
    listener.stop();
    return;
  }
  const command = parseLocal(spoken);
  if (!command) {
    say(`“${spoken}” isn’t a command. Try “drive at 40” or “stop”.`, true);
    return;
  }
  if (command.action === 'theme') say(`${setTheme(command.theme ?? THEMES[(THEMES.findIndex(({ id }) => id === $('set-theme').value) + 1) % THEMES.length].id).name} scenery`);
  else if (command.action === 'camera') say(`${view?.setCamera(command.view) ?? 'No'} camera`);
  else if (command.action === 'reset') {
    view?.reset();
    say('3D view back at the start');
  } else if (command.action.startsWith('lane')) say('Lane assist needs a camera on the car, so it only works in the simulator.', true);
  else if (!canDrive() && command.action !== 'brake') say('The car isn’t connected, so nothing was sent.', true);
  else {
    say(driver.command(command, performance.now()));
    tick();
  }
}
const listener = createListener({
  onText: runCommand,
  onState(state, message) {
    $('listen').setAttribute('aria-pressed', String(state === 'on'));
    if (message) say(message, state === 'error');
  },
});
$('talk').addEventListener('click', () => {
  const open = $('command-bar').hidden;
  toggleCommands(open);
  if (!open) listener.stop();
});
$('listen').addEventListener('click', () => listener.toggle());
$('command-bar').addEventListener('submit', (event) => {
  event.preventDefault();
  runCommand($('command-input').value);
  $('command-input').value = '';
});

// ---------- The driving loop ----------
const practiceMotors = { l: 0, r: 0 };
const canDrive = () => !car || Boolean(link?.online && link.telemetry.ok && !link.busy);
function status() {
  if (!car) return ['No car connected', 'idle'];
  if (!navigator.onLine) return ['This phone is offline', 'bad'];
  if (!link?.joined) return ['Connecting…', 'idle'];
  if (!link.online) return ['Car is offline', 'bad'];
  if (!link.telemetry.ok) return ['Arduino isn’t answering', 'bad'];
  if (link.busy) return ['Another phone is driving', 'bad'];
  return ['Ready to drive', 'good'];
}
function setText(id, value) { if ($(id).textContent !== value) $(id).textContent = value; }
function tick() {
  if (mode !== 'drive') return;
  const now = performance.now();
  const ready = canDrive();
  const wanted = driver.state(now);
  // While the car can't be driven, send only neutral or a stop.
  const allowed = ready || wanted.b ? wanted : { t: 0, r: 0, b: 0, h: 0 };
  const output = car ? tune(allowed, car) : allowed;
  link?.update(output);
  if (!car) {
    const target = mix(output.t, output.r);
    for (const side of ['l', 'r']) {
      const step = output.b ? 40 : 20;
      practiceMotors[side] += Math.max(-step, Math.min(step, target[side] - practiceMotors[side]));
    }
    showMotors(practiceMotors.l, practiceMotors.r);
  } else if (!link?.online) showMotors(0, 0);
  render(ready);
}
function render(ready) {
  const [text, tone] = status();
  const telemetry = car ? (link?.online ? link.telemetry : null) : { ...practiceMotors, v: null, mv: null };
  setText('car-name', car?.name ?? 'Practice');
  setText('car-state', text);
  $('car-state').dataset.tone = tone;
  $('cockpit').dataset.ready = String(ready);
  const speed = telemetry?.v;
  const hasSpeed = typeof speed === 'number';
  setText('big-value', telemetry ? String(Math.round(hasSpeed ? speed : Math.max(Math.abs(telemetry.l), Math.abs(telemetry.r)))) : '–');
  setText('big-unit', hasSpeed ? 'km/h' : '% power');
  setText('ping', car && telemetry && link.ping !== null ? `${Math.round(link.ping)} ms` : '–');
  const rssi = telemetry?.rssi;
  setText('signal', typeof rssi !== 'number' ? '–' : rssi > -60 ? 'Strong' : rssi > -72 ? 'Fair' : 'Weak');
  $('battery-row').hidden = typeof telemetry?.mv !== 'number';
  if (typeof telemetry?.mv === 'number') setText('battery', `${(telemetry.mv / 1000).toFixed(1)} V`);
}
setInterval(tick, 50);

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && car) {
    // The session ended elsewhere; signOut() has already cleared the car when the person asked for it.
    void openCar(null).then(() => showGate('login', 'You were signed out. Sign in again to drive.'));
  }
});
start().catch((error) => {
  console.error(error);
  showGate('login', 'Could not start. Check your connection and try again.');
});
