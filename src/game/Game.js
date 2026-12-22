import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { World, waveHeight } from './world.js';
import { Ecosystem } from './creatures.js';
import { GameUI } from './ui.js';
import { SoundEngine } from './audio.js';
import { initMobileControls } from './mobile.js';
import {
  initSharedAssets, shared, createSeamoth, createToolModel, createBuildMesh,
  addRocketStage, createFlamePlume, makeGlowSprite,
} from './models.js';

import { HOTBAR, ITEMS, RECIPES, BUILDS, ROCKET_STAGES, BIOMES, DATABANK, COMPASS_POINTS, SAVE_KEY, SETTINGS_KEY } from './config.js';
import { clamp, lerp, smoothstep, mulberry32 } from './noise.js';

const $ = (id) => document.getElementById(id);
const SET_STEP = 1 / 60;

const UnderwaterShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uUnderwater: { value: 0 },
    uLowO2: { value: 0 }, uDamage: { value: 0 }, uScan: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uUnderwater; uniform float uLowO2; uniform float uDamage; uniform float uScan;
    varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      uv += vec2(sin(uv.y*26.0+uTime*1.7), cos(uv.x*21.0-uTime*1.3)) * 0.0011 * uUnderwater;
      vec3 col = texture2D(tDiffuse, uv).rgb;
      col = mix(col, col * vec3(0.9, 1.03, 1.07), uUnderwater * 0.45);
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      float vig = smoothstep(0.55, 0.12, r2);
      col *= mix(0.78, 1.0, vig);
      // Low oxygen blue tunnel pulse
      float pulse = 0.5 + 0.5 * sin(uTime * 5.2);
      col = mix(col, col * vec3(0.35, 0.5, 0.9), uLowO2 * (0.45 + pulse * 0.3) * (1.0 - vig * 0.5));
      // Damage vignette
      col += vec3(0.55, 0.02, 0.05) * uDamage * (1.0 - vig);
      // Scanner holographic overlay
      if (uScan > 0.01) {
        float line = step(0.96, fract(vUv.y * 90.0 - uTime * 6.0));
        float ring = smoothstep(0.012, 0.0, abs(length(c) - fract(uTime * 0.45) * 0.6));
        col += vec3(0.1, 0.8, 1.0) * (line * 0.05 + ring * 0.25) * uScan;
      }
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Game {
  constructor() {
    initSharedAssets();
    this.state = 'loading';
    this.selectedMode = 'survival';
    this.mode = 'survival';
    this.settings = this.loadSettings();
    this.sound = new SoundEngine();
    this.sound.volume = this.settings.volume;
    this.sound.muted = this.settings.muted;

    this.keys = new Set();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.keyR = false;
    this.pointerLocked = false;
    this.ignoreLockChange = false;
    this.suppressPauseUntil = 0;

    this.simTime = 0;
    this.visualTime = 0;
    this.playTime = 0;
    this.timeOfDay = 0.40;
    this.seekPaused = false;
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.fps = 60;
    this.fpsFrames = 0;
    this.fpsTimer = 0;

    this.setupRenderer();
    this.setupPostFX();
    this.setupSceneLightsAndFlashlight();

    this.ui = new GameUI(this);
    this.ui.syncSettings();
    this.ui.updateMuteLabel();

    this.player = this.makeFreshPlayer();
    this.buildSession(null, false);

    this.bindInput();
    initMobileControls(this);

    this.onResize();

    // Render warm-up frame
    this.updateEnvironment(0.016);
    this.world.update(0.016, this.visualTime, this.camera, this.env);
    this.composer.render();

    setTimeout(() => {
      $('loading-fill').style.width = '100%';
      $('loading-text').textContent = 'Готово';
      $('loading-screen').classList.add('hidden');
      $('title-screen').classList.remove('hidden');
      this.state = 'title';
      this.ui.refreshContinue();
      window.__SCENE_READY__ = true;
      window.__GAME_READY__ = true;
      const params = new URLSearchParams(location.search);
      if (params.get('autostart') === '1') {
        const m = params.get('mode') || 'survival';
        this.startNewGame(m, false);
        if (params.get('time')) this.setTimeOfDay(Number(params.get('time')));
      } else if (params.get('t') !== null) {
        window.__seek(Number(params.get('t')));
      }
    }, 350);

    window.__seek = (t) => this.seekTo(t);
    window.__play = () => { this.seekPaused = false; this.lastFrame = performance.now(); };
    window.__gameProbe = () => this.makeProbe();
    window.__debug = this.makeDebugApi();

    this.renderer.setAnimationLoop(() => this.frame());
  }

  setupRenderer() {
    const pr = this.settings.quality === 'ultra' ? Math.min(devicePixelRatio, 2) : this.settings.quality === 'high' ? Math.min(devicePixelRatio, 1.5) : this.settings.quality === 'medium' ? 1.15 : 0.9;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.settings.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    $('game-root').appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1597ad);
    this.scene.fog = new THREE.Fog(0x1597ad, 18, 150);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, innerWidth / innerHeight, 0.08, 4600);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Custom underwater/sky environment map for glossy hulls & tools
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const sphereGeo = new THREE.SphereGeometry(50, 32, 16);
      const cols = [];
      const p = sphereGeo.attributes.position;
      const top = new THREE.Color(0x6ff4ff), bot = new THREE.Color(0x06283c), t = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        t.copy(bot).lerp(top, clamp(p.getY(i) / 50 * 0.5 + 0.5, 0, 1));
        cols.push(t.r, t.g, t.b);
      }
      sphereGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      envScene.add(new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
      const sunBall = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      sunBall.position.set(15, 35, -20);
      envScene.add(sunBall);
      this.envRT = pmrem.fromScene(envScene, 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.35;
      pmrem.dispose();
    } catch (e) { console.warn('PMREM skipped', e); }
  }

  setupPostFX() {
    const w = innerWidth, h = innerHeight;
    const samples = this.settings.quality === 'ultra' ? 2 : 0;
    const rt = new THREE.WebGLRenderTarget(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.58, 0.86);
    this.bloomPass.enabled = this.settings.quality !== 'low';
    this.outputPass = new OutputPass();
    this.fxPass = new ShaderPass(UnderwaterShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.fxPass);
  }

  setupSceneLightsAndFlashlight() {
    this.flashlight = new THREE.SpotLight(0xe8ffff, 0, 90, 0.48, 0.6, 0.85);
    this.flashlight.castShadow = false;
    this.scene.add(this.flashlight, this.flashlight.target);
    this.flashlightOn = true;

    // Viewmodel group attached to camera
    this.viewGroup = new THREE.Group();
    this.camera.add(this.viewGroup);
    const toolLight = new THREE.PointLight(0xcaf8ff, 1.6, 3.2, 1.5);
    toolLight.position.set(-0.25, 0.35, -0.25);
    this.camera.add(toolLight);
    this.toolModels = {};
    for (const id of HOTBAR) {
      const m = createToolModel(id);
      m.position.copy(m.userData.basePos);
      m.rotation.copy(m.userData.baseRot);
      m.visible = false;
      this.viewGroup.add(m);
      this.toolModels[id] = m;
    }
    // Seaglide light attached to camera
    this.seaglideLight = new THREE.SpotLight(0xd5fbff, 0, 75, 0.52, 0.5, 1.3);
    this.camera.add(this.seaglideLight);
    this.seaglideLight.position.set(0.2, -0.2, -0.4);
    this.seaglideLight.target.position.set(0, -0.4, -20);
    this.camera.add(this.seaglideLight.target);

    // Scanner world beam & impact glow
    const beamGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.scanBeam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0x5ef7ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scanBeam.visible = false;
    this.scene.add(this.scanBeam);
    this.scanImpact = makeGlowSprite(0x5effc8, 3.5, 0.8);
    this.scanImpact.visible = false;
    this.scene.add(this.scanImpact);

    // Ghost build materials
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x4dff9b, transparent: true, opacity: 0.38, depthWrite: false });
    this.ghostMesh = null;
    this.buildMode = false;
    this.buildIndex = 0;
    this.buildRot = 0;
    this.buildGhostPos = new THREE.Vector3();

    // Rocket launch FX group
    this.launchGroup = new THREE.Group();
    this.scene.add(this.launchGroup);
  }

  makeFreshPlayer() {
    return {
      pos: new THREE.Vector3(11, 0.38, 17),
      vel: new THREE.Vector3(),
      yaw: 0.48, pitch: -0.1,
      health: 100, oxygen: 45, maxOxygen: 45, hunger: 100, thirst: 100, temp: 24,
      inLifepod: false, mode: 'swim',
    };
  }

  buildSession(savedData, forNewGame) {
    if (this.sessionGroup) {
      this.scene.remove(this.sessionGroup);
      this.sessionGroup.traverse(o => {
        if (o.geometry) o.geometry.dispose();
      });
    }
    this.sessionGroup = new THREE.Group();
    this.scene.add(this.sessionGroup);

    this.world = new World(this.sessionGroup, this.settings.quality);
    this.eco = new Ecosystem(this.sessionGroup, this.world, {
      sound: this.sound,
      damagePlayer: (amount, cause, src) => this.damagePlayer(amount, cause, src),
      damageVehicle: (amount, cause) => this.damageSeamoth(amount, cause),
      onPredatorSpot: (type) => this.onPredatorSpotted(type),
      onLeviathanAlert: (pos) => this.onLeviathanAlert(pos),
      onGas: () => this.ui.toast('Скиталец выпустил защитное газовое облако', 'danger'),
      shake: (amt) => { this.shakeAmount = Math.max(this.shakeAmount || 0, amt); },
    });

    // Static flora scan hotspots so coral & giant mushrooms can be scanned for databank
    this.floraScanTargets = [];
    this.world.nodes.filter(n => n.item === 'coral_sample').slice(0, 45).forEach(n => {
      this.floraScanTargets.push({ kind: 'flora_scan', label: 'Трубчатый коралл', scanId: 'coral_tube', pos: new THREE.Vector3(n.x, n.y, n.z), markerScale: 2.2 });
    });
    const mushroomSpots = [];
    for (let i = 0; i < 24; i++) {
      const a = i * 0.83, r = 30 + (i % 5) * 20;
      const x = 260 + Math.cos(a) * r, z = 58 + Math.sin(a) * r;
      mushroomSpots.push(new THREE.Vector3(x, this.world.height(x, z) + 5, z));
    }
    mushroomSpots.forEach(p => this.floraScanTargets.push({ kind: 'flora_scan', label: 'Гигантский светящийся гриб', scanId: 'mushroom', pos: p, markerScale: 4.5 }));

    // Seamoth pre-created, hidden until built
    const smModel = createSeamoth();
    smModel.group.visible = false;
    this.sessionGroup.add(smModel.group);
    this.seamoth = {
      model: smModel, group: smModel.group, built: false, cockpit: false,
      pos: new THREE.Vector3(16, -1.8, 10), vel: new THREE.Vector3(),
      yaw: 0, pitch: 0, hull: 100, maxHull: 100, power: 100, depthLimit: 300,
      speed: 0, shockCd: 0, hitFloor: false,
    };

    // Rocket FX reset
    while (this.launchGroup.children.length) {
      const ch = this.launchGroup.children.pop();
      this.launchGroup.remove(ch);
    }
    this.rocketFlame = null;
    this.launchSmoke = [];

    // Reset player & progression
    this.player = this.makeFreshPlayer();
    this.inventory = { nutrient_block: 1, filtered_water: 1 };
    this.toolsOwned = new Set(['knife', 'scanner']);
    this.equipment = new Set();
    this.blueprints = new Set();
    this.databank = {};
    this.flags = {};
    this.scannedIds = new Set();
    this.objectiveIndex = 0;
    this.selectedSlot = 0;
    this.stats = { playTime: 0, maxDepth: 0, crafted: 0, scans: 0, built: 0, distance: 0, titaniumCollected: 0 };
    this.radiationLevel = 0;
    this.baseStatus = { inside: false, solar: 0, med: null, hasFab: false };
    this.biome = BIOMES.shallows;
    this.lastBiomeKey = 'shallows';
    this.scanning = false; this.scanProgress = 0; this.scanTargetId = null;
    this.scanCooldown = 0; this.alarmTimer = 0; this.hurtCooldown = 0;
    this.toolSwing = 0; this.shakeAmount = 0; this.damageFx = 0; this.underwaterAmt = 1;
    this.medCabinetCd = 0; this.seenPredators = new Set();
    this.buildMode = false;
    if (this.ghostMesh) { this.scene.remove(this.ghostMesh); this.ghostMesh = null; }
    this.cinematic = null;
    this.timers = [];
    this.mode = forNewGame ? this.selectedMode : (savedData?.mode || 'survival');
    this.selectedMode = this.mode;

    // Important pre-cave spots: ensure close kelp and shallow resources have starter accessibility
    if (this.mode === 'creative' && forNewGame) {
      for (const id of HOTBAR) this.toolsOwned.add(id);
      for (const r of RECIPES) if (r.blueprint) this.blueprints.add(r.blueprint);
      this.flags.seamoth_unlocked = true;
      this.inventory = { titanium: 200, copper: 60, quartz: 60, salt: 40, silver: 40, lead: 30, lithium: 40, diamond: 20, gold: 30, creepvine: 30, coral_sample: 30, acid_mushroom: 30, kelp: 0, silicone: 20, lubricant: 20, battery: 20, fiber_mesh: 20, titanium_ingot: 20, plasteel: 20, computer_chip: 20, advanced_wiring: 20, nutrient_block: 20, filtered_water: 20, medkit: 20 };
      delete this.inventory.kelp;
      this.recalcOxygen();
      this.player.oxygen = this.player.maxOxygen;
    } else {
      this.recalcOxygen();
    }

    if (savedData) this.restoreSaveData(savedData);
    this.updateSpecialTargetCache();
    this.ui.updateHotbar();
    this.ui.lastObj = -1;
    this.biome = BIOMES[this.world.getBiomeAt(this.player.pos.x, this.player.pos.y, this.player.pos.z)];
  }

  recalcOxygen() {
    const p = this.player;
    const oldMax = p.maxOxygen;
    let maxO = 45;
    if (this.equipment.has('tank_ultra')) maxO = 180;
    else if (this.equipment.has('tank_high')) maxO = 95;
    p.maxOxygen = maxO;
    if (maxO > oldMax) p.oxygen = Math.min(maxO, p.oxygen + (maxO - oldMax));
    else p.oxygen = Math.min(p.oxygen, maxO);
  }

  schedule(delay, fn) {
    if (!this.timers) this.timers = [];
    this.timers.push({ t: this.playTime + delay, fn });
  }

  // ——— State transitions & persistence ———

  startNewGame(mode = this.selectedMode, lockPointer = true) {
    this.sound.init();
    this.selectedMode = mode;
    this.timers = [];
    this.buildSession(null, true);
    this.state = 'playing';
    this.playTime = 0;
    this.hideAllModals();
    $('title-screen').classList.add('hidden');
    $('death-screen').classList.add('hidden');
    $('victory-screen').classList.add('hidden');
    $('hud').classList.remove('hidden');
    this.ui.refreshContinue();
    if (lockPointer) this.requestPointerLock();

    this.schedule(1.4, () => this.radio('КПК // КАПСУЛА №7', 'Выживший обнаружен. Корапусная целостность 86%. Встроенный нано-фабрикатор активен — откройте КПК клавишей [Tab].'));
    this.schedule(9, () => this.radio('СИСТЕМА ВЫЖИВАНИЯ', 'Рекомендация: нырните и соберите блестящий титановый лом. Известняк даёт титан и медную руду — [E] для сбора.'));
    this.schedule(24, () => this.radio('РАДИОМОДУЛЬ КАПСУЛЫ', 'Внутри капсулы есть фабрикатор и аварийный паёк. Для расшифровки сигналов почините антенну Ремонтным инструментом.'));
    this.radioCooldown = 0;
  }

  continueSavedGame() {
    const save = this.peekSave();
    if (!save) { this.ui.toast('Сохранение не найдено'); return; }
    this.sound.init();
    this.buildSession(save, false);
    this.state = 'playing';
    this.hideAllModals();
    $('title-screen').classList.add('hidden');
    $('death-screen').classList.add('hidden');
    $('victory-screen').classList.add('hidden');
    $('hud').classList.remove('hidden');
    this.requestPointerLock();
    this.ui.toast('Экспедиция восстановлена из сохранения');
  }

  hideAllModals() {
    ['pda-modal', 'pause-modal', 'settings-modal', 'help-modal'].forEach(id => $(id).classList.add('hidden'));
    $('cinema-bars').classList.add('hidden');
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.exitPointerLock();
    this.keys.clear(); this.mouseLeft = false; this.mouseRight = false; this.keyR = false;
    $('pause-modal').classList.remove('hidden');
  }

  resume() {
    if (this.state === 'paused' || this.state === 'pda') {
      $('pause-modal').classList.add('hidden');
      $('pda-modal').classList.add('hidden');
      this.state = 'playing';
      this.suppressPauseUntil = performance.now() + 1800;
      this.requestPointerLock();
      this.sound.open();
    }
  }

  openPDA(tab = 'inventory') {
    if (this.state !== 'playing' && this.state !== 'paused' && this.state !== 'pda') return;
    this.buildMode = false;
    this.setBuildGhost(false);
    this.state = 'pda';
    this.exitPointerLock();
    this.keys.clear(); this.mouseLeft = false; this.mouseRight = false; this.keyR = false;
    $('pause-modal').classList.add('hidden');
    $('pda-modal').classList.remove('hidden');
    this.ui.renderPDA(tab);
    this.sound.open();
  }

  closePDA() {
    if (this.state !== 'pda') return;
    $('pda-modal').classList.add('hidden');
    this.state = 'playing';
    this.suppressPauseUntil = performance.now() + 1800;
    this.requestPointerLock();
    this.sound.close();
  }

  openSettings() {
    this.modalReturn = this.state === 'paused' ? 'paused' : this.state === 'playing' ? 'playing' : 'title';
    if (this.modalReturn === 'playing') { this.state = 'paused'; this.exitPointerLock(); }
    this.ui.syncSettings();
    $('pause-modal').classList.add('hidden');
    $('settings-modal').classList.remove('hidden');
    this.sound.click();
  }

  closeSettings() {
    $('settings-modal').classList.add('hidden');
    if (this.modalReturn === 'paused' || (this.modalReturn === 'playing' && this.state === 'paused')) {
      this.state = 'paused';
      $('pause-modal').classList.remove('hidden');
    } else if (this.modalReturn === 'title') {
      this.state = 'title';
    } else this.state = 'playing';
    this.sound.close();
  }

  openHelp() {
    this.modalReturn = this.state === 'paused' ? 'paused' : this.state === 'playing' ? 'playing' : 'title';
    if (this.modalReturn === 'playing') { this.state = 'paused'; this.exitPointerLock(); }
    $('pause-modal').classList.add('hidden');
    $('help-modal').classList.remove('hidden');
    this.sound.click();
  }

  closeHelp() {
    $('help-modal').classList.add('hidden');
    if (this.modalReturn === 'paused') { this.state = 'paused'; $('pause-modal').classList.remove('hidden'); }
    else if (this.modalReturn === 'title') this.state = 'title';
    else this.state = 'playing';
    this.sound.close();
  }

  quitToTitle() {
    this.saveGame(false);
    this.exitPointerLock();
    this.hideAllModals();
    $('hud').classList.add('hidden');
    $('death-screen').classList.add('hidden');
    $('victory-screen').classList.add('hidden');
    $('title-screen').classList.remove('hidden');
    this.state = 'title';
    this.player.inLifepod = false;
    this.player.mode = 'swim';
    this.ui.refreshContinue();
  }

  saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) {}
  }

  loadSettings() {
    const def = { quality: 'high', volume: 0.75, sensitivity: 1.0, fov: 76, invertY: false, muted: false };
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        return { ...def, ...s, quality: ['low', 'medium', 'high', 'ultra'].includes(s.quality) ? s.quality : 'high' };
      }
    } catch (e) {}
    return def;
  }

  updateSetting(key, value) {
    this.settings[key] = value;
    if (key === 'volume') this.sound.setVolume(value);
    if (key === 'muted') { this.sound.setMuted(value); this.ui.updateMuteLabel(); }
    if (key === 'fov') { this.camera.fov = value; this.camera.updateProjectionMatrix(); }
    if (key === 'quality') {
      this.ui.toast('Качество применится полностью после перезагрузки сессии (сохраните игру)');
      this.bloomPass.enabled = value !== 'low';
      this.renderer.shadowMap.enabled = value !== 'low';
    }
    this.saveSettings();
  }

  setTimeOfDay(v) {
    this.timeOfDay = ((v % 1) + 1) % 1;
    this.ui.toast('Освещение атмосферы изменено');
  }

  peekSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      return d && d.version === 1 ? d : null;
    } catch (e) { return null; }
  }

  saveGame(showToast = false) {
    if (['title', 'loading', 'dead', 'cinematic'].includes(this.state)) return false;
    try {
      const p = this.player;
      const payload = {
        version: 1, savedAt: Date.now(), mode: this.mode, timeOfDay: this.timeOfDay,
        playTime: this.playTime, selectedSlot: this.selectedSlot,
        player: {
          pos: [p.pos.x, p.pos.y, p.pos.z], yaw: p.yaw, pitch: p.pitch,
          health: p.health, oxygen: p.oxygen, hunger: p.hunger, thirst: p.thirst,
          inLifepod: p.inLifepod,
        },
        inventory: this.inventory, toolsOwned: [...this.toolsOwned], equipment: [...this.equipment],
        blueprints: [...this.blueprints], databank: this.databank, flags: this.flags,
        scannedIds: [...this.scannedIds], stats: this.stats, objectiveIndex: this.objectiveIndex,
        seamoth: {
          built: this.seamoth.built, pos: [this.seamoth.pos.x, this.seamoth.pos.y, this.seamoth.pos.z],
          yaw: this.seamoth.yaw, hull: this.seamoth.hull, power: this.seamoth.power, depthLimit: this.seamoth.depthLimit,
        },
        world: this.world.getSaveData(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      this.ui.refreshContinue();
      if (showToast) this.ui.toast('Игра сохранена в памяти браузера');
      return true;
    } catch (e) {
      console.warn('Save failed', e);
      this.ui.toast('Не удалось сохранить игру (память браузера недоступна)', 'danger');
      return false;
    }
  }

  restoreSaveData(d) {
    try {
      this.mode = d.mode || 'survival';
      this.timeOfDay = typeof d.timeOfDay === 'number' ? d.timeOfDay : 0.4;
      this.playTime = d.playTime || 0;
      this.selectedSlot = clamp(d.selectedSlot || 0, 0, 5);
      const sp = d.player || {};
      if (Array.isArray(sp.pos)) this.player.pos.set(sp.pos[0], sp.pos[1], sp.pos[2]);
      this.player.yaw = sp.yaw || 0; this.player.pitch = clamp(sp.pitch || 0, -1.4, 1.4);
      this.player.health = clamp(sp.health ?? 100, 1, 100);
      this.player.hunger = clamp(sp.hunger ?? 100, 0, 100);
      this.player.thirst = clamp(sp.thirst ?? 100, 0, 100);
      this.player.inLifepod = !!sp.inLifepod;
      this.inventory = (d.inventory && typeof d.inventory === 'object') ? { ...d.inventory } : { ...this.inventory };
      this.toolsOwned = new Set(Array.isArray(d.toolsOwned) ? d.toolsOwned.filter(id => ITEMS[id]) : ['knife', 'scanner']);
      this.equipment = new Set(Array.isArray(d.equipment) ? d.equipment : []);
      this.blueprints = new Set(Array.isArray(d.blueprints) ? d.blueprints : []);
      this.databank = d.databank && typeof d.databank === 'object' ? d.databank : {};
      this.flags = d.flags && typeof d.flags === 'object' ? d.flags : {};
      this.scannedIds = new Set(Array.isArray(d.scannedIds) ? d.scannedIds : []);
      this.stats = { ...this.stats, ...(d.stats || {}) };
      this.objectiveIndex = clamp(d.objectiveIndex || 0, 0, 7);
      this.recalcOxygen();
      this.player.oxygen = clamp(sp.oxygen ?? this.player.maxOxygen, 1, this.player.maxOxygen);

      if (d.world) {
        this.world.applySaveData(d.world);
        for (const rec of this.world.structures) {
          if (rec.pendingStage && rec.type === 'rocket_platform') {
            addRocketStage(rec.mesh, rec.pendingStage);
            rec.stage = rec.pendingStage;
          }
        }
      }
      if (d.seamoth && d.seamoth.built) {
        const s = this.seamoth;
        s.built = true; s.group.visible = true;
        s.pos.set(...d.seamoth.pos); s.yaw = d.seamoth.yaw || 0;
        s.hull = d.seamoth.hull ?? 100; s.power = d.seamoth.power ?? 100;
        s.depthLimit = d.seamoth.depthLimit || 300;
        s.group.position.copy(s.pos); s.group.rotation.set(0, s.yaw, 0);
      }
      this.objectiveIndex = Math.max(this.objectiveIndex, d.objectiveIndex || 0);
      this.evaluateObjectives(true);
    } catch (e) { console.warn('Restore partial error', e); }
  }

  wipeSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    this.ui.refreshContinue();
  }

  respawn() {
    const p = this.player;
    for (const k of ['titanium', 'copper', 'quartz']) {
      if (this.inventory[k]) this.inventory[k] = Math.max(0, Math.floor(this.inventory[k] * 0.75));
    }
    p.pos.set(0, this.world.lifepod.position.y + 1.85, 0);
    p.vel.set(0, 0, 0);
    p.yaw = -Math.PI / 2; p.pitch = 0;
    p.inLifepod = true; p.mode = 'swim';
    p.yaw = 0.85;
    p.health = 100; p.oxygen = p.maxOxygen;
    p.hunger = Math.max(p.hunger, 65); p.thirst = Math.max(p.thirst, 65);
    this.state = 'playing';
    $('death-screen').classList.add('hidden');
    $('hud').classList.remove('hidden');
    this.suppressPauseUntil = performance.now() + 1000;
    this.requestPointerLock();
    this.radio('КАПСУЛА №7', 'Слепок памяти восстановлен. Часть несобранной руды осталась там, где вы погибли.');
  }

  // ——— Inventory, crafting, items ———

  addItem(id, qty = 1) {
    if (!ITEMS[id] || qty <= 0) return;
    this.inventory[id] = (this.inventory[id] || 0) + qty;
    if (id === 'titanium') this.stats.titaniumCollected += qty;
  }

  hasCost(cost) {
    if (this.mode === 'creative') return true;
    for (const [k, q] of Object.entries(cost)) if ((this.inventory[k] || 0) < q) return false;
    return true;
  }

  payCost(cost) {
    if (this.mode === 'creative') return;
    for (const [k, q] of Object.entries(cost)) {
      this.inventory[k] = Math.max(0, (this.inventory[k] || 0) - q);
    }
  }

  canCraft(r) {
    if (r.blueprint && !this.blueprints.has(r.blueprint) && this.mode !== 'creative') return false;
    return this.hasCost(r.cost);
  }

  craftRecipe(recipeId) {
    const r = RECIPES.find(x => x.id === recipeId);
    if (!r) return false;
    const it = ITEMS[r.out];
    this.sound.init();
    if (r.special === 'seamoth' && this.seamoth.built) { this.repairSeamothFromMenu(); return true; }
    const unlocked = !r.blueprint || this.blueprints.has(r.blueprint) || this.mode === 'creative';
    if (!unlocked) { this.ui.toast('Чертёж ещё не расшифрован', 'danger'); this.sound.alarm(); return false; }
    if (it.cat === 'tool' && this.toolsOwned.has(r.out) && r.out !== 'knife') { this.ui.toast('Этот инструмент уже в вашем арсенале'); return false; }
    if (!this.hasCost(r.cost)) { this.ui.toast('Недостаточно ресурсов для синтеза', 'danger'); this.sound.alarm(); return false; }

    this.payCost(r.cost);
    this.stats.crafted++;
    this.toolSwing = 1;

    if (r.special === 'seamoth') {
      this.deploySeamoth();
    } else if (r.special === 'seamoth_upgrade') {
      this.equipment.add(r.out);
      if (r.out === 'seamoth_mk2') {
        this.seamoth.depthLimit = 800; this.seamoth.maxHull = 150; this.seamoth.hull = 150;
        this.flags.seamoth_mk2 = true;
      }
      this.ui.toast('Модуль установлен: ' + it.name, 'gold');
    } else if (it.cat === 'tool') {
      this.toolsOwned.add(r.out);
      const idx = HOTBAR.indexOf(r.out);
      if (idx >= 0) this.selectedSlot = idx;
      this.ui.toast('Инструмент изготовлен: ' + it.name + (r.out === 'builder' ? ' — нажмите [B]' : ''));
    } else if (it.equip) {
      this.equipment.add(it.equip);
      this.recalcOxygen();
      this.player.oxygen = this.player.maxOxygen;
      this.ui.toast('Оборудование надето: ' + it.name, 'gold');
    } else {
      this.addItem(r.out, r.qty);
      this.ui.toast(`Синтезировано: ${it.name}${r.qty > 1 ? ' ×' + r.qty : ''}`);
    }
    this.sound.craft();
    this.evaluateObjectives();
    return true;
  }

  useItem(id) {
    const it = ITEMS[id];
    if (!it || !(this.inventory[id] > 0)) return;
    if (it.heal) {
      this.player.health = Math.min(100, this.player.health + it.heal);
      this.sound.heal();
      this.ui.toast('Здоровье восстановлено');
    } else {
      if (it.food) this.player.hunger = clamp(this.player.hunger + it.food, 0, 100);
      if (it.water) this.player.thirst = clamp(this.player.thirst + it.water, 0, 100);
      if (it.water && !it.food) this.sound.drink(); else this.sound.eat();
      this.ui.toast(`Использовано: ${it.name}`);
    }
    this.inventory[id]--;
  }

  equipToolById(id) {
    const idx = HOTBAR.indexOf(id);
    if (idx >= 0 && this.toolsOwned.has(id)) { this.selectSlot(idx); this.sound.click(); }
  }

  selectSlot(i) {
    if (this.player.mode === 'seamoth') return;
    this.selectedSlot = ((i % HOTBAR.length) + HOTBAR.length) % HOTBAR.length;
    const id = HOTBAR[this.selectedSlot];
    if (!this.toolsOwned.has(id)) {
      // Show silhouette prompt only on explicit number press; clicking still cycles
    }
    this.sound.click();
    if (id !== 'builder' && this.buildMode) { this.buildMode = false; this.setBuildGhost(false); }
  }

  evaluateObjectives(silent = false) {
    let idx = 0;
    if (this.stats.titaniumCollected >= 4 || this.stats.crafted >= 1) idx = 1;
    if (idx >= 1 && this.toolsOwned.has('builder')) idx = 2;
    if (idx >= 2 && this.blueprints.has('seamoth')) idx = 3;
    if (idx >= 3 && this.stats.built > 0) idx = 4;
    if (idx >= 4 && this.flags.odyssey_tech) idx = 5;
    if (idx >= 5 && this.flags.ion_core) idx = 6;
    if (idx >= 6 && this.flags.rocket_ready) idx = 7;
    if (idx > this.objectiveIndex) {
      this.objectiveIndex = idx;
      if (!silent) {
        this.ui.toast('Задача обновлена: ' + OBJECTIVE_TITLES[idx], 'gold');
        this.sound.pickup();
      }
    }
  }

  completeScan(target) {
    this.stats.scans++;
    this.sound.scanDone();
    this.scannedIds.add(target.id || `species_${target.scanId}`);
    const isNew = target.scanId && !this.databank[target.scanId];
    if (target.scanId && DATABANK[target.scanId]) this.databank[target.scanId] = true;
    if (isNew && target.scanId !== 'seamoth_fragment' && target.scanId !== 'odyssey_tech' && target.scanId !== 'precursor') {
      this.ui.toast('База данных пополнена: ' + DATABANK[target.scanId].title, 'gold');
    }

    if (target.kind === 'fragment') {
      const frag = this.world.fragments.find(f => f.id === target.id);
      if (frag && !frag.scanned) {
        frag.scanned = true;
        target.scanned = true;
        frag.group.children.forEach(c => { if (c.isSprite) c.visible = false; if (c.isPointLight) c.intensity = 3; });
      }
      const count = this.world.fragments.filter(f => f.scanned).length;
      this.ui.toast(`Сканирование фрагмента: ${Math.min(2, count)} / 2`, 'gold');
      if (count >= 2 && !this.flags.seamoth_unlocked) {
        this.blueprints.add('seamoth');
        this.flags.seamoth_unlocked = true;
        this.radio('КПК // ЧЕРТЕЖИ', 'Схема подводного аппарата «Нереида» восстановлена! Откройте [Tab] → Фабрикатор → Транспорт для сборки.', 12);
      } else if (!this.flags.seamoth_unlocked) {
        this.radio('КПК', `Получено половина схемы «Нереиды» (${Math.min(2, count)}/2). Следующий фрагмент отмечен меткой НР на компасе.`);
      }
    } else if (target.kind === 'databox') {
      const db = this.world.databoxes.find(d => d.id === target.id);
      if (db) { db.scanned = true; db.group.visible = false; target.active = false; target.scanned = true; }
      this.blueprints.add('laser_cutter');
      this.flags.alien_known = true;
      this.flags.odyssey_tech = true;
      this.addItem('diamond', 1);
      this.addItem('copper', 3);
      this.radio('РАСШИФРОВКА «ОДИССЕЯ»', 'Получены чертежи лазерного резака и координаты древнего энергетического сигнала на юге (метка ДС на компасе). Глубина — около 275 м.', 13);
      this.sound.alarm();
    } else if (target.kind === 'alien_terminal') {
      target.scanned = true;
      this.flags.alien_known = true;
      this.precursorCount = (this.precursorCount || 0) + 1;
      this.addItem('lithium', 2);
      if (this.precursorCount >= 2) {
        this.addItem('computer_chip', 1);
        this.radio('ПЕРЕВОД ДРЕВНЕЙ СЕТИ', '«Ионное ядро питает врата. Извлечение ядра даст энергию для побега с этой планеты».', 11);
      } else {
        this.ui.toast('Терминал расшифрован: получены редкие минералы и отметка сигнала ДС', 'gold');
      }
    }
    this.evaluateObjectives();
  }

  radio(speaker, text, dur = 10) {
    this.ui.showRadio(speaker, text, dur);
    this.sound.radio();
  }

  onPredatorSpotted(type) {
    if (!this.seenPredators.has(type)) {
      this.seenPredators.add(type);
      this.radio('ПРЕДУПРЕЖДЕНИЕ КПК', 'Внимание: агрессивный хищник в воде. Ускорьтесь с сиглайдом или скройтесь среди водорослей.', 8);
      this.sound.roar(false);
    }
  }

  onLeviathanAlert() {
    this.threatNearby = true;
    this.ui.toast('БИОЛОГИЧЕСКАЯ УГРОЗА КЛАССА «ЛЕВИАФАН»', 'danger');
    this.schedule(6, () => { this.threatNearby = false; });
  }

  damagePlayer(amount, cause, sourcePos = null) {
    if (this.mode === 'creative' || this.state !== 'playing' || this.player.inLifepod) return;
    if (this.equipment.has('dive_suit') && /сталкер|левиафан/.test(cause || '')) amount *= 0.65;
    this.player.health = Math.max(0, this.player.health - amount);
    this.damageFx = Math.min(1, this.damageFx + 0.7);
    if (this.hurtCooldown <= 0) { this.sound.hurt(); this.hurtCooldown = 0.4; }
    this.shakeAmount = Math.max(this.shakeAmount, 0.4);
    if (sourcePos) {
      const p = this.player.pos, push = this._tmpV1 || (this._tmpV1 = new THREE.Vector3());
      push.set(p.x - sourcePos.x, 0.2, p.z - sourcePos.z).normalize().multiplyScalar(9);
      this.player.vel.add(push);
    }
    if (this.player.health <= 0) this.die(cause || 'Полученные повреждения');
  }

  die(cause) {
    if (this.state !== 'playing') return;
    this.state = 'dead';
    this.exitPointerLock();
    this.buildMode = false; this.setBuildGhost(false);
    if (this.player.mode === 'seamoth') this.exitSeamoth(true);
    $('pda-modal').classList.add('hidden');
    $('pause-modal').classList.add('hidden');
    $('hud').classList.add('hidden');
    $('death-cause').textContent = 'Причина: ' + cause;
    $('death-stats').innerHTML = this.endStatsHtml();
    $('death-screen').classList.remove('hidden');
    this.sound.roar(false);
  }

  endStatsHtml() {
    const s = this.stats;
    return `<div class="end-stat"><b>${Math.round(s.maxDepth)} м</b><small>Макс. глубина</small></div>
      <div class="end-stat"><b>${s.scans}</b><small>Сканирований</small></div>
      <div class="end-stat"><b>${Math.floor(s.playTime / 60)} мин</b><small>В экспедиции</small></div>`;
  }

  // ——— Seamoth vehicle ———

  deploySeamoth() {
    const s = this.seamoth;
    s.built = true;
    s.group.visible = true;
    s.hull = s.maxHull; s.power = 100;
    const p = this.player;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let x = p.pos.x + fx * 15, z = p.pos.z + fz * 15;
    const rOrigin = Math.hypot(x, z);
    if (rOrigin < 16) { x = (x / (rOrigin || 1)) * 17; z = (z / (rOrigin || 1)) * 17; }
    const floor = this.world.height(x, z);
    const y = floor < -5.6 ? -2.2 : Math.min(-2.2, floor + 2.4);
    s.pos.set(x, y, z);
    s.vel.set(0, 0, 0);
    s.yaw = p.yaw; s.pitch = 0;
    s.group.position.copy(s.pos);
    s.group.rotation.set(0, s.yaw, 0);
    s.group.updateMatrixWorld(true);
    this.ui.toast('«Нереида» спущена на воду. Подплывите и нажмите [E] для посадки', 'gold');
    this.sound.build();
  }

  boardSeamoth() {
    const s = this.seamoth;
    if (!s.built || s.hull <= 0) { this.ui.toast('Корпус «Нереиды» требует ремонта (Ремонтный инструмент)', 'danger'); return; }
    const p = this.player;
    p.mode = 'seamoth'; p.inLifepod = false;
    p.yaw = s.yaw; p.pitch = 0;
    this.buildMode = false; this.setBuildGhost(false);
    s.model.exteriorShell.visible = !s.cockpit;
    s.model.cockpit.visible = s.cockpit;
    s.model.canopy.visible = !s.cockpit;
    s.group.traverse(o => { if (o.userData && o.userData.lampPart) o.visible = !s.cockpit; });
    this.sound.open();
    this.ui.toast('Пилотирование: [W/S] ход · [Пробел/C] вертикаль · [V] вид из кабины · [E] выход', 'gold');
  }

  exitSeamoth(silent = false) {
    const s = this.seamoth;
    const p = this.player;
    p.mode = 'swim';
    const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    p.pos.set(s.pos.x + rx * 4.8, s.pos.y + 0.4, s.pos.z + rz * 4.8);
    const floor = this.world.height(p.pos.x, p.pos.z) + 1.2;
    if (p.pos.y < floor) p.pos.y = floor;
    if (p.pos.y > -0.4) p.pos.y = -0.4;
    p.vel.set(0, 0, 0);
    s.model.exteriorShell.visible = true;
    s.model.cockpit.visible = false;
    s.model.canopy.visible = true;
    if (!silent) this.sound.open();
  }

  repairSeamothFromMenu() {
    if (!this.seamoth.built) return;
    this.seamoth.hull = this.seamoth.maxHull;
    this.seamoth.power = 100;
    this.seamoth.group.visible = true;
    this.sound.craft();
    this.ui.toast('«Нереида» полностью отремонтирована и заряжена');
  }

  damageSeamoth(amount, cause) {
    if (this.mode === 'creative') return;
    const s = this.seamoth;
    s.hull = Math.max(0, s.hull - amount);
    this.damageFx = Math.min(1, this.damageFx + 0.5);
    this.shakeAmount = Math.max(this.shakeAmount, 0.5);
    this.sound.hurt();
    if (s.hull <= 0) {
      this.sound.explosion();
      this.world.spawnBubbles(s.pos, 70, 3, 6);
      if (this.player.mode === 'seamoth') { this.exitSeamoth(true); this.damagePlayer(24, cause || 'Взрыв «Нереиды»'); }
      this.ui.toast('Корпус «Нереиды» разрушен! Отремонтируйте с Ремонтным инструментом', 'danger');
    }
  }

  stepSeamoth(dt) {
    const s = this.seamoth;
    const p = this.player;
    const forward = new THREE.Vector3(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch));
    const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const w = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const str = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const vert = (this.keys.has('Space') ? 1 : 0) - ((this.keys.has('KeyC') || this.keys.has('ControlLeft')) ? 1 : 0);
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const hasPower = s.power > 0.5;
    const maxSp = !hasPower ? 1.5 : boost ? 23 : 14.5;

    const desired = new THREE.Vector3()
      .addScaledVector(forward, w * maxSp)
      .addScaledVector(right, str * maxSp * 0.7);
    desired.y += vert * maxSp * 0.75;
    if (desired.length() > maxSp * 1.3) desired.setLength(maxSp * 1.3);
    s.vel.lerp(desired, 1 - Math.exp(-dt * (hasPower ? 3.0 : 1.2)));
    s.pos.addScaledVector(s.vel, dt);

    // Keep underwater (hull partially submersible)
    if (s.pos.y > -1.7) { s.pos.y = -1.7; s.vel.y = Math.min(0, s.vel.y); }
    s.yaw += Math.atan2(Math.sin(p.yaw - s.yaw), Math.cos(p.yaw - s.yaw)) * Math.min(1, dt * 3.5);
    s.pitch = lerp(s.pitch, clamp(p.pitch, -0.85, 0.85) * (w !== 0 || vert !== 0 ? 1 : 0.6), Math.min(1, dt * 3.0));

    const floor = this.world.height(s.pos.x, s.pos.z) + 1.9;
    if (s.pos.y < floor) {
      if (s.vel.y < -9) this.damageSeamoth(Math.abs(s.vel.y) * 1.2, 'Столкновение с дном');
      s.pos.y = floor; s.vel.y = Math.max(0, s.vel.y);
    }
    this.world.constrainPosition(s.pos, 2.0);

    // Lifepod collision bubble
    const dr = Math.hypot(s.pos.x, s.pos.z);
    if (dr < 10.5) { s.pos.x *= 10.5 / (dr || 1); s.pos.z *= 10.5 / (dr || 1); }

    const speed = s.vel.length();
    s.speed = speed;
    p.pos.copy(s.pos);
    p.vel.copy(s.vel);
    this.stats.distance += speed * dt;

    // Energy: motion drain, solar recharge at surface or near base solar panels
    s.power = clamp(s.power - dt * (0.08 + speed * 0.025 + (boost && hasPower ? 0.25 : 0)), 0, 100);
    if (-s.pos.y < 4.5 && this.env.dayFactor > 0.35) s.power = clamp(s.power + dt * 1.2, 0, 100);
    if (this.baseStatus.solar > 0) {
      for (const st of this.world.structures) {
        if (st.type === 'solar' && st.pos.distanceTo(s.pos) < 35) s.power = clamp(s.power + dt * 3, 0, 100);
      }
    }

    // Crush depth & perimeter defense cooldown
    const depth = -s.pos.y;
    if (depth > s.depthLimit && this.mode !== 'creative') {
      this.damageSeamoth((depth - s.depthLimit) * 0.025 * dt + 0.8 * dt, 'Давление корпуса');
      if (!this.seamothWarnT || this.playTime - this.seamothWarnT > 6) {
        this.seamothWarnT = this.playTime;
        this.sound.alarm();
        this.ui.toast('ПРЕДЕЛ ГЛУБИНЫ КОРПУСА! Требуется модуль MK2', 'danger');
      }
    }
    s.shockCd = Math.max(0, s.shockCd - dt);

    // Visuals: propellers, rear glow, lights, cockpit visibility
    s.group.position.copy(s.pos);
    const bank = -str * 0.12;
    s.group.rotation.set(s.pitch * 0.85, s.yaw, bank, 'YXZ');
    s.group.updateMatrixWorld(true);
    const spinning = hasPower ? (0.6 + speed * 1.2) : 0.1;
    for (let i = 0; i < s.model.propellers.length; i++) s.model.propellers[i].rotation.z += dt * spinning * 3;
    s.model.rearGlow.material.opacity = hasPower ? 0.35 + Math.min(0.6, speed * 0.04) : 0.05;
    if (s.lightsOn === undefined) s.lightsOn = true;
    for (const l of s.model.lights) l.intensity = s.lightsOn && hasPower ? 30 : 0;
    s.model.lightCones.visible = s.lightsOn && hasPower && !s.cockpit;
    s.model.canopy.visible = !s.cockpit;
    s.group.traverse(o => { if (o.userData && o.userData.lampPart) o.visible = !s.cockpit; });

    // Bubbles from main thruster
    if (speed > 3 && Math.random() < dt * 12) {
      const tailPos = new THREE.Vector3(0, -0.2, 3.4).applyMatrix4(s.group.matrixWorld);
      this.world.spawnBubbles(tailPos, 2, 0.5, 2);
    }

    // Camera position
    if (s.cockpit) {
      const camLocal = new THREE.Vector3(0, 0.86, -0.15).applyMatrix4(s.group.matrixWorld);
      this.camera.position.copy(camLocal);
      this.camera.quaternion.copy(s.group.quaternion);
      this.camera.rotateX(-0.24);
      this.camera.rotation.order = 'YXZ';
      s.model.canopy.visible = false;
    } else {
      const e = new THREE.Euler(p.pitch * 0.55, s.yaw, 0, 'YXZ');
      const off = new THREE.Vector3(0, 1.85, 10.6).applyEuler(e);
      const desiredCam = new THREE.Vector3().copy(s.pos).add(off);
      const cfloor = this.world.height(desiredCam.x, desiredCam.z) + 1.1;
      if (desiredCam.y < cfloor) desiredCam.y = cfloor;
      this.camera.position.lerp(desiredCam, 1 - Math.exp(-dt * 9));
      this.camera.lookAt(s.pos.x, s.pos.y + 0.3, s.pos.z);
      this.camera.rotation.order = 'YXZ';
    }
  }

  // ——— Habitat builder ———

  buildMenuItems() {
    return [...BUILDS, { id: 'rocket_platform', name: 'Ракета «Нептун» (платформа)', cost: ROCKET_STAGES[0].cost, desc: ROCKET_STAGES[0].desc, kind: 'rocket' }];
  }

  toggleBuildMode(force = null) {
    if (this.player.mode === 'seamoth') { this.ui.toast('Выйдите из «Нереиды», чтобы строить'); return; }
    const next = force === null ? !this.buildMode : force;
    if (next && !this.toolsOwned.has('builder') && this.mode !== 'creative') {
      this.ui.toast('Требуется Строитель среды. Синтезируйте его в Фабрикаторе.', 'danger');
      this.ui.craftCat = 'tools';
      this.openPDA('craft');
      return;
    }
    this.buildMode = next;
    if (next) {
      this.selectedSlot = HOTBAR.indexOf('builder');
      this.ui.toast('Режим строительства: [ЛКМ] установить, [R] поворот, [1–9] выбор, [B] закрыть');
      this.sound.open();
    } else this.sound.close();
    this.setBuildGhost(next);
    this.ui.updateBuildBar();
  }

  selectBuildIndex(i) {
    const list = this.buildMenuItems();
    this.buildIndex = ((i % list.length) + list.length) % list.length;
    if (this.buildMode) this.setBuildGhost(true);
    this.ui.updateBuildBar();
  }

  setBuildGhost(show) {
    if (this.ghostMesh) {
      this.scene.remove(this.ghostMesh);
      this.ghostMesh.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      this.ghostMesh = null;
    }
    if (show) {
      const item = this.buildMenuItems()[this.buildIndex];
      this.ghostMesh = createBuildMesh(item.id, this.ghostMat);
      this.ghostMesh.renderOrder = 5;
      this.scene.add(this.ghostMesh);
    }
  }

  updateBuildGhost() {
    if (!this.buildMode || !this.ghostMesh) return;
    const list = this.buildMenuItems();
    const item = list[this.buildIndex];
    const camPos = this.camera.position;
    const fwd = this.cameraForward();
    let pos = this.buildGhostPos;
    let valid = this.mode === 'creative' || this.hasCost(item.cost);

    if (item.id === 'rocket_platform') {
      const fx = -Math.sin(this.player.yaw), fz = -Math.cos(this.player.yaw);
      let x = camPos.x + fx * 20, z = camPos.z + fz * 20;
      const r = Math.hypot(x, z);
      if (r < 26) { x = x / (r || 1) * 26; z = z / (r || 1) * 26; }
      pos.set(Math.round(x), 0, Math.round(z));
      for (const s of this.world.structures) if (s.type === 'rocket_platform' && s.pos.distanceTo(pos) < 30) valid = false;
      if (-this.player.pos.y > 4) { /* can deploy platform while swimming underwater */ }
    } else {
      let hit = null;
      const tmp = new THREE.Vector3();
      for (let t = 3.5; t <= 32; t += 0.75) {
        tmp.copy(camPos).addScaledVector(fwd, t);
        const h = this.world.height(tmp.x, tmp.z);
        if (tmp.y <= h + 0.3) { hit = tmp.clone(); hit.y = h; break; }
      }
      if (hit) pos.copy(hit);
      else {
        pos.copy(camPos).addScaledVector(fwd, 10);
        pos.y -= 1.2;
        const floor = this.world.height(pos.x, pos.z);
        if (pos.y < floor) pos.y = floor;
      }
      pos.x = Math.round(pos.x * 2) / 2;
      pos.z = Math.round(pos.z * 2) / 2;
      for (const s of this.world.structures) {
        if (s.type !== 'beacon' && s.pos.distanceTo(pos) < 2.8) valid = false;
      }
    }

    this.ghostMesh.position.copy(pos);
    this.ghostMesh.rotation.y = this.buildRot;
    this.ghostMat.color.setHex(valid ? 0x4dff9b : 0xff5468);
    this.buildCanPlace = valid;
  }

  placeCurrentBuild() {
    const item = this.buildMenuItems()[this.buildIndex];
    if (!this.buildCanPlace) {
      this.sound.alarm();
      this.ui.toast('Нельзя разместить здесь (или недостаточно ресурсов)', 'danger');
      return;
    }
    this.payCost(item.cost);
    const rec = this.world.addStructure(item.id, this.buildGhostPos.clone(), this.buildRot);
    if (item.id === 'rocket_platform') { rec.stage = 1; this.ui.toast('Платформа установлена! Подплывите к ней и нажмите [E] для сборки корпуса.', 'gold'); }
    else this.ui.toast('Установлено: ' + item.name);
    this.stats.built++;
    this.toolSwing = 1;
    this.sound.build();
    this.world.spawnBubbles(this.buildGhostPos, 22, 2.5, 3);
    this.evaluateObjectives();
  }

  // ——— Targeting, interaction, tools, scanning ———

  cameraForward() {
    if (!this._camFwd) this._camFwd = new THREE.Vector3();
    return this.camera.getWorldDirection(this._camFwd);
  }

  updateSpecialTargetCache() {
    // Anchor special target positions for rocket platforms each frame dynamically via lookup
  }

  collectCandidateTargets() {
    const eye = this.camera.position;
    const fwd = this.cameraForward();
    const p = this.player;
    const interacts = [];
    const scans = [];
    const v = new THREE.Vector3();

    const push = (arr, data, maxDist, cone = 0.86) => {
      v.set(data.x - eye.x, data.y - eye.y, data.z - eye.z);
      const dist = v.length();
      if (dist > maxDist || dist < 0.05) return;
      v.divideScalar(dist);
      const dot = v.dot(fwd);
      if (dot < cone && dist > 2.5) return;
      const score = dot * 4 - dist * 0.12 + (data.priority || 0);
      arr.push({ ...data, distance: dist, score });
    };

    if (p.inLifepod) {
      const lp = this.world.lifepod;
      const worldPt = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(lp.matrixWorld);
      const h = worldPt(4.35, 2.1, 0);
      push(interacts, { kind: 'lifepod_exit', x: h.x, y: h.y, z: h.z, label: 'Шлюз капсулы №7', verb: 'Выйти в океан', markerScale: 1.5, priority: 5 }, 8.5, 0.82);
      const f = worldPt(-2.4, 2.2, -3.45);
      push(interacts, { kind: 'station_fab', x: f.x, y: f.y, z: f.z, label: 'Фабрикатор капсулы', verb: 'Открыть меню крафта', markerScale: 1.5, priority: 2 }, 8.5, 0.85);
      const r = worldPt(-3.65, 2.0, 1.1);
      push(interacts, { kind: 'lifepod_radio', x: r.x, y: r.y, z: r.z, label: this.flags.lifepod_radio_fixed ? 'Радио (связь активна)' : 'Повреждённый радиомодуль', verb: this.flags.lifepod_radio_fixed ? 'Слушать сводку' : 'Починить (нужен Ремонтный инструмент)', markerScale: 1.3 }, 8.5, 0.85);
      const m = worldPt(-4.1, 2.55, -1.6);
      push(interacts, { kind: 'lifepod_med', x: m.x, y: m.y, z: m.z, label: 'Медицинский шкаф', verb: this.medCabinetCd > 0 ? `Перезарядка ${Math.ceil(this.medCabinetCd)} с` : 'Обработать раны / взять медпакет', markerScale: 1.2 }, 8.5, 0.85);
      const l = worldPt(2.6, 2.0, -3.35);
      push(interacts, { kind: 'station_inv', x: l.x, y: l.y, z: l.z, label: 'Грузовой шкаф', verb: 'Открыть инвентарь', markerScale: 1.4 }, 8.5, 0.85);
    } else {
      const lpx = this.world.lifepod.position.x, lpy = this.world.lifepod.position.y, lpz = this.world.lifepod.position.z;
      if (Math.hypot(p.pos.x - (lpx + 7), p.pos.z - lpz) < 9 && p.pos.y > lpy - 3 && p.pos.y < lpy + 6) {
        push(interacts, { kind: 'lifepod_enter', x: lpx + 6.4, y: p.pos.y + 0.1, z: lpz, label: 'Спасательная капсула №7', verb: 'Войти через шлюз', markerScale: 2.2, priority: 6 }, 8.5, 0.72);
      }
      if (p.mode === 'swim' && this.seamoth.built) {
        const s = this.seamoth;
        const sd = s.pos.distanceTo(eye);
        if (sd < 9) {
          push(interacts, { kind: 'seamoth_board', x: s.pos.x, y: s.pos.y + 0.4, z: s.pos.z, label: 'Подводный аппарат «Нереида»', verb: s.hull > 0 ? 'Войти в кабину' : 'Починить корпус (Ремонтный инструмент)', markerScale: 3.2, priority: 4 }, 9, 0.78);
          push(interacts, { kind: 'seamoth_repair', x: s.pos.x, y: s.pos.y, z: s.pos.z, label: 'Корпус «Нереиды»', verb: s.hull < s.maxHull ? `Починить корпус (${Math.round(s.hull)}%)` : 'Корпус в норме', markerScale: 3.2 }, 11, 0.85);
        }
      }

      // Resource nodes & harvestable flora
      const near = this.world.queryNearbyNodes(p.pos, 7.5);
      for (const n of near) {
        push(interacts, { kind: 'node', id: n.uid, ref: n, x: n.x, y: n.y, z: n.z, label: n.label, verb: n.verb || (n.kind === 'outcrop' ? 'Разбить' : 'Собрать'), markerScale: n.radius * 1.1, scanId: n.scanId }, 7.2, 0.87);
        if (n.scanId) push(scans, { kind: 'node', id: n.uid, ref: n, x: n.x, y: n.y, z: n.z, label: n.label, scanId: n.scanId }, 20, 0.93);
      }

      // World special interactive objects
      for (const t of this.world.specialTargets) {
        if (t.active === false) continue;
        if (t.exteriorOnly && p.inLifepod) continue;
        if (t.kind === 'lifepod_supply') {
          push(interacts, { kind: t.kind, id: t.id, ref: t, x: t.pos.x, y: t.pos.y, z: t.pos.z, label: t.label, verb: t.verb, markerScale: 1.4, priority: 3 }, 7.5, 0.85);
          continue;
        }
        if (t.kind === 'lifepod_enter' || !t.label) continue;
        const reach = t.kind === 'wreck_door' ? 8.5 : 7.5;
        push(interacts, { kind: t.kind, id: t.id, ref: t, x: t.pos.x, y: t.pos.y, z: t.pos.z, label: t.label, verb: t.verb, markerScale: t.radius * 1.15, scanId: t.scanId, scanned: t.scanned }, reach, 0.86);
        if (t.scanId) push(scans, { kind: t.kind, id: t.id, ref: t, x: t.pos.x, y: t.pos.y, z: t.pos.z, label: t.label, scanId: t.scanId }, 24, 0.92);
      }

      // Habitat stations & rocket platform
      for (const s of this.world.structures) {
        let label = '', verb = '', kind = '', markerScale = 2, reach = 7.5;
        if (s.type === 'fabricator') { kind = 'station_fab'; label = 'Фабрикатор базы'; verb = 'Открыть крафт'; }
        else if (s.type === 'medstation') { kind = 'station_med'; label = 'Медицинский пост'; verb = 'Лечение и аптечка'; }
        else if (s.type === 'storage') { kind = 'station_inv'; label = 'Хранилище базы'; verb = 'Открыть инвентарь'; }
        else if (s.type === 'beacon') { kind = 'beacon_info'; label = s.beaconLabel; verb = 'Маяк активен на карте'; }
        else if (s.type === 'rocket_platform') {
          kind = 'rocket_platform'; reach = 20; markerScale = 5;
          label = `Ракета «Нептун» — этап ${s.stage}/3`;
          verb = s.stage === 1 ? `Собрать корпус (Ступень II: ${this.ui.costString(ROCKET_STAGES[1].cost)})` : s.stage === 2 ? `Установить двигатель (${this.ui.costString(ROCKET_STAGES[2].cost)})` : 'ЗАПУСТИТЬ РАКЕТУ «НЕПТУН»';
        }
        if (kind) push(interacts, { kind, id: s.id, ref: s, x: s.pos.x, y: s.pos.y + 2.2, z: s.pos.z, label, verb, markerScale, priority: 2 }, reach, kind === 'rocket_platform' ? 0.75 : 0.84);
      }

      // Static flora scan targets
      for (const fs of this.floraScanTargets) {
        if (Math.abs(fs.pos.x - eye.x) > 26 || Math.abs(fs.pos.z - eye.z) > 26) continue;
        push(scans, { kind: 'flora_scan', x: fs.pos.x, y: fs.pos.y, z: fs.pos.z, label: fs.label, scanId: fs.scanId, markerScale: fs.markerScale }, 23, 0.94);
      }

      // Creatures
      const ct = this.eco.getAimTarget(eye, fwd, 24);
      if (ct) {
        push(scans, ct, 24, 0.9);
        if (ct.kind === 'catch_fish') push(interacts, ct, 7.0, 0.88);
      }
    }

    interacts.sort((a, b) => b.score - a.score);
    scans.sort((a, b) => b.score - a.score);

    // Filter scan candidates that are already completed one-shot objects
    this.scanCandidate = scans.find(s => this.isScannableNow(s)) || null;
    this.currentTarget = interacts[0] || (scans[0] || null);
  }

  isScannableNow(t) {
    if (!t || !t.scanId) return false;
    if (t.kind === 'fragment') {
      const f = this.world.fragments.find(x => x.id === t.id);
      return f ? !f.scanned : false;
    }
    if (t.kind === 'databox') return !(t.ref && t.ref.scanned);
    if (t.kind === 'alien_terminal') return !t.scanned;
    return true;
  }

  handleInteract() {
    if (this.state !== 'playing') return;
    this.sound.init();
    if (this.player.mode === 'seamoth') { this.exitSeamoth(); return; }
    this.collectCandidateTargets();
    const t = this.currentTarget;
    // Direct proximity fallbacks when crosshair is slightly off
    if (!t && !this.player.inLifepod) {
      if (this.seamoth.built && this.seamoth.pos.distanceTo(this.player.pos) < 7) { this.boardSeamoth(); return; }
      const lpDist = Math.hypot(this.player.pos.x, this.player.pos.z);
      if (lpDist < 11) { this.enterLifepod(); return; }
    }
    if (!t) return;

    switch (t.kind) {
      case 'lifepod_enter': this.enterLifepod(); break;
      case 'lifepod_exit': this.exitLifepod(); break;
      case 'station_fab': case 'station_inv': case 'station_med':
        if (t.kind === 'station_fab') { this.ui.craftCat = this.ui.craftCat || 'tools'; this.openPDA('craft'); }
        else if (t.kind === 'station_inv') this.openPDA('inventory');
        else {
          this.player.health = Math.min(100, this.player.health + 40);
          if (this.playTime - (t.ref.lastMed || -99) > 60) { this.addItem('medkit', 1); t.ref.lastMed = this.playTime; }
          this.sound.heal(); this.ui.toast('Медицинский пост: здоровье восстановлено, аптечка выдана');
        }
        break;
      case 'beacon_info': this.ui.toast(`${t.ref.beaconLabel} отображается на компасе и карте`); break;
      case 'lifepod_supply': {
        this.world.lifepodSupplyTaken = true;
        t.ref.active = false;
        this.world.lifepod.userData.supplyCrate.visible = false;
        this.addItem('nutrient_block', 3); this.addItem('filtered_water', 3); this.addItem('medkit', 2);
        this.addItem('battery', 2); this.addItem('silicone', 1);
        this.sound.pickup();
        this.ui.toast('Паёк открыт: еда ×4, вода ×4, аптечки ×2, батареи ×2, силикон', 'gold');
        break;
      }
      case 'lifepod_med': {
        if (this.medCabinetCd > 0) { this.ui.toast(`Медшкаф перезаряжается: ${Math.ceil(this.medCabinetCd)} с`); break; }
        if (this.player.health < 100) { this.player.health = Math.min(100, this.player.health + 45); this.ui.toast('Медшкаф: раны обработаны (+45 здоровья)'); }
        else { this.addItem('medkit', 1); this.ui.toast('Медшкаф: получена аптечка'); }
        this.medCabinetCd = 45; this.sound.heal();
        break;
      }
      case 'lifepod_radio': {
        if (!this.flags.lifepod_radio_fixed) {
          if (!this.toolsOwned.has('repair_tool')) {
            this.ui.toast('Нужен Ремонтный инструмент — соберите его в Фабрикаторе (силикон, титан, медь)', 'danger');
            this.sound.alarm();
          } else {
            this.flags.lifepod_radio_fixed = true;
            this.blueprints.add('seamoth'); this.flags.seamoth_unlocked = true;
            this.flags.alien_known = true;
            this.sound.build();
            this.world.spawnBubbles(new THREE.Vector3(-1.4, 10, -1.2), 30, 1, 3);
            this.radio('ДАЛЬНЯЯ РАДИОСВЯЗЬ', 'Антенна восстановлена! Перехвачен пакет аварийных маяков «Одиссея»: загружены чертежи субмарины «Нереида» и координаты сигнала Древних (метка ДС).', 13);
            this.evaluateObjectives();
          }
        } else {
          const tips = [
            'Перехват сигнала: ионные ядра расположены в обители Древних на глубине ~275 м. Для спуска нужен «Нереида» MK2 или баллон U-180 с усиленным скафандром.',
            'Сводка буёв: водорослевый лес к югу богат медью и силиконом. Хищники сталкеры боятся ударов ножа.',
            'Сигнал с острова к северо-востоку: на ретрансляторе замечен технологический сейф «Одиссея».',
          ];
          this.radio('РАДИО КАПСУЛЫ', tips[Math.floor(this.playTime) % tips.length], 11);
        }
        break;
      }
      case 'seamoth_board': if (this.seamoth.hull <= 0) this.repairSeamothByTool(); else this.boardSeamoth(); break;
      case 'seamoth_repair': this.repairSeamothByTool(); break;
      case 'node': this.harvestNodeAction(t.ref, false); break;
      case 'catch_fish': {
        const item = this.eco.catchFish(t.ref);
        if (item) { this.addItem(item, 1); this.sound.pickup(); this.ui.toast(`Поймано: ${ITEMS[item].name}`); }
        break;
      }
      case 'ion_core': this.takeIonCore(t.ref); break;
      case 'databox': case 'fragment': case 'alien_terminal':
        if (t.scanId && t.kind !== 'fragment') { /* prompt below */ }
        if (this.toolsOwned.has('scanner')) { this.selectSlot(HOTBAR.indexOf('scanner')); this.ui.toast('Сканер готов — удерживайте [ПКМ] или [R]'); }
        else this.ui.toast('Для сканирования нужен Сканер');
        break;
      case 'wreck_door': this.openWreckDoor(t.ref); break;
      case 'rocket_platform': this.rocketStageInteract(t.ref); break;
    }
  }

  enterLifepod() {
    const p = this.player;
    this.world.lifepod.updateMatrixWorld(true);
    const inside = new THREE.Vector3(1.8, 2.38, 0).applyMatrix4(this.world.lifepod.matrixWorld);
    p.pos.copy(inside); p.vel.set(0, 0, 0);
    p.inLifepod = true; p.mode = 'swim';
    p.yaw = 0.85; p.pitch = -0.04;
    p.oxygen = p.maxOxygen;
    this.sound.open();
    this.ui.toast('Капсула №7: кислород пополняется. [E] у шлюза — выйти наружу');
  }

  exitLifepod() {
    const p = this.player;
    this.world.lifepod.updateMatrixWorld(true);
    const outside = new THREE.Vector3(7.8, -0.2, 0).applyMatrix4(this.world.lifepod.matrixWorld);
    outside.y = -0.3;
    p.pos.copy(outside); p.vel.set(0, 0, 0);
    p.inLifepod = false;
    p.yaw = Math.PI / 2; p.pitch = -0.12; // look toward capsule briefly? Turn toward open ocean & wreck
    p.yaw = 0.55;
    this.sound.splash();
  }

  harvestNodeAction(node, byKnife) {
    const res = this.world.harvestNode(node);
    if (!res) return;
    const qty = res.qty + (byKnife && node.kind === 'flora' ? 1 : 0);
    this.addItem(res.item, qty);
    if (res.bonusItem && res.bonusQty) this.addItem(res.bonusItem, res.bonusQty);
    if (node.kind === 'outcrop') {
      this.sound.breakRock();
      this.shakeAmount = Math.max(this.shakeAmount, 0.18);
      this.ui.toast(`+${qty} ${ITEMS[res.item].name}${res.bonusItem ? `, +${res.bonusQty} ${ITEMS[res.bonusItem].name}` : ''}`);
    } else this.sound.pickup();
    if (node.kind !== 'outcrop') this.ui.toast(`+${qty} ${ITEMS[res.item].name}`);
    this.world.spawnBubbles(new THREE.Vector3(node.x, node.y, node.z), node.kind === 'outcrop' ? 12 : 5, 1.0, 2.2);
    this.toolSwing = 1;
    this.evaluateObjectives();
  }

  takeIonCore(t) {
    if (!t || t.active === false) return;
    t.active = false;
    if (t.coreGroup) t.coreGroup.visible = false;
    if (t.obj) { t.obj.visible = false; t.obj.userData.taken = true; }
    this.flags.ion_core = true;
    this.flags.alien_known = true;
    this.addItem('ion_crystal', 1);
    this.sound.roar(true);
    this.shakeAmount = 0.85;
    this.ui.toast('Получено Ионное ядро Древних!', 'gold');
    this.radio('СЕТЬ ДРЕВНИХ // ПРОТОКОЛ БЕЗОПАСНОСТИ', 'Ионное ядро извлечено. Энергетическая сеть перешла в тревожный режим — покиньте глубины немедленно!', 12);
    let nearest = null, nd = 1e9;
    for (const l of this.eco.leviathans) { const d = l.pos.distanceTo(this.player.pos); if (d < nd) { nd = d; nearest = l; } }
    if (nearest) nearest.provokedT = 85;
    this.evaluateObjectives();
  }

  openWreckDoor(rec) {
    if (!rec || rec.opened) { this.ui.toast('Отсек уже пуст'); return; }
    if (!this.toolsOwned.has('laser_cutter') && this.mode !== 'creative') {
      this.ui.toast('Гермодверь не поддаётся — нужен Лазерный резак (чертёж в сейфах «Одиссея»)', 'danger');
      this.sound.alarm(); return;
    }
    rec.opened = true;
    rec.target.active = false;
    this.sound.explosion();
    this.sound.build();
    this.shakeAmount = 0.35;
    this.world.spawnBubbles(rec.pos, 45, 3, 4);
    const loot = [['titanium', 5], ['copper', 3], ['lithium', 2], ['computer_chip', 1]];
    const extra = [['diamond', 2], ['gold', 3], ['lead', 3], ['lithium', 3]][this.world.wreckDoors.indexOf(rec) % 4];
    loot.forEach(([k, q]) => this.addItem(k, q));
    this.addItem(extra[0], extra[1]);
    this.flags.wreck_opened = true;
    this.ui.toast(`Отсек вскрыт! Титан, медь, литий, чип, ${ITEMS[extra[0]].name} и др.`, 'gold');
    this.evaluateObjectives();
  }

  repairSeamothByTool() {
    const s = this.seamoth;
    if (s.hull >= s.maxHull) { this.ui.toast('Корпус «Нереиды» уже в идеальном состоянии'); return; }
    s.hull = Math.min(s.maxHull, s.hull + 40);
    s.power = Math.min(100, s.power + 15);
    s.group.visible = true;
    this.sound.build();
    this.world.spawnBubbles(s.pos, 14, 2, 3);
    this.ui.toast(`Корпус «Нереиды» восстановлен до ${Math.round(s.hull)}%`);
  }

  rocketStageInteract(rec) {
    if (!rec || rec.type !== 'rocket_platform') return;
    if (rec.stage === 1) {
      const st = ROCKET_STAGES[1];
      if (!this.hasCost(st.cost)) { this.ui.toast('Не хватает ресурсов: ' + this.ui.costString(st.cost), 'danger'); this.sound.alarm(); return; }
      this.payCost(st.cost); rec.stage = 2;
      addRocketStage(rec.mesh, 2);
      this.sound.craft(); this.sound.build();
      this.radio('СБОРКА «НЕПТУНА»', 'Ступень II установлена: корпус ракеты смонтирован на платформе. Осталось силовая установка.', 9);
    } else if (rec.stage === 2) {
      const st = ROCKET_STAGES[2];
      if (!this.hasCost(st.cost)) { this.ui.toast('Не хватает ресурсов: ' + this.ui.costString(st.cost), 'danger'); this.sound.alarm(); return; }
      this.payCost(st.cost); rec.stage = 3;
      addRocketStage(rec.mesh, 3);
      this.sound.craft(); this.sound.build();
      this.flags.rocket_ready = true;
      this.evaluateObjectives();
      this.radio('КПК // РАКЕТА ГОТОВА', 'Системы «Нептуна» синхронизированы. Подойдите к платформе и нажмите [E] для запуска!', 11);
    } else {
      this.startLaunch(rec);
    }
  }

  useTool() {
    if (this.state !== 'playing' || this.player.mode === 'seamoth') return;
    this.sound.init();
    if (this.buildMode) { this.placeCurrentBuild(); return; }
    const id = HOTBAR[this.selectedSlot];
    if (!this.toolsOwned.has(id)) {
      this.ui.toast(`${ITEMS[id].name} ещё не изготовлен — откройте [Tab] → Фабрикатор`);
      this.ui.focusRecipe = id;
      this.openPDA('craft');
      return;
    }
    if (id === 'knife') {
      this.toolSwing = 1; this.sound.knife();
      const hit = this.eco.strike(this.camera.position, this.cameraForward(), 6.0, 1);
      if (hit && hit.kind === 'fish') { this.addItem(hit.item, 1); this.ui.toast(`Поймана рыба: ${ITEMS[hit.item].name}`); }
      else {
        this.collectCandidateTargets();
        if (this.currentTarget && this.currentTarget.kind === 'node') this.harvestNodeAction(this.currentTarget.ref, true);
      }
      this.toolSwingRepeat = 0.36;
    } else if (id === 'builder') {
      this.toggleBuildMode(true);
    } else if (id === 'laser_cutter') {
      this.toolSwing = 0.5;
      this.collectCandidateTargets();
      const t = this.currentTarget;
      if (t && t.kind === 'wreck_door') this.openWreckDoor(t.ref);
      else if (t && t.kind === 'node') { this.harvestNodeAction(t.ref, true); this.sound.knife(); }
    } else if (id === 'repair_tool') {
      this.collectCandidateTargets();
      const t = this.currentTarget;
      if (t && (t.kind === 'seamoth_board' || t.kind === 'seamoth_repair')) this.repairSeamothByTool();
      else if (t && t.kind === 'lifepod_radio') this.handleInteract();
      else if (this.seamoth.built && this.seamoth.pos.distanceTo(this.player.pos) < 12) this.repairSeamothByTool();
      this.toolSwing = 0.6;
    }
  }

  updateScanning(dt) {
    const sel = HOTBAR[this.selectedSlot];
    const scannerEquipped = this.toolsOwned.has('scanner') && sel === 'scanner';
    const wantsScan = this.player.mode === 'seamoth'
      ? (this.mouseRight || this.keyR)
      : (scannerEquipped && (this.mouseRight || this.keyR || this.mouseLeft));

    this.scanCooldown = Math.max(0, this.scanCooldown - dt);
    const cand = this.scanCandidate;
    if (wantsScan && cand && this.scanCooldown <= 0 && this.state === 'playing') {
      const id = cand.id || `${cand.label}_${cand.scanId}`;
      if (this.scanTargetId !== id) { this.scanTargetId = id; this.scanProgress = 0; }
      this.scanning = true;
      const prev = this.scanProgress;
      this.scanProgress = Math.min(1, this.scanProgress + dt / 2.3);
      if (Math.floor(prev * 10) !== Math.floor(this.scanProgress * 10)) this.sound.scanTick();
      this.updateScanBeam(cand, true);
      if (this.scanProgress >= 1) {
        this.completeScan(cand);
        this.scanProgress = 0;
        this.scanCooldown = 0.9;
        this.scanning = false;
      }
    } else {
      this.scanning = false;
      this.scanProgress = Math.max(0, this.scanProgress - dt * 2.5);
      this.scanBeam.visible = false;
      this.scanImpact.visible = false;
    }
  }

  updateScanBeam(cand, show) {
    if (!show || !cand) { this.scanBeam.visible = false; this.scanImpact.visible = false; return; }
    const start = new THREE.Vector3(0.24, -0.2, -0.5).applyMatrix4(this.camera.matrixWorld);
    const end = new THREE.Vector3(cand.x, cand.y, cand.z);
    const dist = start.distanceTo(end);
    this.scanBeam.position.copy(start);
    this.scanBeam.lookAt(end);
    this.scanBeam.scale.set(1, 1, Math.max(0.1, dist));
    this.scanBeam.visible = true;
    this.scanImpact.position.copy(end);
    this.scanImpact.visible = true;
  }

  // ——— Input & pointer lock ———

  bindInput() {
    const canvas = this.renderer.domElement;
    this.fxRand = mulberry32(777);
    this.pulseRings = [];

    window.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      if (!this.pointerLocked && this.state === 'playing' && performance.now() > this.suppressPauseUntil) this.pause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });
    window.addEventListener('blur', () => {
      this.keys.clear(); this.mouseLeft = false; this.mouseRight = false; this.keyR = false; this.dragLook = false;
    });

    document.addEventListener('mousemove', (e) => {
      if (this.state !== 'playing') return;
      if (document.pointerLockElement === canvas || (this.dragLook && (e.buttons & 4 || e.buttons & 2))) {
        const s = 0.0022 * this.settings.sensitivity;
        this.player.yaw -= e.movementX * s;
        this.player.pitch -= e.movementY * s * (this.settings.invertY ? -1 : 1);
        this.player.pitch = clamp(this.player.pitch, -1.46, 1.46);
      }
    });

    canvas.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing') return;
      this.sound.init();
      if (document.pointerLockElement !== canvas) {
        this.suppressPauseUntil = performance.now() + 1800;
        this.requestPointerLock();
        this.dragLook = true;
        return;
      }
      if (e.button === 0) { this.mouseLeft = true; this.useTool(); }
      if (e.button === 2) this.mouseRight = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseLeft = false;
      if (e.button === 2) this.mouseRight = false;
      if (e.buttons === 0) this.dragLook = false;
    });

    window.addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat && !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) { this.keys.add(e.code); return; }

      // Modals first
      if (!$('settings-modal').classList.contains('hidden')) { if (e.code === 'Escape') this.closeSettings(); return; }
      if (!$('help-modal').classList.contains('hidden')) { if (e.code === 'Escape') this.closeHelp(); return; }

      if (this.state === 'title') {
        if (e.code === 'Space' || e.code === 'Enter') this.startNewGame(this.selectedMode);
        return;
      }
      if (this.state === 'dead' || this.state === 'victory' || this.state === 'cinematic') return;

      if (this.state === 'pda') {
        if (e.code === 'Tab' || e.code === 'Escape') this.closePDA();
        return;
      }
      if (this.state === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') this.resume();
        return;
      }
      if (this.state !== 'playing') return;

      this.keys.add(e.code);
      this.sound.init();

      if (e.code === 'Tab') { this.openPDA('inventory'); return; }
      if (e.code === 'KeyP' || (e.code === 'Escape' && document.pointerLockElement !== canvas)) { this.pause(); return; }
      if (e.code === 'KeyB') { this.toggleBuildMode(); return; }
      if (e.code === 'KeyE') { this.handleInteract(); return; }
      if (e.code === 'KeyQ') {
        // Cycle owned tools
        let n = this.selectedSlot;
        for (let k = 0; k < HOTBAR.length; k++) { n = (n + 1) % HOTBAR.length; if (this.toolsOwned.has(HOTBAR[n])) break; }
        this.selectSlot(n); return;
      }
      if (e.code === 'KeyM') {
        this.settings.muted = !this.settings.muted; this.sound.setMuted(this.settings.muted); this.saveSettings();
        this.ui.updateMuteLabel(); this.ui.toast(this.settings.muted ? 'Звук выключен' : 'Звук включён'); return;
      }
      if (e.code === 'KeyF') {
        if (this.player.mode === 'seamoth') {
          if (this.equipment.has('seamoth_shield')) this.triggerPerimeter();
          else { this.seamoth.lightsOn = !this.seamoth.lightsOn; this.ui.toast('Фары «Нереиды»: ' + (this.seamoth.lightsOn ? 'вкл' : 'выкл')); }
        } else {
          this.flashlightOn = !this.flashlightOn;
          this.ui.toast('Фонарь скафандра: ' + (this.flashlightOn ? 'вкл' : 'выкл'));
        }
        return;
      }
      if (e.code === 'KeyV' && this.player.mode === 'seamoth') {
        const s = this.seamoth;
        s.cockpit = !s.cockpit;
        s.model.exteriorShell.visible = !s.cockpit;
        s.model.cockpit.visible = s.cockpit;
        s.model.canopy.visible = !s.cockpit;
    s.group.traverse(o => { if (o.userData && o.userData.lampPart) o.visible = !s.cockpit; });
        this.sound.click(); return;
      }
      if (e.code === 'KeyR') {
        if (this.buildMode) { this.buildRot += Math.PI / 4; this.sound.click(); }
        else this.keyR = true;
      }

      if (e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (this.buildMode) { this.selectBuildIndex(n - 1); }
        else if (n >= 1 && n <= 6) this.selectSlot(n - 1);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyR') this.keyR = false;
    });
  }

  triggerPerimeter() {
    const s = this.seamoth;
    if (s.shockCd > 0) { this.ui.toast(`Периметр перезаряжается: ${Math.ceil(s.shockCd)} с`); return; }
    s.shockCd = 14;
    const hit = this.eco.perimeterShock(s.pos, 30);
    this.sound.explosion(); this.sound.sonar();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6ff8ff, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.position.copy(s.pos);
    this.sessionGroup.add(ring);
    this.pulseRings.push({ mesh: ring, life: 0 });
    this.ui.toast('Периметр разряда активирован' + (hit ? `: отогнано угроз — ${hit}` : ''));
  }

  requestPointerLock() {
    const canvas = this.renderer.domElement;
    this.suppressPauseUntil = performance.now() + 1800;
    try {
      const p = canvas.requestPointerLock({ unadjustedMovement: false });
      if (p && typeof p.catch === 'function') p.catch(() => { try { canvas.requestPointerLock(); } catch (e) {} });
    } catch (e) {
      try { canvas.requestPointerLock(); } catch (e2) {}
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (e) {}
    }
  }

  onResize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  // ——— Simulation step ———

  stepSimulation(dt) {
    this.playTime += dt;
    this.stats.playTime += dt;
    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    this.medCabinetCd = Math.max(0, this.medCabinetCd - dt);
    this.toolSwing = Math.max(0, this.toolSwing - dt * 3.2);

    // Scheduled story messages
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.playTime >= this.timers[i].t) {
        const fn = this.timers[i].fn;
        this.timers.splice(i, 1);
        try { fn(); } catch (e) {}
      }
    }

    // Keyboard arrow look fallback
    const lookSp = 1.75 * dt * this.settings.sensitivity;
    if (this.keys.has('ArrowLeft')) this.player.yaw += lookSp;
    if (this.keys.has('ArrowRight')) this.player.yaw -= lookSp;
    if (this.keys.has('ArrowUp')) this.player.pitch = clamp(this.player.pitch + lookSp, -1.46, 1.46);
    if (this.keys.has('ArrowDown')) this.player.pitch = clamp(this.player.pitch - lookSp, -1.46, 1.46);

    // Auto-repeat tools when holding mouse
    if (this.mouseLeft && this.pointerLocked) {
      this.toolHoldT = (this.toolHoldT || 0) - dt;
      if (this.toolHoldT <= 0) {
        const id = HOTBAR[this.selectedSlot];
        if (id === 'knife' || id === 'laser_cutter' || id === 'repair_tool') { this.useTool(); this.toolHoldT = 0.42; }
        else if (id === 'builder' && this.buildMode) { this.toolHoldT = 0.35; }
      }
    } else this.toolHoldT = 0;

    this.targetTick = (this.targetTick || 0) - dt;
    if (this.targetTick <= 0) { this.targetTick = 0.07; this.collectCandidateTargets(); }
    this.updateBuildGhost();
    this.updateScanning(dt);

    if (this.player.mode === 'seamoth') this.stepSeamoth(dt);
    else this.stepSwim(dt);

    this.stepSurvival(dt);

    // Ecosystem updates on fixed step when playing
    this.eco.update(dt, this.simTime, this.player.pos, this.player.mode === 'seamoth', this.seamoth.pos, false);
    this.threatNearby = this.threatNearby || (this.eco.dangerLevel || 0) > 0.72;

    if (this.mode !== 'creative') {
      this.autosaveT = (this.autosaveT || 0) + dt;
      if (this.autosaveT > 60) { this.autosaveT = 0; this.saveGame(false); }
    }
  }

  stepSwim(dt) {
    const p = this.player;
    const wIn = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const sIn = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const vIn = (this.keys.has('Space') ? 1 : 0) - ((this.keys.has('KeyC') || this.keys.has('ControlLeft')) ? 1 : 0);

    if (p.inLifepod) {
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      const mx = fx * wIn + rx * sIn, mz = fz * wIn + rz * sIn;
      const ml = Math.hypot(mx, mz);
      const spd = 4.4 * (ml > 1 ? 1 / ml : 1);
      p.pos.x += mx * spd * dt;
      p.pos.z += mz * spd * dt;
      const lpx = this.world.lifepod.position.x, lpz = this.world.lifepod.position.z;
      const dx = p.pos.x - lpx, dz = p.pos.z - lpz, d = Math.hypot(dx, dz);
      if (d > 4.25) { p.pos.x = lpx + dx / d * 4.25; p.pos.z = lpz + dz / d * 4.25; }
      const bob = ml > 0.1 ? Math.abs(Math.sin(this.simTime * 9)) * 0.05 : 0;
      p.pos.y = this.world.lifepod.position.y + 2.38 + bob;
      p.vel.set(0, 0, 0);
      p.oxygen = Math.min(p.maxOxygen, p.oxygen + dt * 25);
      this.camera.position.copy(p.pos);
      this.camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
      return;
    }

    const fx = -Math.sin(p.yaw) * Math.cos(p.pitch), fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * Math.cos(p.pitch);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    let mx = fx * wIn + rx * sIn, my = fy * wIn + vIn, mz = fz * wIn + rz * sIn;
    const ml = Math.hypot(mx, my, mz);
    if (ml > 1e-4) { mx /= ml; my /= ml; mz /= ml; }

    const sel = HOTBAR[this.selectedSlot];
    const seaglideOn = sel === 'seaglide' && this.toolsOwned.has('seaglide');
    let speed = 5.6;
    if (this.equipment.has('fins')) speed *= 1.35;
    if (seaglideOn) speed *= 2.35;
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    if (sprint && ml > 0.1) speed *= 1.38;
    if (this.baseStatus.inside) speed *= 0.85;

    const desired = new THREE.Vector3(mx * speed, my * speed, mz * speed);
    if (ml < 0.1) desired.y -= 0.22; // gentle neutral buoyancy sink
    p.vel.lerp(desired, 1 - Math.exp(-dt * (seaglideOn ? 5.5 : 4.4)));
    const prevX = p.pos.x, prevZ = p.pos.z;
    p.pos.addScaledVector(p.vel, dt);
    this.stats.distance += Math.hypot(p.pos.x - prevX, p.pos.z - prevZ) * 1;

    if (p.pos.y > 0.42) { p.pos.y = 0.42; p.vel.y = Math.min(0, p.vel.y); }
    this.world.constrainPosition(p.pos, 1.05);

    // Push out of lifepod exterior shell
    const dx = p.pos.x - this.world.lifepod.position.x, dz = p.pos.z - this.world.lifepod.position.z;
    const hd = Math.hypot(dx, dz);
    const relY = p.pos.y - this.world.lifepod.position.y;
    if (hd < 5.85 && relY > -1.8 && relY < 6.8) {
      p.pos.x = this.world.lifepod.position.x + dx / (hd || 1) * 5.85;
      p.pos.z = this.world.lifepod.position.z + dz / (hd || 1) * 5.85;
    }

    this.camera.position.copy(p.pos);
    const strafeRoll = -sIn * 0.028;
    this.camera.rotation.set(p.pitch, p.yaw, strafeRoll, 'YXZ');

    if (seaglideOn && ml > 0.1 && p.pos.y < -0.5 && this.fxRand() < dt * 16) {
      this.world.spawnBubbles(new THREE.Vector3(p.pos.x - fx, p.pos.y - 0.4, p.pos.z - fz), 2, 0.4, 1.5);
    }
  }

  currentCrushLimit() {
    if (this.mode === 'creative') return 100000;
    return this.equipment.has('dive_suit') ? 340 : 170;
  }

  stepSurvival(dt) {
    const p = this.player;
    const depth = Math.max(0, -p.pos.y);
    this.stats.maxDepth = Math.max(this.stats.maxDepth, depth);
    const inBase = this.world.getBaseAt(p.pos);
    this.baseStatus = inBase;
    this.radiationLevel = 0;

    const headAbove = !p.inLifepod && (p.pos.y + 0.22 > waveHeight(p.pos.x, p.pos.z, this.simTime));
    const seamothLife = p.mode === 'seamoth' && this.seamoth.power > 0 && this.seamoth.hull > 0;

    if (this.mode === 'creative') {
      p.oxygen = p.maxOxygen;
      p.hunger = 100; p.thirst = 100;
    } else {
      if (p.inLifepod || inBase.inside) {
        p.oxygen = Math.min(p.maxOxygen, p.oxygen + dt * 24);
      } else if (seamothLife || headAbove) {
        p.oxygen = Math.min(p.maxOxygen, p.oxygen + dt * 20);
      } else {
        let drain = 1.0;
        if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) drain *= 1.42;
        if (depth > 100) drain *= 1.15;
        if (this.equipment.has('rebreather')) drain *= 0.62;
        if (this.equipment.has('swim_chip')) drain *= 0.88;
        p.oxygen = Math.max(0, p.oxygen - drain * dt);
      }

      if (this.mode === 'survival') {
        p.hunger = Math.max(0, p.hunger - dt * 0.068);
        p.thirst = Math.max(0, p.thirst - dt * 0.085);
        if (p.hunger <= 0) { p.health -= dt * 1.4; this.checkStarveDeath('Истощение (голод)'); }
        if (p.thirst <= 0) { p.health -= dt * 2.0; this.checkStarveDeath('Обезвоживание'); }
        if (p.hunger > 82 && p.thirst > 82 && p.health < 100) p.health = Math.min(100, p.health + dt * 1.2);
      }
    }

    // Low O2 warnings and drowning
    this.alarmTimer -= dt;
    if (p.oxygen < 10 && !p.inLifepod && !headAbove && !seamothLife && !inBase.inside && this.mode !== 'creative') {
      if (this.alarmTimer <= 0) { this.alarmTimer = 4.5; this.sound.alarm(); }
      if (p.oxygen <= 0.01) {
        p.health -= dt * 13;
        this.checkStarveDeath('Недостаток кислорода (гипоксия)');
      }
    }

    // Radiation around Odyssey
    if (!p.inLifepod) {
      const rd = Math.hypot(p.pos.x + 310, p.pos.z + 370);
      this.radiationLevel = smoothstep(160, 45, rd);
      if (this.radiationLevel > 0.06 && !this.equipment.has('rad_suit') && this.mode !== 'creative') {
        p.health -= this.radiationLevel * 4.2 * dt;
        if (!this.radWarnT || this.playTime - this.radWarnT > 7) {
          this.radWarnT = this.playTime;
          this.radio('КПК // РАДИОМЕТР', 'Внимание: повышенный уровень радиации от реакторов «Одиссея». Изготовьте радиационный скафандр или покиньте зону.', 8);
          this.sound.alarm();
        }
        this.checkStarveDeath('Радиационное отравление');
      }
    }

    // Pressure & temperature
    const crush = this.currentCrushLimit();
    if (p.mode === 'swim' && depth > crush && !inBase.inside && !p.inLifepod) {
      p.health -= dt * (1.2 + (depth - crush) * 0.06);
      this.checkStarveDeath('Смерть от высокого давления');
    }
    const biomeTemp = this.biome.temp - Math.min(12, depth * 0.025);
    const ambient = lerp(biomeTemp, 24, inBase.inside || p.inLifepod || seamothLife ? 1 : 0);
    const suitRes = this.equipment.has('fiber_suit') ? 0.35 : this.equipment.has('dive_suit') ? 0.5 : 1;
    p.temp = lerp(p.temp, 24 + (ambient - 24) * suitRes, 1 - Math.exp(-dt * 0.4));
    if ((p.temp < 7 || p.temp > 41) && this.mode !== 'creative') p.health = Math.max(0, p.health - dt * 1.1);

    // Medical post inside base heals
    if (inBase.med && inBase.inside && p.health < 100) p.health = Math.min(100, p.health + dt * 3);

    // Lava pool contact damage
    if (!p.inLifepod && p.mode === 'swim') {
      for (const lp of this.world.lavaPools) {
        if (Math.hypot(p.pos.x - lp.x, p.pos.z - lp.z) < lp.r && Math.abs(p.pos.y - lp.y) < 2.5) {
          this.damagePlayer(16 * dt + 2, 'Ожог лавой');
        }
      }
      if (this.eco.playerInGas) p.health = Math.max(0, p.health - dt * 1.2);
    }

    if (p.health <= 0 && this.state === 'playing') this.die('Нехватка ресурсов жизнеобеспечения');
    p.health = clamp(p.health, 0, 100);
  }

  checkStarveDeath(cause) {
    if (this.player.health <= 0 && this.state === 'playing') this.die(cause);
  }

  // ——— Rocket launch cinematic & victory ———

  startLaunch(rec) {
    if (this.state === 'cinematic') return;
    this.state = 'cinematic';
    this.exitPointerLock();
    this.buildMode = false; this.setBuildGhost(false);
    if (this.player.mode === 'seamoth') this.exitSeamoth(true);
    $('hud').classList.add('hidden');
    $('pda-modal').classList.add('hidden');
    $('cinema-bars').classList.remove('hidden');

    // Standalone rocket ship lifting off (leaves launch pad intact)
    const ship = new THREE.Group();
    addRocketStage(ship, 3);
    ship.position.set(rec.pos.x, 2.4, rec.pos.z);
    this.sessionGroup.add(ship);
    const rb = rec.mesh.getObjectByName('rocketBody'), re = rec.mesh.getObjectByName('rocketEngine');
    if (rb) rb.visible = false;
    if (re) re.visible = false;

    const flame = createFlamePlume();
    flame.rotation.x = Math.PI; // wide base toward nozzle (up), taper down
    flame.position.y = -11.5;
    flame.visible = false;
    ship.add(flame);
    const light = new THREE.PointLight(0xff9a3c, 0, 180, 1.2);
    light.position.y = -4;
    ship.add(light);

    // Smoke sprite pool
    const smoke = [];
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.SpriteMaterial({ map: shared.glowTex, color: 0xdceef4, transparent: true, opacity: 0, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      this.sessionGroup.add(s);
      smoke.push({ s, active: false, life: 0, max: 5, vel: new THREE.Vector3(), size: 8 });
    }

    this.cinematic = { t: 0, rec, ship, flame, light, smoke, cursor: 0, smokeAcc: 0, done: false };
    this.radioCinemaShown = {};
  }

  updateLaunchCinematic(dt) {
    const c = this.cinematic;
    if (!c) return;
    c.t += dt;
    const t = c.t;
    const basePos = new THREE.Vector3(c.rec.pos.x, 2.4, c.rec.pos.z);

    if (t > 1.2 && !this.radioCinemaShown.a) { this.radioCinemaShown.a = true; $('cinema-text').textContent = 'Системы «Нептуна» в норме. Предстартовая подготовка завершена.'; }
    if (t > 2.2 && !this.radioCinemaShown.b) {
      this.radioCinemaShown.b = true;
      $('cinema-text').textContent = 'Зажигание ионного двигателя!';
      c.flame.visible = true;
      this.sound.explosion();
    }
    if (t > 5.5 && !this.radioCinemaShown.c) { this.radioCinemaShown.c = true; $('cinema-text').textContent = 'Отделение от планеты 4547-Б. Цель: низкая орбита.'; }
    if (t > 9.5 && !this.radioCinemaShown.d) { this.radioCinemaShown.d = true; $('cinema-text').textContent = 'До встречи в звёздах.'; }

    let alt = 0;
    if (t > 2.2) {
      const rt = t - 2.2;
      alt = 3.2 * rt * rt + 6 * rt;
      c.ship.position.y = basePos.y + alt;
      c.ship.rotation.y = t * 0.12;
      c.flame.material.uniforms.uTime.value = this.visualTime;
      const flick = 0.85 + Math.sin(t * 60) * 0.15;
      c.flame.scale.set(flick, 0.8 + Math.min(1.4, rt * 0.3) * flick, flick);
      c.light.intensity = 500;
      this.shakeAmount = Math.max(0, 0.55 - rt * 0.07);

      // Exhaust smoke emission
      c.smokeAcc += dt * 26;
      while (c.smokeAcc >= 1) {
        c.smokeAcc -= 1;
        const sp = c.smoke[c.cursor];
        c.cursor = (c.cursor + 1) % c.smoke.length;
        sp.active = true; sp.life = 0; sp.max = 3.5 + this.fxRand() * 2; sp.size = 10 + this.fxRand() * 8;
        const a = this.fxRand() * Math.PI * 2, r = 2 + this.fxRand() * 6;
        sp.s.position.set(c.ship.position.x + Math.cos(a) * r, Math.max(2, c.ship.position.y - 24), c.ship.position.z + Math.sin(a) * r);
        sp.vel.set(Math.cos(a) * (6 + this.fxRand() * 6), 2 + this.fxRand() * 4, Math.sin(a) * (6 + this.fxRand() * 6));
        sp.s.visible = true;
      }
    }

    for (const sp of c.smoke) {
      if (!sp.active) continue;
      sp.life += dt;
      if (sp.life > sp.max) { sp.active = false; sp.s.visible = false; continue; }
      sp.s.position.addScaledVector(sp.vel, dt);
      const k = sp.life / sp.max;
      sp.s.scale.setScalar(sp.size * (1 + k * 4));
      sp.s.material.opacity = (1 - k) * 0.55;
    }

    // Camera choreography
    const ang = t * 0.16 + 0.6;
    const orbitR = t < 2.2 ? 32 : 44 + Math.min(40, (t - 2.2) * 4);
    const camY = t < 2.2 ? 12 : basePos.y + alt * 0.92 + 18;
    this.camera.position.set(c.rec.pos.x + Math.cos(ang) * orbitR, camY + Math.sin(t * 31) * this.shakeAmount, c.rec.pos.z + Math.sin(ang) * orbitR);
    this.camera.lookAt(c.ship.position.x, c.ship.position.y + 18, c.ship.position.z);

    if (t > 11.2 && !c.done) {
      c.done = true;
      $('flash-overlay').style.opacity = '1';
      setTimeout(() => { $('flash-overlay').style.opacity = '0'; }, 350);
      setTimeout(() => this.finishVictory(), 500);
    }
  }

  finishVictory() {
    if (this.state === 'victory') return;
    this.state = 'victory';
    this.flags.won = true;
    this.exitPointerLock();
    $('cinema-bars').classList.add('hidden');
    $('hud').classList.add('hidden');
    $('victory-stats').innerHTML = this.endStatsHtml() + `<div class="end-stat" style="grid-column:1/-1"><b>${Object.keys(this.databank).length} / ${Object.keys(DATABANK).length}</b><small>Видов и технологий открыто в Базе данных</small></div>`;
    $('victory-screen').classList.remove('hidden');
    this.sound.scanDone();
    this.saveGame(false);
  }

  continueSandbox() {
    $('victory-screen').classList.add('hidden');
    if (this.mode === 'survival') this.mode = 'freedom';
    if (this.cinematic) {
      this.cinematic.ship.visible = false;
      const rec = this.cinematic.rec;
      const rb = rec.mesh.getObjectByName('rocketBody'), re = rec.mesh.getObjectByName('rocketEngine');
      if (rb) rb.visible = true; if (re) re.visible = true;
    }
    this.cinematic = null;
    this.player.pos.set(12, -0.4, 15);
    this.player.inLifepod = false; this.player.mode = 'swim';
    this.player.health = 100; this.player.oxygen = this.player.maxOxygen;
    this.state = 'playing';
    $('hud').classList.remove('hidden');
    this.suppressPauseUntil = performance.now() + 1200;
    this.ui.toast('Свободный режим: исследуйте океан без голода и жажды', 'gold');
  }

  // ——— Environment, atmosphere, viewmodels ———

  timeString() {
    const totalMin = Math.floor(this.timeOfDay * 24 * 60) % (24 * 60);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  updateEnvironment(dt) {
    const angle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunDir = this._sunDir || (this._sunDir = new THREE.Vector3());
    sunDir.set(Math.cos(angle) * 0.85, Math.sin(angle), -0.42).normalize();
    const dayFactor = smoothstep(-0.08, 0.28, sunDir.y);
    const night = smoothstep(0.04, -0.22, sunDir.y);
    const camY = this.camera.position.y;
    const camUnder = camY < -0.06;
    const p = this.player;
    const depth = Math.max(0, -p.pos.y);

    const biomeKey = this.world.getBiomeAt(p.pos.x, p.pos.y, p.pos.z);
    const biome = BIOMES[biomeKey] || BIOMES.shallows;
    if (biomeKey !== this.lastBiomeKey) {
      this.lastBiomeKey = biomeKey;
      if (this.state === 'playing') {
        this.ui.showBiomeBanner(biome.name, depth, biome.danger);
        this.sound.sonar();
      }
    }
    this.biome = biome;

    const fogCol = this._fogColor || (this._fogColor = new THREE.Color());
    let targetNear, targetFar, hemiI, sunI;
    if (!camUnder) {
      const dusk = clamp((1 - Math.abs(sunDir.y) * 3) * (1 - night), 0, 1);
      fogCol.setHex(0x9adce6).lerp(new THREE.Color(0xe9a17c), dusk * 0.75).lerp(new THREE.Color(0x0b243b), night * 0.92);
      targetNear = 180; targetFar = 1450;
      this.scene.environmentIntensity = 0.38;
      hemiI = 0.4 + dayFactor * 1.5; sunI = 0.2 + dayFactor * 3.1;
    } else {
      fogCol.setHex(biome.fog).multiplyScalar(lerp(0.15, 1.05, dayFactor));
      const deepDark = smoothstep(75, 290, depth);
      fogCol.lerp(new THREE.Color(0x03152b), deepDark * 0.62);
      targetNear = biome.near * lerp(0.7, 1.0, dayFactor);
      targetFar = biome.far * lerp(0.58, 1.0, dayFactor);
      if (this.flashlightOn) { targetNear += 5; targetFar += 16; }
      hemiI = (0.42 + dayFactor * 0.95) * lerp(1, 0.22, deepDark);
      sunI = (0.25 + dayFactor * 1.9) * lerp(1, 0.12, deepDark);
      this.scene.environmentIntensity = 0.12;
    }

    const s = 1 - Math.exp(-dt * 3.5);
    this.scene.fog.color.lerp(fogCol, s);
    if (!this.scene.background || !this.scene.background.isColor) this.scene.background = new THREE.Color();
    this.scene.background.copy(this.scene.fog.color);
    this.scene.fog.near = lerp(this.scene.fog.near, targetNear, s);
    this.scene.fog.far = lerp(this.scene.fog.far, targetFar, s);

    this.underwaterAmt = lerp(this.underwaterAmt, camUnder ? 1 : 0, 1 - Math.exp(-dt * 8));
    this.env = {
      sunDir, dayFactor, night, underwater: camUnder, depth,
      fogColor: this.scene.fog.color, fogNear: this.scene.fog.near, fogFar: this.scene.fog.far,
      hemiIntensity: hemiI, sunIntensity: sunI,
    };

    this.bloomPass.strength = lerp(0.26, 0.55, night * camUnder) + (camUnder ? 0.08 : 0);
    this.bloomPass.threshold = camUnder ? 0.82 : 0.88;
    this.renderer.toneMappingExposure = camUnder ? lerp(1.05, 1.22, deepDarkClamp(depth)) : 1.06;

    // Post-processing FX uniforms
    const o2Frac = this.mode === 'creative' ? 1 : p.oxygen / Math.max(1, p.maxOxygen);
    this.damageFx = Math.max(0, this.damageFx - dt * 1.4);
    this.fxPass.uniforms.uTime.value = this.simTime;
    this.fxPass.uniforms.uUnderwater.value = this.underwaterAmt;
    this.fxPass.uniforms.uLowO2.value = clamp((0.28 - o2Frac) / 0.28, 0, 1);
    this.fxPass.uniforms.uDamage.value = this.damageFx;
    this.fxPass.uniforms.uScan.value = lerp(this.fxPass.uniforms.uScan.value, this.scanning ? 1 : 0, 0.2);

    // DOM overlays
    $('damage-overlay').style.opacity = this.damageFx.toFixed(2);
    $('gas-overlay').style.opacity = (this.eco.playerInGas && camUnder ? 0.85 : 0).toFixed(2);

    // Player flashlight
    const camF = this.cameraForward();
    this.flashlight.position.copy(this.camera.position).addScaledVector(camF, 1.1);
    this.flashlight.target.position.copy(this.camera.position).addScaledVector(camF, 32);
    const flOn = this.flashlightOn && p.mode === 'swim' && (camUnder || night > 0.3);
    this.flashlight.intensity = flOn ? (camUnder ? 26 : 18) : 0;

    // Seaglide headlight & handheld tools
    this.updateViewmodels(dt, camUnder);
  }

  updateViewmodels(dt, camUnder) {
    const p = this.player;
    const sel = HOTBAR[this.selectedSlot];
    const seaglideActive = sel === 'seaglide' && this.toolsOwned.has('seaglide') && p.mode === 'swim';
    const showTools = (this.state === 'playing' || this.state === 'pda' || this.state === 'paused') && p.mode === 'swim' && !this.buildMode;
    for (const id of HOTBAR) {
      const m = this.toolModels[id];
      m.visible = showTools && id === sel && this.toolsOwned.has(id);
      if (!m.visible) continue;
      const speed = p.vel.length();
      const moveK = clamp(speed / 6, 0.08, 1.5);
      const bobX = Math.sin(this.simTime * 5.5) * 0.012 * moveK;
      const bobY = Math.abs(Math.cos(this.simTime * 5.5)) * 0.014 * moveK;
      const base = id === 'seaglide' ? { x: 0.05, y: -0.32, z: -0.76 } : m.userData.basePos;
      m.position.set(base.x + bobX, base.y + bobY, base.z);
      if (id === 'knife') m.scale.setScalar(0.86);
      if (id === 'scanner') m.scale.setScalar(0.76);
      m.rotation.copy(m.userData.baseRot);
      if (this.toolSwing > 0) {
        const k = Math.sin(Math.min(1, this.toolSwing) * Math.PI);
        m.rotation.x -= k * (id === 'knife' ? 0.75 : 0.22);
        m.position.z -= k * 0.14;
      }
      if (id === 'scanner' && m.userData.animated.parts[0]) m.userData.animated.parts[0].rotation.z = this.simTime * (this.scanning ? 6 : 0.6);
      if (id === 'seaglide') {
        for (const part of m.userData.animated.parts) part.rotation.z += dt * 25;
      }
      if (m.userData.beam) m.userData.beam.visible = (id === 'laser_cutter' || id === 'repair_tool') && this.mouseLeft;
    }

    const sLight = seaglideActive && camUnder ? 32 : 0;
    this.seaglideLight.intensity = sLight;
    $('sonar-wrap').classList.toggle('hidden', !(this.state === 'playing' && (p.mode === 'seamoth' || (seaglideActive && camUnder))));
  }

  titleCamera() {
    const t = this.simTime;
    this.camera.position.set(52 + Math.sin(t * 0.06) * 3.5, 7.6 + Math.sin(t * 0.21) * 0.7, 19 + Math.cos(t * 0.05) * 3.5);
    this.camera.lookAt(-32, 14.5, -15);
    this.camera.rotation.order = 'YXZ';
  }

  // ——— Frame loop ———

  frame() {
    const now = performance.now();
    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.1);

    this.fpsFrames++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsTimer); this.fpsFrames = 0; this.fpsTimer = 0; }

    if (this.seekPaused) { this.composer.render(); return; }

    const advancing = this.state === 'title' || this.state === 'playing' || this.state === 'cinematic';
    if (advancing) this.simTime += dt;
    if (this.state === 'playing') this.timeOfDay = (this.timeOfDay + dt / 1100) % 1;

    if (this.state === 'playing') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= SET_STEP && steps < 5) {
        this.stepSimulation(SET_STEP);
        this.accumulator -= SET_STEP;
        steps++;
        if (this.state !== 'playing') break;
      }
      if (steps >= 5) this.accumulator = 0;
    } else if (this.state === 'cinematic') {
      this.updateLaunchCinematic(dt);
    } else if (this.state === 'title') {
      this.titleCamera();
    }

    this.updateEnvironment(dt);
    this.world.update(dt, this.simTime, this.camera, this.env);
    if (this.state !== 'playing') this.eco.update(advancing ? dt : 0, this.simTime, this.player.pos, this.player.mode === 'seamoth', this.seamoth.pos, !advancing);
    if (!this.scanning) { this.scanBeam.visible = false; this.scanImpact.visible = false; }

    // Perimeter shockwave visual
    for (let i = this.pulseRings.length - 1; i >= 0; i--) {
      const r = this.pulseRings[i];
      r.life += dt;
      const k = r.life / 1.2;
      r.mesh.scale.setScalar(1 + k * 30);
      r.mesh.material.opacity = Math.max(0, 0.85 * (1 - k));
      if (k >= 1) { this.sessionGroup.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); this.pulseRings.splice(i, 1); }
    }

    // Marker highlight
    if (this.state === 'playing' && !this.buildMode && (this.currentTarget || this.scanCandidate)) {
      const mt = this.currentTarget || this.scanCandidate;
      this.world.setTargetMarker(mt, this.camera, this.scanning);
    } else this.world.setTargetMarker(null, this.camera);

    // Camera shake
    if (this.shakeAmount > 0.001 && this.state === 'playing') {
      this.camera.position.x += Math.sin(this.simTime * 47) * this.shakeAmount * 0.16;
      this.camera.position.y += Math.cos(this.simTime * 39) * this.shakeAmount * 0.12;
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.2);
    }

    // HUD updates
    if (this.state === 'playing') {
      this.ui.updateHUD(this);
      this.ui.drawCompass(this);
      if (!$('sonar-wrap').classList.contains('hidden')) this.ui.drawSonar(this);
    } else if (this.state === 'pda') {
      this.mapTick += dt;
      if (this.ui.pdaTab === 'map' && this.mapTick > 0.2) { this.mapTick = 0; this.ui.drawMap(); }
    }

    this.renderer.info.reset();
    this.composer.render();
    if (this.rocketLaunchActive) this.rocketLaunchActive = false;
  }

  seekTo(t) {
    this.seekPaused = true;
    const v = Number(t);
    this.simTime = Number.isFinite(v) ? v : 0;
    if (this.state === 'title') this.titleCamera();
    this.updateEnvironment(1);
    this.world.update(0, this.simTime, this.camera, this.env);
    this.eco.update(0, this.simTime, this.player.pos, false, this.seamoth.pos, false);
    this.composer.render();
    return true;
  }

  makeProbe() {
    const p = this.player;
    return {
      state: this.state, mode: this.mode, playerMode: p.mode, inLifepod: p.inLifepod,
      x: p.pos.x, y: p.pos.y, z: p.pos.z, pos: [p.pos.x, p.pos.y, p.pos.z],
      yaw: p.yaw, pitch: p.pitch, oxygen: p.oxygen, maxOxygen: p.maxOxygen, health: p.health,
      hunger: p.hunger, thirst: p.thirst, selectedSlot: this.selectedSlot, tool: HOTBAR[this.selectedSlot],
      toolsOwned: [...this.toolsOwned], blueprints: [...this.blueprints], equipment: [...this.equipment],
      inventory: { ...this.inventory }, databankCount: Object.keys(this.databank).length,
      objective: this.objectiveIndex, flags: { ...this.flags }, fps: this.fps,
      calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
      targetLabel: this.currentTarget ? this.currentTarget.label : null,
      seamothBuilt: this.seamoth.built, seamothHull: this.seamoth.hull,
      structures: this.world.structures.map(s => ({ type: s.type, stage: s.stage })),
      rendererName: (() => { try { const gl = this.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (err) { return 'unknown'; } })(),
    };
  }

  makeDebugApi() {
    return {
      start: (mode = 'survival') => this.startNewGame(mode, false),
      give: (id, q = 1) => { this.addItem(id, q); },
      giveAllTools: () => { for (const id of HOTBAR) this.toolsOwned.add(id); },
      teleport: (x, y, z, yaw = null, pitch = null) => {
        const p = this.player;
        p.pos.set(x, y, z); p.vel.set(0, 0, 0); p.inLifepod = false;
        if (p.mode === 'seamoth') { this.seamoth.pos.set(x, y, z); this.seamoth.vel.set(0, 0, 0); }
        if (yaw !== null) p.yaw = yaw;
        if (pitch !== null) p.pitch = pitch;
        this.camera.position.copy(p.pos);
        this.camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
        this.collectCandidateTargets();
      },
      look: (yaw, pitch) => { this.player.yaw = yaw; this.player.pitch = pitch; this.camera.rotation.set(pitch, yaw, 0, 'YXZ'); this.collectCandidateTargets(); },
      lookAtPoint: (tx, ty, tz) => { const p = this.player.pos, dx = tx - p.x, dy = ty - p.y, dz = tz - p.z, dh = Math.hypot(dx, dz); const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, dh); this.player.yaw = yaw; this.player.pitch = pitch; this.camera.position.copy(p); this.camera.rotation.set(pitch, yaw, 0, 'YXZ'); this.collectCandidateTargets(); },
      nearestNode: (itemOrLabel) => {
        let best = null, bd = 1e9;
        for (const n of this.world.nodes) {
          if (!n.active) continue;
          if (itemOrLabel && n.item !== itemOrLabel && !n.label.includes(itemOrLabel)) continue;
          const d = n.y ? Math.hypot(n.x - this.player.pos.x, n.z - this.player.pos.z) : 0;
          if (d < bd) { bd = d; best = n; }
        }
        return best ? { x: best.x, y: best.y, z: best.z, item: best.item, label: best.label } : null;
      },
      fragmentPos: (i) => { const f = this.world.fragments[i]; return f ? [f.pos.x, f.pos.y, f.pos.z] : null; },
      craft: (id) => this.craftRecipe(id),
      openPDA: (t) => this.openPDA(t),
      closePDA: () => this.closePDA(),
      setTime: (v) => this.setTimeOfDay(v),
      damage: (n, cause = 'Тест') => this.damagePlayer(n, cause),
      kill: (cause = 'Тестовое истощение кислорода') => this.die(cause),
      buildNow: (type = 'hab_main', x = null, z = null) => {
        const px = x ?? (this.player.pos.x + 10), pz = z ?? this.player.pos.z;
        const rec = this.world.addStructure(type, new THREE.Vector3(px, type === 'rocket_platform' ? 0 : this.world.height(px, pz), pz), 0);
        if (type === 'rocket_platform') rec.stage = 1;
        this.stats.built++;
        this.evaluateObjectives();
        return rec.id;
      },
      rocketInteract: (id) => { const r = this.world.getStructureById(id); if (r) this.rocketStageInteract(r); },
      win: () => this.finishVictory(),
      save: () => this.saveGame(false),
      state: () => this.makeProbe(),
      renderInfo: () => ({ calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures }),
      raycastScreen: (nx, ny) => {
        const rc = new THREE.Raycaster();
        rc.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
        const hits = rc.intersectObjects(this.sessionGroup.children, true).filter(h => h.object.visible && h.object.material && !h.object.material.transparent);
        return hits.slice(0, 4).map(h => ({ name: h.object.name, type: h.object.geometry && h.object.geometry.type, inst: h.instanceId, color: h.object.material.color && h.object.material.color.getHexString(), matType: h.object.material.type, point: h.point.toArray().map(v => Math.round(v)), dist: Math.round(h.distance) }));
      },
      step: (seconds = 1, render = false) => {
        const n = Math.min(30000, Math.max(1, Math.round(seconds / SET_STEP)));
        for (let i = 0; i < n; i++) {
          this.simTime += SET_STEP;
          if (this.state === 'playing') this.stepSimulation(SET_STEP);
          else if (this.state === 'cinematic') this.updateLaunchCinematic(SET_STEP);
          if (this.state !== 'playing' && this.state !== 'cinematic') break;
        }
        this.updateEnvironment(SET_STEP);
        this.world.update(0, this.simTime, this.camera, this.env);
        if (render) { this.renderer.info.reset(); this.composer.render(); }
        return this.makeProbe();
      },
    };
  }
}

const OBJECTIVE_TITLES = [
  'Осмотреться и обеспечить безопасность',
  'Изготовить снаряжение для глубины',
  'Восстановить чертежи «Нереиды»',
  'Построить первую подводную базу',
  'Исследовать крушение «Одиссея»',
  'Найти источник сигнала Древних',
  'Построить ракету «Нептун»',
  'Запустить ракету «Нептун»',
];

function deepDarkClamp(depth) {
  return clamp((depth - 60) / 200, 0, 1);
}
