import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '../style.css';
import './anatomy.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { renderIcons } from '../icons.js';
import { createDrive, powerToPwm } from './drive.js';
import { groups, partById, parts, wires as wireList } from './parts.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hex = (color) => `#${color.toString(16).padStart(6, '0')}`;
const escape = (value) => value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const side = $('side');

// ---------- The written guide works with or without 3D ----------
const steps = [
  { title: 'You push the throttle', text: 'The app works out how hard and which way, keeps it within your power limit, and sends it ten times a second.' },
  { title: 'Supabase passes it on', text: 'The message travels over the internet through a private channel. Only you and your car can join it.' },
  { title: 'The Wi-Fi board picks it up', text: 'The ESP8266 receives the command and checks how old it is. Anything older than 0.6 seconds counts as silence, and silence means stop.', parts: ['esp'], wires: [] },
  { title: 'A short line goes down the yellow wire', text: 'It looks like <code>&gt;60,0,0*06</code>. That is throttle, steering, and whether to stop, followed by a check code that shows up any damage on the way.', parts: ['esp', 'shield', 'uno'], wires: ['d6'], view: [-.7, .8, .9], near: 'd6' },
  { title: 'The Arduino shares out the power', text: 'It turns throttle and steering into two numbers, one for the left wheels and one for the right, and eases towards them a little at a time.', parts: ['uno'], wires: [] },
  { title: 'The shield switches the motors', text: 'Each motor gets a direction and a strength from 80 to 255. The battery’s power flows through the shield’s chips and into the motors.', parts: ['shield', 'battery', 'switch'], wires: wireList.filter((w) => w.group === 'power' || w.group === 'motors').map((w) => w.id), view: [-.7, .9, .8] },
  { title: 'The wheels turn, and the car reports back', text: 'The Arduino answers with the power it really used. The answer goes down the orange wire, through the resistors, to the Wi-Fi board, and back to your screen.', parts: ['wheels', 'motors', 'breadboard'], wires: ['a2', 'd5'], view: [-1, .75, -.2] },
];
$('path').innerHTML = steps.map((step, i) => `<li><button type="button" data-step="${i}"><strong>${step.title}</strong><span>${step.text}</span></button></li>`).join('');
$('wire-tables').innerHTML = Object.entries(groups).map(([id, group]) => `
  <div class="wire-table"><h3>${group.name}</h3><p>${group.note}</p><ul>${wireList.filter((w) => w.group === id).map(wireRow).join('')}</ul></div>`).join('');
function wireRow(wire) {
  return `<li><button type="button" class="wire-row" data-wire="${wire.id}"><i style="--wire:${hex(wire.color)}"></i><span>${wire.from} <b>to</b> ${wire.to}</span><small>${wire.carries}</small></button></li>`;
}
renderIcons();

// ---------- Scene ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('canvas'), antialias: true, alpha: true });
} catch (error) {
  console.error('3D is unavailable', error);
}
if (renderer) await document.fonts?.load('700 40px "DM Sans"').catch(() => {});
if (renderer) await start();
else {
  $('loading').hidden = true;
  $('graphics-error').hidden = false;
  $('lab').classList.add('no-graphics');
  side.hidden = false;
  side.innerHTML = `<div class="side-body">${parts.map((part) => `<h2>${part.name}</h2><p>${part.what}</p>`).join('')}</div>`;
}

