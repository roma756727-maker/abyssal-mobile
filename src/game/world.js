import * as THREE from 'three';
import {
  initSharedAssets, shared, coloredGeo, mergeColored, mat4, makeTexture, makeGlowSprite,
  createLifepod, createShipwreck, createAlienFacility, createAlienBeam, createFragmentModel,
  createBuildMesh, tubeCoralGeo, brainCoralGeo, fanCoralGeo, kelpGeo, mushroomStemGeo, mushroomCapGeo,
  acidMushroomGeo, rockGeo, outcropGeo, quartzGeo, salvageGeo,
} from './models.js';
import { mulberry32, fbm2, noise2, smoothstep, clamp, lerp, distToSegment2D } from './noise.js';
import { BIOMES } from './config.js';

export function waveHeight(x, z, t) {
  return Math.sin(x * 0.105 + t * 1.1) * 0.22 + Math.sin(z * 0.165 - t * 0.85 + x * 0.03) * 0.14;
}

const CAVES = [
  { id: 'cave_safe_a', r: 7.4, pts: [[42, -10, -24], [56, -13, -39], [74, -14.5, -53], [92, -12.5, -66]] },
  { id: 'cave_safe_b', r: 7.0, pts: [[-38, -12, 38], [-53, -16, 52], [-70, -18, 62], [-85, -17, 74]] },
  { id: 'cave_kelp', r: 9.0, pts: [[-58, -38, 128], [-82, -43, 146], [-108, -45, 164], [-132, -42, 176]] },
  { id: 'cave_mush', r: 10.5, pts: [[212, -78, 28], [238, -86, 48], [268, -88, 62], [292, -83, 82]] },
  { id: 'cave_trench', r: 10.0, pts: [[-152, -140, -186], [-176, -158, -212], [-204, -168, -238], [-228, -162, -256]] },
  { id: 'cave_crystal', r: 10.0, pts: [[78, -252, -342], [96, -266, -362], [118, -272, -380], [138, -266, -396]] },
];

function gauss(dx, dz, sigma) {
  return Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
}

export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  let h = -17 + fbm2(x * 0.013, z * 0.013, 4, 4547) * 10 + noise2(x * 0.055, z * 0.055, 71) * 1.4;
  h += Math.max(0, fbm2(x * 0.028 + 11, z * 0.028 - 7, 3, 99)) * 6;

  // Kelp basin south/southwest
  const kelpW = smoothstep(195, 80, Math.hypot(x + 72, z - 172));
  h = lerp(h, -43 + fbm2(x * 0.02, z * 0.02, 3, 12) * 11, kelpW * 0.9);

  // Mushroom forest east/southeast
  const mushW = smoothstep(200, 75, Math.hypot(x - 260, z - 58));
  h = lerp(h, -92 + fbm2(x * 0.018, z * 0.018, 4, 34) * 16, mushW * 0.95);

  // Blood canyon northwest winding trench
  const t1 = distToSegment2D(x, z, -95, -118, -180, -222).d;
  const t2 = distToSegment2D(x, z, -180, -222, -275, -312).d;
  const td = Math.min(t1, t2);
  const trenchW = smoothstep(56, 14, td);
  h = lerp(h, -172 + fbm2(x * 0.03, z * 0.03, 3, 66) * 16, trenchW);

  // Thermal crater south (40,-390), raised basalt rim
  const dc = Math.hypot(x - 40, z + 390);
  const craterIn = smoothstep(126, 76, dc);
  h = lerp(h, -276 + fbm2(x * 0.025, z * 0.025, 3, 88) * 11, craterIn);
  h += Math.exp(-Math.pow((dc - 148) / 25, 2)) * 62;

  // Shipwreck shelf northwest — shallow enough to explore hull underwater
  const dw = Math.hypot(x + 310, z + 370);
  h = lerp(h, -33 + fbm2(x * 0.03, z * 0.03, 3, 41) * 6, smoothstep(200, 85, dw) * 0.88);

  // Islands above water
  h += gauss(x - 270, z + 260, 66) * 72 + gauss(x - 270, z + 260, 28) * 24;
  h += gauss(x - 385, z - 185, 42) * 52;

  // Outer abyssal drop-off
  h = lerp(h, -390 + fbm2(x * 0.015, z * 0.015, 3, 505) * 24, smoothstep(475, 615, r));

  return h;
}

// Precompute cave centerline samples for terrain carving and collision
const CAVE_SAMPLES = [];
const CAVE_CURVES = new Map();
for (const c of CAVES) {
  const curve = new THREE.CatmullRomCurve3(c.pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  CAVE_CURVES.set(c.id, curve);
  const N = 34;
  for (let i = 0; i <= N; i++) {
    const p = curve.getPointAt(i / N);
    const floorY = p.y - c.r * 0.72;
    CAVE_SAMPLES.push({ x: p.x, y: p.y, z: p.z, r: c.r, floorY, caveId: c.id });
  }
}

function carvedHeight(x, z) {
  let h = heightAt(x, z);
  for (let i = 0; i < CAVE_SAMPLES.length; i++) {
    const s = CAVE_SAMPLES[i];
    const dx = x - s.x, dz = z - s.z;
    if (Math.abs(dx) > s.r * 1.8 || Math.abs(dz) > s.r * 1.8) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < s.r * 1.7) {
      const w = smoothstep(s.r * 1.65, s.r * 0.8, d);
      h = lerp(h, s.floorY + 0.35, w);
    }
  }
  return h;
}

function floorOfCaveAt(x, z) {
  let best = null, bestD = 1e9;
  for (let i = 0; i < CAVE_SAMPLES.length; i++) {
    const s = CAVE_SAMPLES[i];
    const dx = x - s.x, dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD && d2 < s.r * s.r * 1.1) { bestD = d2; best = s; }
  }
  return best;
}

export class World {
  constructor(scene, quality = 'high') {
    initSharedAssets();
    this.scene = scene;
    this.quality = quality;
    this.rand = mulberry32(4547);
    this.uniforms = {
      uTime: { value: 0 },
      uCaustics: { value: 1 },
    };
    this.instanceChunks = [];
    this.cullLights = [];
    this.cullProps = [];
    this.lightCullTimer = 0;
    this.interactiveMeshes = [];
    this.nodes = [];
    this.spatial = new Map();
    this.harvested = new Set();
    this.structures = [];
    this.specialTargets = [];
    this.fragments = [];
    this.databoxes = [];
    this.wreckDoors = [];
    this.ionCores = [];
    this.vents = [];
    this.lavaPools = [];
    this.caveSamples = CAVE_SAMPLES;

    this.setupLights();
    this.setupSky();
    this.setupWater();
    this.setupTerrain();
    this.setupCaves();
    this.setupFlora();
    this.setupRocksAndArches();
    this.setupNodes();
    this.setupLifepod();
    this.setupShipwreck();
    this.setupAlienFacility();
    this.setupGodRays();
    this.setupParticles();

    this.targetMarker = this.makeTargetMarker();
    scene.add(this.targetMarker);
  }

  makeCausticMaterial(opts = {}, extra = {}) {
    const mat = new THREE.MeshStandardMaterial(opts);
    const self = this;
    const sway = extra.sway || 0;
    const glowAttr = !!extra.glowAttr;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = self.uniforms.uTime;
      shader.uniforms.uCaustics = self.uniforms.uCaustics;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime;
          varying vec3 vWPos;
          ${glowAttr ? 'attribute float aGlow; varying float vGlow;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${glowAttr ? 'vGlow = aGlow;' : ''}
          ${sway ? `vec4 iw = vec4(0.0,0.0,0.0,1.0);
          #ifdef USE_INSTANCING
            iw = instanceMatrix * iw;
          #endif
          float hNorm = clamp(position.y / ${sway >= 2.0 ? '20.0' : '3.0'}, 0.0, 1.5);
          transformed.x += sin(uTime * 1.15 + iw.x * 0.11 + iw.z * 0.09) * ${sway.toFixed(2)} * pow(hNorm, 1.45);
          transformed.z += cos(uTime * 0.92 + iw.z * 0.13 - iw.x * 0.07) * ${(sway * 0.7).toFixed(2)} * pow(hNorm, 1.45);` : ''}`)
        .replace('#include <project_vertex>', `
          vec4 cwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            cwp = instanceMatrix * cwp;
          #endif
          vWPos = (modelMatrix * cwp).xyz;
          #include <project_vertex>`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; uniform float uCaustics; varying vec3 vWPos;
          ${glowAttr ? 'varying float vGlow;' : ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float uwSand = smoothstep(0.4, -3.0, vWPos.y);
          float sRip = sin(vWPos.x * 2.3 + sin(vWPos.z * 1.9) * 2.6);
          float sGr = fract(sin(dot(floor(vWPos.xz * 13.0), vec2(12.9898, 78.233))) * 43758.5453);
          float mott = sin(vWPos.x * 1.7 + sin(vWPos.y * 2.1)) * cos(vWPos.z * 1.9 + sin(vWPos.x * 1.3)) * 0.5 + 0.5;
          diffuseColor.rgb *= (1.0 + (sRip * 0.05 + (sGr - 0.5) * 0.07) * uwSand) * (0.86 + mott * 0.28);`)
        .replace('#include <opaque_fragment>', `
          float uwC = smoothstep(0.4, -3.0, vWPos.y);
          float ca1 = sin(vWPos.x * 0.82 + uTime * 1.25 + sin(vWPos.z * 0.62 + uTime * 0.3)) * sin(vWPos.z * 0.9 - uTime * 1.05 + cos(vWPos.x * 0.71));
          float ca2 = sin((vWPos.x + vWPos.z) * 1.42 - uTime * 1.7) * sin((vWPos.x - vWPos.z) * 1.31 + uTime * 1.38);
          float caust = pow(clamp((ca1 + ca2 * 0.55) * 0.52 + 0.5, 0.0, 1.0), 5.0);
          float depthFade = uwC * clamp(1.0 - (-vWPos.y) / 175.0, 0.0, 1.0);
          gl_FragColor.rgb += diffuseColor.rgb * vec3(0.45, 1.05, 1.1) * caust * depthFade * uCaustics * 1.05;
          ${glowAttr ? 'gl_FragColor.rgb += vec3(1.0, 0.3, 0.05) * vGlow * (1.5 + 0.45 * sin(uTime * 2.3 + vWPos.x * 0.35));' : ''}
          #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => `caustic_${sway}_${glowAttr ? 1 : 0}`;
    return mat;
  }

  setupLights() {
    this.hemi = new THREE.HemisphereLight(0x9cf6ff, 0x12495c, 1.65);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d2, 3.2);
    this.sun.castShadow = this.quality !== 'low';
    this.sun.shadow.mapSize.set(this.quality === 'ultra' ? 2048 : 1024, this.quality === 'ultra' ? 2048 : 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 1; sc.far = 320;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);

    this.ambLight = new THREE.AmbientLight(0x3ca6c8, 0.45);
    this.scene.add(this.ambLight);
    this.fillLight = new THREE.DirectionalLight(0x36d6e8, 0.5);
    this.fillLight.position.set(0, 80, 20);
    this.scene.add(this.fillLight);
  }

  setupSky() {
    this.skyGroup = new THREE.Group();
    this.scene.add(this.skyGroup);

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.4).normalize() },
        uDay: { value: 1 }, uNight: { value: 0 }, uTime: this.uniforms.uTime,
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uSunDir; uniform float uDay; uniform float uNight; uniform float uTime;
        varying vec3 vDir;
        float hash(vec3 p){ p=fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 dayZen = vec3(0.025, 0.31, 0.74);
          vec3 dayHor = vec3(0.36, 0.79, 0.94);
          vec3 duskZen = vec3(0.16, 0.16, 0.42);
          vec3 duskHor = vec3(1.0, 0.47, 0.25);
          vec3 nightZen = vec3(0.012, 0.025, 0.075);
          vec3 nightHor = vec3(0.03, 0.10, 0.18);
          float dusk = clamp(1.0 - abs(h) * 2.0, 0.0, 1.0) * (1.0 - uDay) * (1.0 - uNight);
          vec3 zen = mix(dayZen, duskZen, clamp(1.0-uDay,0.0,1.0)*0.85);
          vec3 hor = mix(dayHor, duskHor, clamp(dusk*1.4,0.0,1.0));
          vec3 col = mix(hor, zen, pow(clamp(h,0.0,1.0), 0.58));
          if (h < 0.0) col = mix(hor, vec3(0.04,0.22,0.32), clamp(-h*4.0,0.0,1.0));
          col = mix(col, mix(nightHor, nightZen, clamp(h*1.6,0.0,1.0)), uNight);
          float sd = max(dot(d, uSunDir), 0.0);
          col += vec3(1.0, 0.72, 0.38) * pow(sd, 18.0) * 0.45 * (1.0-uNight);
          col += vec3(1.0, 0.95, 0.85) * smoothstep(0.9982, 0.9994, sd) * 2.5 * (1.0-uNight);
          // Stars
          if (uNight > 0.05 && h > 0.0) {
            vec3 cell = floor(d * 420.0);
            float st = hash(cell);
            if (st > 0.9965) col += vec3(0.75, 0.9, 1.0) * (st - 0.9965) * 260.0 * uNight * smoothstep(0.0,0.2,h);
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.skyMat = skyMat;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2300, 32, 24), skyMat);
    this.skyGroup.add(dome);

