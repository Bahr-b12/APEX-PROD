// Turns thumbs, keys and spoken commands into one throttle/steering state. Hands always win over voice.
const VOICE_LIMIT_MS = 10000;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export class Driver {
  #pads = { throttle: 0, steer: 0 };
  #keys = new Set();
  #voice = null;
  #stopUntilRelease = false;
  #brakeUntil = 0;
  #hornUntil = 0;
  #hornHeld = false;

  setPad(name, value) {
    this.#pads[name] = value;
    this.#afterInput();
  }

  setKey(code, down) {
    if (down) this.#keys.add(code);
    else this.#keys.delete(code);
    this.#afterInput();
  }

  #manual() {
    const key = (code) => Number(this.#keys.has(code));
    return {
      t: clamp(this.#pads.throttle * 100 + (key('up') - key('down')) * 100, -100, 100),
      r: clamp(this.#pads.steer * 100 + (key('right') - key('left')) * 100, -100, 100),
    };
  }

  #afterInput() {
    const { t, r } = this.#manual();
    if (t || r) this.#voice = null;
    else this.#stopUntilRelease = false;
  }

  /** Brake now, and ignore held controls until they are let go. */
  stop(now) {
    this.#voice = null;
    this.#brakeUntil = now + 500;
    const { t, r } = this.#manual();
    this.#stopUntilRelease = Boolean(t || r);
  }

  /** The app lost focus or the link dropped: forget every held control. */
  release() {
    this.#keys.clear();
    this.#pads = { throttle: 0, steer: 0 };
    this.#voice = null;
    this.#stopUntilRelease = this.#hornHeld = false;
    this.#hornUntil = 0;
  }

  horn(held) { this.#hornHeld = held; }

  /** Applies a parsed command from commands.js and says what it did. */
  command({ action, kmh, seconds }, now) {
    const current = this.#voice && now < this.#voice.until ? this.#voice.t : 0;
    const drive = (t) => {
      this.#brakeUntil = 0;
      this.#voice = { t, r: 0, until: now + VOICE_LIMIT_MS, turnUntil: 0 };
    };
    switch (action) {
      case 'accelerate': {
        const t = clamp(Math.max(current, 0) + 25, 25, 100);
        drive(t);
        return `Driving at ${t}% throttle`;
      }
      case 'speed': {
        if (kmh === 0) break;
        // The simulator's 200 km/h is full power on the real car.
        const t = clamp(Math.round(kmh / 2), 1, 100);
        drive(t);
        return `Driving at ${t}% throttle`;
      }
      case 'slow': {
        const t = Math.sign(current) * Math.max(0, Math.abs(current) - 15);
        if (!t) break;
        drive(t);
        return `Slowing to ${Math.abs(t)}% throttle`;
      }
      case 'reverse':
        drive(-30);
        return 'Reversing at 30% throttle';
      case 'left':
      case 'right': {
        const turnUntil = now + (seconds ?? 1) * 1000;
        const r = action === 'left' ? -60 : 60;
        this.#brakeUntil = 0;
        this.#voice = current ? { ...this.#voice, r, turnUntil } : { t: 30, r, turnUntil, until: turnUntil };
        return `Turning ${action}`;
      }
      case 'horn':
        this.#hornUntil = now + 500;
        return 'Horn';
      case 'brake':
        break;
      default:
        return null;
    }
    this.stop(now);
    return 'Stopping';
  }

  state(now) {
    const h = this.#hornHeld || now < this.#hornUntil ? 1 : 0;
    if (now < this.#brakeUntil) return { t: 0, r: 0, b: 1, h };
    if (this.#stopUntilRelease) return { t: 0, r: 0, b: 0, h };
    const manual = this.#manual();
    if (manual.t || manual.r) return { ...manual, b: 0, h };
    if (this.#voice && now >= this.#voice.until) this.#voice = null;
    if (!this.#voice) return { t: 0, r: 0, b: 0, h };
    return { t: this.#voice.t, r: now < this.#voice.turnUntil ? this.#voice.r : 0, b: 0, h };
  }
}

/** Applies the owner's power limit and straight-line trim. No motor ever gets more than the limit. */
export function tune({ t, r, b, h }, { max_power: limit, trim }) {
  const steer = r + trim * t / 100;
  // The outer wheels get throttle plus steering, so the two together share the limit.
  const scale = limit / Math.max(100, Math.abs(t) + Math.abs(steer));
  return { t: Math.trunc(t * scale), r: Math.trunc(steer * scale), b, h };
}

/** The same left/right mix the Arduino uses, for practice without a car. */
export function mix(t, r) {
  if (t < 0) r = -r;
  const left = t + r;
  const right = t - r;
  const scale = Math.max(100, Math.abs(left), Math.abs(right)) / 100;
  return { l: Math.round(left / scale), r: Math.round(right / scale) };
}

/** A spring-back touch control. Reports -1..1 along one axis. */
export function createPad(element, axis, onChange) {
  let pointer = null;
  const show = (value) => element.style.setProperty('--value', value.toFixed(3));
  const move = (event) => {
    const box = element.getBoundingClientRect();
    const raw = axis === 'x'
      ? (event.clientX - box.left - box.width / 2) / (box.width / 2 - 34)
      : -(event.clientY - box.top - box.height / 2) / (box.height / 2 - 34);
    const value = clamp(raw, -1, 1);
    show(value);
    const size = Math.abs(value);
    const live = size < .08 ? 0 : (size - .08) / .92;
    onChange(Math.sign(value) * live ** 1.4);
  };
  const end = (event) => {
    if (event && event.pointerId !== pointer) return;
    pointer = null;
    element.classList.remove('held');
    show(0);
    onChange(0);
  };
  element.addEventListener('pointerdown', (event) => {
    if (pointer !== null) return;
    event.preventDefault();
    pointer = event.pointerId;
    element.setPointerCapture(pointer);
    element.classList.add('held');
    move(event);
  });
  element.addEventListener('pointermove', (event) => { if (event.pointerId === pointer) move(event); });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(name, end);
  return { release: () => end() };
}
