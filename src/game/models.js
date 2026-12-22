import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, noise2, clamp } from './noise.js';

export function coloredGeo(geo, color, matrix = null) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (g.attributes.uv) g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export function mergeColored(list) {
  const merged = mergeGeometries(list, false);
  list.forEach(g => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}


export function mergeStaticByMaterial(root) {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const toRemove = [];
  const visit = (obj) => {
    if (obj.userData && obj.userData.noMerge) return;
    if (obj.isMesh && !obj.isInstancedMesh && !Array.isArray(obj.material)) {
      const rel = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
      const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      g.applyMatrix4(rel);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (obj.material.map) {
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      } else if (g.attributes.uv) g.deleteAttribute('uv');
      if (obj.material.vertexColors) {
        if (!g.attributes.color) {
          const arr = new Float32Array(g.attributes.position.count * 3).fill(1);
          g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        }
      } else if (g.attributes.color) g.deleteAttribute('color');
      const key = obj.material.uuid + '|' + (obj.castShadow ? 1 : 0) + '|' + (obj.receiveShadow ? 1 : 0);
      if (!buckets.has(key)) buckets.set(key, { mat: obj.material, geos: [], cast: obj.castShadow, recv: obj.receiveShadow });
      buckets.get(key).geos.push(g);
      toRemove.push(obj);
      return;
    }
    for (const ch of [...obj.children]) visit(ch);
  };
  for (const ch of [...root.children]) visit(ch);
  toRemove.forEach(m => { if (m.parent) m.parent.remove(m); });
  buckets.forEach(b => {
    const merged = mergeGeometries(b.geos, false);
    b.geos.forEach(g => g.dispose());
    const m = new THREE.Mesh(merged, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.recv;
    root.add(m);
  });
}

export function mat4(pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...scale));
  return m;
}

export function makeTexture(w, h, draw, repeat = false) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.anisotropy = 4;
  return tex;
}

export function glowTexture() {
  return makeTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,0.7)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export const shared = {};
export function initSharedAssets() {
  if (shared.glowTex) return shared;
  shared.glowTex = glowTexture();
  shared.metalWhite = new THREE.MeshStandardMaterial({ color: 0xdbe7ec, roughness: 0.38, metalness: 0.45 });
  shared.metalDark = new THREE.MeshStandardMaterial({ color: 0x24323c, roughness: 0.45, metalness: 0.65 });
  shared.orange = new THREE.MeshStandardMaterial({ color: 0xe87424, roughness: 0.42, metalness: 0.3 });
  shared.hullOrange = new THREE.MeshStandardMaterial({ color: 0xf07c28, roughness: 0.5, metalness: 0.25 });
  shared.rubber = new THREE.MeshStandardMaterial({ color: 0x18222b, roughness: 0.85, metalness: 0.1 });
  shared.glass = new THREE.MeshPhysicalMaterial({ color: 0x9beeff, roughness: 0.06, metalness: 0.05, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.08 });
  shared.glowCyan = new THREE.MeshBasicMaterial({ color: 0x6ff8ff });
  shared.glowWarm = new THREE.MeshBasicMaterial({ color: 0xffa245 });
  shared.glowRed = new THREE.MeshBasicMaterial({ color: 0xff4d5e });
  shared.solarTex = makeTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#164d8c'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#5bb4f2'; ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath(); ctx.moveTo(i * w / 8, 0); ctx.lineTo(i * w / 8, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * h / 8); ctx.lineTo(w, i * h / 8); ctx.stroke();
    }
  });
  shared.solarMat = new THREE.MeshStandardMaterial({ map: shared.solarTex, roughness: 0.32, metalness: 0.35, color: 0xd5ecff });
  shared.screenTex = makeTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#032733'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#51f4ff'; ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#65f6ff'; ctx.font = 'bold 22px monospace';
    ctx.fillText('ФАБРИКАТОР v7.4', 22, 36);
    ctx.beginPath();
    for (let x = 20; x < w - 20; x += 4) {
      const y = 92 + Math.sin(x * 0.08) * 18 * Math.sin(x * 0.021);
      if (x === 20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#ffb35c'; ctx.fillRect(22, 124, 110, 10); ctx.fillRect(140, 124, 62, 10);
  });
  shared.screenMat = new THREE.MeshBasicMaterial({ map: shared.screenTex });
  shared.panelTex = makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#2f3b45'; ctx.fillRect(0, 0, w, h);
    const rnd = mulberry32(91);
    for (let i = 0; i < 120; i++) {
      const x = rnd() * w, y = rnd() * h, bw = 20 + rnd() * 90, bh = 15 + rnd() * 70;
      ctx.fillStyle = `rgba(${20 + rnd() * 35},${28 + rnd() * 35},${35 + rnd() * 35},0.45)`;
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = 'rgba(12,18,24,0.6)'; ctx.strokeRect(x, y, bw, bh);
      if (rnd() > 0.7) {
        const g = ctx.createLinearGradient(x, y, x, y + 60);
        g.addColorStop(0, 'rgba(145,72,28,0.45)'); g.addColorStop(1, 'rgba(145,72,28,0)');
        ctx.fillStyle = g; ctx.fillRect(x, y, 5 + rnd() * 10, 60);
      }
    }
    ctx.fillStyle = 'rgba(222,110,36,0.8)'; ctx.fillRect(0, h * 0.44, w, 20);
  }, true);
  return shared;
}

