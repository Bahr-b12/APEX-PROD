const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
const messages = {
  'not-allowed': 'Microphone access is off. Allow it in your browser settings, or type here.',
  'service-not-allowed': 'Voice isn’t available here. On iPhone, turn on Siri and Dictation, or type here.',
  'audio-capture': 'No microphone found. Type a command here.',
  network: 'The speech service can’t be reached. Type a command here.',
};

/** Continuous English speech recognition that restarts itself until stopped. */
export function createListener({ onText, onState }) {
  let session = null;
  let wanted = false;
  let quickEnds = 0;

  function begin() {
    const current = new Recognition();
    const startedAt = Date.now();
    session = current;
    current.lang = 'en-US';
    current.continuous = true;
    current.interimResults = false;
    current.onresult = ({ results, resultIndex }) => {
      for (let i = resultIndex; i < results.length && session === current; i++) {
        if (results[i].isFinal) onText(results[i][0]?.transcript ?? '');
      }
    };
    current.onerror = ({ error }) => {
      if (session !== current || error === 'no-speech' || error === 'aborted') return;
      stop();
      onState('error', messages[error] ?? 'Listening stopped. Tap the mic to try again.');
    };
    current.onend = () => {
      if (session !== current) return;
      session = null;
      if (!wanted) return;
      // Some iOS home-screen apps end at once without an error. Don't loop forever.
      quickEnds = Date.now() - startedAt < 1000 ? quickEnds + 1 : 0;
      if (quickEnds >= 3) {
        stop();
        onState('error', 'Voice isn’t working here. Type a command instead.');
      } else setTimeout(() => { if (wanted && !session) begin(); }, 300);
    };
    try {
      current.start();
    } catch {
      stop();
      onState('error', 'The microphone could not start. Type a command here.');
    }
  }

  function stop() {
    if (!wanted && !session) return;
    wanted = false;
    const current = session;
    session = null;
    current?.abort();
    onState('off');
  }

  return {
    stop,
    toggle() {
      if (wanted) {
        stop();
        return;
      }
      if (!Recognition) {
        onState('error', 'This browser has no voice recognition. Type a command here.');
        return;
      }
      wanted = true;
      quickEnds = 0;
      onState('on', 'Listening. Say “drive at 40” or “stop”.');
      begin();
    },
  };
}