async function start() {
  const { createCar } = await import('./model.js');
  const stage = $('stage');
  const lab = $('lab');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  // The light around the car, painted by hand: a plain studio with softboxes low enough for the acrylic to reflect.
  const W = 256;
  const H = 128;
  const light = new Uint16Array(W * H * 4);
  const smooth = THREE.MathUtils.smoothstep;
  for (let y = 0; y < H; y++) {
    const height = ((y + .5) / H - .5) * 180; // degrees above the horizon
    for (let x = 0; x < W; x++) {
      const turn = x / W * Math.PI * 2;
      const wall = height < 0 ? .4 + .25 * smooth(height, -60, 0) : .65 + .35 * smooth(height, 30, 90);
      const box = smooth(Math.cos(turn * 9 + 2.4), .3, .95) * smooth(height, 14, 24) * (1 - smooth(height, 25, 37));
      const ceiling = smooth(height, 66, 72) * 3;
      const value = wall + box * 2.9 + ceiling;
      light.set([value, value * .975, value * .93, 1].map(THREE.DataUtils.toHalfFloat), (y * W + x) * 4);
    }
  }
  const studio = new THREE.DataTexture(light, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  studio.mapping = THREE.EquirectangularReflectionMapping;
  studio.minFilter = studio.magFilter = THREE.LinearFilter;
  studio.needsUpdate = true;
  scene.environment = pmrem.fromEquirectangular(studio).texture;
  scene.environmentIntensity = .72;
  const sun = new THREE.DirectionalLight(0xfff1df, 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .03;
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 34, bottom: -26, near: 1, far: 110 });
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xcfe0ff, .7);
  fill.position.set(-26, 16, 6);
  const bounce = new THREE.DirectionalLight(0xfff6ea, .95);
  bounce.position.set(26, 11, 9);
  scene.add(fill, bounce);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: .34 }));
  floor.receiveShadow = true;
  scene.add(floor);
  // Small crosses every 10 cm, so you can see the car move.
  const marks = document.createElement('canvas');
  marks.width = marks.height = 128;
  const ink = marks.getContext('2d');
  ink.strokeStyle = '#4b4138';
  ink.lineWidth = 3;
  ink.beginPath();
  ink.moveTo(54, 64); ink.lineTo(74, 64); ink.moveTo(64, 54); ink.lineTo(64, 74);
  ink.stroke();
  const grid = new THREE.CanvasTexture(marks);
  grid.wrapS = grid.wrapT = THREE.RepeatWrapping;
  grid.repeat.set(24, 24);
  grid.anisotropy = 8;
  const markings = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: grid, transparent: true, opacity: .4, depthWrite: false }));
  markings.position.y = .01;
  markings.visible = false;
  scene.add(markings);

  const car = createCar();
  scene.add(car.root);
  const camera = new THREE.PerspectiveCamera(30, 1, .5, 700);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: !calm, dampingFactor: .08, minDistance: 7, maxDistance: 340, maxPolarAngle: Math.PI * .53, enablePan: false });

  // Moving dots on the wires.
  const DOTS = 260;
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(.17, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), DOTS);
  dots.frustumCulled = false;
  dots.count = 0;
  car.root.add(dots);

  // The box used in the sensor demo.
  const obstacle = new THREE.Mesh(new THREE.BoxGeometry(15, 12, 8), new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: .9 }));
  obstacle.castShadow = obstacle.receiveShadow = true;
  const tape = new THREE.Mesh(new THREE.BoxGeometry(2.2, 12.04, 8.04), new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: .5 }));
  obstacle.add(tape);
  obstacle.visible = false;
  scene.add(obstacle);
  const rings = [0, 1, 2].map(() => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .06, 8, 48), new THREE.MeshBasicMaterial({ color: 0xe2571e, transparent: true, toneMapped: false }));
    ring.visible = false;
    scene.add(ring);
    return ring;
  });

  // ---------- Camera ----------
  const HOME_VIEW = new THREE.Vector3(-1, .62, -1.05);
  let flight = null;
  let dirty = true;
  const redraw = () => { dirty = true; };
  controls.addEventListener('change', redraw);
  controls.addEventListener('start', () => { flight = null; });

  function fit(bounds, direction, roomy = 1.12) {
    const center = bounds.getCenter(new THREE.Vector3());
    const forward = direction.clone().normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), forward).normalize();
    const up = new THREE.Vector3().crossVectors(forward, right);
    // Leave out what the panel covers, and a little room for the buttons above and below.
    const { clientWidth: width, clientHeight: height } = stage;
    const half = Math.tan(camera.fov * Math.PI / 360);
    const tanV = half * Math.max(.2, (height - inset.bottom - (narrow.matches ? 130 : 110)) / height);
    const tanH = half * camera.aspect * (width - inset.right) / width;
    let distance = 0;
    for (let i = 0; i < 8; i++) {
      const corner = new THREE.Vector3(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z).sub(center);
      const depth = corner.dot(forward);
      distance = Math.max(distance, depth + Math.abs(corner.dot(right)) / tanH, depth + Math.abs(corner.dot(up)) / tanV);
    }
    return { target: center, position: center.clone().addScaledVector(forward, Math.max(controls.minDistance + 1, distance * roomy)) };
  }
  function fly({ target, position }, quick = false) {
    if (quick || calm) {
      camera.position.copy(position);
      controls.target.copy(target);
      flight = null;
      controls.update();
    } else {
      // Swing around the car instead of cutting through it.
      const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      const to = new THREE.Spherical().setFromVector3(position.clone().sub(target));
      const turn = to.theta - from.theta;
      to.theta = from.theta + Math.atan2(Math.sin(turn), Math.cos(turn));
      flight = { from, to, fromTarget: controls.target.clone(), target, t: 0 };
    }
    redraw();
  }
  const wholeCar = () => new THREE.Box3().setFromObject(car.root);
  const goHome = (quick) => fly(fit(wholeCar(), HOME_VIEW, car.apart ? .86 : .9), quick);

  // ---------- What is being looked at ----------
  let mode = 'parts';
  let selected = null;
  let flowing = () => 0; // wire -> speed, 0 = no dots
  const drive = createDrive();
  let pose = { x: 0, z: 0, heading: 0 };
  const sensors = { distance: 25, angle: 0 };

  const pins = parts.map((part) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pin';
    button.innerHTML = `<span>${part.name}</span>`;
    button.addEventListener('click', () => selectPart(part.id));
    $('pins').append(button);
    return { part: part.id, button };
  });

  function look({ parts: ids = null, wires: wireIds = null, view, bounds, quick }) {
    car.focus(ids && new Set(ids), wireIds && new Set(wireIds));
    floor.material.opacity = ids ? .13 : .34;
    const area = bounds ?? (() => {
      const all = new THREE.Box3();
      for (const id of ids ?? []) all.union(car.boundsOf(id));
      return ids?.length ? all : wholeCar();
    })();
    fly(fit(area, view ? new THREE.Vector3(...view) : HOME_VIEW, ids?.length ? 1.3 : 1.12), quick);
  }
  const wireBounds = (id) => new THREE.Box3().setFromObject(car.wires.find((w) => w.id === id).mesh);

  // The panel floats over the picture. The car is centred in whatever space is left.
  const narrow = matchMedia('(max-width: 900px)');
  const inset = { right: 0, bottom: 0 };
  function setInset() {
    const { clientWidth: width, clientHeight: height } = stage;
    const open = !side.hidden;
    inset.right = open && !narrow.matches ? side.offsetWidth + 20 : 0;
    inset.bottom = open && narrow.matches ? side.offsetHeight : 0;
    lab.style.setProperty('--side', `${inset.right}px`);
    lab.style.setProperty('--sheet', `${inset.bottom}px`);
    camera.aspect = width / height;
    if (inset.right || inset.bottom) camera.setViewOffset(width, height, inset.right / 2, (inset.bottom - (narrow.matches ? 60 : 0)) / 2, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    redraw();
  }
  function showSide(open) {
    if (side.hidden === !open) return;
    side.hidden = !open;
    setInset();
  }
  function panel(html) {
    side.innerHTML = `<button class="close" type="button" data-close aria-label="Close"><i data-icon="close"></i></button><div class="side-body">${html}</div>`;
    showSide(true);
    side.scrollTop = 0;
    renderIcons(side);
  }

  // ---------- Parts ----------
  /** The whole car, with nothing in front of it. */
  function showCar(quick) {
    selected = null;
    car.focus(null, null);
    floor.material.opacity = .34;
    flowing = () => 0;
    showSide(false);
    goHome(quick);
    history.replaceState(null, '', location.pathname);
  }
  function showList() {
    selected = null;
    car.focus(null, null);
    floor.material.opacity = .34;
    flowing = () => 0;
    const item = (part) => `<li><button type="button" data-part="${part.id}"><strong>${part.name}</strong><span>${part.job}</span></button></li>`;
    panel(`
      <h2>Pick a part</h2>
      <p>Tap anything on the car, or choose it here. Drag to turn the car, and use the slider to take it apart.</p>
      <h3 class="list-title on">Working today</h3><ul class="part-list">${parts.filter((p) => p.status === 'on').map(item).join('')}</ul>
      <h3 class="list-title idle">Fitted, not used yet</h3><ul class="part-list">${parts.filter((p) => p.status === 'idle').map(item).join('')}</ul>`);
  }
  function selectPart(id) {
    if (mode !== 'parts') setMode('parts', true);
    selected = id;
    const part = partById[id];
    const own = wireList.filter((wire) => wire.parts.includes(id));
    const index = parts.indexOf(part);
    const next = parts[(index + 1) % parts.length];
    // On a working part, leave out the sensor wires: they cover the board and carry nothing the program uses.
    const lively = part.status === 'on';
    const shown = own.filter((w) => !lively || !(w.group === 'sensors' || w.group === 'servo'));
    look({ parts: [id], wires: shown.map((w) => w.id), view: part.view });
    flowing = (wire) => (lively && shown.includes(wireList.find((w) => w.id === wire.id)) ? wire.flow * .8 : 0);
    panel(`
      <button class="back" type="button" data-back><i data-icon="left"></i> All parts</button>
      <p class="status ${part.status}">${part.status === 'on' ? 'Working in your car' : 'Fitted, not used by the car program yet'}</p>
      <h2>${part.name}</h2>
      <p class="lead">${part.what}</p>
      <h3>How it works</h3><p>${part.how}</p>
      ${part.demo ? '<button class="action" type="button" data-go="sensors">Try the sensors</button>' : ''}
      <h3>In your car</h3><ul class="facts">${part.yours.map((fact) => `<li>${fact}</li>`).join('')}</ul>
      <h3>Typical details</h3><dl>${part.specs.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      <p class="care"><strong>Take care.</strong> ${part.care}</p>
      ${own.length ? `<h3>Its wires</h3><ul class="wire-list">${own.map(wireRow).join('')}</ul>` : ''}
      <button class="action quiet" type="button" data-part="${next.id}">Next: ${next.name}</button>`);
    history.replaceState(null, '', `#${id}`);
  }

  // ---------- Wires ----------
  function showWires(group = 'link') {
    const list = wireList.filter((w) => w.group === group);
    const ids = [...new Set(list.flatMap((w) => w.parts))];
    const views = { link: [-1, .85, .75], motors: [-.8, 1, .9], power: [-1, .9, .55], sensors: [-1, .75, -.75], servo: [1, .7, -.8] };
    look({ parts: ids, wires: list.map((w) => w.id), view: views[group] });
    flowing = (wire) => (wire.group === group && group !== 'sensors' && group !== 'servo' ? wire.flow : 0);
    panel(`
      <h2>Follow the wires</h2>
      <div class="choices" role="group" aria-label="Wires to show">${Object.entries(groups).map(([id, g]) => `<button type="button" data-group="${id}" aria-pressed="${id === group}">${g.name}</button>`).join('')}</div>
      <p>${groups[group].note}</p>
      <ul class="wire-list">${list.map(wireRow).join('')}</ul>
      ${group === 'sensors' ? '<p class="note">Which signal wire goes to which of the four pins hasn’t been traced yet. The model shows one possible order.</p>' : ''}
      ${group === 'link' ? '<p class="note">The dots show which way messages travel. The real ones are far too quick to see.</p>' : ''}`);
  }
  function showWire(id) {
    const wire = wireList.find((w) => w.id === id);
    if (mode !== 'wires') setMode('wires', true);
    showWires(wire.group);
    const view = { link: [-1, .8, .6], motors: [wire.motor === 'M3' || wire.motor === 'M4' ? 1 : -1, .8, .8], power: [-1, .9, .5], sensors: [-1, .7, -.7], servo: [1, .7, -.8] }[wire.group];
    look({ parts: wire.parts, wires: [id], view, bounds: wireBounds(id).expandByScalar(1.5) });
    flowing = (w) => (w.id === id ? w.flow || .0001 : 0);
    side.querySelector(`[data-wire="${id}"]`)?.classList.add('is-active');
  }

  // ---------- Driving ----------
  let meters = null;
  function showDrive() {
    car.focus(null, null);
    floor.material.opacity = .34;
    panel(`
      <h2>Drive it</h2>
      <p>This moves the model, not your real car. <span class="keys">You can also use <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> and <kbd>Space</kbd>.</span></p>
      <div class="drive-pad">
        <button type="button" data-key="up">Go</button><button type="button" data-key="left">Left</button>
        <button type="button" class="stop" data-stop>Stop</button><button type="button" data-key="right">Right</button>
        <button type="button" data-key="down">Reverse</button>
      </div>
      <label class="slider">Power limit <output id="limit-out">${drive.limit}%</output><input id="limit" type="range" min="20" max="100" step="5" value="${drive.limit}" /></label>
      <ol class="chain">
        <li id="chain-phone"><strong>Phone</strong><span id="m-app"></span></li>
        <li id="chain-esp"><strong>Wi-Fi board</strong><code id="m-line"></code></li>
        <li id="chain-uno"><strong>Arduino</strong><span id="m-uno"></span></li>
        <li><strong>Motor shield</strong><div class="motors">${['M2', 'M4', 'M1', 'M3'].map((m) => `<div data-motor="${m}"><b>${m}</b><i></i><span></span></div>`).join('')}</div></li>
      </ol>
      <h3>Break something</h3>
      <p>Hold Go, then cut a connection and see how fast the car stops itself.</p>
      <div class="choices"><button type="button" data-cut="phone" aria-pressed="false">Cut the phone</button><button type="button" data-cut="wire" aria-pressed="false">Pull the yellow wire</button></div>
      <p class="result" id="m-result" role="status"></p>`);
    meters = { app: $('m-app'), line: $('m-line'), uno: $('m-uno'), result: $('m-result'), motors: [...side.querySelectorAll('[data-motor]')].map((el) => ({ name: el.dataset.motor, bar: el.querySelector('i'), label: el.querySelector('span') })) };
    for (const button of side.querySelectorAll('[data-key]')) {
      const key = button.dataset.key;
      const set = (on) => { drive.input[key] = on; button.classList.toggle('held', on); };
      button.addEventListener('pointerdown', (event) => { event.preventDefault(); button.setPointerCapture(event.pointerId); set(true); });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(name, () => set(false));
      button.addEventListener('contextmenu', (event) => event.preventDefault());
    }
    $('limit').addEventListener('input', (event) => { drive.limit = Number(event.target.value); $('limit-out').textContent = `${drive.limit}%`; });
    flowing = (wire) => {
      if (wire.id === 'd6') return drive.cut.wire ? 0 : 1;
      if (wire.id === 'a2' || wire.id === 'd5') return state?.linked ? 1 : 0;
      const power = wire.motor ? (/M[12]/.test(wire.motor) ? state?.left : state?.right) ?? 0 : 0;
      if (wire.motor) return power / 100 * wire.flow * 2;
      if (wire.group === 'power') return Math.max(Math.abs(state?.left ?? 0), Math.abs(state?.right ?? 0)) / 100 * 1.6;
      return 0;
    };
  }
  let state = null;
  const put = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  function cutConnection(which) {
    const on = !drive.cut[which];
    if (on) for (const other of ['phone', 'wire']) if (drive.cut[other]) drive.setCut(other, false);
    drive.setCut(which, on);
    for (const button of side.querySelectorAll('[data-cut]')) {
      const active = drive.cut[button.dataset.cut];
      button.setAttribute('aria-pressed', String(active));
      button.textContent = active ? 'Reconnect' : { phone: 'Cut the phone', wire: 'Pull the yellow wire' }[button.dataset.cut];
    }
    put(meters.result, '');
  }
  const wheelSpeed = { M1: 0, M2: 0, M3: 0, M4: 0 };
  function stepDrive(now, dt) {
    state = drive.update(now);
    const powers = { M1: state.left, M2: state.left, M3: state.right, M4: state.right };
    for (const name of Object.keys(powers)) {
      // About 200 turns a minute at full power. Motors take a moment to speed up, and brake harder than they coast.
      const goal = powers[name] / 100 * 21;
      const rate = goal ? 9 : state.holdingBrake ? 22 : 7;
      wheelSpeed[name] += (goal - wheelSpeed[name]) * Math.min(1, dt * rate);
      if (Math.abs(wheelSpeed[name]) < .02) wheelSpeed[name] = 0;
      car.wheels[name].spin.rotation.z -= car.wheels[name].side * wheelSpeed[name] * dt;
    }
    const left = (wheelSpeed.M1 + wheelSpeed.M2) / 2 * 3.3;
    const right = (wheelSpeed.M3 + wheelSpeed.M4) / 2 * 3.3;
    pose.heading += (right - left) / 13.1 * .55 * dt;
    const forward = (left + right) / 2 * dt;
    const dx = -Math.sin(pose.heading) * forward;
    const dz = -Math.cos(pose.heading) * forward;
    pose.x += dx;
    pose.z += dz;
    car.root.position.set(pose.x, 0, pose.z);
    car.root.rotation.y = pose.heading;
    for (const point of [camera.position, controls.target, ...(flight ? [flight.fromTarget, flight.target] : [])]) { point.x += dx; point.z += dz; }
    if (!meters) return;
    put(meters.app, drive.cut.phone ? 'No signal' : `Throttle ${state.app.t}, steering ${state.app.r}`);
    put(meters.line, state.line);
    put(meters.uno, state.linked ? `Left ${state.left}%, right ${state.right}%` : 'No word from the Wi-Fi board. Braking.');
    $('chain-phone').classList.toggle('broken', drive.cut.phone);
    $('chain-uno').classList.toggle('broken', !state.linked);
    for (const { name, bar, label } of meters.motors) {
      const pwm = powerToPwm(powers[name]);
      bar.style.setProperty('--power', String(Math.sign(powers[name]) * pwm / 255));
      put(label, powers[name] ? `${powers[name] > 0 ? 'forward' : 'back'} ${pwm}` : 'off');
    }
    if (drive.halted && !meters.result.textContent) {
      requestAnimationFrame(() => meters?.result.scrollIntoView({ block: 'nearest' }));
      put(meters.result, `${drive.halted.by === 'phone' ? 'The Wi-Fi board' : 'The Arduino'} stopped the car after ${(drive.halted.ms / 1000).toFixed(1)} seconds.`);
    }
  }

  // ---------- Sensors ----------
  const FACE_Z = -9.95; // front of the distance sensor when it looks straight ahead
  const readings = {};
  function showSensors() {
    car.focus(null, null);
    floor.material.opacity = .34;
    flowing = () => 0;
    panel(`
      <p class="status idle">A demo: your car doesn’t react to these yet</p>
      <h2>What the sensors see</h2>
      <p>Move the box, and turn the head to look around.</p>
      <label class="slider">Box distance <output id="d-out"></output><input id="s-distance" type="range" min="4" max="60" value="${sensors.distance}" /></label>
      <label class="slider">Look left or right <output id="a-out"></output><input id="s-angle" type="range" min="-80" max="80" value="${sensors.angle}" /></label>
      <div class="readout"><span>Distance sensor</span><strong id="r-distance"></strong><small id="r-echo"></small></div>
      <div class="readout-pair">
        <div class="readout"><span>Left corner</span><strong id="r-left"></strong></div>
        <div class="readout"><span>Right corner</span><strong id="r-right"></strong></div>
      </div>
      <h3>Why have both?</h3>
      <p>The distance sensor gives a number, so a program could slow down early. The obstacle sensors only say yes or no, but they cover the front corners.</p>
      <div class="choices"><button type="button" data-part="ultrasonic">Distance sensor</button><button type="button" data-part="ir">Obstacle sensors</button><button type="button" data-part="servo">Servo</button></div>`);
    $('s-distance').addEventListener('input', (event) => { sensors.distance = Number(event.target.value); sense(); });
    $('s-distance').addEventListener('change', seeBox);
    $('s-angle').addEventListener('input', (event) => { sensors.angle = Number(event.target.value); sense(); });
    sense();
  }
  const seeBox = () => fly(fit(new THREE.Box3(new THREE.Vector3(-8, 0, FACE_Z - sensors.distance - 8), new THREE.Vector3(8, 13, 13)), new THREE.Vector3(-1, .6, -.3), 1.04));
  function sense() {
    const { distance, angle } = sensors;
    obstacle.position.set(0, 6, FACE_Z - distance - 4);
    car.turnHead(angle);
    car.root.updateMatrixWorld(true);
    // The box fills part of the view. The sensor hears it if any of it is within about 15 degrees.
    const edge = Math.atan2(7.5, distance) * 180 / Math.PI;
    readings.echo = Math.abs(angle) < edge + 15;
    readings.time = distance * 2 / .0343;
    put($('d-out'), `${distance} cm`);
    put($('a-out'), angle ? `${Math.abs(angle)}° ${angle < 0 ? 'left' : 'right'}` : 'ahead');
    put($('r-distance'), readings.echo ? `${distance} cm` : 'Nothing');
    put($('r-echo'), readings.echo ? `The echo took ${(readings.time / 1000).toFixed(2)} thousandths of a second` : 'No echo came back');
    for (const [name, sign] of [['left', -1], ['right', 1]]) {
      const turn = -(angle * Math.PI / 180) - sign * .12;
      const eye = new THREE.Vector3(sign * 3.62, 0, -5.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), -angle * Math.PI / 180);
      const reach = (FACE_Z - distance - (eye.z - 6.95)) / -Math.cos(turn);
      const hitX = eye.x - Math.sin(turn) * reach;
      const sees = reach > 0 && reach < 12 && Math.abs(hitX) < 7.5;
      car.irSees(name, sees);
      put($(`r-${name}`), sees ? 'Something’s there' : 'Clear');
      $(`r-${name}`).parentElement.classList.toggle('alert', sees);
    }
    redraw();
  }
  function stepSensors(now) {
    const from = new THREE.Vector3(0, 0, -1.3).applyMatrix4(car.ultrasonic.matrixWorld);
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), -sensors.angle * Math.PI / 180);
    const reach = readings.echo ? sensors.distance : 34;
    const cycle = calm ? .3 : (now / 1700) % 1;
    rings.forEach((ring, i) => {
      const t = cycle - i * .05;
      const back = readings.echo && t > .5;
      const along = readings.echo ? (back ? 1 - (t - .5) * 2 : t * 2) : t;
      ring.visible = t > 0 && t < 1;
      ring.position.copy(from).addScaledVector(forward, along * reach);
      ring.lookAt(ring.position.x + forward.x, ring.position.y, ring.position.z + forward.z);
      ring.scale.setScalar(.75 + along * Math.min(3.4, reach * .13));
      ring.material.color.set(back ? 0x1c6fd0 : 0xe2571e);
      ring.material.opacity = readings.echo ? .9 : .9 * (1 - t);
    });
  }

  // ---------- Modes ----------
  function setMode(next, silent = false) {
    if (mode === 'drive' && next !== 'drive') {
      drive.release();
      for (const which of ['phone', 'wire']) drive.setCut(which, false);
      pose = { x: 0, z: 0, heading: 0 };
      car.root.position.set(0, 0, 0);
      car.root.rotation.y = 0;
      meters = null;
      for (const name of Object.keys(wheelSpeed)) wheelSpeed[name] = 0;
    }
    if (mode === 'sensors' && next !== 'sensors') {
      car.turnHead(0);
      car.irSees('left', false);
      car.irSees('right', false);
      for (const ring of rings) ring.visible = false;
    }
    mode = next;
    stage.dataset.mode = next;
    obstacle.visible = next === 'sensors';
    markings.visible = next === 'drive';
    $('open-side').textContent = next === 'drive' ? 'Controls' : 'Parts list';
    $('apart-control').hidden = next === 'drive' || next === 'sensors';
    if ((next === 'drive' || next === 'sensors') && car.apart) { car.setApart(0); $('apart').value = 0; }
    for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute?.('aria-pressed', String(button.dataset.mode === next));
    history.replaceState(null, '', location.pathname);
    redraw();
    if (silent) return;
    if (next === 'parts') showCar();
    if (next === 'drive') { showDrive(); fly(fit(wholeCar().expandByScalar(1), new THREE.Vector3(.75, .75, 1))); }
    if (next === 'wires') showWires();
    if (next === 'sensors') { showSensors(); seeBox(); }
  }
  function showStep(index) {
    const step = steps[index];
    if (mode !== 'wires') setMode('wires', true);
    look({ parts: step.parts ?? null, wires: step.wires ?? null, view: step.view ?? (step.parts?.length === 1 ? partById[step.parts[0]].view : undefined), bounds: step.near ? wireBounds(step.near).expandByScalar(2) : undefined });
    flowing = (wire) => (step.wires?.includes(wire.id) ? wire.flow : 0);
    panel(`
      <p class="count">Step ${index + 1} of ${steps.length}</p>
      <h2>${step.title}</h2><p class="lead">${step.text}</p>
      <div class="step-buttons">${index ? `<button class="action quiet" type="button" data-step="${index - 1}">Back</button>` : ''}
      ${index < steps.length - 1 ? `<button class="action" type="button" data-step="${index + 1}">Next</button>` : '<button class="action" type="button" data-go="drive">Try driving it</button>'}</div>`);
  }

  if (document.fullscreenEnabled) {
    $('fullscreen').hidden = false;
    $('fullscreen').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : lab.requestFullscreen()).catch(() => {}));
    document.addEventListener('fullscreenchange', () => $('fullscreen').setAttribute('aria-label', document.fullscreenElement ? 'Leave full screen' : 'Full screen'));
  }
  const toStage = () => lab.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  document.addEventListener('click', (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    const { part, wire, group, step, go, cut, back, stop } = target.dataset;
    const outside = Boolean(target.closest('.manual'));
    if (target.closest('.modes')) setMode(target.dataset.mode);
    else if (part) selectPart(part);
    else if (wire) showWire(wire);
    else if (group) showWires(group);
    else if (step !== undefined) showStep(Number(step));
    else if (go) setMode(go);
    else if (target.dataset.open !== undefined && mode === 'drive') showSide(true);
    else if (back !== undefined || target.dataset.open !== undefined) { showList(); goHome(); history.replaceState(null, '', location.pathname); }
    else if (target.dataset.close !== undefined) { if (mode === 'drive') showSide(false); else if (mode === 'parts') showCar(); else setMode('parts'); }
    else if (cut) cutConnection(cut);
    else if (stop !== undefined) drive.stop();
    else if (target.dataset.try) {
      setMode('drive');
      const which = target.dataset.try;
      drive.input.up = true;
      setTimeout(() => {
        if (mode !== 'drive') return;
        if (which === 'stop') drive.stop(); else cutConnection(which);
        setTimeout(() => { if (mode === 'drive') drive.release(); }, 1600);
      }, 1800);
    }
    if (outside) toStage();
    redraw();
  });
  side.addEventListener('pointerdown', (event) => { if (event.target.closest('[data-stop]')) drive.stop(); });

  $('home').addEventListener('click', () => {
    if (mode === 'parts') showCar(); else setMode(mode);
  });
  $('apart').addEventListener('input', (event) => {
    car.setApart(event.target.value / 100);
    stage.classList.toggle('is-apart', car.apart > .45);
    const direction = camera.position.clone().sub(controls.target);
    const area = selected && mode === 'parts' ? car.boundsOf(selected) : wholeCar();
    fly(fit(area, direction, selected ? 1.3 : .92 - car.apart * .06), true);
  });

  const driveKeys = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mode === 'parts' && !side.hidden) { showCar(); return; }
    if (mode !== 'drive' || event.ctrlKey || event.altKey || event.metaKey || event.target.matches?.('input')) return;
    if (event.code === 'Space' && !event.target.matches?.('button, a')) { event.preventDefault(); drive.stop(); }
    else if (driveKeys[event.code]) { event.preventDefault(); if (!event.repeat) drive.input[driveKeys[event.code]] = true; }
  });
  addEventListener('keyup', (event) => { if (driveKeys[event.code]) drive.input[driveKeys[event.code]] = false; });
  addEventListener('blur', () => drive.release());

  // ---------- Picking parts on the car ----------
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function pick(event) {
    const area = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - area.left) / area.width * 2 - 1, 1 - (event.clientY - area.top) / area.height * 2);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(car.root, true).find(({ object }) => !object.userData.dim && (object.userData.part || object.userData.wire));
    return hit?.object.userData ?? null;
  }
  let pressed = null;
  renderer.domElement.addEventListener('pointerdown', (event) => { pressed = [event.clientX, event.clientY]; });
  renderer.domElement.addEventListener('pointerup', (event) => {
    if (!pressed || Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > 6 || mode === 'drive') return;
    const found = pick(event);
    if (found?.wire && mode === 'wires') showWire(found.wire);
    else if (found?.part) selectPart(found.part);
    else if (found?.wire) showWire(found.wire);
    else if (!found && selected) showCar();
  });
  let hovered = null;
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || event.buttons || mode === 'drive') return;
    const found = pick(event);
    renderer.domElement.style.cursor = found ? 'pointer' : 'grab';
    const name = found?.part ?? null;
    if (name === hovered) return;
    hovered = name;
    for (const { part, button } of pins) button.classList.toggle('is-hovered', part === hovered);
    redraw();
  });

  // ---------- Every frame ----------
  function resize() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    setInset();
    if (mode === 'parts' && !selected && !flight) goHome(true);
  }
  const dummy = new THREE.Matrix4();
  const spot = new THREE.Vector3();
  function moveDots(now) {
    let used = 0;
    for (const wire of car.wires) {
      const speed = flowing(wire);
      if (!speed || !wire.curve) continue;
      const count = Math.min(12, Math.max(2, Math.round(wire.curve.getLength() / 3.2)));
      const offset = calm ? 0 : now / 1000 * speed * 4.5 / wire.curve.getLength();
      for (let i = 0; i < count && used < DOTS; i++) {
        wire.curve.getPointAt((((i / count + offset) % 1) + 1) % 1, spot);
        dots.setMatrixAt(used++, dummy.makeTranslation(spot.x, spot.y, spot.z));
      }
    }
    const changed = used || dots.count;
    dots.count = used;
    dots.instanceMatrix.needsUpdate = true;
    return Boolean(changed);
  }
  const anchor = new THREE.Vector3();
  function placePins() {
    const show = mode === 'parts' && !selected;
    $('pins').hidden = !show;
    if (!show) return;
    const { clientWidth: width, clientHeight: height } = stage;
    const spots = [];
    for (const { part, button } of pins) {
      pinPoint(part, anchor);
      anchor.project(camera);
      spots.push({ button, x: (anchor.x + 1) / 2 * width, y: (1 - anchor.y) / 2 * height });
    }
    // Move names, not markers, so they don't cover each other.
    spots.sort((a, b) => a.y - b.y);
    spots.forEach((s, i) => {
      s.name = s.y;
      s.left = s.x < width * .46;
      if (car.apart > .45) for (const other of spots.slice(0, i)) if (other.left === s.left && Math.abs(other.x - s.x) < 190 && s.name - other.name < 27) s.name = other.name + 27;
    });
    for (const { button, x, y, name, left } of spots) {
      button.classList.toggle('name-left', left);
      button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      button.style.setProperty('--shift', `${(name - y).toFixed(1)}px`);
    }
  }
  // Parts that hide under others, or come in several pieces, get their marker where it is easiest to see.
  const markers = { uno: [0, [1.05, 1.15, -3.3]], chassis: [0, [-4.2, 2.2, -11.7]], wheels: [1, [0, 0, 1.3]], motors: [0, [0, .9, -3.7]], ir: [0, [0, .7, .6]], servo: [0, [0, .6, 1.4]] };
  function pinPoint(part, out) {
    const marker = markers[part];
    if (marker) return car.byPart.get(part)[marker[0]].object.localToWorld(out.set(...marker[1]));
    const bounds = pinBounds(part);
    bounds.getCenter(out);
    out.y = bounds.max.y;
    return out;
  }
  let boundsAt = -1;
  let boundsCache = {};
  function pinBounds(part) {
    if (boundsAt !== car.apart) { boundsAt = car.apart; boundsCache = {}; }
    return (boundsCache[part] ??= car.boundsOf(part));
  }

  let visible = true;
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (!visible) drive.release(); redraw(); }).observe(stage);
  new ResizeObserver(resize).observe(stage);
  resize();
  car.rocker(true);
  const sunOffset = new THREE.Vector3(-20, 44, -17);
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(.25, (now - last) / 1000);
    const dt = Math.min(.05, elapsed);
    last = now;
    if (!visible || document.hidden) return;
    if (flight) {
      flight.t = Math.min(1, flight.t + elapsed / 1.1);
      const k = flight.t < .5 ? 4 * flight.t ** 3 : 1 - (2 - 2 * flight.t) ** 3 / 2;
      const { from, to } = flight;
      const mix = THREE.MathUtils.lerp;
      controls.target.lerpVectors(flight.fromTarget, flight.target, k);
      camera.position.setFromSphericalCoords(mix(from.radius, to.radius, k), mix(from.phi, to.phi, k), mix(from.theta, to.theta, k)).add(controls.target);
      if (flight.t === 1) flight = null;
      dirty = true;
    }
    if (mode === 'drive') { stepDrive(now, dt); dirty = true; }
    if (mode === 'sensors') { stepSensors(now); dirty = true; }
    if (moveDots(now) && !calm) dirty = true;
    controls.update();
    if (!dirty) return;
    dirty = false;
    sun.position.copy(car.root.position).add(sunOffset);
    sun.target.position.copy(car.root.position);
    markings.position.set(Math.round(car.root.position.x / 10) * 10, .01, Math.round(car.root.position.z / 10) * 10);
    camera.updateMatrixWorld();
    placePins();
    renderer.render(scene, camera);
  }

  stage.dataset.mode = mode;
  const wanted = location.hash.slice(1);
  if (partById[wanted]) { goHome(true); selectPart(wanted); } else showCar(true);
  $('loading').hidden = true;
  requestAnimationFrame(frame);
}
