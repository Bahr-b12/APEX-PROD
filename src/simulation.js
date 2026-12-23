import * as THREE from 'three';
import { buildCar } from './car.js';
import { buildTrack, HALF_ROAD, surfaceAt, track } from './track.js';
import { laneSteering } from './lane-assist.js';
import { nextTheme, themeById } from './themes.js';

export const MAX_SPEED = 200;
const OFF_TRACK_SPEED = 53;
export const CAMERAS = ['Chase', 'Hood', 'Wide'];
const start = track[0];
const startYaw = Math.atan2(-start.rz, start.rx);
const clamp = THREE.MathUtils.clamp;

function buildSky(scene) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sun: { value: new THREE.Vector3(-.37, .22, -1).normalize() },
      horizon: { value: new THREE.Color() },
      middle: { value: new THREE.Color() },
      zenith: { value: new THREE.Color() },
      glow: { value: new THREE.Color() },
      cloudTint: { value: new THREE.Color() },
      disc: { value: new THREE.Color() },
      stars: { value: 0 },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 sun, horizon, middle, zenith, glow, cloudTint, disc;
      uniform float stars;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 a = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(a), hash(a + vec2(1, 0)), f.x), mix(hash(a + vec2(0, 1)), hash(a + 1.0), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(direction);
        float h = max(0.0, d.y);
        float angle = acos(clamp(dot(d, sun), -1.0, 1.0));
        vec3 color = mix(horizon, middle, smoothstep(0.0, 0.34, h));
        color = mix(color, zenith, smoothstep(0.25, 0.84, h));
        color += glow * exp(-angle * 5.7);
        vec2 cloud = vec2(atan(d.x, -d.z) * 3.9 + 12.0, h * 32.0 + 2.0);
        float n = noise(cloud) * 0.65 + noise(cloud * 2.1) * 0.24 + noise(cloud * 4.2) * 0.11;
        float band = smoothstep(.045, .11, h) * (1.0 - smoothstep(.49, .72, h));
        float mist = smoothstep(.54, .81, n) * band;
        color = mix(color, cloudTint, mist * 0.49);
        color += glow * 0.45 * smoothstep(.63, .88, n) * band;
        vec2 cell = floor(vec2(atan(d.x, -d.z), asin(d.y)) * 260.0);
        color += vec3(.85, .9, 1.0) * stars * step(.9965, hash(cell)) * smoothstep(.06, .3, h) * (0.55 + 0.45 * hash(cell + 7.0));
        color = mix(color, disc, 1.0 - smoothstep(.035, .037, angle));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  }));
  sky.renderOrder = -5;
  scene.add(sky);
  return sky;
}