export function makeGlowSprite(color, size = 4, opacity = 0.7) {
  initSharedAssets();
  const mat = new THREE.SpriteMaterial({ map: shared.glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  return s;
}

export function createLifepod() {
  initSharedAssets();
  const g = new THREE.Group();
  const hullTex = makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d7e2e8'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e67525'; ctx.fillRect(0, 40, w, 86); ctx.fillRect(0, h - 130, w, 40);
    ctx.strokeStyle = 'rgba(45,65,78,0.45)'; ctx.lineWidth = 3;
    for (let x = 0; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    const rnd = mulberry32(12);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(90,52,30,${rnd() * 0.25})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 14, 4 + rnd() * 36);
    }
  });
  const hullMat = new THREE.MeshStandardMaterial({ map: hullTex, roughness: 0.5, metalness: 0.35 });
  const interiorWallMat = new THREE.MeshStandardMaterial({ color: 0xb8cad2, roughness: 0.6, metalness: 0.3, side: THREE.BackSide });

  // Smooth cylindrical capsule shell with portholes and +X doorway
  const R = 5.25;
  const hatchT0 = Math.PI / 2 - 0.23, hatchT1 = Math.PI / 2 + 0.23;
  const winT = [Math.PI / 2 - 0.92, Math.PI / 2 + 0.92, Math.PI / 2 + 2.25, Math.PI / 2 - 2.25];
  const addBand = (rTop, rBot, y, h, t0, t1, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, Math.max(4, Math.ceil((t1 - t0) * 18)), 1, true, t0, t1 - t0), mat);
    m.position.y = y;
    m.castShadow = true; m.receiveShadow = true;
    m.material.side = THREE.DoubleSide;
    g.add(m);
  };
  const lowerIntervals = [[0, hatchT0], [hatchT1, Math.PI * 2]];
  for (const [a, b] of lowerIntervals) addBand(R, R * 0.96, 1.35, 1.3, a, b, hullMat);
  // Upper continuous lintel band
  addBand(R, R, 4.72, 1.5, 0, Math.PI * 2, hullMat);
  // Mid panels between hatch & windows
  const cuts = [[hatchT0, hatchT1], ...winT.map(t => [t - 0.23, t + 0.23])].sort((a, b) => a[0] - b[0]);
  let cur = 0;
  const gaps = [];
  for (const [a, b] of cuts) { if (a > cur) gaps.push([cur, a]); cur = Math.max(cur, b); }
  if (cur < Math.PI * 2) gaps.push([cur, Math.PI * 2]);
  for (const [a, b] of gaps) addBand(R, R, 3.0, 2.0, a, b, hullMat);

  // Porthole rings & glass
  for (const t of winT) {
    const px = Math.sin(t) * (R + 0.03), pz = Math.cos(t) * (R + 0.03);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.12, 10, 28), shared.metalDark);
    ring.position.set(px, 3.0, pz); ring.rotation.y = t;
    const trimR = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.045, 8, 28), shared.hullOrange);
    trimR.position.set(px, 3.0, pz); trimR.rotation.y = t;
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.86, 28), shared.glass);
    glass.position.set(px, 3.0, pz); glass.rotation.y = t;
    g.add(ring, trimR, glass);
  }

  // Hatch doorway frame on +X & open orange hatch door
  for (const zOff of [-1.18, 1.18]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3.4, 10), shared.metalDark);
    post.position.set(Math.sqrt(R * R - zOff * zOff) - 0.05, 2.4, zOff);
    g.add(post);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.25, 2.0), shared.hullOrange);
  door.position.set(6.2, 2.4, 1.85); door.rotation.y = -0.95;
  const frameGlow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.1), shared.glowWarm);
  frameGlow.position.set(5.05, 4.04, 0);
  g.add(door, frameGlow);

  // Inner smooth liner (above floor, leaving visual depth)
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 4.3, 1.35, 40), hullMat);
  floor.position.y = 0.05; floor.receiveShadow = true;
  const floorTop = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.0, 0.08, 32), new THREE.MeshStandardMaterial({ color: 0x2c3e48, roughness: 0.75, metalness: 0.4 }));
  floorTop.position.y = 0.68; floorTop.receiveShadow = true;
  const ringFloor = new THREE.Mesh(new THREE.RingGeometry(4.55, 4.75, 48).rotateX(-Math.PI / 2), shared.glowWarm);
  ringFloor.position.y = 0.73;
  g.add(floor, floorTop, ringFloor);

  const roof = new THREE.Mesh(new THREE.SphereGeometry(5.4, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: 0xd5e2e8, roughness: 0.42, metalness: 0.3, side: THREE.DoubleSide }));
  roof.position.y = 5.35; roof.scale.y = 0.42;
  const orangeRing = new THREE.Mesh(new THREE.CylinderGeometry(5.32, 5.3, 0.38, 40, 1, true), shared.hullOrange);
  orangeRing.position.y = 5.25; g.add(orangeRing);
  g.add(roof);

  // Vertical ribs
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.2, 0.22), new THREE.MeshStandardMaterial({ color: 0x5c7682, roughness: 0.55, metalness: 0.35 }));
    rib.position.set(Math.cos(a) * 4.85, 2.8, Math.sin(a) * 4.85);
    rib.rotation.y = -a + Math.PI / 2;
    g.add(rib);
  }

  // Roof solar crown, antenna, beacon
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 7.5, 8), shared.metalDark);
  mast.position.set(-1.4, 8.6, -1.2);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff7a2a }));
  beacon.position.set(0, 7.85, 0);
  const beaconGlow = makeGlowSprite(0xff7a2a, 10, 0.95);
  beaconGlow.position.copy(beacon.position);
  const beaconLight = new THREE.PointLight(0xff7a2a, 28, 48, 1.4);
  beaconLight.position.set(0, 7.9, 0);
  g.add(mast, beacon, beaconGlow, beaconLight);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.1, 2.1), shared.metalWhite);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.04, 1.92), shared.solarMat);
    panel.position.y = 0.06;
    const pg = new THREE.Group();
    pg.add(frame, panel);
    pg.position.set(Math.cos(a) * 4.3, 6.25, Math.sin(a) * 4.3);
    pg.rotation.y = -a;
    pg.rotation.z = -0.22;
    frame.castShadow = true;
    g.add(pg);
  }

  // Exterior ladder near hatch
  for (let i = 0; i < 7; i++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6).rotateZ(Math.PI / 2), shared.metalWhite);
    rung.position.set(5.65, 3.8 - i * 0.55, 0);
    g.add(rung);
  }

  // Interior furniture & stations
  const interiorLight = new THREE.PointLight(0xffd2a1, 16, 18, 1.4);
  interiorLight.position.set(0, 4.1, 0);
  const ceilLamp = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.12, 24), new THREE.MeshBasicMaterial({ color: 0xffe0b5 }));
  ceilLamp.position.set(0, 4.95, 0);
  g.add(interiorLight, ceilLamp);

  // Fabricator
  const fab = new THREE.Group();
  fab.position.set(-2.4, 0.72, -3.45);
  fab.rotation.y = 0.6;
  const fabBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 1.1), shared.metalDark);
  fabBody.position.y = 1.2;
  const fabScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.05), shared.screenMat);
  fabScreen.position.set(0, 1.62, 0.56);
  const fabTray = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 0.7), shared.metalWhite);
  fabTray.position.set(0, 0.55, 0.7);
  const fabStrip = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.08), shared.glowCyan);
  fabStrip.position.set(0, 2.3, 0.58);
  fab.add(fabBody, fabScreen, fabTray, fabStrip);
  g.add(fab);

  // Radio console
  const radio = new THREE.Group();
  radio.position.set(-3.65, 0.72, 1.1);
  radio.rotation.y = Math.PI / 2 - 0.28;
  const rBody = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 1.0), shared.metalWhite);
  rBody.position.y = 0.68;
  const rScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.75), shared.screenMat);
  rScreen.position.set(0, 1.15, 0.52);
  const rAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.8, 6), shared.metalDark);
  rAnt.position.set(-0.7, 2.1, 0);
  radio.add(rBody, rScreen, rAnt);
  g.add(radio);

  // Storage locker
  const locker = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.5, 1.0), shared.hullOrange);
  locker.position.set(2.6, 1.98, -3.35);
  locker.rotation.y = -0.62;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.12), shared.metalWhite);
  handle.position.set(2.32, 2.1, -2.82);
  g.add(locker, handle);

  // Medkit wall cabinet & bunk
  const medBox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.35), shared.metalWhite);
  medBox.position.set(-4.1, 2.55, -1.6); medBox.rotation.y = Math.PI / 2 - 0.36;
  const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.05), shared.glowRed);
  const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.05), shared.glowRed);
  cross1.position.set(0, 0, 0.19); cross2.position.set(0, 0, 0.19);
  medBox.add(cross1, cross2);
  g.add(medBox);

  const bunk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 1.3), new THREE.MeshStandardMaterial({ color: 0x2d596e, roughness: 0.85 }));
  bunk.position.set(1.7, 1.05, 3.35); bunk.rotation.y = -0.5;
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 1.05), shared.metalWhite);
  pillow.position.set(2.45, 1.32, 3.68); pillow.rotation.y = -0.5;
  g.add(bunk, pillow);

  const supplyCrate = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.85, 0.9), new THREE.MeshStandardMaterial({ color: 0xd5a439, roughness: 0.6, metalness: 0.2 }));
  supplyCrate.position.set(3.25, 1.14, 1.85); supplyCrate.rotation.y = -0.9;
  g.add(supplyCrate);

  // Hatch marker glow inside
  const exitMarker = makeGlowSprite(0xff9d3b, 2.5, 0.45);
  exitMarker.position.set(4.2, 2.0, 0);
  g.add(exitMarker);

  supplyCrate.userData.noMerge = true;
  mergeStaticByMaterial(g);
  g.userData = { beacon, beaconGlow, beaconLight, interiorLight, fab, radio, supplyCrate, medBox, locker };
  return g;
}

