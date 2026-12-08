import './style.css';
import './build.css';
import { renderIcons } from './icons.js';

renderIcons();

// Every physical part, what it does, and which simulator feature it makes real.
const parts = {
  esp32: {
    name: 'ESP32-S3 DevKitC-1',
    category: 'Controller',
    role: 'The car’s real-time brain. It runs the 100 Hz control loop, drives the motor and steering, reads every sensor, and talks to the dashboard over Wi-Fi with MQTT.',
    features: ['Command handling', 'Speed limits', 'Timed steering', 'Telemetry'],
    spec: 'Dual-core 240 MHz, Wi-Fi, 8 MB flash',
    power: '5 V from the buck converter; its 3.3 V regulator feeds the sensors',
  },
  pi: {
    name: 'Raspberry Pi 4 (2 GB)',
    category: 'Vision computer',
    role: 'Streams the hood camera to the dashboard and runs lane detection with OpenCV. It sends the lane offset to the ESP32 over UART and hosts the MQTT broker.',
    features: ['Hood camera', 'Lane Assist', 'MQTT broker'],
    spec: 'Quad-core 1.5 GHz, CSI camera port, Wi-Fi',
    power: '5 V, 3 A through USB-C from the buck converter',
  },
  camera: {
    name: 'Pi Camera Module 3 Wide',
    category: 'Sensor',
    role: 'Mounted on the hood, looking down the road. It gives the driver’s-eye video and the image the lane detector reads.',
    features: ['Hood camera', 'Lane Assist'],
    spec: '12 MP, 120° field of view, autofocus',
    power: 'Through the CSI ribbon cable from the Pi',
  },
  driver: {
    name: 'BTS7960 motor driver',
    category: 'Actuator driver',
    role: 'A 43 A H-bridge between the battery and the drive motor. PWM on RPWM drives forward, PWM on LPWM drives in reverse, and both low shorts the motor for active braking.',
    features: ['Throttle', 'Reverse', 'Brake'],
    spec: '43 A peak, 5.5–27 V, up to 25 kHz PWM',
    power: 'Battery on B+ / B−; 5 V logic on VCC',
  },
  motor: {
    name: '12 V DC gear motor',
    category: 'Actuator',
    role: 'Turns the rear axle through the differential and moves the car forward and backward.',
    features: ['Throttle', 'Reverse'],
    spec: '12 V brushed, about 2–3 A under load',
    power: 'From the BTS7960 M+ / M− outputs',
  },
  encoder: {
    name: 'Hall quadrature encoder',
    category: 'Sensor',
    role: 'Built onto the motor shaft. Its pulses give wheel speed and direction, which become the km/h readout, the gear, and the distance used for the circuit map.',
    features: ['Speed display', 'Gear', 'Circuit map', 'Speed control'],
    spec: '2 channels (A/B), 11 pulses per motor turn',
    power: '3.3 V from the ESP32',
  },
  servo: {
    name: 'MG996R steering servo',
    category: 'Actuator',
    role: 'Turns the front wheels through the Ackermann linkage. The simulator turns its front wheels up to 0.32 rad (about 18°), and the servo uses the same range.',
    features: ['Steering', 'Timed turns', 'Lane Assist'],
    spec: '11 kg·cm torque, metal gears, 50 Hz PWM',
    power: '6 V from its own UBEC, so steering loads can’t reset the ESP32',
  },
  imu: {
    name: 'MPU-6050 IMU',
    category: 'Sensor',
    role: 'Measures yaw rate and tilt. Yaw plus encoder distance gives the car’s position on the circuit map. Heading also tells Lane Assist when the car is not aligned with the road.',
    features: ['Circuit map', 'Lane Assist', 'Slope pitch'],
    spec: '3-axis gyro + 3-axis accelerometer, I²C',
    power: '3.3 V from the ESP32',
  },
  line: {
    name: '5-channel IR line sensor',
    category: 'Sensor',
    role: 'Looks down at the track from under the front bumper. When the outer sensors see the white edge line, the car is leaving the road. That drives the ON TRACK / OFF TRACK status and the off-track speed limit.',
    features: ['On / off track', 'Off-track limit', 'Lane Assist standby'],
    spec: 'TCRT5000 × 5, digital outputs, 5–15 mm height',
    power: '3.3 V from the ESP32',
  },
  leds: {
    name: 'WS2812B LEDs (4)',
    category: 'Output',
    role: 'Two white headlights and two red tail lights on one data wire. The tail lights glow dim while driving and brighten when braking, as they do in the simulator.',
    features: ['Brake lights', 'Headlights'],
    spec: 'Addressable RGB, 60 mA each at full white',
    power: '5 V from the buck converter',
  },
  divider: {
    name: 'Battery voltage divider',
    category: 'Sensor',
    role: 'Two resistors (100 kΩ and 27 kΩ) scale the 12.6 V battery down to a safe 2.7 V for the ESP32’s ADC, so the car can report its charge and stop before the LiPo is over-drained.',
    features: ['Battery telemetry', 'Low-voltage stop'],
    spec: '100 kΩ + 27 kΩ, ratio 0.213',
    power: 'Across the switched battery bus',
  },
  battery: {
    name: '3S LiPo 11.1 V 2200 mAh',
    category: 'Power',
    role: 'The main energy source for everything on the car. Expect roughly 30–40 minutes of driving.',
    features: ['Power'],
    spec: '11.1 V nominal, 12.6 V full, XT60 plug',
    power: 'Through a 10 A fuse and the main switch',
  },
  buck: {
    name: '5 V / 5 A buck converter',
    category: 'Power',
    role: 'Steps the battery down to a steady 5 V for the Pi, the ESP32, the LEDs, and the motor driver’s logic.',
    features: ['Power'],
    spec: 'XL4015 class, set to 5.1 V before connecting',
    power: 'Input from the battery bus',
  },
  ubec: {
    name: '6 V / 3 A UBEC',
    category: 'Power',
    role: 'A separate regulator for the steering servo, whose stall current spikes would otherwise brown out the electronics.',
    features: ['Power'],
    spec: '6 V, 3 A continuous',
    power: 'Input from the battery bus',
  },
};

