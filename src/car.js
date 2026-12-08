import * as THREE from 'three';

function shell(stations, material) {
  const positions = [];
  const indices = [];
  const ringSize = stations[0][1].length;
  for (const [z, section] of stations) {
    for (const [x, y] of section) positions.push(x, y, z);
  }
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < ringSize; j++) {
      const a = i * ringSize + j;
      const b = i * ringSize + (j + 1) % ringSize;
      indices.push(a, b, a + ringSize, b, b + ringSize, a + ringSize);
    }
  }
  const tail = (stations.length - 1) * ringSize;
  for (let j = 1; j < ringSize - 1; j++) indices.push(0, j + 1, j, tail, tail + j, tail + j + 1);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return new THREE.Mesh(shape, material);
}

function bodyRing(width, shoulder, bottom, side, top) {
  return [[-width * .87, bottom], [width * .87, bottom], [width, side], [shoulder, top], [-shoulder, top], [-width, side]];
}

export function buildCar(scene) {
  const car = new THREE.Group();
  const wheels = [];
  const paint = new THREE.MeshPhysicalMaterial({ color: '#e45221', roughness: .31, metalness: .26, clearcoat: .88, clearcoatRoughness: .21 });
  const trim = new THREE.MeshStandardMaterial({ color: '#252524', metalness: .38, roughness: .55 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#191819', roughness: .91 });
  const rim = new THREE.MeshStandardMaterial({ color: '#aab1b7', metalness: .83, roughness: .32 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#383e47', metalness: .39, roughness: .19, clearcoat: 1, clearcoatRoughness: .16 });
  const redLight = new THREE.MeshStandardMaterial({ color: '#ff3530', emissive: '#f91510', emissiveIntensity: .9, roughness: .28 });
  const whiteLight = new THREE.MeshStandardMaterial({ color: '#ffe9bf', emissive: '#ffce91', emissiveIntensity: .6, roughness: .35 });

  const mount = (parent, geometry, material, x, y, z) => {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    parent.add(object);
    return object;
  };
  const box = (parent, material, x, y, z, w, h, l) => mount(parent, new THREE.BoxGeometry(w, h, l), material, x, y, z);
  const body = shell([
    [-2.29, bodyRing(.83, .71, .31, .55, .59)],
    [-2.14, bodyRing(1.02, .85, .28, .61, .71)],
    [-1.49, bodyRing(1.16, .91, .29, .73, .86)],
    [-.63, bodyRing(1.04, .95, .29, .70, .82)],
    [.56, bodyRing(1.08, .96, .29, .73, .84)],
    [1.48, bodyRing(1.22, 1.02, .30, .77, .93)],
    [2.09, bodyRing(1.14, 1.04, .34, .76, .89)],
    [2.24, bodyRing(1.02, .95, .43, .72, .83)],
  ], paint);
  body.castShadow = true;
  car.add(body);
  const cabin = shell([
    [-1.24, [[-.80, .77], [.80, .77], [.77, .85], [-.77, .85]]],
    [-.56, [[-.83, .78], [.83, .78], [.61, 1.38], [-.61, 1.38]]],
    [.34, [[-.86, .79], [.86, .79], [.60, 1.37], [-.60, 1.37]]],
    [1.55, [[-.93, .82], [.93, .82], [.83, .96], [-.83, .96]]],
  ], glass);
  cabin.castShadow = true;
  car.add(cabin);
  box(car, paint, 0, 1.377, -.11, 1.24, .065, .96);
  box(car, trim, 0, .346, -2.23, 1.71, .088, .24);
  box(car, trim, 0, .47, 2.201, 1.91, .27, .14);
  box(car, trim, 0, .38, 2.21, 1.98, .10, .23);
  box(car, trim, 0, .735, 2.193, 1.98, .137, .15);
  box(car, paint, 0, 1.112, 1.87, 2.04, .079, .41).rotation.x = -.12;

  for (const side of [-1, 1]) {
    box(car, trim, side * .68, .99, 1.87, .075, .28, .11).rotation.x = -.26;
    box(car, paint, side * 1.02, 1.112, 1.87, .065, .15, .46);
    box(car, redLight, side * .71, .772, 2.263, .60, .055, .035).rotation.z = side * .045;
    box(car, redLight, side * .83, .711, 2.261, .36, .028, .029).rotation.z = side * .045;
    box(car, whiteLight, side * .70, .617, -2.168, .43, .08, .15).rotation.z = side * .11;
    box(car, trim, side * 1.003, .346, -.12, .19, .10, 1.78);
    box(car, trim, side * 1.105, .967, -.64, .11, .06, .17);
    box(car, paint, side * 1.17, 1.005, -.62, .23, .105, .24);
    box(car, trim, side * .96, .786, .27, .075, .038, .25);
    const exhaust = mount(car, new THREE.TorusGeometry(.097, .025, 8, 18), rim, side * .67, .472, 2.283);
    exhaust.castShadow = false;
    for (const z of [-1.43, 1.43]) {
      const assembly = new THREE.Group();
      assembly.position.set(side * (z > 0 ? 1.048 : .998), .417, z);
      const tire = new THREE.CylinderGeometry(.418, .418, .34, 28).rotateZ(Math.PI / 2);
      mount(assembly, tire, rubber, 0, 0, 0);
      const lip = new THREE.TorusGeometry(.278, .027, 8, 25).rotateY(Math.PI / 2);
      mount(assembly, lip, rim, side * .174, 0, 0);
      const disc = new THREE.CylinderGeometry(.255, .255, .035, 25).rotateZ(Math.PI / 2);
      mount(assembly, disc, trim, side * .155, 0, 0);
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 3) {
        const spoke = box(assembly, rim, side * .18, Math.cos(angle) * .126, Math.sin(angle) * .126, .027, .23, .043);
        spoke.rotation.x = angle;
      }
      const pivot = new THREE.Group();
      pivot.position.copy(assembly.position);
      assembly.position.set(0, 0, 0);
      pivot.add(assembly);
      car.add(pivot);
      wheels.push({ pivot, assembly, front: z < 0 });
    }
  }

  const plate = document.createElement('canvas');
  plate.width = 128;
  plate.height = 40;
  const ink = plate.getContext('2d');
  ink.fillStyle = '#e8dfcb';
  ink.fillRect(0, 0, 128, 40);
  ink.fillStyle = '#2d2b25';
  ink.font = 'bold 26px sans-serif';
  ink.textAlign = 'center';
  ink.fillText('APEX', 64, 29);
  const plateTexture = new THREE.CanvasTexture(plate);
  plateTexture.colorSpace = THREE.SRGBColorSpace;
  mount(car, new THREE.PlaneGeometry(.42, .13), new THREE.MeshBasicMaterial({ map: plateTexture }), 0, .57, 2.277).castShadow = false;

  const contact = document.createElement('canvas');
  contact.width = contact.height = 64;
  const shade = contact.getContext('2d');
  const gradient = shade.createRadialGradient(32, 32, 4, 32, 32, 32);
  gradient.addColorStop(0, '#171117cc');
  gradient.addColorStop(.62, '#17111780');
  gradient.addColorStop(1, '#17111700');
  shade.fillStyle = gradient;
  shade.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(contact), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  shadow.position.y = -.015;
  car.add(shadow);
  scene.add(car);
  return { car, wheels, redLight, whiteLight };
}