export function createSimulator(container, onTelemetry, onDrive) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#c78b79', .006);
  const camera = new THREE.PerspectiveCamera(53, 1, .08, 940);
  const sky = buildSky(scene);
  const hemisphere = new THREE.HemisphereLight();
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const shadow = sun.shadow.camera;
  Object.assign(shadow, { left: -19, right: 19, top: 19, bottom: -19, near: .5, far: 90 });
  shadow.updateProjectionMatrix();
  sun.shadow.normalBias = .035;
  sun.shadow.bias = -.00025;
  const sunOffset = new THREE.Vector3(-21, 18, -47);
  scene.add(sun, sun.target);
  const setTrackTheme = buildTrack(scene);
  const { car, wheels, redLight, whiteLight } = buildCar(scene);
  // Headlight beam, used by the darker themes.
  const headlight = new THREE.SpotLight('#ffe2b8', 0, 70, .5, .55, 1.2);
  headlight.position.set(0, .7, -2.1);
  headlight.target.position.set(0, -.6, -16);
  car.add(headlight, headlight.target);
  let theme;

  function setTheme(id) {
    theme = themeById(id);
    const uniforms = sky.material.uniforms;
    for (const key of ['horizon', 'middle', 'zenith', 'glow', 'disc']) uniforms[key].value.set(theme.sky[key]);
    uniforms.cloudTint.value.set(theme.sky.cloud);
    uniforms.stars.value = theme.sky.stars;
    scene.fog.color.set(theme.fog[0]);
    scene.fog.density = theme.fog[1];
    hemisphere.color.set(theme.hemisphere[0]);
    hemisphere.groundColor.set(theme.hemisphere[1]);
    hemisphere.intensity = theme.hemisphere[2];
    sun.color.set(theme.sun[0]);
    sun.intensity = theme.sun[1];
    renderer.toneMappingExposure = theme.exposure;
    headlight.intensity = theme.headlights * 260;
    whiteLight.emissiveIntensity = .6 + theme.headlights * 2.4;
    setTrackTheme(theme);
    return theme;
  }

  const position = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const look = new THREE.Vector3();
  const desiredCamera = new THREE.Vector3();
  const keys = new Set();
  let speed = 0;
  let yaw = startYaw;
  let steering = 0;
  let voiceSteering = 0;
  let steerTime = 0;
  let voiceSpeed = null;
  let brakeTime = 0;
  let cameraIndex = 0;
  let snapCamera = true;
  let previousTime = 0;
  let lastTelemetry = 0;
  let paused = false;
  let laneAssistEnabled = false;
  let laneSide = null;
  let live = null; // { speed, steer, yawRate } from the real car; replaces the simulated physics while set.

  function reset() {
    position.set(start.x + start.rx * .85, start.y + .055, start.z + start.rz * .85);
    speed = 0;
    yaw = startYaw;
    steering = voiceSteering = steerTime = brakeTime = 0;
    voiceSpeed = null;
    laneSide = null;
    keys.clear();
    snapCamera = true;
  }

  function setCamera(name) {
    cameraIndex = name ? CAMERAS.indexOf(name) : (cameraIndex + 1) % CAMERAS.length;
    if (cameraIndex < 0) cameraIndex = 0;
    snapCamera = true;
    return CAMERAS[cameraIndex];
  }

  function updateCamera(dt) {
    const narrow = camera.aspect < 1.15;
    const mode = CAMERAS[cameraIndex];
    camera.fov = narrow ? 65 : 53;
    if (mode === 'Hood') {
      desiredCamera.copy(position).addScaledVector(forward, 1.01);
      desiredCamera.y += 1.15;
      aim.copy(position).addScaledVector(forward, 25);
      aim.y += 1.8;
    } else if (mode === 'Wide') {
      desiredCamera.copy(position).addScaledVector(forward, -12.2).addScaledVector(right, 5.5);
      desiredCamera.y += 6.5;
      aim.copy(position).addScaledVector(forward, 10);
      aim.y += .9;
    } else {
      desiredCamera.copy(position).addScaledVector(forward, narrow ? -8.1 : -7.15).addScaledVector(right, narrow ? .65 : 1.53);
      desiredCamera.y += 2.92;
      aim.copy(position).addScaledVector(forward, 12);
      aim.y += 1.82;
    }
    desiredCamera.y = Math.max(desiredCamera.y, surfaceAt(desiredCamera.x, desiredCamera.z).height + 1.1);
    const response = snapCamera || mode === 'Hood' ? 1 : 1 - Math.exp(-dt * 7.5);
    camera.position.lerp(desiredCamera, response);
    look.lerp(aim, response);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    sky.position.copy(camera.position);
    snapCamera = false;
  }

  function frame(time) {
    const dt = previousTime && !paused ? Math.min((time - previousTime) / 1000, .04) : 0;
    previousTime = time;
    const onGas = keys.has('KeyW');
    const onReverse = keys.has('KeyS');
    const onBrake = keys.has('Space');
    const left = keys.has('KeyA');
    const rightKey = keys.has('KeyD');
    if (!paused) {
      if (onGas || onReverse || onBrake) voiceSpeed = null;
      if (left || rightKey) steerTime = 0;
      const road = surfaceAt(position.x, position.z);
      const wasOffTrack = road.distance > HALF_ROAD;
      const forwardLimit = (wasOffTrack ? OFF_TRACK_SPEED : MAX_SPEED) / 3.6;
      const target = live ? live.speed : onGas ? forwardLimit : onReverse ? -11 : clamp(voiceSpeed ?? 0, -11, forwardLimit);
      const braking = onBrake || brakeTime > 0;
      const desired = braking ? 0 : target;
      const acceleration = live ? 40 : braking ? 20 : desired * speed < 0 ? 11 : desired === 0 ? 2.3 : desired > speed ? 5.2 : 7.6;
      speed += clamp(desired - speed, -acceleration * dt, acceleration * dt);
      brakeTime = Math.max(0, brakeTime - dt);
      const manualSteering = left || rightKey || steerTime > 0;
      const assistance = !live && laneAssistEnabled && !manualSteering ? laneSteering(position, yaw, speed, road, laneSide) : null;
      if (manualSteering || wasOffTrack || speed < 0) laneSide = null;
      if (assistance) laneSide = assistance.side;
      const requestedSteering = live ? live.steer : left || rightKey ? Number(left) - Number(rightKey) : steerTime > 0 ? voiceSteering : 0;
      steering = THREE.MathUtils.damp(steering, assistance?.steering ?? requestedSteering, 9.5, dt);
      steerTime = Math.max(0, steerTime - dt);
      const maxYawRate = assistance?.maxYawRate ?? Math.min(Math.abs(speed) * .074, 1.17);
      yaw += live ? live.yawRate * dt : steering * Math.sign(speed) * maxYawRate * dt;
      forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(Math.cos(yaw), 0, -Math.sin(yaw));
      position.addScaledVector(forward, speed * dt);
      if (position.x < -320 || position.x > 230 || position.z < -367 || position.z > 169) reset();
      const surface = surfaceAt(position.x, position.z);
      position.y = THREE.MathUtils.damp(position.y, surface.height + .055, 15, dt);
      car.position.copy(position);
      car.rotation.y = yaw;
      const ahead = surfaceAt(position.x + forward.x * 1.43, position.z + forward.z * 1.43).height;
      const behind = surfaceAt(position.x - forward.x * 1.43, position.z - forward.z * 1.43).height;
      const pitch = clamp(Math.atan2(ahead - behind, 2.86), -.45, .45);
      car.rotation.order = 'YXZ';
      car.rotation.x = THREE.MathUtils.damp(car.rotation.x, pitch, 11, dt);
      car.rotation.z = THREE.MathUtils.damp(car.rotation.z, -steering * Math.min(Math.abs(speed) / 330, .07), 7, dt);
      for (const { pivot, assembly, front } of wheels) {
        if (front) pivot.rotation.y = steering * .32;
        assembly.rotation.x -= speed * dt / .418;
      }
      redLight.emissiveIntensity = braking ? 2.6 : .82;
      sun.target.position.copy(position);
      sun.position.copy(position).add(sunOffset);
      updateCamera(dt);
      onDrive?.({ kmh: Math.abs(speed) * 3.6, throttle: !braking && Math.abs(desired) > Math.abs(speed) + .3, braking: braking && Math.abs(speed) > .5, offTrack: surface.distance > HALF_ROAD });
      if (time - lastTelemetry > 65) {
        const kmh = Math.round(Math.abs(speed) * 3.6);
        const laneAssist = !laneAssistEnabled ? 'off' : manualSteering ? 'override' : assistance ? 'active' : 'standby';
        onTelemetry({ kmh, gear: kmh === 0 ? 'N' : speed < 0 ? 'R' : Math.min(6, 1 + Math.floor(kmh / 25)), offTrack: surface.distance > HALF_ROAD, laneAssist, x: position.x, z: position.z });
        lastTelemetry = time;
      }
    }
    renderer.render(scene, camera);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function apply(command) {
    switch (command.action) {
      case 'accelerate':
        brakeTime = 0;
        voiceSpeed = Math.min(MAX_SPEED / 3.6, Math.max(speed, voiceSpeed ?? 0, 0) + 8.33);
        return `Accelerating to ${Math.round(voiceSpeed * 3.6)} km/h`;
      case 'speed':
        brakeTime = 0;
        voiceSpeed = command.kmh / 3.6;
        if (command.kmh > OFF_TRACK_SPEED && surfaceAt(position.x, position.z).distance > HALF_ROAD) {
          return `Target ${command.kmh} km/h (off-track limit ${OFF_TRACK_SPEED} km/h)`;
        }
        return `Target speed ${command.kmh} km/h`;
      case 'slow':
        voiceSpeed = Math.sign(speed) * Math.max(0, Math.abs(speed) - 5.56);
        return `Slowing to ${Math.round(Math.abs(voiceSpeed) * 3.6)} km/h`;
      case 'brake':
        voiceSpeed = 0;
        steerTime = 0;
        brakeTime = Math.max(.3, Math.abs(speed) / 20 + .15);
        return 'Braking to a stop';
      case 'reverse':
        brakeTime = 0;
        voiceSpeed = -5.55;
        return 'Reversing at 20 km/h';
      case 'left':
      case 'right':
        if (Math.abs(speed) < .3 && !voiceSpeed) voiceSpeed = 6.11;
        brakeTime = 0;
        voiceSteering = command.action === 'left' ? 1 : -1;
        steerTime = command.seconds ?? 1;
        return command.action === 'left' ? 'Steering left' : 'Steering right';
      case 'camera': return `${setCamera(command.view)} camera`;
      case 'reset': reset(); return 'Car reset to the start';
      case 'horn': return 'Horn';
      case 'theme': return `${setTheme(command.theme ?? nextTheme(theme.id)).name} theme`;
      case 'lane-on':
      case 'lane-off':
        laneAssistEnabled = command.action === 'lane-on';
        if (!laneAssistEnabled) laneSide = null;
        return `Lane assist ${laneAssistEnabled ? 'on' : 'off'}`;
    }
  }

  setTheme();
  reset();
  resize();
  new ResizeObserver(resize).observe(container);
  renderer.domElement.addEventListener('webglcontextlost', (event) => { event.preventDefault(); paused = true; });
  renderer.domElement.addEventListener('webglcontextrestored', () => { paused = false; snapCamera = true; });
  renderer.setAnimationLoop(frame);
  return { keys, reset, setLive(state) { live = state; }, setCamera, setTheme, apply, get camera() { return CAMERAS[cameraIndex]; }, get theme() { return theme; }, get laneAssistEnabled() { return laneAssistEnabled; } };
}
