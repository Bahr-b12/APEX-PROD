// A stand-in for the real car's control chain, with the same rules and timings as the firmware.
import { tune } from '../app/driver.js';

const TRAVEL_MS = 100;      // phone to car, about half the round trip measured on the real one
const LINE_EVERY_MS = 100;  // ESP to Arduino
const DRIVE_TIMEOUT_MS = 600; // the ESP stops the car when the app goes quiet
const LINK_TIMEOUT_MS = 400;  // the Arduino brakes when the ESP goes quiet
const BRAKE_MS = 300;
const MIN_PWM = 80;

const checksum = (text) => [...text].reduce((sum, c) => sum ^ c.charCodeAt(0), 0).toString(16).toUpperCase().padStart(2, '0');
const step = (from, to) => from + Math.max(-4, Math.min(4, to - from));
export const powerToPwm = (power) => (power === 0 ? 0 : Math.trunc((Math.abs(power) - 1) * (255 - MIN_PWM) / 99) + MIN_PWM);

export function createDrive() {
  const input = { up: false, down: false, left: false, right: false };
  const cut = { phone: false, wire: false };
  let limit = 60;
  let inbox = [];
  let heard = null;       // the ESP's latest command: { t, r, b, at }
  let lastSend = -1e9;
  let lastLine = -1e9;
  let lastGood = -1e9;
  let lastRamp = 0;
  let target = { l: 0, r: 0 };
  let braking = true;
  let brakeStarted = -1e9;
  let stopUntil = -1e9;
  let cutAt = 0;
  let halted = null;      // how a cut ended: { by, ms }
  const out = { line: '>0,0,1*31', left: 0, right: 0, app: { t: 0, r: 0 }, linked: false, espFresh: false };

  function brake(now) {
    target = { l: 0, r: 0 };
    out.left = out.right = 0;
    if (!braking) brakeStarted = now;
    braking = true;
  }
  function follow({ t, r }) {
    if (t < 0) r = -r;
    let l = t + r;
    let right = t - r;
    const largest = Math.max(Math.abs(l), Math.abs(right));
    if (largest > 100) { l = Math.trunc(l * 100 / largest); right = Math.trunc(right * 100 / largest); }
    target = { l, r: right };
    if (l || right) braking = false;
  }

  // Runs in 10 ms steps whatever the screen's speed, so slow phones show the same timings.
  // It keeps its own clock, which pauses if the browser pauses the page.
  let clock = 0;
  let owed = 0;
  let lastFrame = null;
  function update(now) {
    owed += Math.min(250, now - (lastFrame ?? now));
    lastFrame = now;
    for (; owed >= 10; owed -= 10) tick(clock += 10);
    return out;
  }
  function tick(now) {
    // 1. The app, ten times a second.
    const raw = now < stopUntil ? { t: 0, r: 0, b: 1, h: 0 } : {
      t: 100 * (input.up - input.down),
      r: (input.up || input.down ? 60 : 100) * (input.right - input.left), b: 0, h: 0,
    };
    out.app = tune(raw, { max_power: limit, trim: 0 });
    if (now - lastSend >= 100) {
      lastSend = now;
      if (!cut.phone) inbox.push({ ...out.app, at: now + TRAVEL_MS });
    }
    // 2. The Wi-Fi board.
    while (inbox.length && inbox[0].at <= now) heard = inbox.shift();
    out.espFresh = Boolean(heard) && now - heard.at < DRIVE_TIMEOUT_MS;
    if (now - lastLine >= LINE_EVERY_MS) {
      lastLine = now;
      const command = out.espFresh ? heard : { t: 0, r: 0, b: 1 };
      const body = `${command.t},${command.r},${command.b}`;
      out.line = `>${body}*${checksum(body)}`;
      // 3. The Arduino hears it.
      if (!cut.wire) {
        lastGood = now;
        out.linked = true;
        if (command.b) { if (cut.phone && !out.espFresh && !halted && (out.left || out.right)) halted = { by: 'phone', ms: now - cutAt }; brake(now); } else follow(command);
      }
    }
    if (out.linked && now - lastGood > LINK_TIMEOUT_MS) {
      out.linked = false;
      if (cut.wire && !halted) halted = { by: 'wire', ms: now - cutAt };
      brake(now);
    }
    if (now - lastRamp > 200) lastRamp = now - 10;
    while (now - lastRamp >= 10) {
      lastRamp += 10;
      out.left = step(out.left, target.l);
      out.right = step(out.right, target.r);
    }
    out.holdingBrake = braking && now - brakeStarted < BRAKE_MS;
  }

  return {
    input, cut, update,
    get limit() { return limit; }, set limit(value) { limit = value; },
    get halted() { return halted; },
    stop() { stopUntil = clock + 500; for (const key in input) input[key] = false; },
    release() { for (const key in input) input[key] = false; },
    setCut(which, on) { cut[which] = on; cutAt = clock; halted = null; },
  };
}