// Freely licensed photos from Wikimedia Commons, loaded from Commons and credited to each file page.
// "similar" marks a photo of a close relative of the part, not the exact model.
const photos = {
  esp32: ['ESP32-S3 on paper.jpg', 'ESP32-S3 module'],
  pi: ['Raspberry Pi 4 Model B - Top.jpg', 'Raspberry Pi 4 Model B'],
  camera: ['1640 - Raspberry Pi Camera V2.jpg', 'Pi Camera V2, the previous model', true],
  driver: ['L293D motor driver module.jpg', 'A smaller L293D driver module', true],
  motor: ['Gearmotors.jpg', 'DC gear motors'],
  servo: ['Servo Motor.jpg', 'Hobby servo motor', true],
  imu: ['GY-521 MPU-6050 Module 3 Axis Gyroscope + Accelerometer 0487.jpg', 'GY-521 MPU-6050 board'],
  leds: ['LED strip SMD 3528.jpg', 'An LED strip (WS2812B strips look alike)', true],
  divider: ['Resistors-photo.JPG', 'Through-hole resistors'],
  battery: ['Lithium polymer battery (11.1 volts).jpg', '11.1 V (3S) LiPo battery'],
  buck: ['XL4015-based CC-CV buck converter modules 01.jpg', 'XL4015 buck converter modules'],
};
export const commonsImage = (file, width = 640) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replaceAll(' ', '_'))}?width=${width}`;
export const commonsPage = (file) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(' ', '_'))}`;
function photoFigure(id) {
  const photo = photos[id];
  if (!photo) return '<figure class="part-photo no-photo"><i data-icon="chip"></i><figcaption><span>No photo yet</span></figcaption></figure>';
  const [file, caption, similar] = photo;
  return `<figure class="part-photo"><img src="${commonsImage(file)}" alt="${caption}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()" />
    <figcaption>${similar ? '<span class="similar">Similar</span>' : ''}<a href="${commonsPage(file)}" target="_blank" rel="noopener noreferrer" title="${caption}: photo credit on Wikimedia Commons">Credit</a></figcaption></figure>`;
}

const order = ['esp32', 'pi', 'camera', 'driver', 'motor', 'encoder', 'servo', 'imu', 'line', 'leds', 'divider', 'battery', 'buck', 'ubec'];