export function createSeamoth() {
  initSharedAssets();
  const g = new THREE.Group();
  const exteriorShell = new THREE.Group();
  g.add(exteriorShell);

  const hullMat = new THREE.MeshStandardMaterial({ color: 0xe2edf0, roughness: 0.3, metalness: 0.45 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf07a26, roughness: 0.34, metalness: 0.38 });
  const darkMat = shared.metalDark;

  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), hullMat);
  hull.scale.set(1.62, 1.22, 3.05);
  hull.position.y = -0.25;
  exteriorShell.add(hull);

  const topCarapace = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.52), orangeMat);
  topCarapace.scale.set(1.56, 1.05, 2.4);
  topCarapace.position.set(0, 0.12, 0.45);
  exteriorShell.add(topCarapace);

  // Side pontoons & thruster nacelles
  const propellers = [];
  for (const s of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 2.7, 8, 16).rotateX(Math.PI / 2), orangeMat);
    pod.position.set(s * 1.78, -0.25, 0.2);
    exteriorShell.add(pod);
    const podStrut = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.2, 1.4), darkMat);
    podStrut.position.set(s * 1.4, -0.2, 0.2);
    exteriorShell.add(podStrut);

    for (const z of [-1.25, 1.65]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.1, 10, 24), darkMat);
      ring.position.set(s * 1.78, -0.25, z);
      g.add(ring);
      const prop = new THREE.Group();
      prop.position.copy(ring.position);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.13, 0.06), shared.metalWhite);
        blade.rotation.z = (b / 3) * Math.PI * 2;
        prop.add(blade);
      }
      g.add(prop);
      propellers.push(prop);
    }

    // Landing skids
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 3.6), darkMat);
    skid.position.set(s * 1.15, -1.62, 0.1);
    exteriorShell.add(skid);
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), darkMat);
    leg1.position.set(s * 1.15, -1.3, -1.0);
    const leg2 = leg1.clone(); leg2.position.z = 1.0;
    exteriorShell.add(leg1, leg2);
  }

  // Rear main thruster
  const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.18, 12, 32), darkMat);
  rearRing.position.set(0, -0.2, 3.0);
  const rearCore = new THREE.Mesh(new THREE.CircleGeometry(0.72, 24), new THREE.MeshBasicMaterial({ color: 0x6df5ff }));
  rearCore.position.set(0, -0.2, 3.04);
  const rearGlow = makeGlowSprite(0x4defff, 4.5, 0.7);
  rearGlow.position.set(0, -0.2, 3.4);
  g.add(rearRing, rearCore, rearGlow);
  propellers.push(rearCore);

  // Canopy glass & frame (kept in cockpit view too)
  exteriorShell.userData.noMerge = false;
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.36, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.62), shared.glass);
  canopy.rotation.x = -Math.PI / 2 - 0.35;
  canopy.position.set(0, 0.52, -1.15);
  canopy.scale.set(1.02, 1.1, 1.12);
  canopy.userData.noMerge = true;
  g.add(canopy);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.055, 8, 40), darkMat);
  rim.rotation.x = Math.PI / 2 + 0.35;
  rim.position.set(0, 0.42, -0.95);
  rim.scale.set(1, 1.1, 1);
  g.add(rim);

  for (let i = -1; i <= 1; i += 2) {
    const strut = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.045, 8, 24, Math.PI), darkMat);
    strut.rotation.set(Math.PI / 2 + 0.35, 0, i > 0 ? 0.4 : -0.4);
    strut.position.set(i * 0.52, 0.44, -1.15);
    g.add(strut);
  }

  // Top hatch, mast, nameplate
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.22, 24), darkMat);
  hatch.position.set(0, 1.2, 0.55);
  const hatchGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.24, 20), shared.glass);
  hatchGlass.position.set(0, 1.24, 0.55);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 1.5, 6), darkMat);
  antenna.position.set(0.65, 1.65, 1.3);
  exteriorShell.add(hatch, hatchGlass, antenna);

  const decalTex = makeTexture(256, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1c2c38'; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('НЕРЕИДА', w / 2, 46);
  });
  const decalMat = new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), decalMat);
    d.position.set(s * 1.63, 0.1, 0.65);
    d.rotation.y = s * Math.PI / 2;
    exteriorShell.add(d);
  }

  // Headlights & beams
  const lights = [];
  const lightCones = new THREE.Group();
  for (const s of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.22, 16).rotateX(Math.PI / 2), shared.metalDark);
    lamp.position.set(s * 0.92, -0.36, -2.82);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), new THREE.MeshBasicMaterial({ color: 0xe8ffff }));
    lens.position.set(s * 0.92, -0.36, -2.95); lens.rotation.y = Math.PI;
    const spot = new THREE.SpotLight(0xd8fbff, 65, 95, 0.42, 0.55, 1.2);
    spot.position.set(s * 0.92, -0.36, -2.95);
    spot.target.position.set(s * 0.5, -1.5, -28);
    spot.castShadow = false;
    lamp.userData.lampPart = true; lens.userData.lampPart = true; lamp.userData.noMerge = true; lens.userData.noMerge = true;
    g.add(lamp, lens, spot, spot.target);
    lights.push(spot);

    const coneGeo = new THREE.ConeGeometry(8.5, 46, 24, 1, true);
    const coneMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0x8ef6ff) } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float edge=abs(dot(normalize(vN),normalize(vV))); float fade=pow(vUv.y,1.8)*0.09*edge; gl_FragColor=vec4(uColor,fade); }`,
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(s * 0.92, -0.36, -2.95 - 23);
    cone.rotation.x = Math.PI / 2 - 0.035;
    lightCones.add(cone);
  }
  g.add(lightCones);

  // Cockpit interior dashboard
  const cockpit = new THREE.Group();
  cockpit.visible = false;
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x17242e, roughness: 0.6, metalness: 0.5 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.55, 0.9), dashMat);
  dash.position.set(0, -0.55, -1.65);
  dash.rotation.x = 0.35;
  const subScreenTex = makeTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#03242f'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#5ef5ff'; ctx.lineWidth = 2; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#5ef5ff'; ctx.font = 'bold 16px monospace'; ctx.fillText('НЕРЕИДА // НАВИГАЦИЯ', 14, 26);
    ctx.strokeStyle = '#37c8dc';
    for (let r = 8; r <= 32; r += 12) { ctx.beginPath(); ctx.arc(58, 76, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(58, 76); ctx.lineTo(82, 58); ctx.stroke();
    ctx.fillStyle = '#ffb257'; ctx.fillRect(120, 48, 110, 12); ctx.fillRect(120, 72, 80, 12);
  });
  const mainScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.5), new THREE.MeshBasicMaterial({ map: subScreenTex }));
  mainScreen.position.set(0, -0.36, -1.45); mainScreen.rotation.x = -0.38;
  const sideScreenMat = new THREE.MeshBasicMaterial({ color: 0x1ec8d8 });
  for (const s of [-1, 1]) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), sideScreenMat);
    scr.position.set(s * 0.72, -0.32, -1.43); scr.rotation.x = -0.38;
    cockpit.add(scr);
  }
  const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 20, Math.PI), shared.metalWhite);
  yoke.position.set(0, -0.38, -1.15); yoke.rotation.z = Math.PI;
  const lampGlow = new THREE.PointLight(0x48eaff, 2.5, 4);
  lampGlow.position.set(0, 0.1, -1.4);
  cockpit.add(dash, mainScreen, yoke, lampGlow);
  g.add(cockpit);

  g.traverse(o => { if (o.isMesh && o.material !== shared.glass && !lightCones.children.includes(o)) { o.castShadow = true; o.receiveShadow = true; } });
  exteriorShell.traverse(o => { if (o.isMesh && o.material !== shared.glass) { o.castShadow = true; o.receiveShadow = true; } });
  lightCones.userData.noMerge = true;
  cockpit.userData.noMerge = true;
  propellers.forEach(p => { p.userData.noMerge = true; });
  exteriorShell.userData.noMerge = true;
  mergeStaticByMaterial(exteriorShell);
  mergeStaticByMaterial(g);
  exteriorShell.userData.noMerge = false;

  return { group: g, propellers, lights, lightCones, cockpit, exteriorShell, rearGlow, rearCore, canopy };
}

export function createToolModel(id) {
  initSharedAssets();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const white = shared.metalWhite;
  const dark = shared.metalDark;
  const orange = shared.orange;

  // Hand glove & forearm
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x496a7a, roughness: 0.7 });
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.28, 12).rotateZ(Math.PI / 2), orange);
  cuff.position.set(0.07, -0.1, 0.18);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), gloveMat);
  hand.scale.set(1.2, 0.85, 1.4);
  hand.position.set(0, -0.07, 0.04);

  const animated = { parts: [], beam: null, screen: null };

  if (id === 'knife') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.22, 12), dark);
    handle.position.y = -0.02;
    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.03, 0.025, 10), orange);
    pommel.position.y = -0.135;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.04), orange);
    guard.position.y = 0.095;
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.018, 0); bladeShape.lineTo(0.022, 0); bladeShape.lineTo(0.024, 0.19); bladeShape.lineTo(-0.014, 0.29); bladeShape.lineTo(-0.02, 0.16);
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.009, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
    bladeGeo.translate(0, 0, -0.0045);
    const blade = new THREE.Mesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0xf2fbff, roughness: 0.16, metalness: 0.78 }));
    blade.position.set(0, 0.108, 0);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.2, 0.012), new THREE.MeshBasicMaterial({ color: 0xbef6ff }));
    edge.position.set(0.022, 0.2, 0);
    body.add(handle, pommel, guard, blade, edge);
    body.rotation.set(0.15, -0.35, -0.38);
    body.position.set(-0.03, -0.04, -0.08);
  } else if (id === 'scanner') {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.13), white);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.2, 10), dark);
    grip.position.set(0, -0.24, 0.02);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.18), shared.screenMat);
    screen.position.set(0, 0.05, 0.068);
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.06, 18).rotateX(Math.PI / 2), dark);
    emitter.position.set(0, 0.12, -0.08);
    const lens = new THREE.Mesh(new THREE.RingGeometry(0.028, 0.052, 18), shared.glowCyan);
    lens.position.set(0, 0.12, -0.112); lens.rotation.y = Math.PI;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.04, 0.135), orange);
    stripe.position.y = -0.1;
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), shared.glowCyan);
    led.position.set(0.075, 0.15, 0.07);
    body.add(shell, grip, screen, emitter, lens, stripe, led);
  } else if (id === 'builder') {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.42), white);
    shell.position.z = -0.04;
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.1, 0.18, 8).rotateX(Math.PI / 2), orange);
    nose.position.set(0, 0.01, -0.31);
    const nozzle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.015, 8, 20), shared.glowCyan);
    nozzle.position.set(0, 0.01, -0.41);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.1), dark);
    grip.position.set(0, -0.15, 0.06); grip.rotation.x = 0.25;
    const topScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.12), shared.screenMat);
    topScreen.rotation.x = -Math.PI / 2; topScreen.position.set(0, 0.105, -0.05);
    body.add(shell, nose, nozzle, grip, topScreen);
    animated.parts.push(nozzle);
  } else if (id === 'seaglide') {
    root.scale.setScalar(1.25);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), white);
    core.scale.set(0.85, 0.8, 1.65);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 20).rotateX(Math.PI / 2), orange);
    cap.position.z = 0.22;
    for (const s of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8).rotateZ(Math.PI / 2), dark);
      bar.position.set(s * 0.17, -0.03, 0.08);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.018, 8, 24), dark);
      ring.position.set(s * 0.21, 0.0, -0.2);
      const prop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.02), shared.glowCyan);
      prop.position.copy(ring.position);
      body.add(bar, ring, prop);
      animated.parts.push(prop);
    }
    const head = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), shared.glowCyan);
    head.position.z = -0.265; head.rotation.y = Math.PI;
    body.add(core, cap, head);
  } else if (id === 'laser_cutter') {
    const bodyBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.42), shared.hullOrange);
    bodyBox.position.z = -0.04;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.26, 12).rotateX(Math.PI / 2), dark);
    barrel.position.z = -0.32;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff5a36 }));
    tip.position.z = -0.46;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.2, 0.1), dark);
    grip.position.set(0, -0.15, 0.06);
    body.add(bodyBox, barrel, tip, grip);
    animated.beam = tip;
  } else if (id === 'repair_tool') {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.38, 12).rotateX(Math.PI / 2), white);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.08, 12).rotateX(Math.PI / 2), orange);
    band.position.z = -0.06;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.16), dark);
      prong.position.set(Math.cos(a) * 0.06, Math.sin(a) * 0.06, -0.26);
      body.add(prong);
    }
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), shared.glowCyan);
    tip.position.z = -0.32;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, 0.08), dark);
    grip.position.set(0, -0.13, 0.05);
    body.add(shell, band, tip, grip);
    animated.beam = tip;
  }

  if (id !== 'seaglide') body.add(hand, cuff);
  else {
    for (const s of [-1, 1]) {
      const h = hand.clone(); h.position.set(s * 0.22, -0.06, 0.1); body.add(h);
    }
  }

  // Soft glow beam from tool tip during use
  const beamGeo = new THREE.CylinderGeometry(0.004, 0.012, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
  const beamMat = new THREE.MeshBasicMaterial({ color: id === 'laser_cutter' ? 0xff4a28 : 0x5ef7ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.visible = false;
  beam.position.set(0, 0.01, id === 'scanner' ? -0.12 : -0.35);
  root.add(beam);

  root.userData = { body, animated, beam, basePos: id === 'knife' ? new THREE.Vector3(0.36, -0.34, -0.58) : id === 'scanner' ? new THREE.Vector3(0.39, -0.33, -0.62) : new THREE.Vector3(0.34, -0.29, -0.62), baseRot: new THREE.Euler(0.06, -0.12, 0.02) };
  return root;
}

const buildMatCache = new Map();
function ghostify(group, mat) {
  group.traverse(o => {
    if (o.isMesh) {
      o.material = mat;
      o.castShadow = false;
      o.receiveShadow = false;
    }
    if (o.isLight || o.isSprite) o.visible = false;
  });
  return group;
}

export function createBuildMesh(type, ghostMat = null) {
  initSharedAssets();
  const g = new THREE.Group();
  const white = shared.metalWhite;
  const dark = shared.metalDark;
  const orange = shared.hullOrange;

  if (type === 'hab_main') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 4.4, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xd7e4e8, roughness: 0.38, metalness: 0.45, side: THREE.DoubleSide }));
    body.position.y = 2.4;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), white);
    dome.scale.y = 0.35; dome.position.y = 4.6;
    const bottom = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.0, 0.5, 16), dark);
    bottom.position.y = 0.25;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(4.56, 4.56, 0.36, 16, 1, true), orange);
    band.position.y = 3.9;
    const lightRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.07, 8, 32).rotateX(Math.PI / 2), shared.glowCyan);
    lightRing.position.y = 4.45;
    g.add(body, dome, bottom, band, lightRing);
    // Windows around ring
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 0.15), new THREE.MeshBasicMaterial({ color: 0x3ecfe0, transparent: true, opacity: 0.5 }));
      win.position.set(Math.cos(a) * 4.48, 2.5, Math.sin(a) * 4.48);
      win.rotation.y = -a + Math.PI / 2;
      g.add(win);
    }
    const lamp = new THREE.PointLight(0x7cf6ff, 14, 20); lamp.position.y = 3.5; g.add(lamp);
  } else if (type === 'hab_glass') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.7, 1.1, 32), white);
    base.position.y = 0.55;
    const trim = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.1, 8, 40).rotateX(Math.PI / 2), shared.glowCyan);
    trim.position.y = 1.1;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(5.35, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), shared.glass);
    dome.position.y = 1.05;
    g.add(base, trim, dome);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.25;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(5.38, 0.045, 6, 32, Math.PI), dark);
      arch.position.y = 1.05; arch.rotation.set(0, a, 0);
      g.add(arch);
    }
    // Interior glowing planters
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 1.2), dark);
      bed.position.set(Math.cos(a) * 2.8, 1.35, Math.sin(a) * 2.8);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65, 1), new THREE.MeshStandardMaterial({ color: 0x5dff9c, emissive: 0x1fd46c, emissiveIntensity: 1.2 }));
      bush.position.set(bed.position.x, 1.95, bed.position.z);
      g.add(bed, bush);
    }
  } else if (type === 'airlock') {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 4.2, 8, 1, false).rotateX(Math.PI / 2), white);
    shell.position.y = 2.3;
    for (const z of [-2.1, 2.1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.12, 8, 8), orange);
      ring.position.set(0, 2.3, z);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.05, 6, 24), shared.glowCyan);
      glow.position.set(0, 2.3, z * 1.01);
      g.add(ring, glow);
    }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 4.4), dark);
    floor.position.y = 0.2;
    g.add(shell, floor);
  } else if (type === 'solar') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 3.2, 10), dark);
    pole.position.y = 1.6;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.2), white);
    box.position.y = 0.45;
    g.add(pole, box);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.9), shared.solarMat);
      p.position.set(Math.cos(a) * 1.9, 3.2, Math.sin(a) * 1.9);
      p.rotation.y = -a; p.rotation.z = 0.45;
      g.add(p);
    }
  } else if (type === 'fabricator') {
    const ped = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.3, 1.2), dark);
    ped.position.y = 1.15;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), shared.screenMat);
    scr.position.set(0, 1.5, 0.62);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.8), white);
    tray.position.set(0, 0.65, 0.8);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.08), shared.glowCyan);
    strip.position.set(0, 2.25, 0.63);
    g.add(ped, scr, tray, strip);
  } else if (type === 'medstation') {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.1, 2.8, 8), white);
    pillar.position.y = 1.4;
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.2, 0.1), shared.glowRed);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.1), shared.glowRed);
    cross1.position.set(0, 1.9, 0.85); cross2.position.set(0, 1.9, 0.85);
    g.add(pillar, cross1, cross2);
  } else if (type === 'storage') {
    for (let i = -1; i <= 1; i++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.4, 1.2), i === 0 ? orange : white);
      box.position.set(i * 1.42, 1.2, 0);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.05), shared.glowCyan);
      led.position.set(i * 1.42, 2.0, 0.62);
      g.add(box, led);
    }
  } else if (type === 'beacon') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.9, 0.6, 12), orange);
    base.position.y = 0.3;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 5.2, 8), white);
    pole.position.y = 2.9;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), shared.glowCyan);
    orb.position.y = 5.6;
    const halo = makeGlowSprite(0x57f7ff, 7, 0.85); halo.position.y = 5.6;
    g.add(base, pole, orb, halo);
    g.userData.orb = orb;
  } else if (type === 'rocket_platform') {
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 13.2, 1.8, 8), dark);
    plat.position.y = 0.3;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 11.8, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0x556873, roughness: 0.6, metalness: 0.6 }));
    top.position.y = 1.25;
    const hazard = new THREE.Mesh(new THREE.TorusGeometry(11.6, 0.16, 8, 8).rotateX(Math.PI / 2), shared.glowWarm);
    hazard.position.y = 1.38;
    g.add(plat, top, hazard);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 8, 10), dark);
      leg.position.set(Math.cos(a) * 9, -3.2, Math.sin(a) * 9);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 12, 0.7), i === 0 ? orange : white);
      post.position.set(Math.cos(a) * 9.2, 7, Math.sin(a) * 9.2);
      g.add(leg, post);
    }
  }

  g.traverse(o => { if (o.isMesh && o.material !== shared.glass) { o.castShadow = true; o.receiveShadow = true; } });
  if (ghostMat) ghostify(g, ghostMat);
  return g;
}

export function addRocketStage(platformGroup, stage) {
  initSharedAssets();
  const white = new THREE.MeshStandardMaterial({ color: 0xeaf2f6, roughness: 0.3, metalness: 0.45 });
  const orange = shared.hullOrange;
  const dark = shared.metalDark;
  if (stage >= 2) {
    const old = platformGroup.getObjectByName('rocketBody');
    if (!old) {
      const rg = new THREE.Group();
      rg.name = 'rocketBody';
      const body = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.3, 22, 32), white);
      body.position.y = 13.5;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(3.16, 3.2, 2.2, 32), orange);
      band.position.y = 21;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(3.1, 9.5, 32), white);
      nose.position.y = 29.25;
      const noseTip = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.8, 16), orange);
      noseTip.position.y = 34.4;
      const windowRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.12, 10, 24), dark);
      windowRing.position.set(0, 18.5, 3.15);
      const win = new THREE.Mesh(new THREE.CircleGeometry(0.8, 24), new THREE.MeshBasicMaterial({ color: 0x8ef8ff }));
      win.position.set(0, 18.5, 3.16);
      rg.add(body, band, nose, noseTip, windowRing, win);
      // Fins & boosters
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const finShape = new THREE.Shape();
        finShape.moveTo(0, 0); finShape.lineTo(3.8, -2); finShape.lineTo(3.4, -7); finShape.lineTo(0, -6.5);
        const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.25, bevelEnabled: false }), orange);
        fin.position.set(Math.cos(a) * 3.0, 8.0, Math.sin(a) * 3.0);
        fin.rotation.y = -a + Math.PI / 2;
        fin.rotation.x = 0;
        rg.add(fin);
        const booster = new THREE.Mesh(new THREE.CapsuleGeometry(1.05, 9, 8, 16), orange);
        booster.position.set(Math.cos(a + 0.5) * 4.2, 7.5, Math.sin(a + 0.5) * 4.2);
        rg.add(booster);
      }
      rg.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      platformGroup.add(rg);
    }
  }
  if (stage >= 3) {
    if (!platformGroup.getObjectByName('rocketEngine')) {
      const eg = new THREE.Group();
      eg.name = 'rocketEngine';
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.7, 3.6, 24, 1, true), dark);
      nozzle.position.y = 1.8;
      const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(1.85, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x62fbff }));
      glowDisc.position.y = 2.8;
      const glow = makeGlowSprite(0x5ef8ff, 12, 0.85); glow.position.y = 1.2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.09, 8, 32).rotateX(Math.PI / 2), shared.glowCyan);
      ring.position.y = 4.4;
      const plumeLight = new THREE.PointLight(0x5ef8ff, 30, 45);
      plumeLight.position.y = 1.0;
      eg.add(nozzle, glowDisc, glow, ring, plumeLight);
      platformGroup.add(eg);
    }
  }
  return platformGroup;
}

export function createFlamePlume() {
  const geo = new THREE.ConeGeometry(4.2, 26, 24, 8, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `uniform float uTime; varying vec2 vUv; void main(){ vUv=uv; vec3 p=position; float w=sin(p.y*0.9+uTime*28.0)*0.35+cos(p.y*1.7-uTime*19.0)*0.25; p.xz*=1.0+w*(1.0-uv.y); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; void main(){ float core=pow(vUv.y,1.3); vec3 col=mix(vec3(1.0,0.28,0.05),vec3(0.55,0.96,1.0),pow(vUv.y,3.0)); float a=core*0.85; gl_FragColor=vec4(col,a); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.z = Math.PI; // apex down, wide base? rotate back below
  m.rotation.z = 0;
  m.position.y = -11;
  return m;
}

export function createShipwreck() {
  initSharedAssets();
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ map: shared.panelTex, roughness: 0.82, metalness: 0.22, envMapIntensity: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2730, roughness: 0.6, metalness: 0.65 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xb84c20, roughness: 0.6, metalness: 0.4 });

  const nameTex = makeTexture(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9fb0ba'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c85520'; ctx.fillRect(0, h - 50, w, 28);
    ctx.fillStyle = '#17232d'; ctx.font = 'bold 120px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('ОДИССЕЙ', w / 2, 155);
  });
  const nameMat = new THREE.MeshStandardMaterial({ map: nameTex, roughness: 0.6, metalness: 0.3 });

  // Ship runs along local X: bow at -X, stern at +X
  const sections = [
    { x: -108, r: 17, len: 42 },
    { x: -68, r: 23, len: 38 },
    { x: 62, r: 24, len: 46 },
    { x: 106, r: 26, len: 44 },
  ];
  sections.forEach((s, i) => {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r * 1.04, s.len, 14, 1), hullMat);
    cyl.rotation.z = Math.PI / 2;
    cyl.rotation.x = 0.12;
    cyl.position.set(s.x, 0, 0);
    cyl.scale.set(1, 1, 0.82);
    cyl.castShadow = true; cyl.receiveShadow = true;
    g.add(cyl);
  });

  // Tapered bow & bridge superstructure
  const bow = new THREE.Mesh(new THREE.ConeGeometry(23, 48, 14), hullMat);
  bow.rotation.z = Math.PI / 2; bow.rotation.x = 0.12;
  bow.scale.set(1, 1, 0.82);
  bow.position.set(-148, 0, 0);
  bow.castShadow = true;
  g.add(bow);

  const bridge = new THREE.Group();
  bridge.position.set(-52, 25, 0);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(38, 14, 30), hullMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(26, 11, 22), hullMat);
  b2.position.set(-4, 12, 0);
  const winMat = new THREE.MeshBasicMaterial({ color: 0x8befff });
  const winStrip = new THREE.Mesh(new THREE.BoxGeometry(26.3, 2.1, 22.4), winMat);
  winStrip.position.set(-4, 14, 0);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.4, 38, 8), darkMat);
  tower.position.set(8, 30, 0);
  bridge.add(b1, b2, winStrip, tower);
  bridge.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.add(bridge);

  // Name plates on both sides
  for (const s of [-1, 1]) {
    const np = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), nameMat);
    np.position.set(-70, 4, s * 19.4);
    if (s < 0) np.rotation.y = Math.PI;
    g.add(np);
  }

  // Broken midsection: charred inner hull, full structural bulkheads, torn armor plates & glowing reactor
  const innerHull = new THREE.Mesh(new THREE.CylinderGeometry(17.5, 18.5, 96, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d242c, roughness: 0.85, metalness: 0.4 }));
  innerHull.position.set(-2, -1.5, 0); innerHull.scale.set(1, 1, 0.86);
  g.add(innerHull);
  for (let i = 0; i < 10; i++) {
    const x = -40 + i * 8.8;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(20.5, 0.8, 8, 8), darkMat);
    rib.rotation.y = Math.PI / 2; rib.rotation.x = Math.PI / 8;
    rib.position.set(x, 0, 0);
    g.add(rib);
    if (i % 2 === 0) {
      const armor = new THREE.Mesh(new THREE.BoxGeometry(7.5, 12, 1.1), orangeMat);
      armor.position.set(x + 1.5, 13, (i % 4 === 0 ? 1 : -1) * 16.5);
      armor.rotation.set(0.35, 0.2, 0.3 * (i % 3 - 1));
      g.add(armor);
    }
  }
  const reactor = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 18), new THREE.MeshBasicMaterial({ color: 0x55e8ff }));
  reactor.position.set(-4, -3, 0);
  const reactorGlow = makeGlowSprite(0x45d8ff, 58, 0.85);
  reactorGlow.position.copy(reactor.position);
  const fireGlow = makeGlowSprite(0xff6b28, 70, 0.65);
  fireGlow.position.set(-18, 10, 4);
  const fireLight = new THREE.PointLight(0xff7a30, 400, 150, 1.5);
  fireLight.position.set(-12, 18, 6);
  g.add(reactor, reactorGlow, fireGlow, fireLight);

  // Aft thruster nozzles
  for (const [y, z] of [[4, -13], [4, 13], [-10, 0]]) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 11, 16, 16, 1, true).rotateZ(Math.PI / 2), darkMat);
    nozzle.position.set(132, y, z);
    const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(7.2, 24).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4adfff }));
    glowDisc.position.set(135, y, z);
    const halo = makeGlowSprite(0x3ccfff, 26, 0.55);
    halo.position.set(138, y, z);
    g.add(nozzle, glowDisc, halo);
  }

  // Scattered debris plates near hull
  const rnd = mulberry32(404);
  for (let i = 0; i < 32; i++) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(6 + rnd() * 14, 0.8, 5 + rnd() * 10), i % 3 === 0 ? orangeMat : hullMat);
    plate.position.set(-90 + rnd() * 210, -22 + rnd() * 18, -45 + rnd() * 90);
    plate.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    g.add(plate);
  }

  mergeStaticByMaterial(g);
  g.userData = { fireLight, reactorGlow, fireGlow };
  return g;
}

