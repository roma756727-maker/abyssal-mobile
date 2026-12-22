import * as THREE from 'three';
import {
  createStalkerModel, createReefbackModel, createLeviathanFast,
  jellyInstGeo, gasopodInstGeo, fishGeo, makeGlowSprite,
} from './models.js';
import { mulberry32, clamp } from './noise.js';

const _dummy = new THREE.Object3D();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class Ecosystem {
  constructor(scene, world, callbacks) {
    this.scene = scene;
    this.world = world;
    this.cb = callbacks; // {damagePlayer, damageVehicle, sound, notify, shake}
    this.rand = mulberry32(9182);
    this.time = 0;

    this.setupSchools();
    this.setupCatchables();
    this.setupStalkers();
    this.setupJelliesAndGas();
    this.setupLeviathans();

    // Gas clouds pool
    this.gasClouds = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xb8d86a, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.gasClouds.push({ mesh: m, active: false, life: 0, max: 10, r: 1, pos: m.position });
    }
    this.gasCursor = 0;
  }

  setupSchools() {
    this.schools = [];
    for (let s = 0; s < 16; s++) {
      const a = this.rand() * Math.PI * 2, r = 20 + this.rand() * 260;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const floor = this.world.height(x, z);
      const y = Math.min(-6, floor + 8 + this.rand() * 16);
      this.schools.push({ center: new THREE.Vector3(x, y, z), target: new THREE.Vector3(x, y, z), retarget: this.rand() * 8, phase: this.rand() * 10 });
    }
    this.fishPerSchool = 18;
    const total = this.schools.length * this.fishPerSchool;
    this.schoolMesh = new THREE.InstancedMesh(fishGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.45 }), total);
    this.schoolMesh.frustumCulled = false;
    this.scene.add(this.schoolMesh);
    this.schoolOffsets = [];
    for (let i = 0; i < total; i++) {
      this.schoolOffsets.push({
        a: this.rand() * Math.PI * 2, r: 1.5 + this.rand() * 6, y: (this.rand() - 0.5) * 4, speed: 0.8 + this.rand() * 0.7, phase: this.rand() * 6.28,
      });
    }
  }

  setupCatchables() {
    this.catchables = [];
    const N = 64;
    this.catchMesh = new THREE.InstancedMesh(fishGeo(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.35 }), N);
    this.catchMesh.frustumCulled = false;
    const c1 = new THREE.Color(0x55c8ff), c2 = new THREE.Color(0x8df5d0);
    for (let i = 0; i < N; i++) {
      let x, z;
      if (i < 28) { const a = this.rand() * 6.28, r = 14 + this.rand() * 70; x = Math.cos(a) * r; z = Math.sin(a) * r; }
      else { const a = this.rand() * 6.28, r = 40 + this.rand() * 210; x = Math.cos(a) * r; z = Math.sin(a) * r; }
      const y = Math.max(this.world.height(x, z) + 3, -26 + this.rand() * 14);
      const type = i % 3 === 2 ? 'bladderfish' : 'peeper';
      const c = { index: i, pos: new THREE.Vector3(x, y, z), home: new THREE.Vector3(x, y, z), phase: this.rand() * 6.28, type, active: true, respawn: 0 };
      this.catchables.push(c);
      this.catchMesh.setColorAt(i, type === 'peeper' ? c1 : c2);
    }
    this.catchMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.catchMesh);
  }

  setupStalkers() {
    this.stalkers = [];
    const spots = [[-45, 118], [-95, 155], [-28, 185], [-130, 110], [60, 160], [125, 135], [-165, 70], [190, 110]];
    spots.forEach(([x, z], i) => {
      const m = createStalkerModel();
      const y = Math.min(-14, this.world.height(x, z) + 8);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.stalkers.push({
        mesh: m, pos: m.position, home: new THREE.Vector3(x, y, z), target: new THREE.Vector3(x, y, z),
        yaw: this.rand() * 6.28, state: 'patrol', timer: 2 + this.rand() * 4, biteCd: 0, hp: 4, fleeT: 0, phase: i * 1.7, aggro: false,
      });
    });
  }

  setupJelliesAndGas() {
    this.jellies = [];
    this.jellyMesh = new THREE.InstancedMesh(jellyInstGeo(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }), 42);
    this.jellyMesh.frustumCulled = false;
    for (let i = 0; i < 42; i++) {
      const mush = i < 28;
      const x = mush ? 230 + (this.rand() - 0.5) * 200 : -60 + (this.rand() - 0.5) * 200;
      const z = mush ? 55 + (this.rand() - 0.5) * 200 : -160 + (this.rand() - 0.5) * 160;
      const y = Math.min(-18, this.world.height(x, z) + 10 + this.rand() * 28);
      this.jellies.push({ pos: new THREE.Vector3(x, y, z), baseY: y, phase: this.rand() * 6.28, s: 0.7 + this.rand() * 0.9 });
    }
    this.scene.add(this.jellyMesh);

    this.gasopods = [];
    this.gasMesh = new THREE.InstancedMesh(gasopodInstGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), 10);
    this.gasMesh.frustumCulled = false;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, r = 120 + this.rand() * 150;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = Math.min(-16, this.world.height(x, z) + 12 + this.rand() * 14);
      this.gasopods.push({ pos: new THREE.Vector3(x, y, z), home: new THREE.Vector3(x, y, z), phase: this.rand() * 6.28, cd: 0 });
    }
    this.scene.add(this.gasMesh);
  }

  setupLeviathans() {
    this.reefbacks = [];
    const rbConfigs = [
      { center: new THREE.Vector3(-20, -19, 30), radius: 95, speed: 0.024, phase: 0.7 },
      { center: new THREE.Vector3(120, -32, -40), radius: 145, speed: -0.018, phase: 3.2 },
    ];
    rbConfigs.forEach((c, i) => {
      const model = createReefbackModel();
      this.scene.add(model);
      this.reefbacks.push({ ...c, mesh: model, angle: c.phase, pos: model.position, songT: 14 + i * 20, hitRadius: 16, label: 'Рифоспин (мирный левиафан)', scanId: 'reefback' });
    });

    this.leviathans = [];
    const levConfigs = [
      { home: new THREE.Vector3(-170, -135, -215), range: 85, phase: 0 },
      { home: new THREE.Vector3(135, -185, -475), range: 105, phase: 2.4 },
    ];
    levConfigs.forEach((c, i) => {
      const model = createLeviathanFast();
      this.scene.add(model);
      const pos = c.home.clone().add(new THREE.Vector3(30, 0, 20));
      const pts = [];
      for (let k = 0; k < model.userData.N + 1; k++) pts.push(pos.clone().add(new THREE.Vector3(0, 0, k * 2.1)));
      this.leviathans.push({
        mesh: model, pos: model.userData.head.position.copy(pos), dir: new THREE.Vector3(0, 0, -1),
        home: c.home, range: c.range, angle: c.phase, target: c.home.clone(), retarget: 0,
        trail: pts, aggro: false, aggroHeat: 0, biteCd: 3, calmT: 0, roarT: 0,
        hitRadius: 5.0, label: 'Призрак бездны — Левиафан', scanId: 'leviathan', provokedT: 0,
      });
    });
    this.leviathanAlertCooldown = 0;
  }

  spawnGasCloud(pos) {
    const c = this.gasClouds[this.gasCursor];
    this.gasCursor = (this.gasCursor + 1) % this.gasClouds.length;
    c.active = true; c.life = 0; c.max = 9; c.r = 1.5;
    c.pos.copy(pos);
    c.mesh.visible = true;
  }

  catchFish(c) {
    if (!c || !c.active) return null;
    c.active = false; c.respawn = 95;
    _dummy.position.copy(c.pos); _dummy.scale.setScalar(0); _dummy.updateMatrix();
    this.catchMesh.setMatrixAt(c.index, _dummy.matrix);
    this.catchMesh.instanceMatrix.needsUpdate = true;
    return c.type;
  }

  // Knife / melee strike against creatures near crosshair
  strike(camPos, camDir, reach = 5.8, damage = 1) {
    let best = null, bestT = reach;
    for (const s of this.stalkers) {
      _v1.subVectors(s.pos, camPos);
      const t = _v1.dot(camDir);
      if (t > 0 && t < bestT && _v1.lengthSq() - t * t < 3.6) { best = { kind: 'stalker', ref: s }; bestT = t; }
    }
    for (const l of this.leviathans) {
      _v1.subVectors(l.pos, camPos);
      const t = _v1.dot(camDir);
      if (t > 0 && t < bestT + 3 && _v1.lengthSq() - t * t < 16) { best = { kind: 'leviathan', ref: l }; bestT = Math.min(bestT, t); }
    }
    for (const c of this.catchables) {
      if (!c.active) continue;
      _v1.subVectors(c.pos, camPos);
      const t = _v1.dot(camDir);
      if (t > 0 && t < bestT && _v1.lengthSq() - t * t < 1.5) { best = { kind: 'fish', ref: c }; bestT = t; }
    }
    if (!best) return null;
    if (best.kind === 'fish') {
      const type = this.catchFish(best.ref);
      return { kind: 'fish', item: type };
    }
    if (best.kind === 'stalker') {
      const s = best.ref;
      s.hp -= damage; s.fleeT = 6; s.state = 'flee'; s.aggro = false;
      this.cb.sound.knife();
      if (s.hp <= 0) { s.hp = 4; s.home.add(new THREE.Vector3(20, 0, 20)); }
      return { kind: 'stalker' };
    }
    if (best.kind === 'leviathan') {
      best.ref.provokedT = 12;
      return { kind: 'leviathan' };
    }
    return null;
  }

  perimeterShock(origin, radius = 22) {
    let count = 0;
    for (const s of this.stalkers) {
      if (s.pos.distanceTo(origin) < radius) { s.fleeT = 9; s.state = 'flee'; s.aggro = false; count++; }
    }
    for (const l of this.leviathans) {
      if (l.pos.distanceTo(origin) < radius * 1.3) { l.calmT = 10; l.aggro = false; l.provokedT = 0; count++; }
    }
    this.world.spawnBubbles(origin, 40, 5, 4);
    return count;
  }

  getAimTarget(camPos, camDir, maxDist = 22) {
    let best = null, bestScore = 1e9;
    const consider = (pos, radius, data) => {
      _v1.subVectors(pos, camPos);
      const t = _v1.dot(camDir);
      if (t <= 0.5 || t > maxDist) return;
      const perpSq = _v1.lengthSq() - t * t;
      if (perpSq > radius * radius) return;
      const score = t + Math.sqrt(perpSq) * 3;
      if (score < bestScore) { bestScore = score; best = { ...data, x: pos.x, y: pos.y, z: pos.z, distance: t, markerScale: Math.max(1.2, radius * 1.1) }; }
    };
    for (const c of this.catchables) if (c.active) consider(c.pos, 1.3, { kind: 'catch_fish', ref: c, label: c.type === 'peeper' ? 'Окоед' : 'Пузырёк (водяная рыба)', scanId: c.type, verb: 'Поймать рыбу', interactable: true });
    for (const s of this.stalkers) consider(s.pos, 3.4, { kind: 'scan_only', label: 'Сталкер — хищник', scanId: 'stalker', verb: 'Держите дистанцию' });
    for (const j of this.jellies) consider(j.pos, 2.4 * j.s, { kind: 'scan_only', label: 'Медуза-фонарь', scanId: 'jellyfish' });
    for (const g of this.gasopods) consider(g.pos, 4.2, { kind: 'scan_only', label: 'Газовый скиталец', scanId: 'gasopod' });
    for (const r of this.reefbacks) consider(r.pos, 15, { kind: 'scan_only', label: r.label, scanId: r.scanId });
    for (const l of this.leviathans) consider(l.pos, 6.5, { kind: 'scan_only', label: l.label, scanId: l.scanId });
    return best;
  }

  update(dt, t, playerPos, playerInVehicle, seamothPos, paused) {
    if (paused) return;
    this.time = t;
    const envDanger = { value: 0 };

    // Schools — reuse loop over school offsets
    let idx = 0;
    for (let s = 0; s < this.schools.length; s++) {
      const sc = this.schools[s];
      sc.retarget -= dt;
      if (sc.retarget <= 0) {
        sc.retarget = 9 + this.rand() * 10;
        const nx = sc.center.x + (this.rand() - 0.5) * 70, nz = sc.center.z + (this.rand() - 0.5) * 70;
        const r = Math.hypot(nx, nz);
        const cl = r > 310 ? 310 / r : 1;
        const tx = nx * cl, tz = nz * cl;
        const fl = this.world.height(tx, tz);
        sc.target.set(tx, Math.min(-5, fl + 8 + this.rand() * 18), tz);
      }
      _v1.subVectors(sc.target, sc.center);
      if (_v1.lengthSq() > 1) { _v1.normalize().multiplyScalar(dt * 3.2); sc.center.add(_v1); }
      for (let k = 0; k < this.fishPerSchool; k++) {
        const o = this.schoolOffsets[idx];
        const a = o.a + t * o.speed * 0.55;
        const px = sc.center.x + Math.cos(a) * o.r;
        const py = sc.center.y + o.y + Math.sin(t * 1.4 + o.phase) * 0.6;
        const pz = sc.center.z + Math.sin(a) * o.r;
        _dummy.position.set(px, py, pz);
        // Heading tangent to swirl
        _v2.set(px + Math.sin(a), py, pz - Math.cos(a));
        _dummy.lookAt(_v2);
        _dummy.scale.setScalar(0.62 + (k % 4) * 0.08);
        _dummy.updateMatrix();
        this.schoolMesh.setMatrixAt(idx, _dummy.matrix);
        idx++;
      }
    }
    this.schoolMesh.instanceMatrix.needsUpdate = true;

    // Catchable fish swim around home and flee from close player
    for (const c of this.catchables) {
      if (!c.active) {
        c.respawn -= dt;
        if (c.respawn <= 0 && c.home.distanceTo(playerPos) > 25) {
          c.active = true; c.pos.copy(c.home);
        }
        continue;
      }
      const tt = t * 0.7 + c.phase;
      _v1.set(c.home.x + Math.cos(tt) * 5.5 - c.pos.x, c.home.y + Math.sin(tt * 1.3) * 1.8 - c.pos.y, c.home.z + Math.sin(tt) * 5.5 - c.pos.z);
      const dPlayer = c.pos.distanceTo(playerPos);
      if (dPlayer < 8) {
        _v2.subVectors(c.pos, playerPos).normalize().multiplyScalar(10);
        _v1.add(_v2);
      }
      _v1.multiplyScalar(Math.min(1, dt * 2.2));
      c.pos.add(_v1);
      const floor = this.world.height(c.pos.x, c.pos.z) + 1.5;
      if (c.pos.y < floor) c.pos.y = floor;
      _dummy.position.copy(c.pos);
      if (_v1.lengthSq() > 0.00001) { _v2.copy(c.pos).add(_v1); _dummy.lookAt(_v2); _dummy.rotateY(Math.PI); }
      _dummy.scale.setScalar(c.type === 'peeper' ? 0.95 : 1.15);
      _dummy.updateMatrix();
      this.catchMesh.setMatrixAt(c.index, _dummy.matrix);
    }
    this.catchMesh.instanceMatrix.needsUpdate = true;

    // Stalkers AI
    for (const s of this.stalkers) {
      s.biteCd = Math.max(0, s.biteCd - dt);
      const playerTarget = playerInVehicle ? seamothPos : playerPos;
      const distP = s.pos.distanceTo(playerTarget);
      s.timer -= dt;
      if (s.fleeT > 0) {
        s.fleeT -= dt; s.state = 'flee'; s.aggro = false;
      } else if (s.hp < 4 && s.state !== 'flee') {
        s.hp = Math.min(4, s.hp + dt * 0.08);
      }
      if (s.fleeT <= 0 && distP < (playerInVehicle ? 22 : 27) && s.pos.y < -6) {
        s.state = 'chase';
        if (!s.aggro && distP < 24) { s.aggro = true; this.cb.onPredatorSpot && this.cb.onPredatorSpot('stalker'); }
      } else if (s.fleeT <= 0 && s.state === 'chase' && distP > 40) {
        s.state = 'patrol'; s.aggro = false; s.timer = 0;
      }

      if (s.state === 'chase') {
        s.target.copy(playerTarget);
        const speed = 7.8;
        this.moveToward(s, s.target, speed, dt, t);
        if (distP < (playerInVehicle ? 5.2 : 3.6) && s.biteCd <= 0) {
          s.biteCd = 2.0;
          if (playerInVehicle) this.cb.damageVehicle(7, 'Атака сталкера');
          else this.cb.damagePlayer(13, 'Атака сталкера', playerTarget);
          this.cb.sound.hurt();
        }
      } else if (s.state === 'flee') {
        _v2.subVectors(s.pos, playerTarget).normalize().multiplyScalar(24).add(s.pos);
        this.moveToward(s, _v2, 9.5, dt, t);
        if (s.fleeT <= 0) s.state = 'patrol';
      } else {
        if (s.timer <= 0) {
          s.timer = 5 + this.rand() * 6;
          const a = this.rand() * 6.28, r = 12 + this.rand() * 34;
          const tx = s.home.x + Math.cos(a) * r, tz = s.home.z + Math.sin(a) * r;
          const ty = clamp(s.home.y + (this.rand() - 0.5) * 14, this.world.height(tx, tz) + 3.5, -9);
          s.target.set(tx, ty, tz);
        }
        this.moveToward(s, s.target, 4.1, dt, t);
      }
      s.mesh.userData.tail.rotation.y = Math.sin(t * (s.state === 'chase' ? 13 : 8) + s.phase) * 0.45;
      if (distP < 34) envDanger.value = Math.max(envDanger.value, 0.45);
    }

    // Jellyfish pulse & electric contact damage
    for (let i = 0; i < this.jellies.length; i++) {
      const j = this.jellies[i];
      j.pos.y = j.baseY + Math.sin(t * 0.7 + j.phase) * 2.2;
      const pulse = 1 + Math.sin(t * 2.6 + j.phase) * 0.14;
      _dummy.position.copy(j.pos);
      _dummy.rotation.set(0, t * 0.15 + j.phase, 0);
      _dummy.scale.set(j.s * pulse, j.s * (2 - pulse), j.s * pulse);
      _dummy.updateMatrix();
      this.jellyMesh.setMatrixAt(i, _dummy.matrix);
      if (!playerInVehicle && j.pos.distanceTo(playerPos) < 2.3 * j.s && (!j.lastShock || t - j.lastShock > 2)) {
        j.lastShock = t;
        this.cb.damagePlayer(9, 'Электрический разряд медузы');
        this.cb.sound.hurt();
      }
    }
    this.jellyMesh.instanceMatrix.needsUpdate = true;

    // Gasopods drift and vent defensive clouds
    for (let i = 0; i < this.gasopods.length; i++) {
      const g = this.gasopods[i];
      g.cd = Math.max(0, g.cd - dt);
      g.pos.x = g.home.x + Math.sin(t * 0.14 + g.phase) * 12;
      g.pos.z = g.home.z + Math.cos(t * 0.11 + g.phase) * 12;
      g.pos.y = g.home.y + Math.sin(t * 0.4 + g.phase) * 3;
      _dummy.position.copy(g.pos);
      _dummy.rotation.set(Math.sin(t * 0.5 + g.phase) * 0.12, t * 0.12 + g.phase, Math.cos(t * 0.4 + g.phase) * 0.12);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.gasMesh.setMatrixAt(i, _dummy.matrix);
      if (g.cd <= 0 && g.pos.distanceTo(playerPos) < 13) {
        g.cd = 20;
        this.spawnGasCloud(g.pos);
        if (this.cb.onGas) this.cb.onGas();
      }
    }
    this.gasMesh.instanceMatrix.needsUpdate = true;

    // Gas clouds update & affect player
    this.playerInGas = false;
    for (const c of this.gasClouds) {
      if (!c.active) continue;
      c.life += dt;
      c.r = 2 + c.life * 2.1;
      const fade = 1 - c.life / c.max;
      c.mesh.scale.setScalar(c.r);
      c.mesh.material.opacity = Math.max(0, fade * 0.32);
      c.pos.y += dt * 0.45;
      if (c.life >= c.max) { c.active = false; c.mesh.visible = false; }
      else if (c.pos.distanceTo(playerPos) < c.r) this.playerInGas = true;
    }

    // Reefbacks majestic slow circles
    for (const r of this.reefbacks) {
      r.angle += r.speed * dt;
      const nx = r.center.x + Math.cos(r.angle) * r.radius;
      const nz = r.center.z + Math.sin(r.angle) * r.radius;
      const prevX = r.pos.x, prevZ = r.pos.z;
      r.pos.set(nx, r.center.y + Math.sin(t * 0.12 + r.phase) * 3.5, nz);
      if (Math.hypot(nx - prevX, nz - prevZ) > 0.001) {
        _v2.set(prevX - (nx - prevX) * 20, r.pos.y, prevZ - (nz - prevZ) * 20);
        r.mesh.lookAt(_v2);
      }
      const fl = r.mesh.userData.flippers;
      fl.forEach((f, k) => { f.pivot.rotation.z = f.side * (Math.sin(t * 0.85 + (k > 1 ? 1.3 : 0)) * 0.32); });
      r.songT -= dt;
      if (r.songT <= 0) {
        r.songT = 32 + this.rand() * 20;
        if (r.pos.distanceTo(playerPos) < 190) this.cb.sound.whaleCall();
      }
    }

    // Leviathans — patrol or hunt with trailing body segments
    this.leviathanAlertCooldown = Math.max(0, this.leviathanAlertCooldown - dt);
    for (const l of this.leviathans) {
      l.biteCd = Math.max(0, l.biteCd - dt);
      l.calmT = Math.max(0, l.calmT - dt);
      l.provokedT = Math.max(0, l.provokedT - dt);
      const targetPos = playerInVehicle ? seamothPos : playerPos;
      const distP = l.pos.distanceTo(targetPos);
      const depth = -playerPos.y;
      const canHunt = l.calmT <= 0 && (l.provokedT > 0 || (distP < 58 && depth > 85));
      l.aggro = canHunt;
      if (l.aggro && this.leviathanAlertCooldown <= 0) {
        this.leviathanAlertCooldown = 24;
        this.cb.sound.roar(true);
        this.cb.onLeviathanAlert && this.cb.onLeviathanAlert(l.pos);
      }
      if (distP < 95) envDanger.value = Math.max(envDanger.value, 0.65 + (1 - distP / 95) * 0.35);

      let speed = 5.2;
      if (l.aggro) {
        speed = playerInVehicle ? 15.5 : 12.2;
        l.target.copy(targetPos);
        // After a bite, veer off briefly so player can react
        if (l.biteCd > 3.4) {
          _v2.subVectors(l.pos, targetPos).normalize().multiplyScalar(30).add(l.pos);
          l.target.copy(_v2);
        }
      } else {
        l.retarget -= dt;
        if (l.retarget <= 0 || l.pos.distanceTo(l.target) < 18) {
          l.retarget = 12 + this.rand() * 12;
          l.angle += 0.8 + this.rand() * 1.4;
          l.target.set(l.home.x + Math.cos(l.angle) * l.range * 0.6, l.home.y + (this.rand() - 0.5) * 34, l.home.z + Math.sin(l.angle) * l.range * 0.6);
        }
      }

      // Smooth steering
      _v1.subVectors(l.target, l.pos).normalize();
      const turnRate = l.aggro ? 1.25 : 0.65;
      l.dir.lerp(_v1, Math.min(1, dt * turnRate)).normalize();
      l.pos.addScaledVector(l.dir, speed * dt);
      // Keep above terrain and below surface
      const fl = this.world.height(l.pos.x, l.pos.z) + 8;
      if (l.pos.y < fl) l.pos.y = fl;
      if (l.pos.y > -14) l.pos.y = -14;

      // Update trail points (zero alloc)
      const trail = l.trail;
      for (let k = trail.length - 1; k > 0; k--) {
        const prev = trail[k - 1];
        const cur = trail[k];
        _v2.subVectors(prev, cur);
        const d = _v2.length();
        const segLen = 2.15;
        if (d > segLen) cur.addScaledVector(_v2, (d - segLen) / d);
      }
      trail[0].copy(l.pos);
      l.mesh.userData.head.position.copy(l.pos);
      _v2.copy(l.pos).sub(l.dir);
      l.mesh.userData.head.lookAt(_v2);

      const { bodyInst, glowInst, N } = l.mesh.userData;
      for (let i = 0; i < N; i++) {
        const p = trail[i + 1];
        const ahead = trail[i];
        const taper = Math.max(0.14, 1.95 * Math.sin(Math.PI * (0.12 + (i / N) * 0.8)) + 0.35 * (1 - i / N));
        _dummy.position.copy(p);
        _dummy.lookAt(ahead);
        _dummy.scale.set(taper, taper, 1.0);
        _dummy.updateMatrix();
        bodyInst.setMatrixAt(i, _dummy.matrix);
        _dummy.scale.set(taper, taper, 1);
        _dummy.updateMatrix();
        glowInst.setMatrixAt(i, _dummy.matrix);
      }
      bodyInst.instanceMatrix.needsUpdate = true;
      glowInst.instanceMatrix.needsUpdate = true;

      if (l.aggro && distP < (playerInVehicle ? 6.8 : 4.8) && l.biteCd <= 0) {
        l.biteCd = 4.8;
        this.cb.sound.roar(false);
        if (playerInVehicle) this.cb.damageVehicle(24, 'Укус левиафана');
        else this.cb.damagePlayer(38, 'Атака левиафана', playerTarget);
        if (this.cb.shake) this.cb.shake(1.0);
      }
    }
    this.dangerLevel = envDanger.value;
  }

  moveToward(entity, target, speed, dt, t) {
    _v1.subVectors(target, entity.pos);
    if (_v1.lengthSq() < 0.05) return;
    _v1.normalize();
    // Horizontal smooth turn
    const currentYaw = entity.yaw;
    const desiredYaw = Math.atan2(-_v1.x, -_v1.z); // model head at -Z
    let diff = desiredYaw - currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    entity.yaw += clamp(diff, -dt * 2.2, dt * 2.2);
    entity.pos.x += -Math.sin(entity.yaw) * speed * dt;
    entity.pos.z += -Math.cos(entity.yaw) * speed * dt;
    entity.pos.y += clamp(_v1.y, -0.6, 0.6) * speed * dt;
    const floor = this.world.height(entity.pos.x, entity.pos.z) + 2.5;
    if (entity.pos.y < floor) entity.pos.y = floor;
    if (entity.pos.y > -4) entity.pos.y = -4;
    entity.mesh.position.copy(entity.pos);
    entity.mesh.rotation.set(clamp(-_v1.y * 0.5, -0.35, 0.35), entity.yaw, Math.sin(t * 2 + (entity.phase || 0)) * 0.06, 'YXZ');
  }

  serialize() {
    return { stalkerHomes: this.stalkers.map(s => [s.home.x, s.home.z]) };
  }
}
