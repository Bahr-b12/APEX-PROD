// The real APEX car, modelled from photos of it. Units are centimetres.
// Front is -z, the car's right is +x, up is +y.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { wires as wireList } from './parts.js';

const PITCH = .254; // spacing of header pins and breadboard holes
const DECK_TOP = 7.3;
const UNO = { x: 0, y: 7.95, z: .5 };
const SHIELD_Y = UNO.y + 1.25;

// ---------- Materials ----------
const std = (color, roughness = .55, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const M = {
  acrylic: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: .1, ior: 1.5 }),
  clear: new THREE.MeshPhysicalMaterial({ color: 0xf4f7f8, roughness: .12, transparent: true, opacity: .42, clearcoat: 1, side: THREE.DoubleSide }),
  rubber: std(0x121212, .92),
  yellow: std(0xf7c400, .38),
  gearbox: std(0xf5a80c, .42),
  steel: std(0xc9ccd0, .28, 1),
  chrome: std(0xe3e6ea, .16, 1),
  gold: std(0xd9b45a, .3, 1),
  black: std(0x111113, .5),
  chip: std(0x1a1a1c, .42),
  white: std(0xeeeeea, .55),
  servo: new THREE.MeshPhysicalMaterial({ color: 0x1739c9, roughness: .22, transparent: true, opacity: .9, clearcoat: .6 }),
  terminal: std(0x1849c4, .4),
  cell: new THREE.MeshPhysicalMaterial({ color: 0x07a75d, roughness: .26, clearcoat: .7, clearcoatRoughness: .2 }),
  bread: std(0xf1f1ec, .6),
  band: std(0xc79b4c, .7),
  card: std(0xd9ab57, .85),
  capYellow: std(0xe8a313, .5),
  resistor: std(0xdcc190, .55),
  lens: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .05, transparent: true, opacity: .55, clearcoat: 1 }),
  darkLens: std(0x0b0b12, .12),
  pcbUno: std(0x0b5c7c, .45),
  pcbShield: std(0x0b3f92, .42),
  pcbBlack: std(0x101214, .42),
  pcbSensor: std(0x0c3f98, .45),
};
const glow = (color, intensity = 2.4) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: .3 });

