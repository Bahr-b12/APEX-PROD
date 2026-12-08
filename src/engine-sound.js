// Synthesized car audio (Web Audio, no files): engine note that follows speed and gear, plus brake and road noise.
const GEAR_SPAN = 25; // km/h per gear, same as the dashboard's gear display

export function createEngineSound() {
  let context = null;
  let nodes = null;
  let enabled = true;
  let lastGear = 0;
  let lastShift = 0;
  let horn = null;

  function noiseBuffer(ctx) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function build() {
    const ctx = new (window.AudioContext ?? window.webkitAudioContext)();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Engine: a sawtooth and a detuned octave, with a square sub-harmonic, shaped and filtered.
    const engineGain = ctx.createGain();
    engineGain.gain.value = .12;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    filter.Q.value = 3;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = i / 128 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    const oscillators = [['sawtooth', 1, .5], ['sawtooth', 2.01, .25], ['square', .5, .35]].map(([type, ratio, level]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain).connect(shaper);
      osc.start();
      return { osc, ratio };
    });
    // A slow wobble gives the idle a lumpy, piston-like feel.
    const wobble = ctx.createOscillator();
    const wobbleDepth = ctx.createGain();
    wobble.frequency.value = 9;
    wobbleDepth.gain.value = .035;
    wobble.connect(wobbleDepth).connect(engineGain.gain);
    wobble.start();
    shaper.connect(filter).connect(engineGain).connect(master);

    // Noise source shared by tyre squeal and road rumble.
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(ctx);
    noise.loop = true;
    noise.start();
    const squealFilter = ctx.createBiquadFilter();
    squealFilter.type = 'bandpass';
    squealFilter.frequency.value = 2400;
    squealFilter.Q.value = 6;
    const squeal = ctx.createGain();
    squeal.gain.value = 0;
    noise.connect(squealFilter).connect(squeal).connect(master);
    const roadFilter = ctx.createBiquadFilter();
    roadFilter.type = 'lowpass';
    roadFilter.frequency.value = 380;
    const road = ctx.createGain();
    road.gain.value = 0;
    noise.connect(roadFilter).connect(road).connect(master);

    context = ctx;
    nodes = { noiseBuffer: noise.buffer, master, filter, engineGain, oscillators, squeal, road, roadFilter, wobbleDepth };
  }

  // Browsers only allow audio after a user gesture, so the first key press or click starts it.
  function unlock() {
    if (!enabled) return;
    if (!context) build();
    if (context.state === 'suspended') context.resume();
    nodes.master.gain.setTargetAtTime(.9, context.currentTime, .3);
  }

  function update({ kmh, throttle, braking, offTrack }) {
    if (!context || !enabled) return;
    const t = context.currentTime;
    const gear = Math.min(6, Math.floor(kmh / GEAR_SPAN));
    const withinGear = gear === 6 ? Math.min(1, (kmh - 150) / 50) : (kmh % GEAR_SPAN) / GEAR_SPAN;
    const moving = kmh > .5;
    // Engine speed: idles at 32 Hz, climbs through each gear, and drops back after a shift.
    // Ignore gear flicker right at a boundary.
    if (gear !== lastGear && moving && t - lastShift > .5) {
      shift(gear > lastGear);
      lastShift = t;
      lastGear = gear;
    } else if (!moving) lastGear = 0;
    const base = moving ? 42 + withinGear * 70 + gear * 6 : 32;
    const load = throttle ? 1 : moving ? .45 : .3;
    for (const { osc, ratio } of nodes.oscillators) osc.frequency.setTargetAtTime(base * ratio, t, .06);
    nodes.filter.frequency.setTargetAtTime(280 + base * 4 + load * 900, t, .08);
    nodes.engineGain.gain.setTargetAtTime(.07 + load * .09, t, .1);
    nodes.wobbleDepth.gain.setTargetAtTime(moving ? .01 : .035, t, .2);
    nodes.squeal.gain.setTargetAtTime(braking && kmh > 25 ? Math.min(.08, kmh / 1600) : 0, t, .05);
    nodes.road.gain.setTargetAtTime(Math.min(.35, kmh / 380) * (offTrack ? 2 : 1), t, .15);
    nodes.roadFilter.frequency.setTargetAtTime(offTrack ? 900 : 380, t, .2);
  }

  // Gear change: the engine note dips for a moment, with a short mechanical clunk.
  function shift(up) {
    const t = context.currentTime;
    const gain = nodes.engineGain.gain;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(gain.value, t);
    gain.linearRampToValueAtTime(up ? .02 : .05, t + .05);
    gain.linearRampToValueAtTime(.14, t + .22);
    burst(up ? 180 : 140, .08, .25);
  }

  // A short filtered noise burst, used for clunks and whooshes.
  function burst(frequency, duration, level, sweepTo) {
    const t = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = nodes.noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(frequency, t);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + duration);
    filter.Q.value = 1.4;
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(.001, t + duration);
    source.connect(filter).connect(gain).connect(nodes.master);
    source.start(t);
    source.stop(t + duration + .05);
  }

  // A two-note interface chime: rising for "on", falling for "off".
  function chime(rising = true) {
    if (!context || !enabled) return;
    const t = context.currentTime;
    [0, .09].forEach((delay, i) => {
      const osc = context.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = rising ? [660, 990][i] : [990, 660][i];
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, t + delay);
      gain.gain.linearRampToValueAtTime(.12, t + delay + .015);
      gain.gain.exponentialRampToValueAtTime(.001, t + delay + .25);
      osc.connect(gain).connect(nodes.master);
      osc.start(t + delay);
      osc.stop(t + delay + .3);
    });
  }

  // Car horn: two detuned square waves a third apart, like a dual-tone horn.
  function hornOn() {
    unlock();
    if (!context || !enabled || horn) return;
    const t = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(.16, t + .02);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200;
    const oscillators = [415, 523].map((frequency) => {
      const osc = context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = frequency;
      osc.connect(filter);
      osc.start(t);
      return osc;
    });
    filter.connect(gain).connect(nodes.master);
    horn = { gain, oscillators };
  }
  function hornOff() {
    if (!horn) return;
    const t = context.currentTime;
    horn.gain.gain.setTargetAtTime(0, t, .03);
    for (const osc of horn.oscillators) osc.stop(t + .2);
    horn = null;
  }
  function honk(seconds = .5) {
    hornOn();
    setTimeout(hornOff, seconds * 1000);
  }

  // Reset: a falling whoosh.
  function whoosh() {
    if (!context || !enabled) return;
    burst(3000, .45, .35, 300);
  }

  function setEnabled(value) {
    enabled = value;
    if (!context) {
      if (enabled) unlock();
      return;
    }
    if (enabled) {
      context.resume();
      nodes.master.gain.setTargetAtTime(.9, context.currentTime, .1);
    } else {
      nodes.master.gain.setTargetAtTime(0, context.currentTime, .05);
    }
  }

  function pause(hidden) {
    if (!context) return;
    if (hidden) context.suspend();
    else if (enabled) context.resume();
  }

  return { unlock, update, setEnabled, pause, chime, hornOn, hornOff, honk, whoosh, get enabled() { return enabled; } };
}
