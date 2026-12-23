// Live link to one car over a private Supabase Realtime channel.
//
//   app -> car  "drive" { s: session, n: sequence, t: throttle, r: steering, b: brake, h: horn }   t and r are -100..100
//   car -> app  "tel"   { s, n, a: ms since that drive arrived, l, r: motor output, v: km/h, mv: battery, rssi, ok }
//
// The car stops by itself when drive messages stop arriving, so nothing here has to be delivered for it to be safe.
export const ACTIVE_MS = 100;
const IDLE_MS = 1000;
const SETTLE_MS = 600; // Keep sending at full rate briefly after a release, in case one message is lost.
const ONLINE_MS = 3000;
const MAX_BACKLOG = 2048;

export class CarLink {
  #supabase;
  #topic;
  #channel = null;
  #joined = false;
  #closed = false;
  #sequence = 0;
  #sentAt = new Map();
  #lastSend = 0;
  #lastActive = 0;
  #lastState = '';
  #lastTelemetryAt = 0;

  constructor(supabase, carId, onTelemetry) {
    this.#supabase = supabase;
    this.#topic = `car:${carId}`;
    this.onTelemetry = onTelemetry;
    this.session = 1 + Math.floor(Math.random() * 60000);
    this.telemetry = null;
    this.ping = null;
  }

  get joined() { return this.#joined; }
  get online() { return this.#joined && performance.now() - this.#lastTelemetryAt < ONLINE_MS && this.#lastTelemetryAt > 0; }
  /** Another phone is moving the car right now. */
  get busy() { return this.online && this.telemetry.s !== this.session && (this.telemetry.l !== 0 || this.telemetry.r !== 0); }

  async connect() {
    this.#closed = false;
    await this.#supabase.realtime.setAuth();
    if (this.#closed) return;
    const channel = this.#supabase.channel(this.#topic, { config: { private: true, broadcast: { self: false, ack: false } } });
    this.#channel = channel;
    channel.on('broadcast', { event: 'tel' }, ({ payload }) => this.#receive(payload));
    channel.subscribe((status) => {
      if (this.#channel === channel) this.#joined = status === 'SUBSCRIBED';
    });
  }

  async close() {
    this.#closed = true;
    const channel = this.#channel;
    this.#channel = null;
    this.#joined = false;
    this.telemetry = this.ping = null;
    this.#lastTelemetryAt = 0;
    this.#sentAt.clear();
    if (channel) await this.#supabase.removeChannel(channel);
  }

  /** iOS freezes sockets in the background, so start clean when the app returns. */
  async restart() {
    await this.close();
    await this.connect();
  }

  #receive(payload) {
    if (!payload || typeof payload.l !== 'number' || typeof payload.r !== 'number') return;
    const now = performance.now();
    this.telemetry = payload;
    this.#lastTelemetryAt = now;
    const sent = payload.s === this.session ? this.#sentAt.get(payload.n) : undefined;
    if (sent !== undefined) {
      const sample = Math.max(0, now - sent - (payload.a ?? 0));
      this.ping = this.ping === null ? sample : this.ping * .7 + sample * .3;
    }
    this.onTelemetry?.(payload);
  }

  /** Call often. Sends at once when the state changes to a stop, at 10 Hz while driving, and at 1 Hz when idle. */
  update({ t, r, b = 0, h = 0 }) {
    const now = performance.now();
    const moving = t !== 0 || r !== 0 || b || h;
    if (moving) this.#lastActive = now;
    const state = `${Math.sign(t)}${Math.sign(r)}${b}${h}`;
    const changed = state !== this.#lastState;
    const interval = now - this.#lastActive < SETTLE_MS ? ACTIVE_MS : IDLE_MS;
    if (!changed && now - this.#lastSend < interval - 8) return false;
    // Without an open socket, supabase-js would queue these and replay old driving later.
    if (!this.#joined || !this.#supabase.realtime.isConnected()) return false;
    const backlog = this.#supabase.realtime.conn?.bufferedAmount ?? 0;
    if (backlog > MAX_BACKLOG && moving && !b) return false;
    this.#lastState = state;
    this.#lastSend = now;
    const n = ++this.#sequence;
    this.#sentAt.set(n, now);
    if (this.#sentAt.size > 60) this.#sentAt.delete(this.#sentAt.keys().next().value);
    void this.#channel.send({ type: 'broadcast', event: 'drive', payload: { s: this.session, n, t: Math.round(t), r: Math.round(r), b: b ? 1 : 0, h: h ? 1 : 0 } });
    return true;
  }
}