// ---------- Small helpers ----------
function add(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const soft = (w, h, d, r = .06, segments = 2) => new RoundedBoxGeometry(w, h, d, segments, r);
const tube = (r, h, segments = 24) => new THREE.CylinderGeometry(r, r, h, segments);

function instances(parent, geometry, material, positions) {
  const mesh = new THREE.InstancedMesh(geometry, material, positions.length);
  const matrix = new THREE.Matrix4();
  positions.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix.makeTranslation(x, y, z)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const row = (count, start, step) => Array.from({ length: count }, (_, i) => start + i * step);

function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
const printed = (map, roughness = .45) => new THREE.MeshStandardMaterial({ map, roughness });

/** A circuit board lying flat. The drawing is seen from above with the car's front at the top. */
function flatBoard(parent, w, h, d, side, map, x, y, z) {
  return add(parent, box(w, h, d), [side, side, printed(map), side, side, side], x, y, z);
}
/** Faint copper tracks, so a board does not look like painted plastic. */
function tracks(g, w, h, color, count, seed) {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.strokeStyle = color;
  g.lineWidth = w / 260;
  for (let i = 0; i < count; i++) {
    let x = random() * w;
    let y = random() * h;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 3; k++) {
      const length = (random() - .5) * w * .34;
      if (k % 2) y += length; else x += length;
      g.lineTo(x, y);
      const diagonal = (random() - .5) * w * .05;
      x += diagonal;
      y += Math.abs(diagonal);
      g.lineTo(x, y);
    }
    g.stroke();
    g.beginPath();
    g.arc(x, y, w / 190, 0, 7);
    g.stroke();
  }
}
function text(g, value, x, y, size, color = '#f2f5f8', align = 'center', turn = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = color;
  g.font = `700 ${size}px "DM Sans", Arial, sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(value, 0, 0);
  g.restore();
}

/** An upright black DIP chip with legs, long side along x. */
function chip(parent, length, width, x, y, z, label, legs = 8, turn = 0) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = turn;
  parent.add(group);
  add(group, soft(length, .33, width, .03), M.chip, 0, .3, 0);
  const map = texture(256, 80, (g) => {
    g.fillStyle = '#1a1a1c';
    g.fillRect(0, 0, 256, 80);
    text(g, label, 128, 42, 30, '#9b9b9b');
  });
  const face = add(group, new THREE.PlaneGeometry(length * .86, width * .7), printed(map, .5), 0, .468, 0, -Math.PI / 2);
  face.castShadow = false;
  add(group, tube(.05, .02, 12), M.black, -length / 2 + .12, .47, width * .24);
  const pins = [];
  for (const px of row(legs, -(legs - 1) * PITCH / 2, PITCH)) pins.push([px, .16, width / 2 + .03], [px, .16, -width / 2 - .03]);
  instances(group, box(.06, .32, .05), M.steel, pins);
  return group;
}
function electrolytic(parent, x, y, z, r = .3, h = .75) {
  add(parent, tube(r, h), M.black, x, y + h / 2, z);
  add(parent, tube(r * .9, .02), M.steel, x, y + h + .005, z);
}
function screwTerminal(parent, count, x, y, z, turn = 0) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = turn;
  parent.add(group);
  add(group, soft(count * .5, .85, .72, .04), M.terminal, 0, .43, 0);
  for (const px of row(count, -(count - 1) * .25, .5)) {
    add(group, tube(.17, .03, 20), M.steel, px, .86, .05);
    add(group, box(.28, .02, .05), M.black, px, .88, .05, 0, .6);
    add(group, box(.3, .34, .03), M.black, px, .3, .36);
  }
  return group;
}

// ---------- Chassis ----------
function deckShape(slots) {
  const right = [[4.6, 12.9], [8, 10.6], [7.7, 9.9], [5.1, 9.9], [4.75, 9.4], [4.75, 2.7], [8.3, 2.6], [8.3, -2.6], [4.75, -2.7], [4.75, -9.4], [5.1, -9.9], [7.7, -9.9], [8, -10.6], [4.6, -12.9]];
  const shape = new THREE.Shape();
  shape.moveTo(0, 13.1);
  shape.quadraticCurveTo(2.6, 13.2, 4.6, 12.9);
  shape.quadraticCurveTo(7, 12.3, 8, 10.6);
  for (const [x, y] of right.slice(2, 13)) shape.lineTo(x, y);
  shape.quadraticCurveTo(7, -12.3, 4.6, -12.9);
  shape.quadraticCurveTo(0, -13.4, -4.6, -12.9);
  shape.quadraticCurveTo(-7, -12.3, -8, -10.6);
  for (const [x, y] of right.slice(2, 12).reverse()) shape.lineTo(-x, y);
  shape.lineTo(-8, 10.6);
  shape.quadraticCurveTo(-7, 12.3, -4.6, 12.9);
  shape.quadraticCurveTo(-2.6, 13.2, 0, 13.1);
  for (const [x, y, w, h, round] of slots) {
    const hole = new THREE.Path();
    if (round) hole.absarc(x, y, w, 0, Math.PI * 2, true);
    else {
      hole.moveTo(x - w / 2, y - h / 2);
      hole.lineTo(x - w / 2, y + h / 2);
      hole.lineTo(x + w / 2, y + h / 2);
      hole.lineTo(x + w / 2, y - h / 2);
    }
    shape.holes.push(hole);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .24, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, curveSegments: 20 });
  return geometry.rotateX(-Math.PI / 2);
}

function buildChassis() {
  const lower = new THREE.Group();
  const upper = new THREE.Group();
  const both = [[7.2, 0, .16, 0, 1], [-7.2, 0, .16, 0, 1], [-3, 11.4, 1.8, .3], [3, 11.4, 1.8, .3], [-3, -11.6, 1.8, .3], [3, -11.6, 1.8, .3], [0, -11.4, .5, 0, 1]];
  add(lower, deckShape([...both, [-2.2, -9.2, 1.7, .7], [2.2, -9.2, 1.7, .7], [-2.2, 9.2, 1.7, .7], [2.2, 9.2, 1.7, .7]]), M.acrylic, 0, 1.85, 0);
  add(upper, deckShape([...both, [0, 6.1, 1.5, 2.6], [-3.9, 5.3, .9, 2.2], [3.9, 5.3, .9, 2.2], [3.9, -4.6, .9, 1.8], [-3.9, -4.6, .9, 1.8]]), M.acrylic, 0, 7.02, 0);
  for (const [x, z] of [[6.4, -10.9], [-6.4, -10.9], [6.4, 10.9], [-6.4, 10.9], [7.6, 1.2], [-7.6, -1.2]]) {
    add(lower, tube(.15, 5.1, 14), M.steel, x, 4.6, z);
    add(lower, new THREE.CylinderGeometry(.3, .3, .2, 6), M.steel, x, 2.24, z);
    add(upper, new THREE.CylinderGeometry(.34, .34, .14, 20), M.chrome, x, 7.36, z);
    add(upper, box(.42, .03, .07), M.black, x, 7.44, z, 0, x);
  }
  return { lower, upper };
}

// ---------- Wheels and motors ----------
function buildWheel() {
  const spin = new THREE.Group(); // turns about its own z axis, outside face towards +z
  const profile = [[2.42, -1.2], [3.02, -1.3], [3.22, -1.12], [3.26, -.6], [3.27, 0], [3.26, .6], [3.22, 1.12], [3.02, 1.3], [2.42, 1.2]].map(([r, y]) => new THREE.Vector2(r, y));
  add(spin, new THREE.LatheGeometry(profile, 56).rotateX(Math.PI / 2), M.rubber);
  const count = 26;
  const tread = new THREE.InstancedMesh(soft(.34, .16, 1.12, .04, 1), M.rubber, count * 2);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'ZYX';
  for (let i = 0; i < count * 2; i++) {
    const side = i % 2 ? 1 : -1;
    const angle = (Math.floor(i / 2) + (side > 0 ? .5 : 0)) / count * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * 3.27, Math.sin(angle) * 3.27, side * .62);
    dummy.rotation.set(0, side * .0, angle + Math.PI / 2);
    dummy.rotateY(side * .42);
    dummy.updateMatrix();
    tread.setMatrixAt(i, dummy.matrix);
  }
  tread.castShadow = true;
  spin.add(tread);

  const rim = [[2.18, -1.18], [2.46, -1.22], [2.46, 1.22], [2.32, 1.3], [2.18, 1.18], [2.18, -1.18]].map(([r, y]) => new THREE.Vector2(r, y));
  add(spin, new THREE.LatheGeometry(rim, 56).rotateX(Math.PI / 2), M.yellow);
  const face = new THREE.Shape();
  face.absarc(0, 0, 2.24, 0, Math.PI * 2);
  for (let i = 0; i < 5; i++) {
    // Five openings between the star's arms.
    const middle = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const at = (r, a) => [Math.cos(middle + a) * r, Math.sin(middle + a) * r];
    const hole = new THREE.Path();
    hole.moveTo(...at(.98, 0));
    hole.lineTo(...at(1.98, .44));
    hole.absarc(0, 0, 2.02, middle + .4, middle - .4, true);
    hole.lineTo(...at(.98, 0));
    face.holes.push(hole);
  }
  add(spin, new THREE.ExtrudeGeometry(face, { depth: .3, bevelEnabled: true, bevelSize: .05, bevelThickness: .06, bevelSegments: 3, curveSegments: 32 }), M.yellow, 0, 0, .42);
  add(spin, new THREE.CylinderGeometry(.5, .56, .36, 32), M.yellow, 0, 0, .92, Math.PI / 2);
  add(spin, tube(.62, 1.3, 28), M.yellow, 0, 0, -.3, Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 5 - Math.PI / 2;
    add(spin, tube(.07, .05, 12), M.gearbox, Math.cos(a) * 1.6, Math.sin(a) * 1.6, .8, Math.PI / 2);
  }
  return spin;
}

/** One TT gear motor. The axle is at the origin; `inward` is the direction the motor can points in along z. */
function buildMotor(side, inward) {
  const group = new THREE.Group();
  add(group, soft(1.9, 2.24, 3.7, .22, 3), M.gearbox, 0, 0, inward * .75);
  add(group, soft(1.5, 2.1, .5, .12), M.gearbox, 0, 0, inward * 2.75);
  add(group, box(.3, .42, .3), M.gearbox, 0, 0, -inward * 1.2);
  const can = add(group, tube(1, 1.7, 32), M.steel, 0, 0, inward * 3.75, Math.PI / 2);
  can.scale.x = .78;
  const cap = add(group, tube(.97, .5, 32), M.white, 0, 0, inward * 4.8, Math.PI / 2);
  cap.scale.x = .78;
  add(group, tube(.14, .3, 14), M.steel, 0, 0, inward * 5.15, Math.PI / 2);
  add(group, box(.72, .03, .1), M.gold, -side * .5, .55, inward * 4.9);
  add(group, box(.72, .03, .1), M.gold, -side * .5, -.55, inward * 4.9);
  add(group, tube(.27, 3.9, 18), M.white, side * .3, 0, 0, 0, 0, Math.PI / 2);
  add(group, soft(.28, 2.9, 1.1, .04), M.acrylic, -side * 1.12, -.1, inward * 1.6);
  for (const y of [.78, -.78]) {
    add(group, tube(.12, 3.4, 12), M.steel, -side * .9, y, inward * 1.6, 0, 0, Math.PI / 2);
    add(group, new THREE.CylinderGeometry(.24, .24, .18, 6), M.steel, -side * 1.36, y, inward * 1.6, 0, 0, Math.PI / 2);
  }
  return group;
}

// ---------- Boards ----------
const analogZ = (n) => 1.7 + n * PITCH; // A0 is nearest the USB end, A5 is at the rear edge

function buildUno() {
  const group = new THREE.Group();
  const map = texture(856, 1100, (g, w, h) => {
    g.fillStyle = '#0b5f80';
    g.fillRect(0, 0, w, h);
    tracks(g, w, h, '#1a7a9d', 90, 41);
    text(g, 'UNO', w * .6, h * .42, 74, '#f2f5f8', 'center', Math.PI / 2);
    text(g, 'ARDUINO', w * .7, h * .42, 40, '#f2f5f8', 'center', Math.PI / 2);
    text(g, 'DIGITAL (PWM~)', w * .87, h * .6, 24, '#f2f5f8', 'center', Math.PI / 2);
    text(g, 'POWER', w * .14, h * .52, 22, '#f2f5f8', 'center', Math.PI / 2);
    text(g, 'ANALOG IN', w * .14, h * .84, 22, '#f2f5f8', 'center', Math.PI / 2);
  });
  flatBoard(group, 5.34, .16, 6.86, M.pcbUno, map, 0, 0, 0);
  add(group, soft(1.2, 1.08, 1.62, .04), M.steel, 1.05, .62, -3.25);
  add(group, box(.82, .78, .04), M.black, 1.05, .62, -4.07);
  add(group, soft(.9, 1.05, 1.35, .05), M.black, -1.85, .6, -2.85);
  add(group, tube(.32, .05, 20), M.chip, -1.85, .62, -3.54, Math.PI / 2);
  chip(group, 3.5, .75, -1.05, .08, 1.45, 'ATMEGA328P', 14, Math.PI / 2);
  add(group, soft(.7, .1, .7, .02), M.chip, 1.15, .13, -1.4);
  add(group, soft(.36, .34, 1.05, .15), M.steel, .1, .26, -1.1);
  add(group, soft(.6, .25, .6, .03), M.steel, 2.1, .2, -2.75);
  add(group, tube(.17, .15, 16), std(0x6e2015, .5), 2.1, .4, -2.75);
  add(group, soft(.24, .85, 2.05, .02), M.black, -2.42, .5, .35);
  add(group, soft(.24, .85, 1.54, .02), M.black, -2.42, .5, analogZ(2.5));
  add(group, soft(.24, .85, 2.55, .02), M.black, 2.42, .5, -.6);
  add(group, soft(.24, .85, 2.05, .02), M.black, 2.42, .5, 1.95);
  const led = add(group, box(.16, .08, .1), glow(0x35d05a, 2.2), .75, .13, .3);
  led.castShadow = false;
  for (const [x, z] of [[2.3, -3], [-2.3, 3.2], [2.2, 3.2], [-1, -3.2]]) add(group, tube(.14, .6, 6), M.white, x, -.38, z);
  return group;
}

function buildShield() {
  const group = new THREE.Group();
  const map = texture(1068, 1380, (g, w, h) => {
    g.fillStyle = '#0c4298';
    g.fillRect(0, 0, w, h);
    tracks(g, w, h, '#1d59b6', 110, 77);
    const X = (x) => (x / 5.4 + .5) * w;
    const Y = (z) => (z / 6.95 + .5) * h;
    text(g, 'MH Electronics.', X(1.95), Y(.4), 44, '#f2f5f8', 'center', Math.PI / 2);
    text(g, 'motor control shield for arduino', X(-1.35), Y(-1), 21, '#f2f5f8', 'center', Math.PI / 2);
    text(g, 'M1', X(.95), Y(-2.2), 34);
    text(g, 'GND', X(-.25), Y(-2.2), 24);
    text(g, 'M2', X(-1.2), Y(-2.2), 34);
    text(g, 'M3', X(-1.2), Y(2.25), 34);
    text(g, 'GND', X(-.1), Y(2.25), 24);
    text(g, 'M4', X(1), Y(2.25), 34);
    text(g, 'SER1', X(2.3), Y(-2.35), 24);
    text(g, '+M  GND', X(-1.72), Y(-1.35), 24, '#f2f5f8', 'center', Math.PI / 2);
    text(g, 'PWR', X(-1.7), Y(-.05), 24);
    text(g, 'RESET', X(-2.05), Y(-2.35), 20);
    row(8, 0, 1).forEach((i) => text(g, String(7 - i), X(2.22), Y(1.2 + i * PITCH), 17));
    row(6, 0, 1).forEach((i) => text(g, `A${i}`, X(-1.62), Y(analogZ(i)), 19));
    g.strokeStyle = '#d7dde6';
    g.lineWidth = 3;
    for (const z of [-1.35, .05, 1.42]) g.strokeRect(X(-.95), Y(z - .52), X(2.2) - X(.2), Y(1.04) - Y(0));
  });
  flatBoard(group, 5.4, .16, 6.95, M.pcbShield, map, 0, 0, 0);
  chip(group, 2.05, .66, .1, .08, -1.35, 'L293D');
  chip(group, 2.05, .66, .1, .08, .05, '74HC595');
  chip(group, 2.05, .66, .1, .08, 1.42, 'L293D');
  screwTerminal(group, 5, -.12, .08, -3.05, Math.PI);
  screwTerminal(group, 5, 0, .08, 3.05);
  screwTerminal(group, 2, -2.3, .08, -1.32, -Math.PI / 2);
  electrolytic(group, -1.25, .08, -1.75);
  electrolytic(group, 1.55, .08, -1.85);
  electrolytic(group, -1.2, .08, .72);
  electrolytic(group, 1.6, .08, 2.2);
  electrolytic(group, 1.5, .08, -.62, .26, .6);
  for (const [x, z] of [[1.9, -1.35], [1.85, .7], [1.75, 1.5]]) {
    const cap = add(group, new THREE.SphereGeometry(.2, 20, 14), M.capYellow, x, .32, z);
    cap.scale.set(1, 1, .6);
  }
  add(group, soft(.2, .5, 2.5, .03), M.chip, 1.62, .33, .15);
  add(group, soft(.6, .3, .6, .03), M.steel, -2.05, .23, -2.82);
  add(group, tube(.16, .18, 16), M.black, -2.05, .46, -2.82);
  const power = add(group, new THREE.SphereGeometry(.15, 18, 14), glow(0x5dff5a, 2.8), -1.35, .34, -.8);
  power.castShadow = false;
  add(group, soft(.52, .55, .26, .03), M.black, -1.75, .38, -.35);
  const pins = [];
  for (let i = 0; i < 6; i++) for (const x of [-2.5, -2.24, -1.98]) pins.push([x, .45, analogZ(i)]);
  for (const i of row(6, 0, 1)) for (const z of [-3.2]) if (i < 3) pins.push([1.98 + i * PITCH, .45, z], [1.98 + i * PITCH, .45, z + .32]);
  instances(group, box(.064, .8, .064), M.gold, pins);
  add(group, box(.76, .22, 1.52), M.black, -2.24, .19, analogZ(2.5));
  add(group, box(.8, .22, .62), M.black, 2.22, .19, -3.04);
  const pads = [];
  for (const i of row(8, 0, 1)) pads.push([2.48, .09, 1.2 + i * PITCH]);
  for (const i of row(10, 0, 1)) pads.push([2.48, .09, -1.65 + i * PITCH]);
  instances(group, tube(.075, .04, 10), M.steel, pads);
  resistor(group, new THREE.Vector3(-.95, .24, .74), new THREE.Vector3(.95, .24, .74), .05);
  return { group, power };
}

function buildEsp() {
  const group = new THREE.Group(); // the printed face looks backwards (+z); pins point forwards
  const names = ['D0', 'D1', 'D2', 'D3', 'D4', '3V', 'G', 'D5', 'D6', 'D7', 'D8', 'RX', 'TX', 'G', '3V'];
  const lower = ['A0', 'G', 'VU', 'S3', 'S2', 'S1', 'SC', 'S0', 'SK', 'G', '3V', 'EN', 'RST', 'G', 'VIN'];
  const X = (i) => -1.55 + i * PITCH;
  const map = texture(1240, 660, (g, w, h) => {
    g.fillStyle = '#121417';
    g.fillRect(0, 0, w, h);
    tracks(g, w, h, '#1f2429', 90, 9);
    const px = (x) => (x / 5.8 + .5) * w;
    names.forEach((name, i) => text(g, name, px(X(i)), h * .155, 22, '#e8ecef', 'center', -Math.PI / 2));
    lower.forEach((name, i) => text(g, name, px(X(i)), h * .845, 20, '#e8ecef', 'center', -Math.PI / 2));
    text(g, 'Ver 0.1', px(-2.55), h * .22, 20, '#e8ecef', 'center', -Math.PI / 2);
    g.strokeStyle = '#c9a75a';
    g.lineWidth = 7;
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const y = h * (.34 + i * .07);
      g.moveTo(px(-2.65), y);
      g.lineTo(px(-2.2), y);
      g.lineTo(px(i % 2 ? -2.65 : -2.2), y + h * .07);
    }
    g.stroke();
  });
  const side = M.pcbBlack;
  add(group, box(5.8, 3.1, .13), [side, side, side, side, printed(map), side]);
  add(group, soft(1.5, 1.22, .3, .04), std(0xb9c1cf, .3, .9), -1.3, 0, .2);
  add(group, soft(.75, .5, .14, .02), M.chip, .95, -.35, .13);
  add(group, soft(.5, .66, .16, .02), M.chip, .25, .28, .14);
  add(group, box(.5, .2, .06), M.steel, .25, .68, .1);
  add(group, soft(.62, .8, .28, .06), M.steel, 2.68, 0, .2);
  add(group, box(.03, .55, .14), M.black, 3, 0, .2);
  for (const y of [.62, -.62]) {
    add(group, soft(.36, .32, .16, .03), M.steel, 2.25, y, .14);
    add(group, tube(.08, .1, 12), M.black, 2.25, y, .25, Math.PI / 2);
  }
  const led = add(group, box(.12, .07, .07), glow(0x4cff6a, 2.6), 1.75, .95, .12);
  led.castShadow = false;
  for (const x of [-2.7, 2.7]) for (const y of [1.34, -1.34]) add(group, new THREE.TorusGeometry(.15, .04, 8, 20), M.gold, x, y, .07);
  const pins = [];
  for (let i = 0; i < 15; i++) for (const y of [1.36, -1.36]) pins.push([X(i), y, -.55]);
  instances(group, box(.064, .064, 1.05), M.gold, pins);
  for (const y of [1.36, -1.36]) add(group, box(3.85, .24, .25), M.black, X(7), y, -.19);
  instances(group, new THREE.SphereGeometry(.085, 10, 8), M.steel, pins.map(([x, y]) => [x, y, .07]));
  return { group, X, led };
}

// ---------- Breadboard with the two-resistor divider ----------
const columnZ = (n) => -3.68 + (n - 1) * PITCH;
const rowX = (letter) => -1.4 + 'abcde'.indexOf(letter) * PITCH;

function resistor(parent, from, to, lift) {
  const mid = from.clone().lerp(to, .5).add(new THREE.Vector3(0, lift, 0));
  const along = to.clone().sub(from).setY(0).normalize();
  const half = .34;
  const body = new THREE.Group();
  body.position.copy(mid);
  body.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), along);
  parent.add(body);
  add(body, tube(.1, .5, 18), M.resistor, 0, 0, 0, 0, 0, Math.PI / 2);
  for (const x of [-.27, .27]) add(body, new THREE.SphereGeometry(.128, 16, 12), M.resistor, x, 0, 0);
  // Brown, black, red, gold: 1 kΩ, 5%.
  [[-.27, 0x6b3a16, .132], [-.12, 0x111111, .104], [0, 0xc4211d, .104], [.27, 0xc9992c, .132]].forEach(([x, color, r]) => add(body, tube(r, .06, 18), std(color, .5), x, 0, 0, 0, 0, Math.PI / 2));
  for (const [end, sign] of [[from, -1], [to, 1]]) {
    const start = mid.clone().addScaledVector(along, sign * half);
    const bend = new THREE.Vector3(end.x, mid.y, end.z);
    const curve = new THREE.CatmullRomCurve3([start, start.clone().lerp(bend, .75), bend.clone().add(new THREE.Vector3(0, -Math.min(.12, lift * .2), 0)), end.clone()], false, 'catmullrom', .3);
    add(parent, new THREE.TubeGeometry(curve, 16, .028, 6), M.steel);
  }
}

function buildBreadboard() {
  const group = new THREE.Group();
  const map = texture(1100, 1640, (g, w, h) => {
    g.fillStyle = '#f3f3ee';
    g.fillRect(0, 0, w, h);
    const X = (x) => (x / 5.5 + .5) * w;
    const Y = (z) => (z / 8.2 + .5) * h;
    const hole = (x, z) => {
      g.fillStyle = '#c9c9c2';
      g.fillRect(X(x) - 14, Y(z) - 14, 28, 28);
      g.fillStyle = '#26262a';
      g.fillRect(X(x) - 8, Y(z) - 8, 16, 16);
    };
    g.fillStyle = '#d9d9d2';
    g.fillRect(X(-.12), 0, X(.24) - X(0), h);
    for (let n = 1; n <= 30; n++) {
      for (let k = 0; k < 5; k++) { hole(-1.4 + k * PITCH, columnZ(n)); hole(.38 + k * PITCH, columnZ(n)); }
      if (n % 6) for (const x of [-2.36, -2.1, 2.1, 2.36]) hole(x, columnZ(n));
      if (n === 1 || n % 5 === 0) for (const x of [-1.72, 1.72]) text(g, String(n), X(x), Y(columnZ(n)), 24, '#55554f', 'center', Math.PI / 2);
    }
    for (const [x, color] of [[-2.56, '#d6453d'], [-1.9, '#2a77c9'], [1.9, '#d6453d'], [2.56, '#2a77c9']]) {
      g.fillStyle = color;
      g.fillRect(X(x) - 3, Y(-3.7), 6, Y(3.7) - Y(-3.7));
    }
  });
  const side = M.bread;
  add(group, box(5.5, .85, 8.2), [side, side, printed(map, .6), side, side, side], 0, 0, 0);
  add(group, box(5.9, .05, 8.7), M.card, 0, -.46, .1);
  for (const [x, turn, y] of [[.5, .015, .47], [.95, -.03, .5], [.72, .05, .54]]) add(group, soft(.42, .07, 8.36, .03), M.band, x, y, 0, 0, turn);
  const top = .43;
  const at = (letter, column) => new THREE.Vector3(rowX(letter), top, columnZ(column));
  resistor(group, at('a', 1), at('a', 5), .62);
  resistor(group, at('b', 5), at('b', 10), .7);
  resistor(group, at('c', 10), at('c', 15), .78);
  return { group, at };
}

// ---------- Power ----------
function buildBattery() {
  const group = new THREE.Group();
  add(group, box(7.7, .2, 4.1), M.black, 0, 0, 0);
  for (const x of [-3.72, 3.72]) add(group, soft(.28, 1.95, 4.1, .05), M.black, x, .95, 0);
  for (const z of [-1.98, 1.98]) {
    add(group, soft(7.7, .85, .16, .04), M.black, 0, .45, z);
    for (const x of [-2.75, 2.75]) add(group, soft(1.9, 1.5, .16, .05), M.black, x, .75, z);
  }
  const wrap = texture(512, 256, (g, w, h) => {
    g.fillStyle = '#07a75d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#0fbf6d';
    g.fillRect(0, h * .46, w, h * .05);
  });
  const skin = new THREE.MeshPhysicalMaterial({ map: wrap, roughness: .26, clearcoat: .7, clearcoatRoughness: .2 });
  for (const [z, flip] of [[-.98, 1], [.98, -1]]) {
    add(group, tube(.91, 6.35, 40), skin, 0, 1.06, z, 0, 0, Math.PI / 2);
    add(group, tube(.86, 6.5, 32), M.chrome, 0, 1.06, z, 0, 0, Math.PI / 2);
    add(group, tube(.3, .14, 20), M.chrome, flip * 3.3, 1.06, z, 0, 0, Math.PI / 2);
    const coil = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(-flip * (3.28 + i * .007), 1.06 + Math.cos(i * .63) * .32, z + Math.sin(i * .63) * .32)));
    add(group, new THREE.TubeGeometry(coil, 80, .035, 6), M.steel);
  }
  return group;
}
function buildSwitch() {
  const group = new THREE.Group();
  add(group, soft(1.5, 1.55, 2.3, .08), M.black, 0, 0, 0);
  const rocker = new THREE.Group();
  rocker.position.set(0, .8, 0);
  group.add(rocker);
  const map = texture(128, 220, (g, w, h) => {
    g.fillStyle = '#19191b';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = '#eceae4';
    g.lineWidth = 8;
    g.fillRect(w / 2 - 4, h * .16, 8, 42);
    g.beginPath();
    g.arc(w / 2, h * .78, 20, 0, 7);
    g.stroke();
  });
  add(rocker, soft(1.06, .4, 1.8, .08), M.black);
  const print = add(rocker, new THREE.PlaneGeometry(.95, 1.6), printed(map), 0, .205, 0, -Math.PI / 2);
  print.castShadow = false;
  return { group, rocker };
}

// ---------- Sensor head ----------
function buildServo() {
  const group = new THREE.Group();
  add(group, soft(1.22, 2.25, 2.3, .06), M.servo, 0, 0, 0);
  add(group, soft(1.22, .24, 3.2, .05), M.servo, 0, .5, 0);
  add(group, tube(.6, .42, 28), M.servo, 0, 1.3, -.55);
  add(group, tube(.28, .42, 20), M.servo, 0, 1.3, .15);
  add(group, tube(.22, .5, 20), M.white, 0, 1.6, -.55);
  const label = texture(200, 200, (g) => {
    g.fillStyle = '#10131c';
    g.fillRect(0, 0, 200, 200);
    text(g, '9g', 100, 74, 64, '#d9b45a');
    text(g, 'SERVO', 100, 138, 38, '#d9b45a');
  });
  for (const s of [1, -1]) add(group, new THREE.PlaneGeometry(1.7, 1.2), printed(label), s * .615, -.35, 0, 0, s * Math.PI / 2).castShadow = false;
  for (const z of [1.38, -1.38]) add(group, tube(.17, .1, 16), M.chrome, 0, .67, z);
  return group;
}

function buildUltrasonic() {
  const group = new THREE.Group();
  const back = texture(900, 400, (g, w, h) => {
    g.fillStyle = '#0c4298';
    g.fillRect(0, 0, w, h);
    tracks(g, w, h, '#1d59b6', 50, 23);
    text(g, 'HC-SR04', w * .84, h * .5, 32, '#f2f5f8', 'center', -Math.PI / 2);
    ['Vcc', 'Trig', 'Echo', 'Gnd'].forEach((name, i) => text(g, name, w / 2 + (i - 1.5) * 52, h * .77, 20));
  });
  const front = texture(900, 400, (g, w, h) => {
    g.fillStyle = '#0c4298';
    g.fillRect(0, 0, w, h);
    tracks(g, w, h, '#1d59b6', 40, 5);
    text(g, 'HC-SR04', w / 2, h * .16, 40);
    text(g, 'T', w * .06, h * .8, 34);
    text(g, 'R', w * .94, h * .8, 34);
  });
  const mesh = texture(256, 256, (g) => {
    g.fillStyle = '#2b2d31';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#a9adb3';
    g.lineWidth = 3;
    for (let i = -256; i < 512; i += 14) {
      g.beginPath();
      g.moveTo(i, 0); g.lineTo(i + 256, 256);
      g.moveTo(i + 256, 0); g.lineTo(i, 256);
      g.stroke();
    }
  });
  const side = M.pcbSensor;
  add(group, box(4.5, 2, .16), [side, side, side, side, printed(back), printed(front)]);
  for (const x of [-1.32, 1.32]) {
    const ring = new THREE.LatheGeometry([[.66, 0], [.8, 0], [.8, 1.2], [.66, 1.2]].map(([r, y]) => new THREE.Vector2(r, y)), 40);
    add(group, ring, M.chrome, x, 0, -.08, -Math.PI / 2);
    add(group, new THREE.CircleGeometry(.68, 36), new THREE.MeshStandardMaterial({ map: mesh, roughness: .4, metalness: .6 }), x, 0, -1.12, 0, Math.PI);
  }
  add(group, soft(.95, .36, .32, .14), M.steel, 0, .62, -.24);
  for (const x of [-1.25, 0, 1.25]) {
    add(group, soft(.82, .52, .13, .02), M.chip, x, .22, .15);
    instances(group, box(.045, .66, .04), M.steel, row(5, -.28, .14).map((dx) => [x + dx, .22, .11]));
  }
  instances(group, box(.064, .7, .064), M.gold, row(4, -1.5 * PITCH, PITCH).map((x) => [x, -1.05, .2]));
  add(group, box(1.05, .25, .24), M.black, 0, -.85, .2);
  // Black holder.
  for (const y of [1.12, -1.2]) add(group, soft(5, .22, .7, .06), M.black, 0, y, .02);
  for (const x of [-2.42, 2.42]) add(group, soft(.2, 2.4, .7, .06), M.black, x, 0, .02);
  add(group, soft(1.6, 1.4, .3, .06), M.black, 0, -1.9, .3);
  return group;
}

function buildIr() {
  const group = new THREE.Group(); // board stands on edge, eyes forward
  const map = texture(640, 280, (g, w, h) => {
    g.fillStyle = '#0c4298';
    g.fillRect(0, 0, w, h);
    tracks(g, w, h, '#1d59b6', 34, 63);
    text(g, 'HW-201', w * .46, h * .88, 26);
  });
  const side = M.pcbSensor;
  add(group, box(.14, 1.4, 3.1), [printed(map), printed(map), side, side, side, side]);
  add(group, soft(.5, .72, .72, .04), M.terminal, .3, .15, .15);
  add(group, tube(.17, .04, 18), M.white, .56, .15, .15, 0, 0, Math.PI / 2);
  add(group, soft(.14, .5, .5, .02), M.chip, .13, -.3, -.75);
  const eye = (y, material) => {
    add(group, tube(.24, .5, 22), material, .1, y, -1.95, Math.PI / 2);
    add(group, new THREE.SphereGeometry(.24, 22, 14), material, .1, y, -2.2);
  };
  eye(.36, M.lens);
  eye(-.36, M.darkLens);
  const power = add(group, box(.1, .13, .2), glow(0xff3a28, 2.6), .12, .42, .85);
  const seen = add(group, box(.1, .13, .2), glow(0xff3a28, 0), .12, -.42, .85);
  power.castShadow = seen.castShadow = false;
  instances(group, box(.064, .064, .7), M.gold, [-1, 0, 1].map((i) => [.12, i * PITCH, 1.75]));
  add(group, box(.24, .8, .25), M.black, .12, 0, 1.5);
  return { group, seen };
}

// ---------- The whole car ----------
export function createCar() {
  const root = new THREE.Group();
  const pieces = []; // { part, object, home, away }
  const byPart = new Map();
  const place = (part, object, home, away, parent = root) => {
    object.position.set(...home);
    parent.add(object);
    const piece = { part, object, home: new THREE.Vector3(...home), away: new THREE.Vector3(...away) };
    pieces.push(piece);
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part).push(piece);
    object.traverse((child) => { child.userData.part ??= part; });
    return object;
  };

  const { lower, upper } = buildChassis();
  place('chassis', lower, [0, 0, 0], [0, 0, 0]);
  const upperDeck = place('chassis', upper, [0, 0, 0], [0, 6.5, 0]);

  // M1 back left, M2 front left, M3 back right, M4 front right: confirmed on the real car.
  const corners = { M1: [-1, 1], M2: [-1, -1], M3: [1, 1], M4: [1, -1] };
  const wheels = {};
  const motors = {};
  for (const [name, [side, end]] of Object.entries(corners)) {
    const holder = new THREE.Group();
    holder.rotation.y = side * Math.PI / 2;
    wheels[name] = { spin: buildWheel(), side };
    holder.add(wheels[name].spin);
    place('wheels', holder, [side * 6.55, 3.3, end * 6], [side * 7, 0, end * 1.5]);
    motors[name] = place('motors', buildMotor(side, -end), [side * 3.85, 3.3, end * 6], [side * 3, 1.6, end * 1.5]);
  }

  const uno = place('uno', buildUno(), [UNO.x, UNO.y, UNO.z], [0, 9.5, 0]);
  const shield = buildShield();
  place('shield', shield.group, [UNO.x, SHIELD_Y, UNO.z], [0, 14.5, 0]);
  const battery = place('battery', buildBattery(), [.8, DECK_TOP + .12, 8.4], [2, 9, 5]);
  const power = buildSwitch();
  place('switch', power.group, [-4, DECK_TOP + .85, 7.7], [-5, 9, 4]);
  const esp = buildEsp();
  esp.group.rotation.x = -.1;
  place('esp', esp.group, [1, 10.75, 11.05], [1, 14, 7]);
  const bread = buildBreadboard();
  place('breadboard', bread.group, [-7.05, DECK_TOP + .52, .4], [-8, 8.5, 0]);
  const servo = place('servo', buildServo(), [0, DECK_TOP + .6, -6.4], [0, 8, -4]);

  // Everything on the servo's arm turns together.
  const head = new THREE.Group();
  head.position.set(0, 9.2, -6.95);
  root.add(head);
  const arm = new THREE.Group();
  add(arm, soft(1.5, .16, 2.4, .05), M.white, 0, .1, 0);
  add(arm, soft(1.7, .9, 1, .08), M.black, 0, .6, -.9);
  add(arm, box(7, .22, .9), M.clear, 0, .55, -1.55);
  for (const x of [-3.3, 3.3]) add(arm, box(.22, .9, 2.4), M.clear, x, .95, -2.2);
  for (const x of [-.6, .6]) add(arm, tube(.13, .1, 14), M.chrome, x, .24, .2);
  place('servo', arm, [0, 0, 0], [0, 10.5, -4.5], head);
  const ultrasonic = buildUltrasonic();
  ultrasonic.rotation.x = .1;
  place('ultrasonic', ultrasonic, [0, 3.3, -1.7], [0, 13.5, -7], head);
  const ir = { left: buildIr(), right: buildIr() };
  ir.left.group.rotation.y = .12;
  ir.right.group.rotation.y = -.12;
  place('ir', ir.left.group, [-3.62, 1.1, -3.1], [-4, 11, -8], head);
  place('ir', ir.right.group, [3.62, 1.1, -3.1], [4, 11, -8], head);

  // ---------- Wires ----------
  const UP = new THREE.Vector3(0, 1, 0);
  const pin = (object, x, y, z, dx = 0, dy = 1, dz = 0) => ({ object, at: new THREE.Vector3(x, y, z), out: new THREE.Vector3(dx, dy, dz).normalize() });
  const S = shield.group;
  const analog = (n) => pin(S, -2.5, 1, analogZ(n));
  const rail = (kind, n) => pin(S, kind === '5V' ? -2.24 : -1.98, 1, analogZ(n));
  const front = (i) => pin(S, -.12 + (2 - i) * .5, .4, -3.45, 0, .1, -1); // terminal screws, from the car's right
  const rear = (i) => pin(S, (2 - i) * .5, .4, 3.45, 0, .1, 1);
  const hole = (letter, column) => { const p = bread.at(letter, column); return pin(bread.group, p.x, p.y + .1, p.z); };
  const espPin = (i) => pin(esp.group, esp.X(i), 1.36, -1.1, 0, .25, -1);
  const motorPin = (name, y) => { const [side, end] = corners[name]; return pin(motors[name], -side * .9, y, -end * 4.95, -side, .5, -end * .4); };
  const srPin = (i) => pin(ultrasonic, (i - 1.5) * PITCH, -1.45, .2, 0, -.5, 1);
  const irPin = (s, i) => pin(ir[s].group, .12, i * PITCH, 2.1, 0, .15, 1);
  const pins = {
    espG: espPin(6), espD5: espPin(7), espD6: espPin(8),
    a2: analog(2), a5: analog(5),
    col1: hole('d', 1), col5: hole('d', 5), col15a: hole('e', 15), col15b: hole('b', 15),
    extM: pin(S, -2.68, .4, -1.57, -1, .15, 0), extG: pin(S, -2.68, .4, -1.07, -1, .15, 0),
    batP: pin(battery, -3.4, .35, 1.7, -.4, .2, 1), batN: pin(battery, -3.4, .35, -1.9, -.3, .3, -1),
    swIn: pin(power.group, -.2, -.5, 1.15, -.4, 0, 1), swOut: pin(power.group, -.75, -.4, -.6, -1, .1, -.6),
    m1a: front(0), m1b: front(1), m2a: front(3), m2b: front(4),
    m4a: rear(0), m4b: rear(1), m3a: rear(3), m3b: rear(4),
    M1p: motorPin('M1', .55), M1n: motorPin('M1', -.55), M2p: motorPin('M2', .55), M2n: motorPin('M2', -.55),
    M3p: motorPin('M3', .55), M3n: motorPin('M3', -.55), M4p: motorPin('M4', .55), M4n: motorPin('M4', -.55),
    serS: pin(S, 1.98, 1, -3.2), ser5: pin(S, 2.234, 1, -3.2), serG: pin(S, 2.488, 1, -3.2),
    servoS: pin(servo, -.2, -.7, 1.15, 0, .1, 1), servo5: pin(servo, 0, -.7, 1.15, 0, .1, 1), servoG: pin(servo, .2, -.7, 1.15, 0, .1, 1),
    srV: srPin(0), srT: srPin(1), srE: srPin(2), srG: srPin(3),
    irLo: irPin('left', -1), irLg: irPin('left', 0), irLv: irPin('left', 1),
    irRo: irPin('right', -1), irRg: irPin('right', 0), irRv: irPin('right', 1),
    a0: analog(0), a1: analog(1), a3: analog(3), a4: analog(4),
    v0: rail('5V', 0), v1: rail('5V', 1), v2: rail('5V', 2), g0: rail('GND', 0), g1: rail('GND', 1), g3: rail('GND', 3),
  };

  const wireGroup = new THREE.Group();
  root.add(wireGroup);
  const wires = wireList.map((spec, index) => {
    const material = std(spec.color, .42);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.wire = spec.id;
    wireGroup.add(mesh);
    const plugs = [spec.a, spec.b].map((name, i) => {
      if (spec.bare?.includes(i ? 'b' : 'a')) return null;
      const plug = new THREE.Mesh(soft(.24, 1.25, .24, .02, 1), M.black);
      plug.castShadow = true;
      plug.userData.wire = spec.id;
      wireGroup.add(plug);
      return plug;
    });
    return { ...spec, index, mesh, plugs, curve: null, material, ends: [pins[spec.a], pins[spec.b]] };
  });

  const world = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const rootQuaternion = new THREE.Quaternion();
  function endpoint({ object, at, out }) {
    const position = root.worldToLocal(object.localToWorld(world.copy(at))).clone();
    const direction = out.clone().applyQuaternion(object.getWorldQuaternion(quaternion)).applyQuaternion(rootQuaternion).normalize();
    return { position, direction };
  }
  /** Rebuilds the wires after a part has moved. */
  function routeWires(only = null) {
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(rootQuaternion).invert();
    for (const wire of wires) {
      if (only && !only(wire)) continue;
      const [a, b] = wire.ends.map(endpoint);
      const span = a.position.distanceTo(b.position);
      const lead = Math.min(1.9, .5 + span * .12);
      const points = [a.position];
      const startLead = a.position.clone().addScaledVector(a.direction, wire.plugs[0] ? 1.35 : .5);
      const endLead = b.position.clone().addScaledVector(b.direction, wire.plugs[1] ? 1.35 : .5);
      points.push(startLead);
      // Real jumper wires are longer than they need to be, so each one bows its own way.
      const lift = wire.lift ?? 1.5;
      const sway = ((wire.index * 37) % 11 - 5) * .16;
      const middle = startLead.clone().lerp(endLead, .5);
      middle.y = Math.max(startLead.y, endLead.y) * (lift < 0 ? 0 : 1) + (lift < 0 ? Math.min(startLead.y, endLead.y) + lift : lift);
      middle.x += sway + (wire.push?.[0] ?? 0);
      middle.z += sway * .7 + (wire.push?.[1] ?? 0);
      points.push(startLead.clone().addScaledVector(a.direction, lead * .6).lerp(middle, .18), middle, endLead.clone().addScaledVector(b.direction, lead * .6).lerp(middle, .18), endLead, b.position);
      wire.curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
      wire.mesh.geometry.dispose();
      wire.mesh.geometry = new THREE.TubeGeometry(wire.curve, 80, wire.thick ?? .075, 9);
      [a, b].forEach((end, i) => {
        const plug = wire.plugs[i];
        if (!plug) return;
        plug.position.copy(end.position).addScaledVector(end.direction, .35);
        plug.quaternion.setFromUnitVectors(UP, end.direction);
      });
    }
  }

  let apart = 0;
  function setApart(value) {
    apart = value;
    for (const { object, home, away } of pieces) object.position.copy(home).addScaledVector(away, value);
    routeWires();
  }
  setApart(0);

  // ---------- Focus: everything else turns to glass ----------
  const glass = new THREE.MeshBasicMaterial({ color: 0x3b342d, transparent: true, opacity: .055, depthWrite: false });
  const meshes = [];
  root.traverse((object) => {
    if (object.isMesh) meshes.push({ object, material: object.material, shadow: object.castShadow });
  });
  function focus(parts, wireIds) {
    for (const { object, material, shadow } of meshes) {
      const { part, wire } = object.userData;
      const clear = wire ? !wireIds || wireIds.has(wire) : !parts || parts.has(part);
      object.material = clear ? material : glass;
      object.castShadow = clear && shadow;
      object.renderOrder = clear ? 0 : 1;
      object.userData.dim = !clear;
    }
  }

  function turnHead(degrees) {
    head.rotation.y = -degrees * Math.PI / 180;
    routeWires((wire) => wire.group === 'sensors');
  }

  return {
    root, pieces, byPart, wires, wheels, head, ultrasonic, esp, upperDeck, uno,
    setApart, get apart() { return apart; },
    focus, turnHead, routeWires,
    rocker(on) { power.rocker.rotation.x = on ? -.13 : .13; },
    powerLight(on) { shield.power.material.emissiveIntensity = on ? 2.8 : 0; },
    irSees(side, on) { ir[side].seen.material.emissiveIntensity = on ? 3 : 0; },
    /** The box around a part, in world space. */
    boundsOf(part) {
      const bounds = new THREE.Box3();
      for (const { object } of byPart.get(part)) bounds.expandByObject(object);
      return bounds;
    },
  };
}