// Wiring layout. Boxes are [x, y, width, height]; wires run from the left part's right edge to the right part's left edge.
const boxes = {
  camera: [16, 120, 110, 100],
  pi: [170, 100, 190, 140],
  motor: [16, 300, 110, 130],
  driver: [170, 285, 190, 160],
  encoder: [170, 490, 190, 100],
  esp32: [480, 100, 240, 600],
  servo: [860, 100, 220, 90],
  imu: [860, 215, 220, 100],
  line: [860, 335, 220, 175],
  leds: [860, 530, 220, 70],
  divider: [860, 620, 220, 80],
};
const shortNames = {
  camera: 'Pi Camera 3',
  pi: 'Raspberry Pi 4',
  motor: 'DC motor',
  driver: 'BTS7960 driver',
  encoder: 'Hall encoder',
  esp32: 'ESP32-S3 DevKitC-1',
  servo: 'MG996R servo',
  imu: 'MPU-6050 IMU',
  line: 'IR line sensor × 5',
  leds: 'WS2812B LEDs',
  divider: 'Voltage divider',
};
const footers = {
  camera: 'CSI ribbon',
  pi: '5 V USB-C · GND',
  motor: 'Rear axle',
  driver: 'B+ / B− battery · VCC 5 V',
  encoder: 'VCC 3.3 V · GND',
  esp32: '5 V in · 3.3 V out · GND',
  servo: 'V+ 6 V UBEC · GND',
  imu: 'VCC 3.3 V · GND',
  line: 'VCC 3.3 V · GND',
  leds: '5 V · GND · 1000 µF cap',
  divider: 'Battery bus · GND',
};
const wires = [
  { a: 'camera', ap: 'CSI', b: 'pi', bp: 'CSI camera', y: 170, type: 'ribbon', signal: 'Camera video (CSI-2)' },
  { a: 'pi', ap: 'GPIO14 TXD · pin 8', b: 'esp32', bp: 'GPIO18 · RX1', y: 150, type: 'uart', signal: 'UART 115200 baud: lane offset, Pi → ESP32' },
  { a: 'pi', ap: 'GPIO15 RXD · pin 10', b: 'esp32', bp: 'GPIO17 · TX1', y: 185, type: 'uart', signal: 'UART 115200 baud: car state, ESP32 → Pi' },
  { a: 'motor', ap: 'M+', b: 'driver', bp: 'M+', y: 340, type: 'motor', signal: 'Motor power (up to 10 A)' },
  { a: 'motor', ap: 'M−', b: 'driver', bp: 'M−', y: 390, type: 'motor', signal: 'Motor power (up to 10 A)' },
  { a: 'driver', ap: 'RPWM', b: 'esp32', bp: 'GPIO4 · PWM fwd', y: 320, type: 'pwm', signal: '20 kHz PWM, forward duty' },
  { a: 'driver', ap: 'LPWM', b: 'esp32', bp: 'GPIO5 · PWM rev', y: 350, type: 'pwm', signal: '20 kHz PWM, reverse duty' },
  { a: 'driver', ap: 'R_EN', b: 'esp32', bp: 'GPIO6 · enable', y: 380, y2: 395, type: 'digital', signal: 'Driver enable (tied with L_EN)' },
  { a: 'driver', ap: 'L_EN', b: 'esp32', bp: '', y: 410, y2: 395, type: 'digital', signal: 'Driver enable (tied with R_EN)' },
  { a: 'encoder', ap: 'Channel A', b: 'esp32', bp: 'GPIO1 · ENC A', y: 525, type: 'digital', signal: 'Quadrature pulses, read by the PCNT counter' },
  { a: 'encoder', ap: 'Channel B', b: 'esp32', bp: 'GPIO2 · ENC B', y: 555, type: 'digital', signal: 'Quadrature pulses, read by the PCNT counter' },
  { a: 'esp32', ap: 'GPIO15 · servo', b: 'servo', bp: 'Signal', y: 150, type: 'pwm', signal: '50 Hz PWM, 1000–2000 µs pulse' },
  { a: 'esp32', ap: 'GPIO8 · SDA', b: 'imu', bp: 'SDA', y: 255, type: 'i2c', signal: 'I²C data, 400 kHz' },
  { a: 'esp32', ap: 'GPIO9 · SCL', b: 'imu', bp: 'SCL', y: 285, type: 'i2c', signal: 'I²C clock, 400 kHz' },
  ...[10, 11, 12, 13, 14].map((gpio, i) => ({ a: 'esp32', ap: `GPIO${gpio} · IR ${i + 1}`, b: 'line', bp: `OUT ${i + 1}`, y: 370 + i * 28, type: 'digital', signal: `IR sensor ${i + 1}: ${['far left', 'left', 'centre', 'right', 'far right'][i]}` })),
  { a: 'esp32', ap: 'GPIO21 · LED data', b: 'leds', bp: 'DIN', y: 565, type: 'led', signal: 'WS2812B data through a 330 Ω resistor' },
  { a: 'esp32', ap: 'GPIO7 · ADC', b: 'divider', bp: 'Midpoint', y: 660, type: 'analog', signal: 'Battery voltage × 0.213 (12.6 V → 2.68 V)' },
];
const wireTypes = {
  pwm: ['PWM', '#ef7847'],
  uart: ['UART', '#b58cff'],
  i2c: ['I²C', '#4fd1c5'],
  digital: ['Digital', '#6aa9ff'],
  analog: ['Analog', '#f2c14e'],
  led: ['LED data', '#9bc48d'],
  motor: ['Motor power', '#ff5b5b'],
  ribbon: ['Camera ribbon', '#d38cff'],
};

