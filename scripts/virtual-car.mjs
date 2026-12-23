// A stand-in for the real car: same sign-in, channel, timeouts and motor mix as the firmware.
// Use it to try the app before the hardware is ready, or to tell an app problem from a car problem.
//   node scripts/virtual-car.mjs [path/to/secrets.h]
import { readFileSync } from 'node:fs';

const path = process.argv[2] ?? new URL('../firmware/apex_car_wifi/secrets.h', import.meta.url);
const secrets = Object.fromEntries([...readFileSync(path, 'utf8').matchAll(/^#define\s+(\w+)\s+"(.*)"/gm)].map(([, key, value]) => [key, value]));
const { SUPABASE_HOST: host, SUPABASE_KEY: key, CAR_ID: id, CAR_EMAIL: email, CAR_PASSWORD: password } = secrets;
const topic = `realtime:car:${id}`;
const DRIVE_TIMEOUT = 600, CONTROL_HOLD = 1500, LISTENER = 5000;

const signIn = await fetch(`https://${host}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: key, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
if (!signIn.ok) throw new Error(`Sign-in failed (${signIn.status}). The car file may have been replaced.`);
const { access_token: token } = await signIn.json();

const socket = new WebSocket(`wss://${host}/realtime/v1/websocket?apikey=${key}&vsn=1.0.0`);
let ref = 1, live = false, printed = '';
const send = (message) => socket.send(JSON.stringify(message));
const command = { t: 0, r: 0, b: 0, h: 0, s: 0, n: 0, at: -1e9, movedAt: -1e9, heardAt: -1e9 };
const motors = { l: 0, r: 0 };
const now = () => performance.now();

socket.onopen = () => send({ topic, event: 'phx_join', ref: '1', join_ref: '1', payload: { access_token: token, config: { private: true, broadcast: { ack: false, self: false }, presence: { enabled: false } } } });
socket.onclose = () => { console.log('Connection closed'); process.exit(1); };
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.topic !== topic) return;
  if (message.event === 'phx_reply' && !live) {
    if (message.payload.status !== 'ok') { console.log('Join refused:', message.payload.response?.reason); process.exit(1); }
    live = true;
    console.log('Ready to drive');
  } else if (message.event === 'broadcast' && message.payload.event === 'drive') receive(message.payload.payload);
};
function receive({ s, n, t = 0, r = 0, b = 0, h = 0 }) {
  if (!s || !n) return;
  command.heardAt = now();
  if (s === command.s ? n <= command.n : !b && now() - command.movedAt < CONTROL_HOLD) return;
  Object.assign(command, { s, n, t: b ? 0 : t, r: b ? 0 : r, b, h, at: now() });
  if (!b && (t || r)) command.movedAt = now();
}

setInterval(() => {
  const fresh = now() - command.at < DRIVE_TIMEOUT;
  let { t, r } = fresh && !command.b ? command : { t: 0, r: 0 };
  if (t < 0) r = -r;
  const scale = Math.max(100, Math.abs(t + r), Math.abs(t - r)) / 100;
  const target = { l: Math.trunc((t + r) / scale), r: Math.trunc((t - r) / scale) };
  for (const side of ['l', 'r']) motors[side] = fresh && !command.b ? motors[side] + Math.max(-40, Math.min(40, target[side] - motors[side])) : 0;
  const line = `left ${motors.l}%  right ${motors.r}%${fresh && command.h ? '  horn' : ''}`;
  if (line !== printed) console.log(`${(now() / 1000).toFixed(2)}s  ${printed = line}`);
}, 100);
let lastReport = 0, wasMoving = false;
setInterval(() => {
  const moving = motors.l || motors.r || command.t || command.r;
  if (!live || now() - command.heardAt > LISTENER || now() - lastReport < (moving || wasMoving ? 250 : 1000)) return;
  lastReport = now();
  wasMoving = moving;
  send({ topic, event: 'broadcast', ref: String(++ref), join_ref: '1', payload: { type: 'broadcast', event: 'tel', payload: { s: command.s, n: command.n, a: Math.round(now() - command.at), ...motors, rssi: -55, ok: true } } });
}, 50);
setInterval(() => send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), 20000);