    // Ringed gas giant + moon
    const planetTex = makeTexture(512, 256, (ctx, w, h) => {
      const bands = ['#d8a57a', '#b97c58', '#e9caa4', '#8e604f', '#d9b38c', '#6d4c48', '#edd7bc'];
      for (let y = 0; y < h; y++) {
        const t = y / h;
        const band = bands[Math.floor(t * 13 + Math.sin(t * 40) * 0.8) % bands.length];
        ctx.fillStyle = band; ctx.fillRect(0, y, w, 1);
      }
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,245,225,0.2)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    this.planet = new THREE.Group();
    const pMesh = new THREE.Mesh(new THREE.SphereGeometry(205, 40, 28), new THREE.MeshStandardMaterial({ map: planetTex, roughness: 0.9, metalness: 0, emissive: 0x1d2b3d, emissiveIntensity: 0.35, fog: false }));
    const ringTex = makeTexture(256, 8, (ctx, w, h) => {
      for (let x = 0; x < w; x++) {
        const t = x / w;
        const a = (Math.sin(t * 95) * 0.3 + 0.5) * Math.sin(t * Math.PI);
        ctx.fillStyle = `rgba(235,215,185,${clamp(a, 0, 0.85)})`;
        ctx.fillRect(x, 0, 1, h);
      }
    });
    const ringGeo = new THREE.RingGeometry(235, 395, 64, 1);
    // Map UV radial for ring texture
    const rp = ringGeo.attributes.position, ruv = ringGeo.attributes.uv;
    for (let i = 0; i < rp.count; i++) {
      const r = Math.hypot(rp.getX(i), rp.getY(i));
      ruv.setXY(i, (r - 235) / (395 - 235), 0.5);
    }
    const pRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    pRing.rotation.set(Math.PI / 2 + 0.62, 0.15, 0.28);
    this.planet.add(pMesh, pRing);
    this.planet.position.set(-850, 430, -1472);
    this.skyGroup.add(this.planet);

    const moon = new THREE.Mesh(new THREE.SphereGeometry(42, 24, 18), new THREE.MeshStandardMaterial({ color: 0xd8e4ec, emissive: 0x1e3042, emissiveIntensity: 0.35, fog: false }));
    moon.position.set(1350, 740, -1400);
    this.skyGroup.add(moon);

    // Soft procedural clouds
    const cloudTex = makeTexture(256, 128, (ctx, w, h) => {
      const rnd = mulberry32(31);
      for (let i = 0; i < 28; i++) {
        const x = 40 + rnd() * (w - 80), y = 35 + rnd() * 55, r = 20 + rnd() * 36;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
    });
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.52, depthWrite: false, fog: false, color: 0xffffff });
    for (let i = 0; i < 18; i++) {
      const s = new THREE.Sprite(cloudMat.clone());
      const a = this.rand() * Math.PI * 2, r = 650 + this.rand() * 1100;
      s.position.set(Math.cos(a) * r, 330 + this.rand() * 280, Math.sin(a) * r);
      s.scale.set(240 + this.rand() * 200, 85 + this.rand() * 70, 1);
      this.clouds.add(s);
    }
    this.skyGroup.add(this.clouds);
  }

  setupWater() {
    this.waterUniforms = {
      uTime: this.uniforms.uTime,
      uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.4).normalize() },
      uFogColor: { value: new THREE.Color(0x1597ad) },
      uFogNear: { value: 18 }, uFogFar: { value: 160 },
      uNight: { value: 0 },
    };
    const waterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: this.waterUniforms,
      vertexShader: `
        uniform float uTime; varying vec3 vWPos; varying vec3 vN; varying float vH;
        float wh(vec2 p){ return sin(p.x*0.105+uTime*1.1)*0.22 + sin(p.y*0.165-uTime*0.85+p.x*0.03)*0.14; }
        void main(){
          vec4 wp = modelMatrix * vec4(position,1.0);
          float h = wh(wp.xz);
          wp.y += h;
          vH = h;
          float e = 0.6;
          float hx = wh(wp.xz + vec2(e,0.0)) - h;
          float hz = wh(wp.xz + vec2(0.0,e)) - h;
          vN = normalize(vec3(-hx/e, 1.0, -hz/e));
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uSunDir; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar; uniform float uNight;
        varying vec3 vWPos; varying vec3 vN; varying float vH;
        void main(){
          vec3 V = normalize(cameraPosition - vWPos);
          float dist = length(cameraPosition - vWPos);
          vec3 N = normalize(vN);
          // Fine capillary ripples
          float k1 = 1.35, k2 = 2.15, k3 = 3.4;
          float p1 = vWPos.x*k1 + vWPos.z*0.7*k1 + uTime*2.1;
          float p2 = vWPos.z*k2 - vWPos.x*0.5*k2 - uTime*1.75;
          float p3 = (vWPos.x - vWPos.z)*k3 + uTime*2.9;
          float r1 = sin(p1)*0.5 + sin(p3)*0.3;
          float r2 = cos(p2)*0.5 + cos(p1*0.8)*0.25;
          float chopAmp = 0.065 + 0.035*max(0.0, vH);
          N = normalize(N + vec3(r1*chopAmp, 0.0, r2*chopAmp));
          vec3 col; float alpha;
          if (gl_FrontFacing) {
            float ndv = max(dot(N, V), 0.0);
            float fres = pow(1.0 - ndv, 4.0);
            vec3 deep = mix(vec3(0.01, 0.31, 0.45), vec3(0.01, 0.05, 0.12), uNight);
            vec3 skyRef = mix(vec3(0.20, 0.64, 0.92), vec3(0.05, 0.13, 0.26), uNight);
            col = mix(deep, skyRef, fres * 0.78);
            vec3 H = normalize(uSunDir + V);
            float spec = pow(max(dot(N, H), 0.0), 220.0) * 3.2 + pow(max(dot(N, H), 0.0), 24.0) * 0.18;
            col += vec3(1.0, 0.92, 0.75) * spec * (1.0 - uNight);
            float foam = smoothstep(0.32, 0.45, vH + r1 * 0.06);
            col = mix(col, vec3(0.88, 0.98, 1.0), foam * 0.4);
            alpha = mix(0.34, 0.95, fres);
          } else {
            // Underwater view up: Snell's window + total internal reflection
            vec3 Nup = normalize(-N);
            float cosT = dot(-V, Nup); // 1 straight up
            float windowMask = smoothstep(0.60, 0.78, cosT);
            vec3 tIR = mix(vec3(0.06, 0.48, 0.56), vec3(0.01, 0.10, 0.2), uNight);
            vec3 skyWindow = mix(vec3(0.72, 0.97, 1.0), vec3(0.18, 0.34, 0.52), uNight);
            float sunGlint = pow(max(dot(-V, uSunDir), 0.0), 32.0) * 2.4;
            col = mix(tIR, skyWindow + vec3(1.0,0.92,0.7)*sunGlint, windowMask);
            float w1 = sin(vWPos.x*1.31 + vWPos.z*0.73 + uTime*1.9 + sin(vWPos.z*0.9));
            float w2 = cos(vWPos.z*1.47 - vWPos.x*0.61 - uTime*1.6 + sin(vWPos.x*0.8));
            float shimmer = pow(max(0.0, w1*w2), 3.0);
            col += vec3(0.18, 0.65, 0.75) * shimmer * 0.14;
            alpha = 0.9;
          }
          float fogF = smoothstep(uFogNear, uFogFar, dist);
          vec3 fogC = gl_FrontFacing ? mix(vec3(0.52,0.82,0.9), uFogColor, 0.25) : uFogColor;
          col = mix(col, fogC, fogF);
          alpha = mix(alpha, 1.0, fogF);
          gl_FragColor = vec4(col, alpha);
        }`,
    });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000, 128, 128).rotateX(-Math.PI / 2), waterMat);
    this.water.frustumCulled = false;
    this.water.renderOrder = 2;
    this.scene.add(this.water);
  }

  setupTerrain() {
    this.terrainGroup = new THREE.Group();
    const totalSize = 1320, chunks = 6;
    const chunkSize = totalSize / chunks;
    const seg = this.quality === 'low' ? 26 : this.quality === 'medium' ? 34 : 42;
    const cSand = new THREE.Color(0xdec486), cCoralSand = new THREE.Color(0xc2a96e), cKelp = new THREE.Color(0x5f744b);
    const cMush = new THREE.Color(0x467487), cTrench = new THREE.Color(0x43364c), cBasalt = new THREE.Color(0x232a38), cRock = new THREE.Color(0x66767c);
    const cBeach = new THREE.Color(0xc9b384), cGrass = new THREE.Color(0x557f48);
    const mat = this.makeCausticMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.03 }, { glowAttr: true });

    for (let cz = 0; cz < chunks; cz++) {
      for (let cx = 0; cx < chunks; cx++) {
        const ox = -totalSize / 2 + (cx + 0.5) * chunkSize;
        const oz = -totalSize / 2 + (cz + 0.5) * chunkSize;
        const geo = new THREE.PlaneGeometry(chunkSize, chunkSize, seg, seg).rotateX(-Math.PI / 2);
        geo.translate(ox, 0, oz);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) pos.setY(i, carvedHeight(pos.getX(i), pos.getZ(i)));
        geo.computeVertexNormals();
        const norm = geo.attributes.normal;
        const colors = new Float32Array(pos.count * 3);
        const glow = new Float32Array(pos.count);
        const tmp = new THREE.Color();
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = norm.getY(i);
          const n = fbm2(x * 0.03, z * 0.03, 3, 7) * 0.5 + 0.5;
          if (y > -1.5) {
            if (y < 4.5) tmp.copy(cBeach).lerp(cRock, smoothstep(0.8, 0.55, ny));
            else tmp.copy(cGrass).lerp(cRock, smoothstep(0.85, 0.6, ny) * 0.7);
          } else {
            const kelpW = smoothstep(195, 90, Math.hypot(x + 72, z - 172));
            const mushW = smoothstep(190, 80, Math.hypot(x - 260, z - 58));
            const dc = Math.hypot(x - 40, z + 390);
            const ventW = smoothstep(175, 115, dc);
            tmp.copy(cSand).lerp(cCoralSand, n);
            tmp.lerp(cKelp, kelpW * 0.8);
            tmp.lerp(cMush, mushW * 0.9);
            if (y < -105 && y > -225 && x < -60 && z < -60) tmp.lerp(cTrench, smoothstep(-105, -150, y) * 0.85);
            tmp.lerp(cBasalt, ventW);
            tmp.lerp(cRock, smoothstep(0.82, 0.55, ny) * 0.7);
            if (ventW > 0.4 && y < -245) {
              const crack = Math.abs(noise2(x * 0.06, z * 0.06, 913));
              if (crack < 0.045 && Math.hypot(x - 40, z + 390) > 34) glow[i] = 1.5 * (1 - crack / 0.045);
            }
          }
          colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
        geo.computeBoundingSphere();
        const m = new THREE.Mesh(geo, mat);
        m.receiveShadow = true;
        this.terrainGroup.add(m);
      }
    }
    this.terrain = this.terrainGroup;
    this.scene.add(this.terrainGroup);
  }

  setupCaves() {
    const rockMat = this.makeCausticMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.04, side: THREE.DoubleSide });
    const boulderTransforms = [];
    for (const c of CAVES) {
      const curve = CAVE_CURVES.get(c.id);
      const tg = new THREE.TubeGeometry(curve, 52, c.r, 14, false);
      const non = tg.toNonIndexed(); non.deleteAttribute('uv');
      const p = non.attributes.position;
      const cols = new Float32Array(p.count * 3);
      const c1 = new THREE.Color(0x4b5b67), c2 = new THREE.Color(0x263847), tc = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const n = noise2(x * 0.3 + y * 0.2, z * 0.3, 71);
        p.setXYZ(i, x + n * 0.5, y + n * 0.4, z + n * 0.5);
        tc.copy(c1).lerp(c2, clamp((y - c.pts[0][1] + 18) / 40, 0, 1));
        cols[i * 3] = tc.r; cols[i * 3 + 1] = tc.g; cols[i * 3 + 2] = tc.b;
      }
      non.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      non.computeVertexNormals();
      const tube = new THREE.Mesh(non, rockMat);
      tube.receiveShadow = true; tube.castShadow = true;
      this.scene.add(tube);

      // Flanking & covering boulders hide outer tube walls, forming a rocky cave hill with open portals
      for (let i = 2; i < 30; i++) {
        const u = i / 32;
        const pt = curve.getPointAt(u);
        const tan = curve.getTangentAt(u);
        const side = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
        for (const s of [-1, 1]) {
          const pos = pt.clone().addScaledVector(side, s * (c.r * 0.98));
          pos.y += c.r * 0.22;
          boulderTransforms.push({ pos: pos.toArray(), rot: [this.rand() * 2, this.rand() * 6, this.rand()], scale: [c.r * 0.62, c.r * 0.75, c.r * 0.62] });
        }
        const top = pt.clone(); top.y += c.r * 0.86;
        boulderTransforms.push({ pos: top.toArray(), rot: [this.rand(), this.rand() * 5, 0], scale: [c.r * 0.95, c.r * 0.62, c.r * 0.95] });
      }
    }

    // Glow crystals & quartz inside caves (instanced glowing crystals)
    const crystalGeo = mergeColored([
      coloredGeo(new THREE.ConeGeometry(0.35, 2.4, 5), 0x63f6ff, mat4([0, 1.1, 0])),
      coloredGeo(new THREE.ConeGeometry(0.25, 1.5, 5), 0x45c9ff, mat4([0.4, 0.7, 0.2], [0, 0, -0.35])),
      coloredGeo(new THREE.ConeGeometry(0.22, 1.3, 5), 0x9b7bff, mat4([-0.35, 0.6, -0.2], [0.2, 0, 0.4])),
    ]);
    const crystalMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x1b8fb5, emissiveIntensity: 0.85, roughness: 0.2, metalness: 0.2 });
    const cTrans = [];
    for (const c of CAVES) {
      const curve = CAVE_CURVES.get(c.id);
      for (let i = 3; i < 30; i += 2) {
        const pt = curve.getPointAt(i / 32);
        const a = this.rand() * Math.PI * 2;
        const x = pt.x + Math.cos(a) * c.r * 0.62, z = pt.z + Math.sin(a) * c.r * 0.62;
        const y = carvedHeight(x, z);
        cTrans.push({ pos: [x, y - 0.1, z], rot: [0, this.rand() * 6, 0], scale: [1 + this.rand(), 1 + this.rand() * 1.8, 1 + this.rand()] });
      }
    }
    this.crystalMesh = this.makeInstanced(crystalGeo, crystalMat, cTrans, false);
    this.boulderCover = this.makeChunkedInstanced(rockGeo(99, 1), this.makeCausticMaterial({ color: 0x5a6974, roughness: 0.95 }), boulderTransforms, false);
  }

  makeInstanced(geo, mat, transforms, castShadow = false) {
    const m = new THREE.InstancedMesh(geo, mat, transforms.length);
    const d = new THREE.Object3D();
    transforms.forEach((t, i) => {
      d.position.set(t.pos[0], t.pos[1], t.pos[2]);
      d.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
      d.scale.set(t.scale[0], t.scale[1], t.scale[2]);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }

  makeChunkedInstanced(geo, mat, transforms, castShadow = false, cellSize = 230) {
    const groups = new Map();
    for (const t of transforms) {
      const key = Math.floor(t.pos[0] / cellSize) + ',' + Math.floor(t.pos[2] / cellSize);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    const meshes = [];
    const dummy = new THREE.Object3D();
    groups.forEach(list => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      let cx = 0, cz = 0;
      list.forEach((t, i) => {
        dummy.position.set(t.pos[0], t.pos[1], t.pos[2]);
        dummy.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
        dummy.scale.set(t.scale[0], t.scale[1], t.scale[2]);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        cx += t.pos[0]; cz += t.pos[2];
      });
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      m.castShadow = castShadow; m.receiveShadow = true;
      m.frustumCulled = true;
      this.scene.add(m);
      meshes.push(m);
      this.instanceChunks.push({ mesh: m, cx: cx / list.length, cz: cz / list.length, baseCast: castShadow });
    });
    return meshes;
  }

  makeChunkedHarvest(geo, mat, transforms, cellSize = 175) {
    const groups = new Map();
    transforms.forEach((t, idx) => {
      const key = Math.floor(t.pos[0] / cellSize) + ',' + Math.floor(t.pos[2] / cellSize);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ t, idx });
    });
    const entries = new Array(transforms.length);
    groups.forEach(list => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      const dummy = new THREE.Object3D();
      let cx = 0, cz = 0;
      list.forEach(({ t, idx }, li) => {
        dummy.position.set(t.pos[0], t.pos[1], t.pos[2]);
        dummy.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
        dummy.scale.set(t.scale[0], t.scale[1], t.scale[2]);
        dummy.updateMatrix();
        m.setMatrixAt(li, dummy.matrix);
        entries[idx] = { mesh: m, index: li };
        cx += t.pos[0]; cz += t.pos[2];
      });
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      m.castShadow = false; m.receiveShadow = true;
      m.frustumCulled = true;
      this.scene.add(m);
      this.instanceChunks.push({ mesh: m, cx: cx / list.length, cz: cz / list.length, harvest: true });
    });
    return entries;
  }

  randomPointInRing(minR, maxR, tries = 1) {
    const a = this.rand() * Math.PI * 2;
    const r = minR + Math.sqrt(this.rand()) * (maxR - minR);
    return [Math.cos(a) * r, Math.sin(a) * r];
  }

  setupFlora() {
    // Tube corals (harvestable coral samples) — colorful dense clusters in shallows
    const coralTrans = [];
    for (let i = 0; i < 620; i++) {
      const [x, z] = this.randomPointInRing(10, 240);
      const y = carvedHeight(x, z);
      if (y < -68 || y > -3) continue;
      const s = 0.75 + this.rand() * 1.35;
      coralTrans.push({ pos: [x, y - 0.2, z], rot: [0, this.rand() * 6.28, 0], scale: [s, s * (0.85 + this.rand() * 0.5), s] });
    }
    const coralMat = this.makeCausticMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x2e0c1e, emissiveIntensity: 0.45, side: THREE.DoubleSide });
    const coralEntries = this.makeChunkedHarvest(tubeCoralGeo(), coralMat, coralTrans);
    this.coralTrans = coralTrans;
    coralTrans.forEach((t, index) => {
      const ce = coralEntries[index];
      this.addNode({ kind: 'flora', mesh: ce.mesh, index: ce.index, baseScale: t.scale, x: t.pos[0], y: t.pos[1] + 1.4 * t.scale[1], z: t.pos[2], item: 'coral_sample', qty: 1, radius: 1.8, label: 'Трубчатый коралл', verb: 'Собрать образец', toolTip: 'Собрать коралл' });
    });

    // Brain corals & fans decorative
    const brainTrans = [], fanTrans = [];
    for (let i = 0; i < 620; i++) {
      const [x, z] = this.randomPointInRing(8, 290);
      const y = carvedHeight(x, z);
      if (y < -110 || y > -3) continue;
      const s = 0.8 + this.rand() * 1.5;
      brainTrans.push({ pos: [x, y - 0.15, z], rot: [0, this.rand() * 6, 0], scale: [s, s * 0.9, s] });
    }
    for (let i = 0; i < 950; i++) {
      const [x, z] = this.randomPointInRing(14, 340);
      const y = carvedHeight(x, z);
      if (y < -125 || y > -5) continue;
      const s = 0.8 + this.rand() * 1.7;
      fanTrans.push({ pos: [x, y - 0.1, z], rot: [0, this.rand() * 6, 0], scale: [s, s, s] });
    }
    this.brainMesh = this.makeChunkedInstanced(brainCoralGeo(), this.makeCausticMaterial({ vertexColors: true, roughness: 0.7 }), brainTrans);
    const fanMat = this.makeCausticMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x2c0618, emissiveIntensity: 0.5, side: THREE.DoubleSide }, { sway: 0.6 });
    this.fanMesh = this.makeChunkedInstanced(fanCoralGeo(), fanMat, fanTrans);

    // Kelp forest — dense tall waving ribbons (harvestable with knife or E)
    const kelpTrans = [];
    for (let i = 0; i < 1400; i++) {
      let x, z;
      if (i < 1050) {
        const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * 125;
        x = -72 + Math.cos(a) * r; z = 172 + Math.sin(a) * r;
      } else {
        const a = this.rand() * Math.PI * 2, r = 80 + this.rand() * 170;
        x = Math.cos(a) * r; z = Math.sin(a) * r;
      }
      const y = carvedHeight(x, z);
      if (y > -22 || y < -78) continue;
      const s = 0.65 + this.rand() * 0.95;
      kelpTrans.push({ pos: [x, y - 0.3, z], rot: [0, this.rand() * 6.28, 0], scale: [s, s, s] });
    }
    const kelpMat = this.makeCausticMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }, { sway: 3.2 });
    const kelpEntries = this.makeChunkedHarvest(kelpGeo(), kelpMat, kelpTrans);
    kelpTrans.forEach((t, index) => {
      const ke = kelpEntries[index];
      if (index % 2 === 0) this.addNode({ kind: 'flora', mesh: ke.mesh, index: ke.index, baseScale: t.scale, x: t.pos[0], y: t.pos[1] + 2.2, z: t.pos[2], item: 'creepvine', qty: 1, radius: 2.2, label: 'Вьюнковая водоросль', scanId: 'kelp', needsKnife: false });
    });


    // Lush seagrass carpet across shallows and reef floors (1 draw call)
    const bladeParts = [];
    for (let b = 0; b < 3; b++) {
      const bl = new THREE.PlaneGeometry(0.22, 1.5, 1, 3);
      bl.translate(0, 0.75, 0);
      const bp = bl.attributes.position;
      for (let vi = 0; vi < bp.count; vi++) {
        const yy = bp.getY(vi);
        bp.setX(vi, bp.getX(vi) * (1 - yy / 1.9));
        bp.setZ(vi, yy * yy * 0.18);
      }
      bl.computeVertexNormals();
      bladeParts.push(coloredGeo(bl, b === 0 ? 0x4ab88c : b === 1 ? 0x38a3a0 : 0x7ccf6a, mat4([Math.cos(b * 2.1) * 0.12, 0, Math.sin(b * 2.1) * 0.12], [0, b * 1.05, 0.12])));
    }
    const grassGeo = mergeColored(bladeParts);
    const grassT = [];
    for (let i = 0; i < 3200; i++) {
      const [x, z] = this.randomPointInRing(8, 270);
      const y = carvedHeight(x, z);
      if (y > -3.5 || y < -110) continue;
      const s = 0.6 + this.rand() * 1.1;
      grassT.push({ pos: [x, y - 0.05, z], rot: [0, this.rand() * 6.28, 0], scale: [s, s, s] });
    }
    this.grassMesh = this.makeChunkedInstanced(grassGeo, this.makeCausticMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide, emissive: 0x062820, emissiveIntensity: 0.4 }, { sway: 0.45 }), grassT);

    // Bioluminescent micro-bulbs scattered over seabed
    const bulbT = [];
    for (let i = 0; i < 850; i++) {
      const [x, z] = this.randomPointInRing(12, 420);
      const y = carvedHeight(x, z);
      if (y > -6) continue;
      const s = 0.6 + this.rand() * 1.4;
      bulbT.push({ pos: [x, y + 0.08, z], rot: [0, 0, 0], scale: [s, s, s] });
    }
    this.bulbMesh = this.makeChunkedInstanced(new THREE.IcosahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: 0x6fffe8 }), bulbT);

    // Giant glowing mushrooms
    const stemT = [], capT = [];
    for (let i = 0; i < 420; i++) {
      let x, z;
      if (i < 330) {
        const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * 130;
        x = 260 + Math.cos(a) * r; z = 58 + Math.sin(a) * r;
      } else {
        const [rx, rz] = this.randomPointInRing(140, 420);
        x = rx; z = rz;
      }
      const y = carvedHeight(x, z);
      if (y > -48) continue;
      const s = 0.75 + Math.pow(this.rand(), 1.4) * 3.3;
      const rot = [0, this.rand() * 6.28, 0];
      stemT.push({ pos: [x, y - 0.4, z], rot, scale: [s * 1.15, s, s * 1.15] });
      capT.push({ pos: [x, y + 6.4 * s - 0.4, z], rot, scale: [s * 1.2, s, s * 1.2] });
    }
    this.mushStems = this.makeChunkedInstanced(mushroomStemGeo(), this.makeCausticMaterial({ vertexColors: true, roughness: 0.65 }), stemT);
    const capMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x28145c, emissiveIntensity: 0.25, roughness: 0.48, side: THREE.DoubleSide });
    this.mushCaps = this.makeChunkedInstanced(mushroomCapGeo(), capMat, capT);
    this.mushCapMat = capMat;

    // Acid mushrooms harvestable
    const acidT = [];
    for (let i = 0; i < 380; i++) {
      const [x, z] = this.randomPointInRing(30, 360);
      const y = carvedHeight(x, z);
      if (y < -210 || y > -12) continue;
      const s = 0.8 + this.rand() * 0.9;
      acidT.push({ pos: [x, y - 0.05, z], rot: [0, this.rand() * 6, 0], scale: [s, s, s] });
    }
    const acidMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x4b128a, emissiveIntensity: 0.45, roughness: 0.4 });
    const acidEntries = this.makeChunkedHarvest(acidMushroomGeo(), acidMat, acidT);
    acidT.forEach((t, index) => {
      const ae = acidEntries[index];
      this.addNode({ kind: 'flora', mesh: ae.mesh, index: ae.index, baseScale: t.scale, x: t.pos[0], y: t.pos[1] + 1.1, z: t.pos[2], item: 'acid_mushroom', qty: 1, radius: 1.6, label: 'Кислотный гриб' });
    });

    // Blood kelp glowing tendrils in trench
    const bloodT = [];
    for (let i = 0; i < 520; i++) {
      const a = this.rand() * Math.PI * 2, r = this.rand() * 110;
      const x = -180 + Math.cos(a) * r, z = -225 + Math.sin(a) * r;
      const y = carvedHeight(x, z);
      if (y > -95) continue;
      const s = 0.9 + this.rand() * 1.4;
      bloodT.push({ pos: [x, y, z], rot: [0, this.rand() * 6, 0], scale: [s * 0.8, s * 1.5, s * 0.8] });
    }
    const bloodMat = new THREE.MeshStandardMaterial({ color: 0xb81f45, emissive: 0x5a0824, emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 0.5 });
    const bloodGeo = kelpGeo();
    this.bloodMesh = this.makeChunkedInstanced(bloodGeo, bloodMat, bloodT);
  }

  setupRocksAndArches() {
    const rockT = [];
    for (let i = 0; i < 1300; i++) {
      const [x, z] = this.randomPointInRing(8, 610);
      const y = carvedHeight(x, z);
      if (y > 12 && this.rand() < 0.5) continue;
      const s = 1.2 + Math.pow(this.rand(), 2.2) * 9;
      rockT.push({ pos: [x, y - s * 0.18, z], rot: [this.rand() * 0.4, this.rand() * 6, this.rand() * 0.4], scale: [s, s * (0.7 + this.rand() * 0.5), s] });
    }
    this.rocksMesh = this.makeChunkedInstanced(rockGeo(7, 1), this.makeCausticMaterial({ color: 0x79878c, roughness: 0.92 }), rockT, false);

    // Dramatic rock arches in shallows and reefs
    const archT = [];
    for (let i = 0; i < 64; i++) {
      const [x, z] = this.randomPointInRing(36, 310);
      const y = carvedHeight(x, z);
      if (y > -8) continue;
      const r = 7 + this.rand() * 13;
      archT.push({ pos: [x, y - 1.2, z], rot: [0, this.rand() * 6.28, 0], scale: [r / 10, r / 10, (r / 10) * 0.8] });
    }
    const archGeo = new THREE.TorusGeometry(10, 2.1, 7, 16, Math.PI);
    this.archMesh = this.makeChunkedInstanced(archGeo, this.makeCausticMaterial({ color: 0x889493, roughness: 0.88 }), archT, true);

    // Palm / alien trees on above-water islands
    const trunkCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.5, 4, 0), new THREE.Vector3(1.2, 8.5, 0)]);
    const trunkParts = [coloredGeo(new THREE.TubeGeometry(trunkCurve, 10, 0.28, 6), 0x6e523c)];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const frond = new THREE.ConeGeometry(0.75, 5.2, 4).rotateZ(-Math.PI / 2 + 0.42).rotateY(a);
      trunkParts.push(coloredGeo(frond, i % 2 ? 0x4b9a4a : 0x69b85a, mat4([1.2 + Math.cos(a) * 2.0, 8.4 - 0.4, Math.sin(a) * 2.0])));
    }
    const palmGeo = mergeColored(trunkParts);
    const palmT = [];
    for (let i = 0; i < 240; i++) {
      const island = i < 170 ? [270, -260, 72] : [385, 185, 45];
      const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * island[2];
      const x = island[0] + Math.cos(a) * r, z = island[1] + Math.sin(a) * r;
      const y = heightAt(x, z);
      if (y < 3.2) continue;
      const s = 0.8 + this.rand() * 0.8;
      palmT.push({ pos: [x, y - 0.2, z], rot: [0, this.rand() * 6, 0], scale: [s, s, s] });
    }
    this.palmMesh = this.makeChunkedInstanced(palmGeo, this.makeCausticMaterial({ vertexColors: true, roughness: 0.85 }), palmT, true);

    // Abandoned island relay tower landmark
    const towerPos = new THREE.Vector3(270, heightAt(270, -260), -260);
    const tower = new THREE.Group();
    tower.position.copy(towerPos);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5, 6.5, 2.2, 8), shared.metalDark);
    base.position.y = 1.1;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.6, 26, 8), shared.metalWhite);
    mast.position.y = 14;
    const dish = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.35), shared.metalWhite);
    dish.rotation.x = 0.9; dish.position.set(1.5, 22, 0);
    const beacon = makeGlowSprite(0x67f8ff, 18, 0.8); beacon.position.y = 27.2;
    tower.add(base, mast, dish, beacon);
    this.scene.add(tower);
  }

  addNode(n) {
    n.uid = 'nd_' + this.nodes.length;
    n.active = true;
    n.baseScale = n.baseScale || [1, 1, 1];
    this.nodes.push(n);
    const cx = Math.floor(n.x / 24), cz = Math.floor(n.z / 24);
    const key = cx + ',' + cz;
    if (!this.spatial.has(key)) this.spatial.set(key, []);
    this.spatial.get(key).push(n);
    return n;
  }

  hideNodeInstance(node) {
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    node.mesh.setMatrixAt(node.index, m);
    node.mesh.instanceMatrix.needsUpdate = true;
  }

  harvestNode(node) {
    if (!node || !node.active) return null;
    node.active = false;
    this.harvested.add(node.uid);
    this.hideNodeInstance(node);
    return { item: node.item, qty: node.qty, bonusItem: node.bonusItem, bonusQty: node.bonusQty || 0 };
  }

  setupNodes() {
    // 1. Loose titanium salvage (plentiful around spawn and shallows)
    const salvT = [];
    const addSalv = (x, z, yOverride = null, qty = 2) => {
      const y = yOverride !== null ? yOverride : carvedHeight(x, z);
      salvT.push({ pos: [x, y + 0.2, z], rot: [0, this.rand() * 6, this.rand() * 0.2 - 0.1], scale: [1, 1, 1] });
    };
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + this.rand() * 0.3, r = 12 + this.rand() * 30;
      addSalv(Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < 150; i++) {
      const [x, z] = this.randomPointInRing(20, 320);
      if (carvedHeight(x, z) < -115) continue;
      addSalv(x, z);
    }
    // Extra dense salvage field around Odyssey debris
    for (let i = 0; i < 65; i++) {
      const x = -310 + (this.rand() - 0.5) * 170, z = -370 + (this.rand() - 0.5) * 170;
      addSalv(x, z, null, 3);
    }
    const salvEntries = this.makeChunkedHarvest(salvageGeo(), this.makeCausticMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.8 }), salvT);
    salvT.forEach((t, index) => this.addNode({ kind: 'pickup', mesh: salvEntries[index].mesh, index: salvEntries[index].index, x: t.pos[0], y: t.pos[1] + 0.4, z: t.pos[2], item: 'titanium', qty: index >= 235 ? 3 : 2, radius: 1.6, label: 'Титановый лом' }));

    // 2. Mineral outcrops
    const makeOutcrops = (type, count, filter, dropTable) => {
      const tr = [];
      let attempts = 0;
      while (tr.length < count && attempts < count * 12) {
        attempts++;
        const [x, z] = this.randomPointInRing(16, 560);
        const y = carvedHeight(x, z);
        if (!filter(x, y, z)) continue;
        const s = 1.05 + this.rand() * 0.75;
        tr.push({ pos: [x, y - 0.2, z], rot: [0, this.rand() * 6.28, 0], scale: [s, s, s], drop: dropTable[Math.floor(this.rand() * dropTable.length)] });
      }
      const oEntries = this.makeChunkedHarvest(outcropGeo(type), this.makeCausticMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.28 }), tr);
      const nameMap = { limestone: 'Известняковый обломок', sandstone: 'Песчаниковый обломок', shale: 'Сланцевый обломок' };
      tr.forEach((t, index) => {
        const d = t.drop;
        this.addNode({ kind: 'outcrop', mesh: oEntries[index].mesh, index: oEntries[index].index, x: t.pos[0], y: t.pos[1] + 1.0, z: t.pos[2], item: d[0], qty: 1, bonusItem: d[1], bonusQty: d[1] ? 1 : 0, radius: 2.0, label: nameMap[type], verb: 'Разбить обломок' });
      });
    };
    makeOutcrops('limestone', 250, (x, y) => y < -7 && y > -90, [['titanium'], ['titanium'], ['copper']]);
    makeOutcrops('sandstone', 150, (x, y) => y < -26 && y > -140, [['silver'], ['lead'], ['gold']]);
    makeOutcrops('shale', 130, (x, y) => y < -75, [['diamond'], ['lithium'], ['gold'], ['kyanite']]);

    // Quartz & salt crystal clusters
    const qT = [], saltT = [];
    for (let i = 0; i < 210; i++) {
      const [x, z] = this.randomPointInRing(18, 420);
      const y = carvedHeight(x, z);
      if (y < -8 || y > -180) {
        // Put half in caves or near rocks
      }
      qT.push({ pos: [x, y - 0.1, z], rot: [0, this.rand() * 6, 0], scale: [1, 1, 1] });
    }
    // Deliberate quartz inside safe cave A & along shallows ledges so early crafting never blocks
    for (let i = 0; i < 14; i++) {
      const pt = CAVE_SAMPLES[3 + i * 2];
      qT.push({ pos: [pt.x + (i % 2 ? 2.5 : -2.5), pt.floorY, pt.z], rot: [0, i, 0], scale: [1.1, 1.2, 1.1] });
    }
    for (let i = 0; i < 30; i++) {
      const a = i * 0.72, r = 28 + (i % 7) * 9;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      qT.push({ pos: [x, carvedHeight(x, z), z], rot: [0, a, 0], scale: [0.9, 1, 0.9] });
    }
    for (let i = 0; i < 95; i++) {
      const [x, z] = this.randomPointInRing(30, 380);
      const y = carvedHeight(x, z);
      if (y < -80 || y > -6) continue;
      saltT.push({ pos: [x, y, z], rot: [0, this.rand() * 6, 0], scale: [1.1, 1.1, 1.1] });
    }
    const qMat = new THREE.MeshStandardMaterial({ color: 0xcff7ff, emissive: 0x227899, emissiveIntensity: 0.45, roughness: 0.15, metalness: 0.2 });
    const qEntries = this.makeChunkedHarvest(quartzGeo(), qMat, qT);
    qT.forEach((t, i) => this.addNode({ kind: 'pickup', mesh: qEntries[i].mesh, index: qEntries[i].index, x: t.pos[0], y: t.pos[1] + 0.9, z: t.pos[2], item: 'quartz', qty: 1, radius: 1.6, label: 'Кварцевый кристалл' }));
    const sMat = new THREE.MeshStandardMaterial({ color: 0xf2f8fa, roughness: 0.3, metalness: 0.1 });
    const sEntries = this.makeChunkedHarvest(quartzGeo(), sMat, saltT);
    saltT.forEach((t, i) => this.addNode({ kind: 'pickup', mesh: sEntries[i].mesh, index: sEntries[i].index, x: t.pos[0], y: t.pos[1] + 0.8, z: t.pos[2], item: 'salt', qty: 2, radius: 1.6, label: 'Отложения соли' }));

    // Rare ion cores in deep vents
    this.placeIonCore(new THREE.Vector3(-26, carvedHeight(-26, -435) + 2.5, -435), 'ion_core_extra1');
    this.placeIonCore(new THREE.Vector3(108, carvedHeight(108, -428) + 2.5, -428), 'ion_core_extra2');

    // Thermal vents & lava pools in crater
    const ventT = [];
    for (let i = 0; i < 48; i++) {
      const a = this.rand() * Math.PI * 2, r = 38 + this.rand() * 80;
      const x = 40 + Math.cos(a) * r, z = -390 + Math.sin(a) * r;
      const y = carvedHeight(x, z);
      const h = 5 + this.rand() * 11;
      ventT.push({ pos: [x, y, z], h, x, z, y });
    }
    const ventGeo = coloredGeo(new THREE.CylinderGeometry(0.9, 2.8, 8, 8).translate(0, 4, 0), 0x232936);
    const ventMesh = this.makeInstanced(ventGeo, this.makeCausticMaterial({ vertexColors: true, roughness: 0.9 }), ventT.map(v => ({ pos: v.pos, rot: [0, 0, 0], scale: [1, 1, 1] })));
    ventMesh.instanceMatrix.needsUpdate = true;
    // Scale each chimney to height via matrix directly
    const dummy = new THREE.Object3D();
    ventT.forEach((v, i) => {
      dummy.position.set(v.x, v.y - 0.5, v.z);
      dummy.rotation.set(0, i, 0);
      dummy.scale.set(1, v.h / 8, 1);
      dummy.updateMatrix();
      ventMesh.setMatrixAt(i, dummy.matrix);
      this.vents.push(new THREE.Vector3(v.x, v.y + v.h, v.z));
      const dummyM = new THREE.Object3D();
      dummyM.position.set(v.x, v.y + v.h - 0.4, v.z); dummyM.rotation.x = Math.PI / 2; dummyM.updateMatrix();
      this._ventMouthMatrices = this._ventMouthMatrices || []; this._ventMouthMatrices.push(dummyM.matrix.clone());
    });
    ventMesh.instanceMatrix.needsUpdate = true;
    if (this._ventMouthMatrices && this._ventMouthMatrices.length) {
      const mm = new THREE.InstancedMesh(new THREE.TorusGeometry(0.9, 0.2, 6, 12), new THREE.MeshBasicMaterial({ color: 0xff7b29 }), this._ventMouthMatrices.length);
      this._ventMouthMatrices.forEach((m, i) => mm.setMatrixAt(i, m));
      mm.instanceMatrix.needsUpdate = true; mm.frustumCulled = false;
      this.scene.add(mm);
    }

    const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff5a16 });
    const poolList = [];
    const glowList = [];
    for (let i = 0; i < 14; i++) {
      const a = i * 0.45 + 0.2, r = 42 + (i % 3) * 22;
      const x = 40 + Math.cos(a) * r, z = -390 + Math.sin(a) * r;
      const y = carvedHeight(x, z) + 0.25;
      const rad = 5 + this.rand() * 7;
      this.lavaPools.push({ x, y, z, r: rad });
      const d = new THREE.Object3D(); d.position.set(x, y, z); d.rotation.x = -Math.PI / 2; d.scale.setScalar(rad); d.updateMatrix();
      poolList.push(d.matrix.clone());
      const d2 = new THREE.Object3D(); d2.position.set(x, y + 1.2, z); d2.rotation.x = -Math.PI / 2; d2.scale.setScalar(rad * 1.7); d2.updateMatrix();
      glowList.push(d2.matrix.clone());
    }
    const lpInst = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), lavaMat, poolList.length);
    const lgInst = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }), glowList.length);
    poolList.forEach((m, i) => { lpInst.setMatrixAt(i, m); lgInst.setMatrixAt(i, glowList[i]); });
    lpInst.instanceMatrix.needsUpdate = true; lgInst.instanceMatrix.needsUpdate = true;
    lpInst.frustumCulled = false; lgInst.frustumCulled = false;
    this.scene.add(lpInst, lgInst);
    this.lavaMeshes = [lpInst, lgInst];
  }

  placeIonCore(pos, id) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 0), new THREE.MeshBasicMaterial({ color: 0x7ffff0 }));
    const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), new THREE.MeshBasicMaterial({ color: 0x2affe0, wireframe: true, transparent: true, opacity: 0.7 }));
    const halo = makeGlowSprite(0x3affe6, 20, 0.85);
    const l = new THREE.PointLight(0x36ffe3, 35, 35); l.position.y = 1;
    g.add(core, wire, halo, l);
    this.cullLights.push({ light: l, max: 55 });
    this.scene.add(g);
    this.ionCores.push(g);
    const target = { kind: 'ion_core', id, pos: pos.clone().add(new THREE.Vector3(0, 0.2, 0)), label: 'Ионное ядро Древних', verb: 'Извлечь ядро', radius: 2.5, obj: g, active: true };
    this.specialTargets.push(target);
    return target;
  }

  setupLifepod() {
    this.lifepod = createLifepod();
    this.lifepod.position.set(0, 0, 0);
    this.cullLights.push({ light: this.lifepod.userData.interiorLight, max: 26 }, { light: this.lifepod.userData.beaconLight, max: 85 });
    this.scene.add(this.lifepod);

    // First-aid & rations crate inside capsule
    this.lifepodSupplyTaken = false;
    const sp = this.lifepod.userData.supplyCrate.position.clone().applyMatrix4(this.lifepod.matrixWorld);
    this.lifepod.updateMatrixWorld(true);
    const spWorld = this.lifepod.userData.supplyCrate.getWorldPosition(new THREE.Vector3());
    this.specialTargets.push({ kind: 'lifepod_supply', id: 'lifepod_supply', pos: spWorld, localObj: this.lifepod.userData.supplyCrate, label: 'Аварийный паёк капсулы', verb: 'Открыть паёк', radius: 2.0, active: true });
    this.specialTargets.push({ kind: 'lifepod_enter', id: 'lifepod_enter', pos: new THREE.Vector3(7.4, 1.6, 0), label: 'Спасательная капсула №7', verb: 'Войти внутрь', radius: 3.2, active: true, exteriorOnly: true });
    this.specialTargets.push({ kind: 'lifepod_fab_ext', id: 'lifepod_fab_ext', pos: new THREE.Vector3(0, 0, 0), label: '', active: false, radius: 0 });
    // Interior interactables handled by Game via local coords when player.inLifepod
  }

  setupShipwreck() {
    this.ship = createShipwreck();
    this.ship.position.set(-310, -2, -370);
    this.cullLights.push({ light: this.ship.userData.fireLight, max: 170 });
    this.ship.rotation.set(0.13, 0.62, -0.1);
    this.scene.add(this.ship);
    this.ship.updateMatrixWorld(true);

    // Odyssey databoxes (scan to unlock tech & alien coordinates)
    const dbMat = new THREE.MeshStandardMaterial({ color: 0xe87424, roughness: 0.35, metalness: 0.5 });
    const makeDatabox = (pos, id) => {
      const g = new THREE.Group();
      g.position.copy(pos);
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.1), dbMat);
      box.position.y = 0.5;
      const holo = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), new THREE.MeshBasicMaterial({ color: 0x5ff8ff, wireframe: true }));
      holo.position.y = 1.9;
      const halo = makeGlowSprite(0x4df3ff, 15, 0.85); halo.position.y = 1.6;
      g.add(box, holo, halo);
      this.scene.add(g);
      this.databoxes.push({ id, group: g, holo, scanned: false });
      this.specialTargets.push({ kind: 'databox', id, pos: pos.clone().add(new THREE.Vector3(0, 1.1, 0)), label: 'Технологический сейф «Одиссея»', scanId: 'odyssey_tech', verb: 'Просканировать сейф', radius: 2.6, obj: g, active: true });
    };
    makeDatabox(new THREE.Vector3(-268, carvedHeight(-268, -332), -332), 'db_wreck_1');
    makeDatabox(new THREE.Vector3(-352, carvedHeight(-352, -402), -402), 'db_wreck_2');
    makeDatabox(new THREE.Vector3(270, heightAt(270, -260) + 2.2, -253), 'db_island');

    // Seamoth fragments with amber distress beacons
    const fragCoords = [
      [-42, 128], [-108, 172], [52, 158], [-155, 92], [-205, -255],
    ];
    fragCoords.forEach(([x, z], i) => {
      const y = carvedHeight(x, z) + 1.2;
      const fg = createFragmentModel();
      fg.position.set(x, y, z);
      fg.rotation.y = i * 1.4;
      this.scene.add(fg);
      const id = 'frag_sm_' + i;
      const rec = { id, group: fg, scanned: false, pos: new THREE.Vector3(x, y + 0.6, z) };
      this.fragments.push(rec);
      this.specialTargets.push({ kind: 'fragment', id, pos: rec.pos, label: 'Фрагмент «Нереиды»', scanId: 'seamoth_fragment', verb: 'Сканировать чертёж', radius: 4.2, obj: fg, active: true });
    });

    // Sealed wreck cargo pods — require Laser Cutter, drop rich loot when opened
    const doorSpots = [[-286, -348], [-334, -355], [-300, -396], [-248, -382]];
    doorSpots.forEach(([x, z], i) => {
      const y = carvedHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = i * 0.8;
      const frameMat = shared.metalDark;
      const back = new THREE.Mesh(new THREE.BoxGeometry(7, 5, 0.5), frameMat); back.position.set(0, 2.5, -3);
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 6), frameMat); l.position.set(-3.5, 2.5, 0);
      const r = l.clone(); r.position.x = 3.5;
      const top = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.5, 6.5), shared.hullOrange); top.position.set(0, 5, 0);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(7, 0.4, 6.5), frameMat); floor.position.y = 0.2;
      const door = new THREE.Mesh(new THREE.BoxGeometry(6.4, 4.6, 0.35), shared.hullOrange); door.position.set(0, 2.5, 3.1);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.2, 0.05), shared.glowWarm); seam.position.set(0, 0, 0.2); door.add(seam);
      g.add(back, l, r, top, floor, door);
      this.scene.add(g);
      const id = 'wdoor_' + i;
      const worldDoorPos = new THREE.Vector3(0, 2.5, 3.3).applyMatrix4(g.matrixWorld);
      g.updateMatrixWorld(true);
      worldDoorPos.set(0, 2.5, 3.3).applyMatrix4(g.matrixWorld);
      const rec = { id, group: g, door, opened: false, openT: 0 };
      this.wreckDoors.push(rec);
      rec.target = { kind: 'wreck_door', id, pos: worldDoorPos, label: 'Герметичный отсек «Одиссея»', verb: 'Вскрыть лазерным резаком', radius: 3.6, active: true };
      this.specialTargets.push(rec.target);
    });
  }

  setupAlienFacility() {
    const baseY = carvedHeight(40, -390) + 0.4;
    this.alien = createAlienFacility();
    this.alien.position.set(40, baseY, -390);
    this.scene.add(this.alien);
    this.alien.traverse(o => { if (o.isPointLight) this.cullLights.push({ light: o, max: 115 }); });
    this.alien.updateMatrixWorld(true);

    // Main collectible Ion Core inside gyro rings
    const coreGroup = this.alien.userData.coreGroup;
    const coreWorld = coreGroup.getWorldPosition(new THREE.Vector3());
    this.mainCoreGroup = coreGroup;
    this.mainCoreTarget = { kind: 'ion_core', id: 'ion_core_main', pos: coreWorld, label: 'Центральное ионное ядро', verb: 'Извлечь энергия ядро', radius: 3.2, active: true, coreGroup };
    this.mainCoreTarget.verb = 'Извлечь Ионное ядро';
    this.specialTargets.push(this.mainCoreTarget);

    // Precursor lore terminals around facility
    this.alien.userData.terminals.forEach((term, i) => {
      const p = term.getWorldPosition(new THREE.Vector3());
      this.specialTargets.push({ kind: 'alien_terminal', id: 'alien_term_' + i, pos: p.clone(), label: 'Терминал сети Древних', scanId: 'precursor', verb: 'Сканировать архитектуру', radius: 3.4, obj: term, active: true });
    });

    // Satellite alien arches + sky-reaching energy beams
    this.alienBeams = [];
    const beamPositions = [[-150, -120], [290, -130], [-40, 290], [40, -392]];
    beamPositions.forEach(([x, z]) => {
      const y = carvedHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const archMat = new THREE.MeshStandardMaterial({ color: 0x1c2233, metalness: 0.75, roughness: 0.3 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0x4dffe4 });
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(3.5, 34, 5), archMat);
        p.position.set(s * 13, 17, 0);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.4, 30, 0.4), glowMat);
        strip.position.set(s * 11.2, 17, 2.6);
        g.add(p, strip);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(31, 4, 6), archMat);
      lintel.position.y = 35;
      const beam = createAlienBeam();
      g.add(lintel, beam);
      this.scene.add(g);
      this.alienBeams.push(beam);
    });
  }

  setupGodRays() {
    // 30 crossed translucent shafts merged into one draw call
    const positions = [], uvs = [];
    const rnd = mulberry32(808);
    for (let i = 0; i < 34; i++) {
      const cx = (rnd() - 0.5) * 150, cz = (rnd() - 0.5) * 150;
      const w = 1.6 + rnd() * 4.2;
      for (let k = 0; k < 2; k++) {
        const a = k * Math.PI / 2 + rnd() * 0.3;
        const dx = Math.cos(a) * w, dz = Math.sin(a) * w;
        const topY = 1, botY = -85;
        const v0 = [cx - dx, topY, cz - dz], v1 = [cx + dx, topY, cz + dz];
        const v2 = [cx - dx * 1.5, botY, cz - dz * 1.5], v3 = [cx + dx * 1.5, botY, cz + dz * 1.5];
        positions.push(...v0, ...v2, ...v1, ...v1, ...v2, ...v3);
        uvs.push(0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.rayMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: this.uniforms.uTime, uStrength: { value: 0.5 } },
      vertexShader: `varying vec2 vUv; varying float vDist; uniform float uTime; void main(){ vUv=uv; vec3 p=position; p.x += sin(uTime*0.25+p.z*0.05)*(1.0-uv.y)*3.0; vec4 mv=modelViewMatrix*vec4(p,1.0); vDist=-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uTime; uniform float uStrength; varying vec2 vUv; varying float vDist; void main(){ float edge=pow(sin(vUv.x*3.14159),2.0); float vert=pow(vUv.y,1.7); float bands=0.7+0.3*sin(vUv.x*14.0+uTime*0.8); float nearFade=smoothstep(3.0,22.0,vDist); gl_FragColor=vec4(0.32,0.88,1.0, edge*vert*bands*uStrength*nearFade); }`,
    });
    this.godRays = new THREE.Mesh(geo, this.rayMat);
    this.godRays.frustumCulled = false;
    this.scene.add(this.godRays);
  }

  setupParticles() {
    // Marine snow & plankton GPU-wrapped around camera
    const N = this.quality === 'low' ? 1200 : 2800;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (this.rand() - 0.5) * 90;
      pos[i * 3 + 1] = (this.rand() - 0.5) * 70;
      pos[i * 3 + 2] = (this.rand() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.uniforms.uTime, uCamPos: { value: new THREE.Vector3() }, uOpacity: { value: 0.55 }, uColor: { value: new THREE.Color(0x9df6ff) } },
      vertexShader: `uniform float uTime; uniform vec3 uCamPos; varying float vA; void main(){ vec3 p=position; p.y-=uTime*0.22; p.x+=sin(uTime*0.5+position.y)*0.6; vec3 sz=vec3(90.0,70.0,90.0); p=mod(p-uCamPos+sz*0.5, sz)-sz*0.5+uCamPos; vA=smoothstep(45.0,12.0,length(p-uCamPos)); if(p.y>0.0) vA=0.0; vec4 mv=viewMatrix*vec4(p,1.0); gl_PointSize=clamp(90.0/max(1.0,-mv.z),1.0,6.0); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uOpacity; uniform vec3 uColor; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(uColor, (1.0-d*2.0)*uOpacity*vA); }`,
    });
    this.snow = new THREE.Points(geo, this.snowMat);
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);

    // Bubbles instanced pool
    this.bubbleCount = 240;
    this.bubbles = Array.from({ length: this.bubbleCount }, () => ({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.1 }));
    this.bubbleCursor = 0;
    this.bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd7fcff, transparent: true, opacity: 0.42, depthWrite: false }), this.bubbleCount);
    this.bubbleMesh.frustumCulled = false;
    this.bubbleDummy = new THREE.Object3D();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.bubbleCount; i++) this.bubbleMesh.setMatrixAt(i, zero);
    this.scene.add(this.bubbleMesh);
    this.ventBubbleTimer = 0;

    // GPU smoke plume above crashed ship & lifepod sparks
    const SN = 320;
    const sPos = new Float32Array(SN * 3), seeds = new Float32Array(SN);
    for (let i = 0; i < SN; i++) {
      sPos[i * 3] = (this.rand() - 0.5) * 10;
      sPos[i * 3 + 1] = 0;
      sPos[i * 3 + 2] = (this.rand() - 0.5) * 10;
      seeds[i] = this.rand();
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    this.smokeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: this.uniforms.uTime, uOrigin: { value: new THREE.Vector3(-295, 28, -362) } },
      vertexShader: `attribute float aSeed; uniform float uTime; uniform vec3 uOrigin; varying float vA; varying float vS; void main(){ float t=fract(aSeed+uTime*0.055); vec3 p=uOrigin+position; p.y+=t*190.0; p.x+=t*t*55.0+sin(t*8.0+aSeed*20.0)*8.0; p.z+=cos(t*7.0+aSeed*13.0)*7.0; vA=(1.0-t)*smoothstep(0.0,0.08,t)*0.42; vS=aSeed; vec4 mv=viewMatrix*vec4(p,1.0); gl_PointSize=clamp((900.0+t*2200.0)/max(1.0,-mv.z),4.0,190.0); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; varying float vS; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; float a=pow(1.0-d*2.0,1.6)*vA; vec3 c=mix(vec3(0.95,0.35,0.08),vec3(0.11,0.13,0.16),smoothstep(0.0,0.22,vS)); c=mix(c,vec3(0.16,0.18,0.2),0.7); gl_FragColor=vec4(c,a); }`,
    });
    const smoke = new THREE.Points(sGeo, this.smokeMat);
    smoke.frustumCulled = false;
    this.scene.add(smoke);
  }

  makeTargetMarker() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x7ef9ff, transparent: true, opacity: 0.85, depthTest: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 6, 48), mat);
    g.add(ring);
    const corners = [];
    const s = 1.28, l = 0.3;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      corners.push(sx * s, sy * s, 0, sx * (s - l), sy * s, 0, sx * s, sy * s, 0, sx * s, sy * (s - l), 0);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9effff, depthTest: false, transparent: true, opacity: 0.95 }));
    g.add(lines);
    g.renderOrder = 999;
    g.visible = false;
    this.targetMarkerMat = mat;
    return g;
  }

  setTargetMarker(target, camera, scanning = false) {
    if (!target) { this.targetMarker.visible = false; return; }
    this.targetMarker.visible = true;
    this.targetMarker.position.set(target.x, target.y, target.z);
    this.targetMarker.lookAt(camera.position);
    const pulse = 1 + Math.sin(this.uniforms.uTime.value * 6) * 0.08;
    const s = (target.markerScale || 1.2) * 0.68 * pulse;
    this.targetMarker.scale.setScalar(s);
    this.targetMarkerMat.color.setHex(scanning ? 0x5affb8 : 0x7ef9ff);
  }

  queryNearbyNodes(pos, maxDist) {
    const out = [];
    const cx = Math.floor(pos.x / 24), cz = Math.floor(pos.z / 24);
    const reach = Math.ceil(maxDist / 24) + 1;
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dz = -reach; dz <= reach; dz++) {
        const arr = this.spatial.get((cx + dx) + ',' + (cz + dz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const n = arr[i];
          if (!n.active) continue;
          const d2 = (n.x - pos.x) ** 2 + (n.y - pos.y) ** 2 + (n.z - pos.z) ** 2;
          if (d2 <= maxDist * maxDist) out.push(n);
        }
      }
    }
    return out;
  }

  updateSpecialPositions() {
    if (this.lifepod) {
      this.lifepod.updateMatrixWorld();
      const lpPos = new THREE.Vector3(7.6, 2.2, 0).applyMatrix4(this.lifepod.matrixWorld);
      const t = this.specialTargets.find(s => s.id === 'lifepod_enter');
      if (t) t.pos.copy(lpPos);
      const st = this.specialTargets.find(s => s.id === 'lifepod_supply');
      if (st && st.localObj) {
        st.localObj.getWorldPosition(st.pos);
        st.active = !this.lifepodSupplyTaken;
      }
    }
  }

  addStructure(type, pos, rotY = 0, id = null) {
    const mesh = createBuildMesh(type);
    mesh.position.copy(pos);
    mesh.rotation.y = rotY;
    this.scene.add(mesh);
    const def = (type === 'rocket_platform') ? { id: type, radius: 13 } : null;
    const radiusMap = { hab_main: 6.4, hab_glass: 6.2, airlock: 4.6, solar: 3.5, fabricator: 2.5, medstation: 5.5, storage: 2.5, beacon: 2.0, rocket_platform: 13 };
    const rec = {
      id: id || 'st_' + Date.now() + '_' + Math.floor(this.rand() * 100000),
      type, mesh, pos: pos.clone(), rotY,
      radius: radiusMap[type] || 4,
      lastMed: -999,
      stage: type === 'rocket_platform' ? 1 : 0,
      beaconLabel: 'Маяк ' + (this.structures.filter(s => s.type === 'beacon').length + 1),
    };
    this.structures.push(rec);
    return rec;
  }

  getStructureById(id) { return this.structures.find(s => s.id === id); }

  removeStructure(rec) {
    this.scene.remove(rec.mesh);
    const i = this.structures.indexOf(rec);
    if (i >= 0) this.structures.splice(i, 1);
  }

  getBaseAt(pos) {
    let inside = false, solar = 0, med = null, hasFab = false;
    for (const s of this.structures) {
      const dx = pos.x - s.pos.x, dz = pos.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      if (s.type === 'hab_main' || s.type === 'hab_glass' || s.type === 'airlock') {
        const dy = Math.abs(pos.y - (s.pos.y + 2.5));
        if (d < s.radius - 0.4 && dy < 5.2) inside = true;
      }
      if (s.type === 'solar' && d < 45) solar++;
      if (s.type === 'medstation' && d < s.radius) med = s;
      if (s.type === 'fabricator' && d < 8) hasFab = true;
    }
    return { inside, solar, med, hasFab };
  }

  constrainPosition(pos, radius = 1.2) {
    let hitFloor = false;
    const floor = carvedHeight(pos.x, pos.z);
    if (pos.y - radius < floor) {
      pos.y = floor + radius;
      hitFloor = true;
    }
    // Cave walls / ceiling soft clamp
    const cs = floorOfCaveAt(pos.x, pos.z);
    if (cs && pos.y > cs.floorY - 2 && pos.y < cs.y + cs.r * 1.2) {
      const dx = pos.x - cs.x, dz = pos.z - cs.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const maxR = cs.r * 0.66;
      if (d > maxR) {
        pos.x = cs.x + (dx / d) * maxR;
        pos.z = cs.z + (dz / d) * maxR;
      }
      const roof = cs.y + cs.r * 0.42;
      if (pos.y > roof) pos.y = roof;
    }
    return hitFloor;
  }

  getBiomeAt(x, y, z) {
    const depth = Math.max(0, -y);
    if (Math.hypot(x, z) > 535 || depth > 340) return 'void';
    if (Math.hypot(x - 40, z + 390) < 42 && depth > 200) return 'ruins';
    if (Math.hypot(x - 40, z + 390) < 155 && y < -170) return 'vents';
    if (Math.hypot(x + 310, z + 370) < 135) return 'wreck';
    if (y < -105 && x < -55 && z < -60) return 'trench';
    if (Math.hypot(x - 260, z - 58) < 165 && y < -42) return 'mushroom';
    if (Math.hypot(x + 72, z - 172) < 150 && y < -24) return 'kelp';
    return 'shallows';
  }

  getSaveData() {
    return {
      harvested: [...this.harvested],
      structures: this.structures.map(s => ({ id: s.id, type: s.type, pos: [s.pos.x, s.pos.y, s.pos.z], rotY: s.rotY, stage: s.stage, beaconLabel: s.beaconLabel })),
      lifepodSupplyTaken: this.lifepodSupplyTaken,
      fragmentsScanned: this.fragments.filter(f => f.scanned).map(f => f.id),
      databoxesScanned: this.databoxes.filter(d => d.scanned).map(d => d.id),
      doorsOpened: this.wreckDoors.filter(d => d.opened).map(d => d.id),
      ionCoresTaken: this.specialTargets.filter(t => t.kind === 'ion_core' && !t.active).map(t => t.id),
    };
  }

  applySaveData(data) {
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data.harvested)) {
      const set = new Set(data.harvested);
      for (const n of this.nodes) if (set.has(n.uid) && n.active) { n.active = false; this.harvested.add(n.uid); this.hideNodeInstance(n); }
    }
    if (Array.isArray(data.structures)) {
      for (const s of [...this.structures]) this.removeStructure(s);
      for (const s of data.structures) {
        if (!Array.isArray(s.pos)) continue;
        const rec = this.addStructure(s.type, new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2]), s.rotY || 0, s.id);
        rec.beaconLabel = s.beaconLabel || rec.beaconLabel;
        if (s.stage && rec.type === 'rocket_platform' && s.stage >= 2) {
          // Lazy import avoided: caller applies rocket stages via callback flag
          rec.pendingStage = s.stage;
        }
      }
    }
    if (data.lifepodSupplyTaken) { this.lifepodSupplyTaken = true; this.lifepod.userData.supplyCrate.visible = false; }
    if (Array.isArray(data.fragmentsScanned)) this.fragments.forEach(f => { if (data.fragmentsScanned.includes(f.id)) { f.scanned = true; f.group.children.forEach(c => { if (c.isSprite) c.visible = false; }); } });
    if (Array.isArray(data.databoxesScanned)) this.databoxes.forEach(d => { if (data.databoxesScanned.includes(d.id)) { d.scanned = true; d.group.visible = false; } });
    if (Array.isArray(data.doorsOpened)) this.wreckDoors.forEach(d => { if (data.doorsOpened.includes(d.id)) { d.opened = true; d.door.visible = false; d.target.active = false; } });
    if (Array.isArray(data.ionCoresTaken)) {
      for (const t of this.specialTargets.filter(t => t.kind === 'ion_core' && data.ionCoresTaken.includes(t.id))) {
        t.active = false;
        if (t.coreGroup) t.coreGroup.visible = false;
        if (t.obj) { t.obj.visible = false; t.obj.userData.taken = true; }
      }
    }
  }

  spawnBubbles(pos, count = 4, spread = 0.3, speed = 2.5) {
    for (let k = 0; k < count; k++) {
      const b = this.bubbles[this.bubbleCursor];
      this.bubbleCursor = (this.bubbleCursor + 1) % this.bubbleCount;
      b.active = true;
      b.x = pos.x + (this.rand() - 0.5) * spread;
      b.y = pos.y + (this.rand() - 0.5) * spread;
      b.z = pos.z + (this.rand() - 0.5) * spread;
      b.vx = (this.rand() - 0.5) * 1.2;
      b.vy = speed + this.rand() * 2;
      b.vz = (this.rand() - 0.5) * 1.2;
      b.life = 0;
      b.max = 3 + this.rand() * 4;
      b.size = 0.04 + this.rand() * 0.11;
    }
  }

  update(dt, t, camera, env) {
    this.uniforms.uTime.value = t;
    this.uniforms.uCaustics.value = env.underwater ? clamp(1 - env.depth / 190, 0.05, 1) : 1;

    // Distance & fog culling of decorative instance chunks
    this.lightCullTimer -= dt;
    if (this.lightCullTimer <= 0) {
      this.lightCullTimer = 0.45;
      const cp = camera.position;
      for (const e of this.cullLights) {
        const d = e.light.getWorldPosition(new THREE.Vector3()).distanceTo(cp);
        const want = d < e.max;
        if (e.light.visible !== want) e.light.visible = want;
      }
      // Far interactive props hidden beyond fog range
      const propRange = env.underwater ? Math.min(230, env.fogFar + 75) : 500;
      for (const f of this.fragments) f.group.visible = f.group.position.distanceTo(cp) < propRange;
      for (const d of this.databoxes) if (!d.scanned) d.group.visible = d.group.position.distanceTo(cp) < propRange;
      for (const dr of this.wreckDoors) dr.group.visible = dr.group.position.distanceTo(cp) < propRange;
      for (const g of this.ionCores) g.visible = g.position.distanceTo(cp) < propRange && g.userData.taken !== true;
      if (this.lavaMeshes) { const lv = Math.hypot(cp.x - 40, cp.z + 390) < 260; this.lavaMeshes.forEach(m => m.visible = lv); }
    }
    const cullDist = env.underwater ? (env.fogFar + 45) : 760;
    for (let i = 0; i < this.instanceChunks.length; i++) {
      const c = this.instanceChunks[i];
      const dx = c.cx - camera.position.x, dz = c.cz - camera.position.z;
      const lim = cullDist + (c.harvest ? 45 : 85);
      c.mesh.visible = (dx * dx + dz * dz) < lim * lim;
    }

    // Lifepod bobbing
    const bob = waveHeight(0, 0, t) * 0.42;
    this.lifepod.position.y = bob - 0.45;
    this.lifepod.rotation.z = Math.sin(t * 0.55) * 0.022;
    this.lifepod.rotation.x = Math.cos(t * 0.43) * 0.018;
    const beaconPulse = (Math.sin(t * 4.5) > 0.4) ? 1 : 0.25;
    this.lifepod.userData.beaconLight.intensity = 18 * beaconPulse;
    this.lifepod.userData.beaconGlow.material.opacity = 0.9 * beaconPulse;
    this.updateSpecialPositions();

    // Bioluminescence stronger at night
    this.mushCapMat.emissiveIntensity = lerp(0.22, 0.95, env.night);

    // Water uniforms
    this.water.position.set(camera.position.x, 0, camera.position.z);
    this.waterUniforms.uSunDir.value.copy(env.sunDir);
    this.waterUniforms.uNight.value = env.night;
    this.waterUniforms.uFogColor.value.copy(env.fogColor);
    this.waterUniforms.uFogNear.value = env.fogNear;
    this.waterUniforms.uFogFar.value = env.fogFar;

    // Sky follow camera
    this.skyGroup.position.set(camera.position.x, 0, camera.position.z);
    this.skyMat.uniforms.uSunDir.value.copy(env.sunDir);
    this.skyMat.uniforms.uDay.value = env.dayFactor;
    this.skyMat.uniforms.uNight.value = env.night;
    this.planet.rotation.y = t * 0.004;
    this.clouds.rotation.y = t * 0.0035;

    // Directional sun follows player for crisp shadows
    this.sun.position.copy(camera.position).addScaledVector(env.sunDir, 140);
    this.sun.target.position.set(Math.round(camera.position.x / 4) * 4, Math.round(camera.position.y / 4) * 4, Math.round(camera.position.z / 4) * 4);
    this.hemi.intensity = env.hemiIntensity;
    this.ambLight.intensity = env.underwater ? lerp(0.12, 0.55, env.dayFactor) : 0.22;
    this.hemi.color.setHex(env.underwater ? 0x7ce8f4 : 0xb5f4ff);
    this.hemi.groundColor.setHex(env.underwater ? 0x0a3347 : 0x415b48);
    this.sun.intensity = env.sunIntensity;
    this.sun.color.setHex(env.underwater ? 0xa8f8ff : 0xfff0d2);

    // God rays only underwater and in upper 135m
    const rayStr = env.underwater ? clamp(1 - env.depth / 120, 0, 1) * (0.2 + env.dayFactor * 0.8) * 0.13 : 0;
    this.rayMat.uniforms.uStrength.value = rayStr;
    this.godRays.position.set(Math.round(camera.position.x / 10) * 10, 0, Math.round(camera.position.z / 10) * 10);
    this.godRays.visible = rayStr > 0.01;

    // Marine snow
    this.snowMat.uniforms.uCamPos.value.copy(camera.position);
    this.snow.visible = env.underwater;
    this.snowMat.uniforms.uOpacity.value = env.depth > 100 ? 0.85 : 0.42;
    this.snowMat.uniforms.uColor.value.setHex(env.depth > 100 ? 0x6ff7ff : 0xc9f8f2);

    // Alien animations
    if (this.alien) {
      const rings = this.alien.userData.rings;
      rings[0].rotation.x = t * 0.35; rings[0].rotation.y = t * 0.22;
      rings[1].rotation.y = -t * 0.4; rings[1].rotation.z = t * 0.28;
      rings[2].rotation.x = -t * 0.24; rings[2].rotation.z = -t * 0.33;
      if (this.mainCoreGroup.visible) {
        this.mainCoreGroup.position.y = 14 + Math.sin(t * 1.8) * 0.5;
        this.mainCoreGroup.rotation.y = t * 0.8;
      }
      this.alienBeams.forEach(b => { b.material.uniforms.uTime.value = t; });
      this.databoxes.forEach(d => { if (!d.scanned) { d.holo.rotation.y = t * 1.4; d.holo.position.y = 1.9 + Math.sin(t * 2.4) * 0.15; } });
    }
    this.ionCores.forEach(g => { if (g.visible) { g.rotation.y = t * 0.7; } });
    this.ship.userData.fireLight.intensity = 360 + Math.sin(t * 13) * 80 + Math.sin(t * 29) * 45;

    // Door opening animation
    for (const d of this.wreckDoors) {
      if (d.opened && d.openT < 1) {
        d.openT = Math.min(1, d.openT + dt * 0.8);
        d.door.position.y = 2.5 - d.openT * 5.2;
        if (d.openT >= 1) d.door.visible = false;
      }
    }

    // Beacon pulse
    for (const s of this.structures) {
      if (s.type === 'beacon' && s.mesh.userData.orb) {
        s.mesh.userData.orb.scale.setScalar(1 + Math.sin(t * 5) * 0.25);
      }
    }

    // Bubbles pool
    const dummy = this.bubbleDummy;
    let dirty = false;
    for (let i = 0; i < this.bubbleCount; i++) {
      const b = this.bubbles[i];
      if (!b.active) continue;
      b.life += dt;
      b.y += b.vy * dt;
      b.x += (b.vx + Math.sin(t * 4 + i) * 0.6) * dt;
      b.z += b.vz * dt;
      if (b.life > b.max || b.y > -0.05) {
        b.active = false;
        dummy.scale.setScalar(0);
      } else {
        dummy.position.set(b.x, b.y, b.z);
        dummy.scale.setScalar(b.size * (1 + b.life * 0.12));
      }
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.bubbleMesh.setMatrixAt(i, dummy.matrix);
      dirty = true;
    }
    if (dirty) this.bubbleMesh.instanceMatrix.needsUpdate = true;

    // Thermal vent bubble streams when near player
    this.ventBubbleTimer -= dt;
    if (this.ventBubbleTimer <= 0) {
      this.ventBubbleTimer = 0.14;
      for (let i = 0; i < this.vents.length; i++) {
        const v = this.vents[i];
        if (Math.abs(v.x - camera.position.x) < 90 && Math.abs(v.z - camera.position.z) < 90) {
          this.spawnBubbles(v, 1, 0.8, 5.5);
        }
      }
    }
  }

  height(x, z) { return carvedHeight(x, z); }
  rawHeight(x, z) { return heightAt(x, z); }
}