export function createAlienFacility() {
  initSharedAssets();
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x2a334d, roughness: 0.38, metalness: 0.6 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x3b4b6e, roughness: 0.4, metalness: 0.6 });
  const neon = new THREE.MeshBasicMaterial({ color: 0x4dffe4 });

  for (let i = 0; i < 3; i++) {
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(30 - i * 5, 32 - i * 5, 2.2, 8), i % 2 ? trim : stone);
    plat.position.y = i * 2.1;
    g.add(plat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(28 - i * 5, 0.14, 8, 8).rotateX(Math.PI / 2), neon);
    ring.position.y = i * 2.1 + 1.15;
    g.add(ring);
  }

  // Monumental curved arch pillars
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 17, 3, -4),
      new THREE.Vector3(s * 15, 20, -4),
      new THREE.Vector3(s * 8, 34, -4),
      new THREE.Vector3(s * 2.5, 39, -4),
    ]);
    const pillar = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 2.3, 6, false), stone);
    const stripCurve = new THREE.CatmullRomCurve3(curve.points.map(p => p.clone().add(new THREE.Vector3(-s * 1.6, 0, 1.5))));
    const strip = new THREE.Mesh(new THREE.TubeGeometry(stripCurve, 24, 0.18, 6, false), neon);
    g.add(pillar, strip);
  }

  // Orbiting gyro rings & central artifact cradle
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(7 + i * 2.6, 0.2 - i * 0.04, 8, 64), i === 1 ? neon : trim);
    r.position.set(0, 14, -2);
    r.userData.noMerge = true; g.add(r); rings.push(r);
  }
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 4.2, 5.5, 8), stone);
  ped.position.set(0, 8.5, -2);
  const pedGlow = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.6, 0.25, 8), neon);
  pedGlow.position.set(0, 11.3, -2);
  g.add(ped, pedGlow);

  // Ion core artifact
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 14, -2);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 0), new THREE.MeshBasicMaterial({ color: 0x7ffff0 }));
  const coreShell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 1), new THREE.MeshBasicMaterial({ color: 0x2affe0, wireframe: true, transparent: true, opacity: 0.65 }));
  const halo = makeGlowSprite(0x3affe6, 24, 0.95);
  const coreLight = new THREE.PointLight(0x36ffe3, 90, 70, 1.4);
  coreGroup.add(core, coreShell, halo, coreLight);
  coreGroup.userData.noMerge = true;
  g.add(coreGroup);

  // Outer pylons & terminals
  const terminals = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const px = Math.cos(a) * 22, pz = Math.sin(a) * 22;
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(3.2, 16, 3.2), stone);
    pylon.position.set(px, 12, pz); pylon.rotation.y = -a;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.25, 13, 0.25), neon);
    line.position.set(px * 0.94, 12, pz * 0.94);
    const haloP = makeGlowSprite(0x4dffe4, 14, 0.45); haloP.position.set(px, 20.5, pz);
    g.add(pylon, line, haloP);

    if (i < 2) {
      const term = new THREE.Group();
      const ta = a + 0.4;
      term.position.set(Math.cos(ta) * 27, 6, Math.sin(ta) * 27);
      const box = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), trim);
      const tRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.1, 8, 24), neon);
      const tGlow = makeGlowSprite(0x45ffe0, 11, 0.7);
      term.add(box, tRing, tGlow);
      g.add(term);
      terminals.push(term);
    }
  }

  const point = new THREE.PointLight(0x32e8ff, 140, 95, 1.4);
  point.position.set(0, 26, 0);
  g.add(point);

  mergeStaticByMaterial(g);
  g.userData = { rings, coreGroup, terminals, neon };
  return g;
}