const svgNS = 'http://www.w3.org/2000/svg';
function el(name, attributes = {}, parent) {
  const node = document.createElementNS(svgNS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent?.append(node);
  return node;
}
function text(parent, x, y, content, attributes = {}) {
  const node = el('text', { x, y, ...attributes }, parent);
  node.textContent = content;
  return node;
}

function drawWiring(svg) {
  const wireLayer = el('g', { class: 'wires' }, svg);
  const partLayer = el('g', {}, svg);
  for (const [id, [x, y, w, h]] of Object.entries(boxes)) {
    const group = el('g', { class: 'part', 'data-part': id, tabindex: 0, role: 'button', 'aria-label': `${parts[id].name}: show its connections` }, partLayer);
    el('rect', { x, y, width: w, height: h, rx: 8 }, group);
    text(group, x + w / 2, y + 20, shortNames[id], { class: 'part-name', 'text-anchor': 'middle' });
    text(group, x + w / 2, y + h - 10, footers[id], { class: 'part-power', 'text-anchor': 'middle' });
  }
  for (const wire of wires) {
    const [ax, , aw] = boxes[wire.a];
    const [bx] = boxes[wire.b];
    const x1 = ax + aw;
    const x2 = bx;
    const y2 = wire.y2 ?? wire.y;
    const bend = x2 - 26;
    const d = y2 === wire.y ? `M${x1} ${wire.y}H${x2}` : `M${x1} ${wire.y}H${bend}V${y2}H${x2}`;
    const group = el('g', { class: `wire wire-${wire.type}`, 'data-parts': `${wire.a} ${wire.b}` }, wireLayer);
    el('path', { d, stroke: wireTypes[wire.type][1] }, group);
    el('title', {}, group).textContent = `${parts[wire.a].name} ${wire.ap} → ${parts[wire.b].name} ${wire.bp || 'GPIO6'}: ${wire.signal}`;
    el('circle', { cx: x1, cy: wire.y, r: 3.2, fill: wireTypes[wire.type][1] }, group);
    el('circle', { cx: x2, cy: y2, r: 3.2, fill: wireTypes[wire.type][1] }, group);
    text(partLayer, x1 - 8, wire.y + 3.5, wire.ap, { class: 'pin', 'text-anchor': 'end' });
    if (wire.bp) text(partLayer, x2 + 8, y2 + 3.5, wire.bp, { class: 'pin' });
  }
  const link = el('g', { class: 'wire wire-mechanical', 'data-parts': 'motor encoder' }, wireLayer);
  el('path', { d: 'M71 430V540H170', stroke: '#8c867c', 'stroke-dasharray': '5 5' }, link);
  text(partLayer, 78, 470, 'Shaft', { class: 'pin' });
}

function drawPower(svg) {
  const node = (x, y, w, title, sub, id) => {
    const group = el('g', { class: 'power-node', 'data-part': id ?? '' }, svg);
    el('rect', { x, y, width: w, height: 52, rx: 8 }, group);
    text(group, x + 12, y + 22, title, { class: 'part-name' });
    text(group, x + 12, y + 40, sub, { class: 'part-power' });
  };
  const line = (d, color, label, lx, ly) => {
    el('path', { d, stroke: color, class: 'power-line', 'marker-end': 'url(#arrow-power)' }, svg);
    if (label) text(svg, lx, ly, label, { class: 'power-label' });
  };
  const defs = el('defs', {}, svg);
  const marker = el('marker', { id: 'arrow-power', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
  el('path', { d: 'M0 0L10 5L0 10z', fill: '#c9c1b6' }, marker);

  node(10, 214, 170, '3S LiPo battery', '11.1 V · 2200 mAh', 'battery');
  node(220, 214, 150, '10 A fuse + switch', 'Protects the wiring');
  line('M180 240H218', '#ff5b5b');
  el('path', { d: 'M400 40V440', stroke: '#ff5b5b', class: 'power-bus' }, svg);
  line('M370 240H400', '#ff5b5b');
  text(svg, 392, 452, 'Battery bus 10.5–12.6 V', { class: 'power-label strong', 'text-anchor': 'end' });

  node(470, 14, 210, 'BTS7960 B+ / B−', 'Motor current, up to 10 A', 'driver');
  line('M400 40H468', '#ff5b5b');
  node(470, 134, 210, '5 V / 5 A buck', 'Set to 5.1 V first', 'buck');
  line('M400 160H468', '#ff5b5b');
  node(470, 314, 210, '6 V / 3 A UBEC', 'Servo only', 'ubec');
  line('M400 340H468', '#ff5b5b');
  node(470, 404, 210, 'Voltage divider', '100 kΩ / 27 kΩ → GPIO7', 'divider');
  line('M400 430H468', '#ff5b5b');

  el('path', { d: 'M720 60V260', stroke: '#ffa24a', class: 'power-bus' }, svg);
  line('M680 160H720', '#ffa24a');
  text(svg, 728, 50, '5 V rail', { class: 'power-label strong' });
  const fiveVolt = [['Raspberry Pi 4', 'USB-C, up to 3 A', 'pi'], ['ESP32-S3', '5V pin, ~0.3 A', 'esp32'], ['WS2812B LEDs', '~0.25 A', 'leds'], ['BTS7960 logic', 'VCC pin', 'driver']];
  fiveVolt.forEach(([title, sub, id], i) => {
    node(780, 34 + i * 60, 190, title, sub, id);
    line(`M720 ${60 + i * 60}H778`, '#ffa24a');
  });
  node(780, 300, 230, 'Encoder · IMU · IR sensor', '3.3 V from the ESP32 regulator');
  line('M970 120H1040V326H1012', '#ff7fd0');
  text(svg, 1000, 112, '3.3 V', { class: 'power-label strong' });
  node(780, 380, 230, 'MG996R servo', 'V+ 6 V, stall up to 2.5 A', 'servo');
  line('M680 340H730V406H778', '#ffa24a');
  text(svg, 690, 330, '6 V', { class: 'power-label strong' });
  text(svg, 10, 320, 'Every GND joins at one point near', { class: 'power-label' });
  text(svg, 10, 338, 'the battery negative (star ground).', { class: 'power-label' });
}

function drawSystem(svg) {
  const defs = el('defs', {}, svg);
  const marker = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
  el('path', { d: 'M0 0L10 5L0 10z', fill: 'context-stroke' }, marker);
  const zone = (x, y, w, h, label) => {
    el('rect', { x, y, width: w, height: h, rx: 12, class: 'zone' }, svg);
    text(svg, x + 16, y + 26, label, { class: 'zone-label' });
  };
  const block = (x, y, w, title, sub, accent = false) => {
    const group = el('g', { class: `block${accent ? ' accent' : ''}` }, svg);
    el('rect', { x, y, width: w, height: 58, rx: 8 }, group);
    text(group, x + w / 2, y + 25, title, { class: 'part-name', 'text-anchor': 'middle' });
    text(group, x + w / 2, y + 44, sub, { class: 'part-power', 'text-anchor': 'middle' });
  };
  const arrow = (d, color, label, lx, ly, both = false) => {
    el('path', { d, stroke: color, class: 'flow', 'marker-end': 'url(#arrow)', ...(both ? { 'marker-start': 'url(#arrow)' } : {}) }, svg);
    if (label) text(svg, lx, ly, label, { class: 'flow-label', 'text-anchor': 'middle' });
  };
  zone(10, 10, 300, 400, 'DASHBOARD · LAPTOP BROWSER');
  block(40, 50, 240, 'Microphone + speech', 'Web Speech API');
  block(40, 140, 240, 'Command parser', 'Built-in + OpenRouter fallback');
  block(40, 230, 240, 'MQTT device adapter', 'mqtt.js over WebSocket');
  block(40, 320, 240, 'Telemetry + video view', 'Speed, map, Lane Assist, hood feed');
  arrow('M160 108V138', '#c9c1b6');
  arrow('M160 198V228', '#c9c1b6');
  arrow('M160 288V318', '#c9c1b6');

  zone(380, 10, 280, 400, 'WI-FI NETWORK');
  block(400, 200, 240, 'Mosquitto MQTT broker', 'Runs on the Pi · ports 1883 / 9001', true);
  arrow('M282 245H398', '#ef7847', 'command · heartbeat', 340, 236);
  arrow('M520 260V349H284', '#9bc48d', 'ack · telemetry', 450, 341);
  arrow('M640 215H756', '#ef7847', 'command', 698, 206);
  arrow('M756 230H642', '#9bc48d', 'ack · telemetry', 698, 250);

  zone(730, 10, 460, 400, 'THE CAR');
  block(760, 180, 190, 'ESP32-S3', 'Control loop 100 Hz', true);
  block(760, 50, 190, 'Raspberry Pi 4', 'Video + lane detection');
  block(990, 50, 180, 'Pi Camera 3', 'Hood view');
  block(990, 130, 180, 'Encoder · IMU', 'Speed, heading, map');
  block(990, 210, 180, 'IR line sensor', 'On / off track');
  block(760, 320, 130, 'Motor driver', 'Throttle · brake');
  block(900, 320, 130, 'Servo', 'Steering');
  block(1040, 320, 130, 'LEDs', 'Lights');
  arrow('M988 79H952', '#d38cff');
  arrow('M855 110V178', '#b58cff', 'UART lane offset', 805, 150, true);
  arrow('M988 160H952', '#6aa9ff');
  arrow('M988 236H952', '#6aa9ff');
  arrow('M825 240V318', '#ef7847');
  arrow('M920 240C930 280 965 290 965 318', '#ef7847');
  arrow('M945 230C1010 250 1105 280 1105 318', '#9bc48d');
  arrow('M758 79H360V365H284', '#d38cff', 'MJPEG video :8000', 560, 71);
}

const selection = document.getElementById('part-detail');
function selectPart(id) {
  const wiring = document.getElementById('wiring');
  wiring.classList.toggle('has-selection', Boolean(id));
  for (const wire of wiring.querySelectorAll('.wire')) wire.classList.toggle('is-active', Boolean(id) && wire.dataset.parts.split(' ').includes(id));
  for (const part of document.querySelectorAll('[data-part]')) part.classList.toggle('is-active', part.dataset.part === id);
  if (!id) {
    selection.innerHTML = '<p class="detail-hint">Select a part in the diagram or a card below to trace its wires.</p>';
    return;
  }
  const part = parts[id];
  const links = wires.filter((wire) => wire.a === id || wire.b === id);
  selection.innerHTML = `
    <p class="eyebrow"><span></span> ${part.category.toUpperCase()}</p>
    <h3>${part.name}</h3>
    <p>${part.role}</p>
    <dl><dt>Power</dt><dd>${part.power}</dd><dt>Spec</dt><dd>${part.spec}</dd></dl>
    ${links.length ? `<ul class="detail-links">${links.map((wire) => `<li><span class="dot" style="background:${wireTypes[wire.type][1]}"></span><span><strong>${wire.a === id ? wire.ap : wire.bp || 'GPIO6 · enable'}</strong> → ${parts[wire.a === id ? wire.b : wire.a].name} ${wire.a === id ? wire.bp || 'GPIO6' : wire.ap}<small>${wire.signal}</small></span></li>`).join('')}</ul>` : ''}
    <div class="tags">${part.features.map((feature) => `<span>${feature}</span>`).join('')}</div>`;
}

drawSystem(document.getElementById('system'));
drawWiring(document.getElementById('wiring'));
drawPower(document.getElementById('power'));

const legend = document.getElementById('wire-legend');
legend.innerHTML = Object.values(wireTypes).map(([label, color]) => `<li><span style="background:${color}"></span>${label}</li>`).join('');

const cards = document.getElementById('part-cards');
const summaries = {
  esp32: 'The car’s brain: runs the control loop and talks to the dashboard.',
  pi: 'Streams the hood camera and finds the lane.',
  camera: 'The driver’s-eye view and the lane detector’s input.',
  driver: 'Powers the motor forward, backward, and brakes it.',
  motor: 'Drives the rear wheels.',
  encoder: 'Measures wheel speed and distance.',
  servo: 'Turns the front wheels.',
  imu: 'Measures heading and tilt for the map.',
  line: 'Sees the white edge line to detect off-track.',
  leds: 'Headlights and brake lights.',
  divider: 'Lets the ESP32 read the battery level.',
  battery: 'Powers everything on the car.',
  buck: 'Makes 5 V for the computers and LEDs.',
  ubec: 'Separate 6 V supply for the servo.',
};
cards.innerHTML = order.map((id) => {
  const part = parts[id];
  return `<article class="part-card" data-part="${id}">
    ${photoFigure(id)}
    <div class="part-body">
      <span class="part-category">${part.category}</span>
      <h3>${part.name}</h3>
      <p>${summaries[id]}</p>
      <details>
        <summary>Details</summary>
        <p>${part.role}</p>
        <dl><dt>Spec</dt><dd>${part.spec}</dd><dt>Power</dt><dd>${part.power}</dd></dl>
        <div class="tags">${part.features.map((feature) => `<span>${feature}</span>`).join('')}</div>
        ${boxes[id] ? `<button class="button button-quiet" type="button" data-trace="${id}"><i data-icon="lane"></i> Trace wiring</button>` : ''}
      </details>
    </div>
  </article>`;
}).join('');
renderIcons(cards);

const pinRows = document.getElementById('pin-rows');
pinRows.innerHTML = wires.filter((wire) => wire.a === 'esp32' || wire.b === 'esp32').map((wire) => {
  const other = wire.a === 'esp32' ? wire.b : wire.a;
  const espPin = (wire.a === 'esp32' ? wire.ap : wire.bp) || 'GPIO6 · enable';
  const partPin = wire.a === 'esp32' ? wire.bp : wire.ap;
  return `<tr><td><code>${espPin.split(' · ')[0]}</code></td><td>${parts[other].name}</td><td><code>${partPin}</code></td><td><span class="dot" style="background:${wireTypes[wire.type][1]}"></span>${wireTypes[wire.type][0]}</td><td>${wire.signal}</td></tr>`;
}).join('');

let selected = null;
const toggle = (id) => {
  selected = selected === id ? null : id;
  selectPart(selected);
};
document.getElementById('wiring').addEventListener('click', (event) => {
  const part = event.target.closest('[data-part]');
  toggle(part?.dataset.part ?? selected);
});
document.getElementById('wiring').addEventListener('keydown', (event) => {
  const part = event.target.closest('[data-part]');
  if (part && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    toggle(part.dataset.part);
  }
});
cards.addEventListener('click', (event) => {
  const button = event.target.closest('[data-trace]');
  if (!button) return;
  selected = null;
  toggle(button.dataset.trace);
  showTab('tab-wiring');
});
selectPart(null);

// The finished car: shows public/photos/apex-car.jpg once you add a photo of your build, otherwise a stock 1:10 RC chassis.
const finished = document.getElementById('finished-photo');
const chassisFile = 'RC car rock crawler.jpg';
const ownPhoto = new Image();
ownPhoto.onload = () => {
  finished.querySelector('img').src = ownPhoto.src;
  finished.querySelector('figcaption').textContent = 'The APEX car, as built.';
  finished.hidden = false;
};
ownPhoto.src = '/photos/apex-car.jpg';
finished.querySelector('img').src = commonsImage(chassisFile, 1200);
finished.querySelector('a').href = commonsPage(chassisFile);

// Tabs: one section on screen at a time; the URL hash remembers the open tab.
const tabs = [...document.querySelectorAll('[role="tab"]')];
function showTab(id, focus = false) {
  for (const tab of tabs) {
    const active = tab.id === id;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    if (active && focus) tab.focus();
  }
  history.replaceState(null, '', `#${id.replace('tab-', '')}`);
}
for (const tab of tabs) {
  tab.addEventListener('click', () => showTab(tab.id));
  tab.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    showTab(next.id, true);
  });
}
const initial = `tab-${location.hash.slice(1)}`;
if (tabs.some((tab) => tab.id === initial)) showTab(initial);
