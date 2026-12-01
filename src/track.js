import * as THREE from 'three';

export const HALF_ROAD = 5.8;
const points = [[0, 12], [0, -24], [2, -65], [17, -108], [50, -150], [49, -199], [10, -228], [-65, -243], [-136, -220], [-177, -163], [-159, -94], [-111, -46], [-89, 13], [-65, 57], [-23, 63], [-1, 39]];
const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true);
curve.arcLengthDivisions = 1800;
const count = 700;
export const TRACK_SAMPLE_LENGTH = curve.getLength() / count;
const grade = (x, z) => 0.55 * Math.sin(z * .022) + 1.3 * Math.sin(x * .019) + .9 * Math.sin(z * .008);
export const track = Array.from({ length: count + 1 }, (_, i) => {
  const point = curve.getPointAt(i / count);
  const tangent = curve.getTangentAt(i / count);
  return { x: point.x, y: grade(point.x, point.z), z: point.z, rx: -tangent.z, rz: tangent.x };
});

const peaks = [
  [-35, -86, 12, 25, 25], [-56, -148, 31, 35, 43], [-93, -190, 21, 38, 31],
  [66, -37, 25, 36, 59], [83, -96, 39, 32, 45], [127, -153, 31, 35, 66],
  [-104, -51, 23, 35, 39], [-111, 24, 18, 50, 42], [-211, -130, 35, 58, 48],
  [-63, -291, 39, 47, 28], [5, -290, 42, 43, 37], [71, -275, 44, 40, 50],
  [-137, -331, 51, 49, 46], [137, -304, 34, 45, 54], [-245, -267, 45, 49, 54],
  [200, -72, 42, 46, 72], [-215, 43, 42, 58, 67], [75, 82, 37, 48, 53],
];
const smooth = (x) => { const t = THREE.MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export function surfaceAt(x, z) {
  let trackIndex = 0;
  let squared = Infinity;
  for (let i = 0; i < count; i++) {
    const point = track[i];
    const distance = (point.x - x) ** 2 + (point.z - z) ** 2;
    if (distance < squared) {
      trackIndex = i;
      squared = distance;
    }
  }
  const distance = Math.sqrt(squared);
  if (distance <= HALF_ROAD) return { height: grade(x, z), distance, trackIndex };
  let mountains = 0;
  const warpX = x + 5 * Math.sin(z * .13) + 2 * Math.sin(z * .42);
  const warpZ = z + 5 * Math.cos(x * .11) + 2 * Math.cos(x * .38);
  for (const [px, pz, height, width, length] of peaks) {
    const radius = Math.hypot((warpX - px) / width, (warpZ - pz) / length);
    const slope = Math.pow(Math.max(0, 1 - radius), .83);
    mountains += height * slope;
  }
  const detail = Math.sin(x * .2 + z * .15) * .74 + Math.sin(x * .47 - z * .38) * .34;
  const hills = Math.sin(x * .066 + z * .047) * 1.8 + Math.cos(z * .075 - x * .017) * 1.25;
  return {
    height: grade(x, z) - .075 + (hills + detail) * smooth((distance - 6.8) / 12) + mountains * smooth((distance - 7.3) / 21),
    distance,
    trackIndex,
  };
}

function seededRandom(seed = 906) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function stripe(left, right, height, material, intervals = [[0, count]]) {
  const positions = [];
  const indices = [];
  const uv = [];
  for (const [start, end] of intervals) {
    for (let i = start; i <= end; i++) {
      const { x, z, rx, rz } = track[i];
      const offset = positions.length / 3;
      for (const [u, width] of [[0, left], [1, right]]) {
        const xx = x + rx * width;
        const zz = z + rz * width;
        positions.push(xx, grade(xx, zz) + height, zz);
        uv.push(u, i * .12);
      }
      if (i < end) indices.push(offset, offset + 1, offset + 2, offset + 1, offset + 3, offset + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function asphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(256, 256);
  const random = seededRandom();
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const k = 4 * (x + y * 256);
      const edge = (1 - smooth(Math.min(x, 255 - x) / 21)) * 15;
      const tire = 4 * (Math.exp(-((x - 53) ** 2) / 140) + Math.exp(-((x - 200) ** 2) / 140));
      const value = 100 + (random() - .5) * 36 + edge - tire;
      pixels.data.set([value + 2, value, value - 1, 255], k);
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function scenery(scene) {
  const rockColors = ['#a5573b', '#c38056', '#884532', '#b26a49', '#cb8960'];
  const rockMaterial = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), rockMaterial, 460);
  const shrub = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), 370);
  const stems = new THREE.InstancedMesh(new THREE.CapsuleGeometry(1, 1, 2, 7), new THREE.MeshStandardMaterial({ color: '#6d733a', roughness: 1, flatShading: true }), 160);
  const post = new THREE.InstancedMesh(new THREE.BoxGeometry(.12, .78, .12), new THREE.MeshStandardMaterial({ color: '#d4c1a4' }), 96);
  const reflector = new THREE.InstancedMesh(new THREE.BoxGeometry(.129, .21, .129), new THREE.MeshStandardMaterial({ color: '#762f27' }), 96);
  const transform = new THREE.Object3D();
  const color = new THREE.Color();
  const random = seededRandom(202);
  const place = (mesh, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    transform.position.set(x, y, z);
    transform.scale.set(sx, sy, sz);
    transform.rotation.set(rx, ry, rz);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
  };
  for (const [mesh, scale, colors] of [[rock, 1.1, rockColors], [shrub, .52, ['#55532e', '#6e622f', '#807342', '#695532']]]) {
    for (let i = 0; i < mesh.count; i++) {
      const point = track[Math.floor(random() * count)];
      const side = random() > .5 ? 1 : -1;
      const offset = (7.3 + random() ** 1.9 * 46) * side;
      const x = point.x + point.rx * offset;
      const z = point.z + point.rz * offset;
      const { height, distance } = surfaceAt(x, z);
      const size = distance > 7.1 ? (.12 + random() ** 2 * 1.28) * scale : 0;
      place(mesh, i, x, height + size * .18, z, size * 1.3, size * .7, size, .2, random() * 6.28);
      mesh.setColorAt(i, color.set(colors[Math.floor(random() * colors.length)]));
    }
  }
  for (let i = 0; i < 40; i++) {
    const point = track[(i * 19 + 5) % count];
    const offset = (9 + random() * 21) * (i % 2 ? 1 : -1);
    const x = point.x + point.rx * offset;
    const z = point.z + point.rz * offset;
    const base = surfaceAt(x, z).height;
    const h = 1.6 + random() * 2.2;
    const t = i * 4;
    place(stems, t, x, base + h / 2, z, .17, h / 3, .17);
    place(stems, t + 1, x + .51, base + h * .49, z, .10, h * .17, .11, 0, 0, -.12);
    place(stems, t + 2, x + .29, base + h * .34, z, .1, .20, .11, 0, 0, -Math.PI / 2);
    place(stems, t + 3, x - .25, base + h * .55, z, .095, .19 + h * .05, .10, 0, 0, .64);
  }
  for (let i = 0; i < post.count; i++) {
    const point = track[Math.floor(i / 2 * count / (post.count / 2))];
    const offset = (HALF_ROAD + .72) * (i % 2 ? 1 : -1);
    const x = point.x + point.rx * offset;
    const z = point.z + point.rz * offset;
    const base = surfaceAt(x, z).height;
    place(post, i, x, base + .39, z, 1, 1, 1);
    place(reflector, i, x, base + .63, z, 1, 1, 1);
  }
  scene.add(rock, shrub, stems, post, reflector);
}

export function buildTrack(scene) {
  const ground = new THREE.PlaneGeometry(900, 900, 205, 205);
  ground.rotateX(-Math.PI / 2);
  ground.translate(-40, 0, -125);
  const positions = ground.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  const random = seededRandom(431);
  const sand = new THREE.Color('#b8754f');
  const ridge = new THREE.Color('#93533f');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const { height, distance } = surfaceAt(x, z);
    positions.setY(i, height - (distance <= HALF_ROAD + 3 ? .15 : .07));
    const strata = .08 * Math.sin(height * 1.18 + x * .07) + .09 * Math.sin(z * .19 + x * .12);
    color.copy(sand).lerp(ridge, THREE.MathUtils.clamp(height * .018 + strata + random() * .11, 0, .88));
    color.multiplyScalar(.91 + random() * .18);
    colors.push(color.r, color.g, color.b);
  }
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const groundMesh = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
  const road = new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: .96 });
  const shoulder = new THREE.MeshStandardMaterial({ color: '#786457', roughness: .96 });
  const white = new THREE.MeshStandardMaterial({ color: '#f0e4cc', roughness: .86 });
  const yellow = new THREE.MeshStandardMaterial({ color: '#edb558', roughness: .87 });
  scene.add(stripe(-6.3, 6.3, -.04, shoulder), stripe(-HALF_ROAD, HALF_ROAD, .015, road));
  scene.add(stripe(-5.44, -5.31, .032, white), stripe(5.31, 5.44, .032, white));
  const dashes = Array.from({ length: 100 }, (_, i) => [i * 7 + 1, i * 7 + 4]);
  scene.add(stripe(-.073, .073, .032, yellow, dashes));
  scenery(scene);
}