export function createAlienBeam() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0x3effe0) }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv; void main(){ float a=(1.0-vUv.y)*0.16*(0.75+0.25*sin(vUv.y*50.0-uTime*6.0)); gl_FragColor=vec4(uColor,a); }`,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.2, 240, 16, 1, true), mat);
  beam.position.y = 120;
  return beam;
}

export function createStalkerModel() {
  initSharedAssets();
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.12 });
  const parts = [];
  const body = new THREE.SphereGeometry(1, 20, 14);
  body.scale(0.62, 0.56, 2.5);
  // Top olive, belly pale gradient
  const nonIdx = body.index ? body.toNonIndexed() : body;
  nonIdx.deleteAttribute('uv');
  const pos = nonIdx.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(0x4d6448), cBelly = new THREE.Color(0xc7d3bc), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    tmp.copy(cBelly).lerp(cTop, THREE.MathUtils.smoothstep(pos.getY(i), -0.35, 0.35));
    cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  parts.push(nonIdx);

  parts.push(coloredGeo(new THREE.ConeGeometry(0.46, 1.5, 12).rotateX(-Math.PI / 2), 0x556e4d, mat4([0, -0.02, -2.95])));
  // Dorsal & side fins
  parts.push(coloredGeo(new THREE.ConeGeometry(0.7, 1.4, 3).rotateX(-0.35), 0x3c5240, mat4([0, 0.85, 0.3], [0, 0, 0], [0.18, 1, 1.4])));
  for (const s of [-1, 1]) {
    parts.push(coloredGeo(new THREE.ConeGeometry(0.55, 1.6, 3), 0x607d58, mat4([s * 0.85, -0.12, -0.7], [0, 0, s * -1.25], [0.18, 1, 1.6])));
  }
  const bodyMesh = new THREE.Mesh(mergeColored(parts), skinMat);
  g.add(bodyMesh);

  // Teeth ring
  const teeth = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    teeth.push(coloredGeo(new THREE.ConeGeometry(0.045, 0.24, 4), 0xf4fbf0, mat4([Math.cos(a) * 0.3, -0.12 + Math.sin(a) * 0.2, -3.25], [Math.PI * 0.5 * Math.sign(Math.sin(a) || 1), 0, 0])));
  }
  g.add(new THREE.Mesh(mergeColored(teeth), skinMat));

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd84a }));
    eye.position.set(s * 0.34, 0.2, -2.55);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    pupil.position.set(s * 0.41, 0.2, -2.63);
    g.add(eye, pupil);
  }

  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0, 0, 2.3);
  const tailParts = [
    coloredGeo(new THREE.SphereGeometry(1, 12, 10), 0x4d6448, mat4([0, 0, 0.8], [0, 0, 0], [0.32, 0.3, 1.3])),
    coloredGeo(new THREE.ConeGeometry(0.85, 1.8, 3).rotateX(Math.PI / 2), 0x3c5240, mat4([0, 0.3, 2.2], [0, 0, 0], [0.12, 1, 1.2])),
    coloredGeo(new THREE.ConeGeometry(0.75, 1.6, 3).rotateX(-Math.PI / 2), 0x3c5240, mat4([0, -0.2, 2.15], [0, 0, 0], [0.12, 1, 1.1])),
  ];
  tail.add(new THREE.Mesh(mergeColored(tailParts), skinMat));
  g.add(tail);

  g.userData.tail = tail;
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export function createReefbackModel() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x52727a, roughness: 0.7, metalness: 0.05 });
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x5c7265, roughness: 0.82, metalness: 0.08, vertexColors: true });

  const under = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skin);
  under.scale.set(11, 3.8, 15); under.position.y = -2.2;
  g.add(under);

  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), skin);
  head.scale.set(4.5, 3.0, 6.0); head.position.set(0, -2.4, -14.5);
  g.add(head);

  // Barnacle-encrusted dome shell with vertex variation
  const shellGeo = new THREE.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.55).toNonIndexed();
  shellGeo.deleteAttribute('uv');
  const pos = shellGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cA = new THREE.Color(0x476457), cB = new THREE.Color(0x819b75), t = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = noise2(x * 7 + z * 3, z * 7, 77) * 0.06;
    pos.setXYZ(i, x * 14.5 * (1 + n), y * 7.8 * (1 + n), z * 18.5 * (1 + n));
    t.copy(cA).lerp(cB, (Math.sin(x * 13) * Math.cos(z * 11) + 1) * 0.5);
    colors[i * 3] = t.r; colors[i * 3 + 1] = t.g; colors[i * 3 + 2] = t.b;
  }
  shellGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.y = -1.6;
  g.add(shell);

  // Bioluminescent coral clusters on back
  const glows = [];
  const rnd = mulberry32(55);
  for (let i = 0; i < 65; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.86;
    const x = Math.cos(a) * r * 14, z = Math.sin(a) * r * 18;
    const y = Math.sqrt(Math.max(0, 1 - (x * x) / (14.5 * 14.5) - (z * z) / (18.5 * 18.5))) * 7.8 - 1.2;
    glows.push(coloredGeo(new THREE.IcosahedronGeometry(0.35 + rnd() * 0.55, 0), 0x62ffe4, mat4([x, y, z])));
  }
  const glowMesh = new THREE.Mesh(mergeColored(glows), new THREE.MeshBasicMaterial({ vertexColors: true }));
  g.add(glowMesh);

  // Flippers
  const flippers = [];
  const flipGeo = new THREE.SphereGeometry(1, 12, 8);
  flipGeo.scale(7.5, 0.55, 3.2);
  for (const [sx, sz] of [[-1, -7], [1, -7], [-1, 7], [1, 7]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 10, -2.5, sz);
    const f = new THREE.Mesh(flipGeo, skin);
    f.position.x = sx * 5.5;
    pivot.add(f);
    g.add(pivot);
    flippers.push({ pivot, side: sx });
  }
  // Rear tail rudder
  const tailFin = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), skin);
  tailFin.scale.set(6, 0.6, 4); tailFin.position.set(0, -1.8, 16.5);
  g.add(tailFin);
  g.userData.flippers = flippers;
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export function createLeviathanModel() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x12374c, emissive: 0x062c40, emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.92 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x53f7ff });
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14), bodyMat);
  skull.scale.set(0.85, 0.75, 1.8);
  head.add(skull);
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.38, 5.5, 8).rotateX(-Math.PI / 2 - 0.25), glowMat);
    horn.position.set(s * 1.4, 1.2, -3.4);
    const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.4, 4.4, 6).rotateX(-Math.PI / 2 + 0.35), bodyMat);
    jaw.position.set(s * 1.3, -1.4, -3.0);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), new THREE.MeshBasicMaterial({ color: 0xb8ffff }));
    eye.position.set(s * 1.6, 0.5, -2.6);
    const whiskerCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 1.8, -0.4, -3.5), new THREE.Vector3(s * 4.5, -2, -8), new THREE.Vector3(s * 6.5, -4, -14)]);
    const whisker = new THREE.Mesh(new THREE.TubeGeometry(whiskerCurve, 16, 0.07, 5), glowMat);
    head.add(horn, jaw, eye, whisker);
  }
  g.add(head);

  const segments = [];
  const segGeo = new THREE.SphereGeometry(1, 14, 10);
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const r = 2.2 * Math.sin(Math.PI * (0.18 + t * 0.76)) + 0.28 * (1 - t);
    const sg = new THREE.Group();
    const m = new THREE.Mesh(segGeo, bodyMat);
    m.scale.set(r * 0.85, r * 0.78, 1.45);
    sg.add(m);
    if (i % 2 === 0) {
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, 0.06, 6, 18), glowMat);
      stripe.rotation.y = 0;
      sg.add(stripe);
    }
    const finH = r * (1.2 - t * 0.6);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.7, finH * 1.8, 3), bodyMat);
    fin.position.y = r * 0.75 + finH * 0.45;
    sg.add(fin);
    g.add(sg);
    segments.push(sg);
  }
  g.userData = { head, segments };
  return g;
}

export function createJellyfishModel() {
  const g = new THREE.Group();
  const bellMat = new THREE.MeshStandardMaterial({ color: 0x5ee8ff, emissive: 0x2db8ff, emissiveIntensity: 1.3, transparent: true, opacity: 0.62, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), bellMat);
  g.add(bell);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 8), new THREE.MeshBasicMaterial({ color: 0xd5ffff }));
  core.position.y = 0.6;
  g.add(core);
  const tentMat = new THREE.MeshBasicMaterial({ color: 0x75e8ff, transparent: true, opacity: 0.55 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pts = [];
    for (let k = 0; k < 6; k++) pts.push(new THREE.Vector3(Math.cos(a) * (1.2 - k * 0.08) + Math.sin(k * 1.4 + i) * 0.25, -k * 1.1, Math.sin(a) * (1.2 - k * 0.08)));
    const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.035, 4), tentMat);
    g.add(t);
  }
  const halo = makeGlowSprite(0x43d9ff, 11, 0.42);
  halo.position.y = 0.5;
  g.add(halo);
  return g;
}

export function createGasopodModel() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9db86e, roughness: 0.5, metalness: 0.1, transparent: true, opacity: 0.88 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 14), mat);
  body.scale.set(1, 0.85, 1.35);
  g.add(body);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const sac = new THREE.Mesh(new THREE.SphereGeometry(1.7, 16, 12), new THREE.MeshStandardMaterial({ color: 0xc4d67b, emissive: 0x586a1c, emissiveIntensity: 0.4, roughness: 0.4 }));
    sac.position.set(Math.cos(a) * 2.6, 0.9, Math.sin(a) * 2.2 - 0.5);
    g.add(sac);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tent = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.03, 2.6, 5), mat);
    tent.position.set(Math.cos(a) * 1.5, -2.2, Math.sin(a) * 1.8);
    g.add(tent);
  }
  return g;
}

export function createFragmentModel() {
  const g = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0xcddce3, roughness: 0.45, metalness: 0.55 });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 2.6), hull);
  panel.rotation.set(0.3, 0.4, 0.2);
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.8, 12).rotateZ(Math.PI / 2), shared.orange || new THREE.MeshStandardMaterial({ color: 0xe87424 }));
  pod.position.set(0.8, 0.4, -0.6);
  pod.rotation.y = 0.5;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff9d38 }));
  beacon.position.set(0, 1.1, 0);
  const halo = makeGlowSprite(0xff8c2a, 12, 0.85);
  halo.position.copy(beacon.position);
  mergeStaticByMaterial(g);
  g.userData = { halo };
  return g;
}

// ——— Procedural flora & mineral geometries (vertex colored, instanced) ———

export function tubeCoralGeo() {
  const list = [];
  const cols = [0xff5f8f, 0xff8a52, 0xb05cff, 0x48d7d0];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7, r = i === 0 ? 0 : 0.65;
    const h = 2.2 + (i % 3) * 1.1;
    const rad = 0.42 - i * 0.04;
    const c = cols[i % cols.length];
    const tube = new THREE.CylinderGeometry(rad, rad * 1.25, h, 8, 1, true);
    list.push(coloredGeo(tube, c, mat4([Math.cos(a) * r, h / 2, Math.sin(a) * r], [Math.sin(a) * 0.16, 0, Math.cos(a) * 0.16])));
    const rim = new THREE.CylinderGeometry(rad * 1.08, rad * 1.05, 0.18, 8, 1, true);
    list.push(coloredGeo(rim, 0xffc4d8, mat4([Math.cos(a) * r, h, Math.sin(a) * r])));
  }
  return mergeColored(list);
}

export function brainCoralGeo() {
  const g = new THREE.SphereGeometry(1.6, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const bump = 1 + Math.sin(x * 9) * Math.cos(z * 9) * 0.07 + noise2(x * 4, z * 4, 21) * 0.06;
    p.setXYZ(i, x * bump, y * 0.72 * bump, z * bump);
  }
  g.computeVertexNormals();
  const c = coloredGeo(g, 0x6ad8b2);
  const base = coloredGeo(new THREE.CylinderGeometry(1.5, 1.8, 0.5, 9), 0x3f7d74, mat4([0, 0.15, 0]));
  return mergeColored([c, base]);
}

export function fanCoralGeo() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * 0.12 + (i / steps) * Math.PI * 0.76;
    const r = 2.6 + Math.sin(i * 3.1) * 0.25;
    shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.lineTo(0, 0);
  const g = new THREE.ShapeGeometry(shape);
  // Curve fan slightly outward
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 0.8) * 0.35);
  g.computeVertexNormals();
  return mergeColored([
    coloredGeo(g, 0xff4778, mat4([0, 0.5, 0])),
    coloredGeo(new THREE.CylinderGeometry(0.12, 0.22, 0.9, 6), 0x7c2d4a, mat4([0, 0.4, 0])),
  ]);
}

// coloredGeo overwrites colors; build colored leaf directly without overwrite
function lanceLeaf(w, h, hex, yaw, tilt, pos) {
  const posArr = [];
  const base = [0, 0, 0], l = [-w, h * 0.4, 0.05], r = [w, h * 0.4, 0.05], mid = [0, h * 0.46, 0.12], tip = [0, h, 0.0];
  posArr.push(...base, ...l, ...mid, ...base, ...mid, ...r, ...l, ...tip, ...mid, ...mid, ...tip, ...r);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.computeVertexNormals();
  g.deleteAttribute('normal');
  const m = mat4(pos, [tilt, yaw, 0]);
  g.applyMatrix4(m);
  g.computeVertexNormals();
  const cols = new Float32Array(posArr.length);
  const c = new THREE.Color(hex);
  for (let i = 0; i < posArr.length / 3; i++) {
    const yFactor = clamp(posArr[i * 3 + 1] / h, 0, 1);
    cols[i * 3] = c.r * (0.75 + yFactor * 0.45); cols[i * 3 + 1] = c.g * (0.8 + yFactor * 0.35); cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

export function kelpGeo() {
  const parts = [];
  const ribbon = new THREE.PlaneGeometry(0.42, 20, 1, 12);
  ribbon.translate(0, 10, 0);
  const p = ribbon.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const cBase = new THREE.Color(0x2f5c2a), cTop = new THREE.Color(0x7ea63c), tc = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) * (1 - y / 23) + Math.sin(y * 0.25) * 0.55);
    p.setZ(i, Math.sin(y * 0.38 + p.getX(i)) * 0.22);
    tc.copy(cBase).lerp(cTop, y / 20);
    cols[i * 3] = tc.r; cols[i * 3 + 1] = tc.g; cols[i * 3 + 2] = tc.b;
  }
  ribbon.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const rNon = ribbon.toNonIndexed(); rNon.deleteAttribute('uv');
  parts.push(rNon);
  for (let i = 0; i < 9; i++) {
    const y = 1.8 + i * 2.05;
    const a = i * 2.4;
    const s = 0.85 + (i % 3) * 0.15;
    parts.push(lanceLeaf(0.34 * s, 3.1 * s, i % 2 ? 0x5d8f35 : 0x4c7d2e, a, 0.95, [Math.sin(y * 0.25) * 0.45, y, 0]));
  }
  return mergeColored(parts);
}

export function mushroomStemGeo() {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.4, 2.6, 0), new THREE.Vector3(0, 6.4, 0)]);
  const tube = new THREE.TubeGeometry(curve, 6, 0.48, 6, false);
  return mergeColored([coloredGeo(tube, 0xa6d5cf)]);
}

export function mushroomCapGeo() {
  const cap = new THREE.SphereGeometry(3.8, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.48);
  const p = cap.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const c1 = new THREE.Color(0x3c2375), c2 = new THREE.Color(0x62f2e4), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const spot = Math.sin(x * 2.7) * Math.sin(z * 2.9) > 0.82 ? 1 : 0;
    t.copy(c1).lerp(c2, spot * 0.95);
    cols[i * 3] = t.r; cols[i * 3 + 1] = t.g; cols[i * 3 + 2] = t.b;
    p.setY(i, y * 0.52);
  }
  cap.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  cap.computeVertexNormals();
  const nc = cap.toNonIndexed(); nc.deleteAttribute('uv');
  const gills = new THREE.CircleGeometry(3.6, 10).rotateX(Math.PI / 2);
  return mergeColored([nc, coloredGeo(gills, 0x39d8d8, mat4([0, 0.06, 0]))]);
}

export function acidMushroomGeo() {
  const stem = coloredGeo(new THREE.CylinderGeometry(0.32, 0.46, 1.3, 6), 0xc7b3de, mat4([0, 0.65, 0]));
  const cap = coloredGeo(new THREE.SphereGeometry(1.15, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), 0x9b35ff, mat4([0, 1.25, 0], [0, 0, 0], [1, 0.8, 1]));
  const ring = coloredGeo(new THREE.CylinderGeometry(0.92, 0.86, 0.12, 8, 1, true), 0x5effc8, mat4([0, 1.32, 0]));
  return mergeColored([stem, cap, ring]);
}

export function rockGeo(seed = 1, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const s = 1 + noise2(x * 1.8 + seed, z * 1.8 + y * 2.1, seed) * 0.28;
    p.setXYZ(i, x * s, y * s * 0.78, z * s);
  }
  g.computeVertexNormals();
  return g;
}

export function outcropGeo(type) {
  const baseColor = type === 'limestone' ? 0x777e82 : type === 'sandstone' ? 0x9c8062 : 0x3d4754;
  const oreColor = type === 'limestone' ? 0xc99b63 : type === 'sandstone' ? 0xe3cf8b : 0x8cd6ff;
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    parts.push(coloredGeo(rockGeo(10 + i + type.length, 0), baseColor, mat4([Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55], [i, i * 0.4, 0], [0.9 - i * 0.08, 0.85, 0.85])));
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3 + 0.4;
    parts.push(coloredGeo(new THREE.OctahedronGeometry(0.24, 0), oreColor, mat4([Math.cos(a) * 0.8, 0.65 + (i % 2) * 0.35, Math.sin(a) * 0.8], [0.4, a, 0.2])));
  }
  return mergeColored(parts);
}

export function quartzGeo() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6;
    const h = 1.5 + (i % 2) * 0.9;
    const body = new THREE.CylinderGeometry(0.22, 0.26, h, 6).translate(0, h / 2, 0);
    const tip = new THREE.ConeGeometry(0.22, 0.5, 6).translate(0, h + 0.25, 0);
    const merged = mergeColored([coloredGeo(body, 0xd9fbff), coloredGeo(tip, 0x8beaff)]);
    parts.push(coloredGeo(merged, 0xd9fbff, mat4([Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35], [Math.sin(a) * 0.32, a, Math.cos(a) * 0.25])));
  }
  return mergeColored(parts);
}

export function salvageGeo() {
  const g1 = coloredGeo(new THREE.BoxGeometry(2.4, 0.18, 1.3), 0xaec2cf, mat4([0, 0.3, 0], [0.2, 0.4, 0.35]));
  const g2 = coloredGeo(new THREE.BoxGeometry(1.8, 0.16, 0.8), 0xc87538, mat4([0.4, 0.55, 0.2], [-0.3, -0.5, -0.2]));
  const band = coloredGeo(new THREE.BoxGeometry(0.5, 0.24, 1.34), 0x6d7d88, mat4([-0.3, 0.3, 0], [0.2, 0.4, 0.35]));
  return mergeColored([g1, g2, band]);
}

export function fishGeo() {
  const body = new THREE.SphereGeometry(1, 8, 6).toNonIndexed();
  body.deleteAttribute('uv');
  const p = body.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const cTop = new THREE.Color(0x1c83b8), cBelly = new THREE.Color(0xc5f5ff), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x * 0.28, y * 0.42, z * 1.15);
    t.copy(cBelly).lerp(cTop, THREE.MathUtils.clamp(y + 0.5, 0, 1));
    cols[i * 3] = t.r; cols[i * 3 + 1] = t.g; cols[i * 3 + 2] = t.b;
  }
  body.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  body.computeVertexNormals();
  const tail = coloredGeo(new THREE.ConeGeometry(0.42, 0.7, 3).rotateX(-Math.PI / 2), 0x3fb9d6, mat4([0, 0, 1.35], [0, 0, 0], [0.2, 1, 1]));
  const fin = coloredGeo(new THREE.ConeGeometry(0.25, 0.5, 3), 0x63d7e8, mat4([0, 0.45, 0], [-0.5, 0, 0], [0.2, 1, 1.3]));
  return mergeColored([body, tail, fin]);
}

export function createLeviathanFast() {
  const group = new THREE.Group();
  const N = 24;
  const bodyParts = [];
  const ell = new THREE.SphereGeometry(1, 14, 10).toNonIndexed(); ell.deleteAttribute('uv');
  bodyParts.push(coloredGeo(ell, 0x163f56, mat4([0, 0, 0], [0, 0, 0], [0.82, 0.78, 1.65])));
  const fin = new THREE.ConeGeometry(0.55, 1.6, 3).toNonIndexed();
  bodyParts.push(coloredGeo(fin, 0x1d5d78, mat4([0, 1.05, 0.1], [-0.25, 0, 0], [0.25, 1, 1.4])));
  for (const s of [-1, 1]) {
    const sideFin = new THREE.ConeGeometry(0.4, 1.5, 3).toNonIndexed();
    bodyParts.push(coloredGeo(sideFin, 0x1d5d78, mat4([s * 0.9, -0.15, 0], [0, 0, s * -1.2], [0.2, 1, 1.3])));
  }
  const segGeo = mergeColored(bodyParts);
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x062c40, emissiveIntensity: 0.6, roughness: 0.32, metalness: 0.25, transparent: true, opacity: 0.94 });
  const bodyInst = new THREE.InstancedMesh(segGeo, bodyMat, N);
  bodyInst.frustumCulled = false;

  const glowParts = [];
  glowParts.push(coloredGeo(new THREE.TorusGeometry(0.83, 0.03, 5, 16), 0x6ffcff, mat4([0, 0, 0], [0, 0, 0], [1, 0.94, 1])));
  for (const s of [-1, 1]) glowParts.push(coloredGeo(new THREE.SphereGeometry(0.1, 6, 5), 0xbfffff, mat4([s * 0.82, 0.2, -0.4])));
  const glowInst = new THREE.InstancedMesh(mergeColored(glowParts), new THREE.MeshBasicMaterial({ vertexColors: true }), N);
  glowInst.frustumCulled = false;

  const head = new THREE.Group();
  const headParts = [coloredGeo(new THREE.SphereGeometry(2.4, 18, 12), 0x163f56, mat4([0, 0, 0], [0, 0, 0], [0.85, 0.72, 1.7]))];
  for (const s of [-1, 1]) {
    headParts.push(coloredGeo(new THREE.ConeGeometry(0.35, 5.2, 7).rotateX(-Math.PI / 2 - 0.22), 0x1d5d78, mat4([s * 1.35, 1.1, -3.3])));
    headParts.push(coloredGeo(new THREE.ConeGeometry(0.32, 4.0, 6).rotateX(-Math.PI / 2 + 0.3), 0x0e2c3e, mat4([s * 1.2, -1.3, -2.9])));
  }
  const skull = new THREE.Mesh(mergeColored(headParts), bodyMat);
  head.add(skull);
  const gParts = [];
  for (const s of [-1, 1]) {
    gParts.push(coloredGeo(new THREE.SphereGeometry(0.32, 8, 6), 0xd5ffff, mat4([s * 1.5, 0.45, -2.5])));
    const wCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 1.6, -0.4, -3.4), new THREE.Vector3(s * 4.2, -2.0, -8.5), new THREE.Vector3(s * 6.2, -4.2, -15)]);
    gParts.push(coloredGeo(new THREE.TubeGeometry(wCurve, 14, 0.06, 4), 0x53f7ff));
  }
  head.add(new THREE.Mesh(mergeColored(gParts), new THREE.MeshBasicMaterial({ vertexColors: true })));
  group.add(head, bodyInst, glowInst);
  group.userData = { head, bodyInst, glowInst, N };
  return group;
}

export function jellyInstGeo() {
  const parts = [];
  const bell = new THREE.SphereGeometry(1.6, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.55);
  parts.push(coloredGeo(bell, 0x55e8ff));
  parts.push(coloredGeo(new THREE.SphereGeometry(0.62, 10, 7), 0xd6ffff, mat4([0, 0.55, 0])));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 1.15, -0.1, Math.sin(a) * 1.15),
      new THREE.Vector3(Math.cos(a) * 0.9 + 0.25, -2.4, Math.sin(a) * 0.9),
      new THREE.Vector3(Math.cos(a) * 0.7 - 0.2, -5.2, Math.sin(a) * 0.7 + 0.2),
    ]);
    parts.push(coloredGeo(new THREE.TubeGeometry(curve, 5, 0.045, 3), 0x75e8ff));
  }
  return mergeColored(parts);
}

export function gasopodInstGeo() {
  const parts = [];
  parts.push(coloredGeo(new THREE.SphereGeometry(2.3, 14, 10), 0x9db86e, mat4([0, 0, 0], [0, 0, 0], [1, 0.85, 1.3])));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    parts.push(coloredGeo(new THREE.SphereGeometry(1.65, 12, 9), 0xc6dd7d, mat4([Math.cos(a) * 2.5, 0.9, Math.sin(a) * 2.1])));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(coloredGeo(new THREE.CylinderGeometry(0.09, 0.03, 2.6, 5), 0x8ea45c, mat4([Math.cos(a) * 1.4, -2.2, Math.sin(a) * 1.6])));
  }
  return mergeColored(parts);
}
