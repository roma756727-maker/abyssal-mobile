import { ITEMS, RECIPES, CATEGORIES, BUILDS, DATABANK, OBJECTIVES, HOTBAR, COMPASS_POINTS } from './config.js';
import { iconSvg, logoSvg, creatureArt } from './icons.js';
import { clamp } from './noise.js';

const $ = (id) => document.getElementById(id);

export class GameUI {
  constructor(game) {
    this.g = game;
    this.pdaTab = 'inventory';
    this.craftCat = 'tools';
    this.selectedInv = null;
    this.selectedDb = null;
    this.focusRecipe = null;
    this.mapCache = null;
    this.mapTick = 0;
    this.toastTimers = new Map();
    this.hotSlots = [];
    this.modeDesc = {
      survival: 'Следите за кислородом, питанием и водой. Радиация, давление и хищники смертельно опасны.',
      freedom: 'Без голода и жажды — только океан, кислород, исследования и приключения.',
      creative: 'Все чертежи, инструменты и ресурсы без ограничений. Неуязвимость и бесконечный кислород.',
    };
    $('title-logo').innerHTML = logoSvg();
    $('vic-health').innerHTML = iconSvg('health');
    $('vic-hunger').innerHTML = iconSvg('food');
    $('vic-thirst').innerHTML = iconSvg('drop');
    this.bindButtons();
    this.buildHotbar();
    this.buildBuildBar();
    this.lastVals = {};
  }

  bindButtons() {
    const g = this.g;
    document.querySelectorAll('.mode-btn').forEach(b => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        g.selectedMode = b.dataset.mode;
        $('mode-desc').textContent = this.modeDesc[g.selectedMode];
        g.sound.click();
      });
    });
    $('btn-start').addEventListener('click', () => g.startNewGame(g.selectedMode));
    $('btn-continue').addEventListener('click', () => g.continueSavedGame());
    $('btn-title-help').addEventListener('click', () => g.openHelp());
    $('btn-title-settings').addEventListener('click', () => g.openSettings());
    $('btn-mute-title').addEventListener('click', () => {
      g.settings.muted = !g.settings.muted;
      g.sound.setMuted(g.settings.muted);
      g.saveSettings();
      this.syncSettings();
      this.updateMuteLabel();
    });

    document.querySelectorAll('.pda-tab').forEach(b => {
      b.addEventListener('click', () => { g.sound.click(); this.renderPDA(b.dataset.tab); });
    });
    $('pda-close').addEventListener('click', () => g.closePDA());
    $('pda-save-btn').addEventListener('click', () => { g.saveGame(true); });

    $('btn-resume').addEventListener('click', () => g.resume());
    $('btn-pause-pda').addEventListener('click', () => { $('pause-modal').classList.add('hidden'); g.openPDA(this.pdaTab); });
    $('btn-pause-save').addEventListener('click', () => g.saveGame(true));
    $('btn-pause-settings').addEventListener('click', () => g.openSettings());
    $('btn-pause-help').addEventListener('click', () => g.openHelp());
    $('btn-restart').addEventListener('click', () => g.startNewGame(g.mode));
    $('btn-quit-title').addEventListener('click', () => g.quitToTitle());

    $('btn-settings-back').addEventListener('click', () => g.closeSettings());
    $('btn-wipe-save').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      if (btn.dataset.confirm === '1') {
        g.wipeSave(); btn.textContent = 'Сохранение удалено'; btn.dataset.confirm = '0';
      } else {
        btn.dataset.confirm = '1'; btn.textContent = 'Точно удалить? Нажмите ещё раз';
        setTimeout(() => { btn.dataset.confirm = '0'; btn.textContent = 'Удалить сохранение'; }, 3500);
      }
    });

    const bindSet = (id, key, parse = Number, ev = 'input') => {
      $(id).addEventListener(ev, (e) => {
        let v = parse === Number ? Number(e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e.target.value;
        if (e.target.type === 'checkbox') v = e.target.checked;
        g.updateSetting(key, v);
      });
    };
    bindSet('set-quality', 'quality', String, 'change');
    bindSet('set-volume', 'volume');
    bindSet('set-sens', 'sensitivity');
    bindSet('set-fov', 'fov');
    bindSet('set-invert', 'invertY');
    bindSet('set-mute', 'muted');
    $('set-time').addEventListener('change', (e) => { if (e.target.value !== '') g.setTimeOfDay(Number(e.target.value)); e.target.value = ''; });

    $('btn-help-close').addEventListener('click', () => g.closeHelp());
    $('btn-respawn').addEventListener('click', () => g.respawn());
    $('btn-death-restart').addEventListener('click', () => g.startNewGame(g.mode));
    $('btn-continue-sandbox').addEventListener('click', () => g.continueSandbox());
    $('btn-victory-new').addEventListener('click', () => g.startNewGame(g.mode));

    $('pda-content').addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      const act = el.dataset.action;
      if (act === 'select-inv') { this.selectedInv = el.dataset.item; this.renderPDA('inventory'); }
      else if (act === 'use-item') { g.useItem(el.dataset.item); this.renderPDA('inventory'); }
      else if (act === 'equip-tool') { g.equipToolById(el.dataset.item); g.closePDA(); }
      else if (act === 'craft-cat') { this.craftCat = el.dataset.cat; this.renderPDA('craft'); }
      else if (act === 'craft') { g.craftRecipe(el.dataset.recipe); this.renderPDA('craft'); }
      else if (act === 'repair-seamoth') { g.repairSeamothFromMenu(); this.renderPDA('craft'); }
      else if (act === 'db-select') { this.selectedDb = el.dataset.id; this.renderPDA('databank'); }
      else if (act === 'save') { g.saveGame(true); }
    });
  }

  updateMuteLabel() {
    $('btn-mute-title').textContent = this.g.settings.muted ? 'Звук: выкл.' : 'Звук: вкл.';
  }

  syncSettings() {
    const s = this.g.settings;
    $('set-quality').value = s.quality;
    $('set-volume').value = s.volume;
    $('set-sens').value = s.sensitivity;
    $('set-fov').value = s.fov;
    $('set-invert').checked = !!s.invertY;
    $('set-mute').checked = !!s.muted;
    this.updateMuteLabel();
  }

  buildHotbar() {
    const bar = $('hotbar');
    bar.innerHTML = '';
    HOTBAR.forEach((id, i) => {
      const item = ITEMS[id];
      const b = document.createElement('button');
      b.className = 'hot-slot';
      b.style.pointerEvents = 'auto';
      b.style.setProperty('--item-color', item.color);
      b.title = item.name + ' — ' + item.desc;
      b.innerHTML = `<span class="key">${i + 1}</span>${iconSvg(item.icon)}<span class="slot-label">${item.name.split(' ')[0]}</span>`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.g.toolsOwned.has(id)) { this.g.selectSlot(i); }
        else { this.focusRecipe = id; this.g.openPDA('craft'); }
      });
      bar.appendChild(b);
      this.hotSlots.push(b);
    });
  }

  updateHotbar() {
    HOTBAR.forEach((id, i) => {
      const el = this.hotSlots[i];
      const owned = this.g.toolsOwned.has(id);
      el.classList.toggle('active', this.g.selectedSlot === i);
      el.classList.toggle('locked', !owned);
    });
  }

  buildBuildBar() {
    const wrap = $('build-cards');
    wrap.innerHTML = '';
    BUILDS.forEach((b, i) => {
      const c = document.createElement('button');
      c.className = 'build-card';
      c.innerHTML = `<b>[${i + 1}] ${b.name}</b><small>${this.costString(b.cost)}</small>`;
      c.title = b.desc;
      c.addEventListener('click', (e) => { e.stopPropagation(); this.g.selectBuildIndex(i); });
      wrap.appendChild(c);
    });
    // Rocket stage card appended dynamically if available
  }

  updateBuildBar() {
    const wrap = $('build-cards');
    const cards = [...wrap.children];
    const list = this.g.buildMenuItems();
    if (wrap.children.length !== list.length) {
      wrap.innerHTML = '';
      list.forEach((b, i) => {
        const c = document.createElement('button');
        c.className = 'build-card';
        c.innerHTML = `<b>[${i + 1}] ${b.name}</b><small>${this.costString(b.cost)}</small>`;
        c.title = b.desc || '';
        c.addEventListener('click', (e) => { e.stopPropagation(); this.g.selectBuildIndex(i); });
        wrap.appendChild(c);
      });
      this.buildBarSig = list.map(b => b.id).join(',');
    }
    const items = list;
    items.forEach((b, i) => {
      const c = wrap.children[i];
      if (!c) return;
      c.classList.toggle('active', this.g.buildIndex === i);
      const can = this.g.mode === 'creative' || this.g.hasCost(b.cost);
      c.classList.toggle('cant', !can);
    });
  }

  costString(cost) {
    return Object.entries(cost).map(([k, v]) => `${(ITEMS[k]?.name || k).split(' ')[0]} ×${v}`).join(', ');
  }

  toast(text, kind = '') {
    const wrap = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = text;
    wrap.prepend(el);
    while (wrap.children.length > 4) wrap.lastChild.remove();
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .35s'; setTimeout(() => el.remove(), 360); }, 4600);
  }

  showRadio(speaker, text, dur = 10) {
    $('radio-speaker').textContent = speaker;
    $('radio-text').textContent = text;
    $('radio-banner').classList.remove('hidden');
    clearTimeout(this.radioTimer);
    this.radioTimer = setTimeout(() => $('radio-banner').classList.add('hidden'), dur * 1000);
  }

  showBiomeBanner(name, depth, danger) {
    $('biome-banner-name').textContent = name;
    $('biome-banner-depth').textContent = `Глубина ${Math.round(depth)} м · ${danger}`;
    $('biome-banner').classList.remove('hidden');
    clearTimeout(this.biomeTimer);
    this.biomeTimer = setTimeout(() => $('biome-banner').classList.add('hidden'), 4600);
  }

  refreshContinue() {
    const save = this.g.peekSave();
    const btn = $('btn-continue');
    if (save && save.player) {
      btn.classList.remove('hidden');
      const mins = Math.floor((save.stats?.playTime || 0) / 60);
      $('continue-meta').textContent = `${save.mode === 'creative' ? 'Творчество' : save.mode === 'freedom' ? 'Свобода' : 'Выживание'} · макс. глубина ${Math.round(save.stats?.maxDepth || 0)} м · ${mins} мин`;
    } else btn.classList.add('hidden');
  }

  updateHUD(g) {
    const p = g.player;
    const setScale = (id, val) => {
      const el = $(id);
      const v = clamp(val / 100, 0, 1).toFixed(3);
      if (this.lastVals[id] !== v) { el.style.transform = `scaleX(${v})`; this.lastVals[id] = v; }
    };
    setScale('bar-health', p.health); $('val-health').textContent = Math.ceil(p.health);
    setScale('bar-hunger', p.hunger); $('val-hunger').textContent = Math.ceil(p.hunger);
    setScale('bar-thirst', p.thirst); $('val-thirst').textContent = Math.ceil(p.thirst);
    $('val-temp').textContent = `${Math.round(p.temp)}°C`;
    const rad = Math.round(g.radiationLevel * 100);
    $('val-rad').textContent = g.equipment.has('rad_suit') ? 'ЗАЩИТА ОТ РАД.' : `РАДИАЦИЯ ${rad}%`;
    $('val-rad').classList.toggle('active', g.radiationLevel > 0.1 && !g.equipment.has('rad_suit'));

    const o2Pct = clamp(p.oxygen / p.maxOxygen, 0, 1);
    $('o2-ring').style.strokeDashoffset = (264 * (1 - o2Pct)).toFixed(1);
    $('o2-val').textContent = Math.ceil(p.oxygen);
    $('o2-dial').classList.toggle('low', o2Pct < 0.28);
    const depth = Math.max(0, -p.pos.y);
    $('depth-val').textContent = depth.toFixed(1);
    const crush = g.currentCrushLimit();
    $('pressure-warn').classList.toggle('hidden', depth < crush || depth > 10000);
    $('base-badge').classList.toggle('hidden', !(g.baseStatus.inside || p.inLifepod || p.mode === 'seamoth'));

    // Biome & alerts
    $('biome-name').textContent = g.biome.name;
    $('biome-danger').textContent = g.biome.danger;
    const alerts = [];
    if (g.radiationLevel > 0.08 && !g.equipment.has('rad_suit')) alerts.push('РАДИАЦИЯ — НУЖЕН СКАФАНДР');
    if (depth > crush && g.mode !== 'creative' && p.mode !== 'seamoth') alerts.push('КРИТИЧЕСКОЕ ДАВЛЕНИЕ');
    if (p.mode === 'seamoth' && -p.pos.y > g.seamoth.depthLimit - 35) alerts.push('ГЛУБИНА У КОРПУСА «НЕРЕИДЫ»');
    if (g.threatNearby) alerts.push('ВНИМАНИЕ: ХИЩНАЯ УГРОЗА РЯДОМ');
    const strip = $('alert-strip');
    if (alerts.length) { strip.textContent = alerts[0]; strip.classList.remove('hidden'); } else strip.classList.add('hidden');

    // Objective
    const objIdx = g.objectiveIndex;
    if (this.lastObj !== objIdx) {
      this.lastObj = objIdx;
      const o = OBJECTIVES[Math.min(objIdx, OBJECTIVES.length - 1)];
      $('objective-title').textContent = o.title;
      $('objective-desc').textContent = o.desc;
      $('objective-card').style.opacity = objIdx >= OBJECTIVES.length ? '0.55' : '1';
    }

    // Vehicle panel
    const vp = $('vehicle-panel');
    if (p.mode === 'seamoth') {
      vp.classList.remove('hidden');
      const s = g.seamoth;
      $('vp-mode').textContent = s.cockpit ? 'КАБИНА [V]' : 'ВНЕШНИЙ ВИД [V]';
      $('vp-hull').style.transform = `scaleX(${clamp(s.hull / s.maxHull, 0, 1)})`;
      $('vp-power').style.transform = `scaleX(${clamp(s.power / 100, 0, 1)})`;
      $('vp-hull-t').textContent = Math.ceil(s.hull) + '%';
      $('vp-power-t').textContent = Math.ceil(s.power) + '%';
      $('vp-depth-rating').textContent = `Глубина: ${depth.toFixed(0)} / ${s.depthLimit} м`;
      $('vp-speed').textContent = `${s.speed.toFixed(1)} м/с`;
      $('vitals').style.opacity = '0.6';
    } else {
      vp.classList.add('hidden');
      $('vitals').style.opacity = '1';
    }

    $('hotbar').classList.toggle('hidden', p.mode === 'seamoth');
    // Tool chip
    const curTool = p.mode === 'seamoth' ? 'submarine' : HOTBAR[g.selectedSlot];
    if (p.mode === 'seamoth') {
      $('tool-chip').innerHTML = `«Нереида» <span>[ЛКМ] фары · [F] периметр</span>`;
    } else {
      const it = ITEMS[curTool];
      $('tool-chip').innerHTML = `${it.name} <span>${g.selectedSlot + 1}/6</span>`;
    }

    // Target panel
    const t = g.currentTarget;
    const tp = $('target-panel');
    $('crosshair').classList.toggle('on-target', !!t && !g.inLifepod);
    if (t && g.state === 'playing' && !g.buildMode) {
      tp.classList.remove('hidden');
      $('target-name').textContent = t.label;
      let sub = t.verb ? `[E] ${t.verb}` : (t.scanId ? 'Сканер готов' : '');
      if (t.kind === 'catch_fish') sub = `[E] Поймать · ПКМ сканером`;
      if (t.scanId && !t.verb) sub = t.distance ? `[ПКМ / R] Сканировать · ${t.distance.toFixed(0)} м` : sub;
      if (t.kind === 'wreck_door' && !g.toolsOwned.has('laser_cutter')) sub = 'Требуется Лазерный резак (чертежи в сейфах «Одиссея»)';
      if (t.kind === 'fragment' && t.scanned) sub = 'Чертёж уже расшифрован';
      $('target-sub').textContent = sub;
      const prog = g.scanning && g.scanTargetId === (t.id || t.label) ? g.scanProgress : 0;
      $('target-progress-wrap').classList.toggle('hidden', !g.scanning);
      $('target-progress').style.width = (prog * 100).toFixed(0) + '%';
    } else tp.classList.add('hidden');

    this.updateHotbar();
    if (g.buildMode) this.updateBuildBar();
  }

  drawCompass(g) {
    const cv = $('compass');
    const ctx = cv.getContext('2d');
    const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    // Glass backing
    ctx.fillStyle = 'rgba(3, 28, 40, 0.66)';
    ctx.beginPath();
    ctx.roundRect(40, 4, w - 80, 40, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(114,243,255,0.28)'; ctx.lineWidth = 1.5; ctx.stroke();

    const dir = g.cameraForward();
    const heading = Math.atan2(dir.x, -dir.z); // North = -Z
    const span = Math.PI * 0.95;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(44, 4, w - 88, 40, 10); ctx.clip();

    for (let deg = 0; deg < 360; deg += 15) {
      const rad = deg * Math.PI / 180;
      let diff = rad - heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > span / 2) continue;
      const x = w / 2 + (diff / span) * (w - 90);
      const major = deg % 90 === 0;
      ctx.strokeStyle = major ? 'rgba(114,243,255,0.85)' : 'rgba(160,230,245,0.4)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(x, major ? 9 : 14); ctx.lineTo(x, 21); ctx.stroke();
      if (major) {
        ctx.fillStyle = '#bdf9ff'; ctx.font = '700 13px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
        const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
        ctx.fillText(names[deg], x, 34);
      }
    }

    const drawMarker = (wx, wz, label, color, shape = 'diamond') => {
      const px = w / 2 + (Math.atan2(wx - g.player.pos.x, -(wz - g.player.pos.z)) - heading);
      let diff = Math.atan2(wx - g.player.pos.x, -(wz - g.player.pos.z)) - heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const x = w / 2 + (diff / span) * (w - 90);
      ctx.fillStyle = color;
      if (shape === 'diamond') {
        ctx.beginPath(); ctx.moveTo(x, 7); ctx.lineTo(x + 6, 13); ctx.lineTo(x, 19); ctx.lineTo(x - 6, 13); ctx.closePath(); ctx.fill();
        ctx.font = '700 10px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.fillText(label, x, 37);
      } else {
        ctx.beginPath(); ctx.arc(x, 13, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    };
    for (const cp of COMPASS_POINTS) {
      if (!cp.always && !(cp.unlockFlag && g.flags[cp.unlockFlag])) continue;
      drawMarker(cp.x, cp.z, cp.label, cp.color);
    }
    // Island marker only when discovered or compass proximity
    drawMarker(270, -260, 'ОС', '#8be67c');
    let shown = 0;
    if (!g.flags.seamoth_unlocked) {
      const sorted = g.world.fragments.filter(f => !f.scanned).sort((a, b) => a.pos.distanceTo(g.player.pos) - b.pos.distanceTo(g.player.pos));
      for (const f of sorted.slice(0, 2)) { drawMarker(f.pos.x, f.pos.z, 'НР', '#ffad45'); shown++; }
    }
    g.world.structures.forEach(s => { if (s.type === 'beacon') drawMarker(s.pos.x, s.pos.z, '', '#59ffe6', 'dot'); });
    ctx.restore();

    // Center caret
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(w / 2 - 5, 0); ctx.lineTo(w / 2 + 5, 0); ctx.lineTo(w / 2, 6); ctx.closePath(); ctx.fill();
  }

  initMapCache() {
    const S = 220;
    const off = document.createElement('canvas');
    off.width = S; off.height = S;
    const ctx = off.getContext('2d');
    const img = ctx.createImageData(S, S);
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const x = (px / (S - 1) - 0.5) * 1240, z = (py / (S - 1) - 0.5) * 1240;
        const h = this.g.world.rawHeight(x, z);
        const dx = this.g.world.rawHeight(x + 6, z) - h, dz = this.g.world.rawHeight(x, z + 6) - h;
        const shade = clamp(0.82 + (dx + dz) * 0.012, 0.5, 1.2);
        let r, g, b;
        if (h > 0) { r = 94; g = 142; b = 108; }
        else if (h > -35) { r = 52; g = 188; b = 196; }
        else if (h > -80) { r = 36; g = 142; b = 170; }
        else if (h > -150) { r = 28; g = 96; b = 144; }
        else if (h > -240) { r = 28; g = 60; b = 110; }
        else { r = 18; g = 36; b = 74; }
        const i = (py * S + px) * 4;
        img.data[i] = clamp(r * shade, 0, 255); img.data[i + 1] = clamp(g * shade, 0, 255); img.data[i + 2] = clamp(b * shade, 0, 255); img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.mapCache = off;
  }

  drawMap() {
    const cv = $('map-canvas');
    if (!cv) return;
    if (!this.mapCache) this.initMapCache();
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height, range = 1240;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.mapCache, 0, 0, W, H);
    const toX = (x) => (x / range + 0.5) * W, toY = (z) => (z / range + 0.5) * H;

    // Grid & scale rings
    ctx.strokeStyle = 'rgba(114,243,255,0.14)'; ctx.lineWidth = 1;
    for (let m = -600; m <= 600; m += 200) {
      ctx.beginPath(); ctx.moveTo(toX(m), 0); ctx.lineTo(toX(m), H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, toY(m)); ctx.lineTo(W, toY(m)); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(114,243,255,0.35)'; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(toX(0), toY(0), (105 / range) * W, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    const label = (x, z, text, color, r = 6) => {
      const px = toX(x), py = toY(z);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      ctx.font = '700 12px "Exo 2", sans-serif'; ctx.textAlign = 'left';
      ctx.fillStyle = '#e6fcff'; ctx.fillText(text, px + 10, py + 4);
    };
    label(0, 0, 'Капсула №7', '#ff9b3d', 7);
    label(-310, -370, '«Одиссей»', '#ff5d6c', 8);
    label(270, -260, 'Остров Реле', '#8be67c', 6);
    if (this.g.flags.alien_known || this.g.flags.ion_core) label(40, -390, 'Сигнал Древних (~275 м)', '#59ffe6', 7);
    // Biome names
    ctx.font = '600 13px "Exo 2", sans-serif'; ctx.fillStyle = 'rgba(224,252,255,0.82)'; ctx.textAlign = 'center';
    ctx.fillText('Мелководье', toX(0), toY(40));
    ctx.fillText('Лес водорослей', toX(-72), toY(180));
    ctx.fillText('Грибной лес', toX(260), toY(58));
    ctx.fillText('Кровавый каньон', toX(-190), toY(-225));
    ctx.fillText('Термальный разлом', toX(40), toY(-495));

    this.g.world.structures.forEach(s => {
      const px = toX(s.pos.x), py = toY(s.pos.z);
      ctx.fillStyle = s.type === 'beacon' ? '#72f3ff' : '#7dffb3';
      ctx.fillRect(px - 4, py - 4, 8, 8);
    });
    if (this.g.seamoth.built && this.g.player.mode !== 'seamoth') {
      label(this.g.seamoth.pos.x, this.g.seamoth.pos.z, 'Нереида', '#ffb257', 5);
    }
    if (!this.g.flags.seamoth_unlocked) {
      this.g.world.fragments.forEach(f => { if (!f.scanned) label(f.pos.x, f.pos.z, '', '#ffb257', 4); });
    }
    // Player arrow
    const p = this.g.player.pos;
    const px = toX(p.x), py = toY(p.z);
    ctx.save(); ctx.translate(px, py);
    const yaw = this.g.player.yaw;
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#053548'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8, 9); ctx.lineTo(0, 5); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#9deff8'; ctx.font = '500 11px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
    ctx.fillText(`Позиция: ${Math.round(p.x)} м E, ${Math.round(p.z)} м S`, 14, H - 14);
  }

  drawSonar(g) {
    const cv = $('sonar-canvas');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const w = cv.width, c = w / 2;
    const range = g.equipment.has('seamoth_sonar') ? 190 : 95;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = 'rgba(2, 26, 36, 0.68)';
    ctx.beginPath(); ctx.arc(c, c, c - 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(110,248,255,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(110,248,255,0.2)';
    for (const f of [0.33, 0.66]) { ctx.beginPath(); ctx.arc(c, c, c * f, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(c, 8); ctx.lineTo(c, w - 8); ctx.moveTo(8, c); ctx.lineTo(w - 8, c); ctx.stroke();

    const pos = g.player.pos;
    const yaw = g.player.yaw;
    const project = (wx, wz) => {
      const dx = wx - pos.x, dz = wz - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range) return null;
      const ang = Math.atan2(dx, -dz) - yaw;
      return [c + Math.sin(ang) * (dist / range) * (c - 12), c - Math.cos(ang) * (dist / range) * (c - 12)];
    };
    // Nearby resource blips
    const near = g.world.queryNearbyNodes(pos, range);
    ctx.fillStyle = '#6ff7ff';
    near.slice(0, 60).forEach(n => { const p = project(n.x, n.z); if (p) ctx.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3); });
    // Creatures red blips
    ctx.fillStyle = '#ff6d7e';
    for (const s of g.eco.stalkers) { const p = project(s.pos.x, s.pos.z); if (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 3.5, 0, Math.PI * 2); ctx.fill(); } }
    for (const l of g.eco.leviathans) { const p = project(l.pos.x, l.pos.z); if (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, Math.PI * 2); ctx.fill(); } }
    // Lifepod
    const lp = project(0, 0); if (lp) { ctx.fillStyle = '#ffb257'; ctx.fillRect(lp[0] - 4, lp[1] - 4, 8, 8); }
    // Sweep
    const sweep = (g.simTime * 2.2) % (Math.PI * 2);
    ctx.strokeStyle = '#7dffb3'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.sin(sweep) * (c - 8), c - Math.cos(sweep) * (c - 8)); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(c, c - 7); ctx.lineTo(c + 5, c + 5); ctx.lineTo(c - 5, c + 5); ctx.fill();
  }

  renderPDA(tab = this.pdaTab) {
    this.pdaTab = tab;
    document.querySelectorAll('.pda-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const g = this.g;
    $('pda-coords').textContent = `X ${Math.round(g.player.pos.x)} · Z ${Math.round(g.player.pos.z)}`;
    $('pda-time').textContent = `МЕСТНОЕ ВРЕМЯ ${g.timeString()}`;
    $('pda-mode-badge').textContent = g.mode === 'survival' ? 'ВЫЖИВАНИЕ' : g.mode === 'freedom' ? 'СВОБОДА' : 'ТВОРЧЕСТВО';
    $('inv-count-badge').textContent = Object.values(g.inventory).reduce((a, b) => a + b, 0);
    $('db-count-badge').textContent = Object.keys(g.databank).length;
    const content = $('pda-content');

    if (tab === 'inventory') {
      const items = Object.entries(g.inventory).filter(([, q]) => q > 0);
      if (!this.selectedInv || !g.inventory[this.selectedInv]) this.selectedInv = items[0]?.[0] || null;
      let html = `<div class="sec-head"><div><h3>Инвентарь скафандра</h3><p>Предметы доступны для использования мгновенно. Клик по ячейке — подробности.</p></div><div class="sec-sub">Вместимость нано-контейнера: без ограничений</div></div>`;
      html += `<div class="inv-layout"><div class="inv-grid">`;
      for (const [id, qty] of items) {
        const it = ITEMS[id];
        if (!it) continue;
        html += `<button class="inv-cell ${this.selectedInv === id ? 'selected' : ''}" data-action="select-inv" data-item="${id}" style="--c:${it.color}"><span class="qty">${qty}</span>${iconSvg(it.icon)}<span class="nm">${it.name}</span></button>`;
      }
      if (!items.length) html += `<div class="empty-note">Инвентарь пуст. Собирайте лом, руду и растения под водой.</div>`;
      html += `</div><div class="inv-detail">`;
      if (this.selectedInv && ITEMS[this.selectedInv]) {
        const id = this.selectedInv, it = ITEMS[id];
        html += `<div class="big-ic" style="color:${it.color}">${iconSvg(it.icon)}</div><h4>${it.name}</h4><p>${it.desc}</p>`;
        if (it.food || it.water || it.heal) html += `<button class="btn btn-primary" data-action="use-item" data-item="${id}">${it.heal ? 'Использовать аптечку' : it.water > 0 && !it.food ? 'Выпить' : 'Съесть'}</button>`;
        if (it.cat === 'tool' && g.toolsOwned.has(id) && HOTBAR.includes(id)) html += `<button class="btn" data-action="equip-tool" data-item="${id}">Взять в руки (слот ${HOTBAR.indexOf(id) + 1})</button>`;
        if (it.cat === 'equip') html += `<span class="owned-tag">✓ Надето на скафандр (экипировано автоматически)</span>`;
      } else html += `<p>Выберите предмет.</p>`;
      html += `<div style="margin-top:18px;border-top:1px solid rgba(114,243,255,.15);padding-top:12px;font-size:12px;color:var(--muted)"><b style="color:var(--cyan)">Надетое оборудование:</b><br>${g.equipment.size ? [...g.equipment].map(e => ITEMS[e]?.name || e).join(' · ') : 'Стандартный гидрокостюм'}</div>`;
      html += `</div></div>`;
      content.innerHTML = html;
    } else if (tab === 'craft') {
      let html = `<div class="sec-head"><div><h3>Фабрикатор</h3><p>Синтез предметов из собранных ресурсов. Мобильный нано-сборщик работает в любом месте.</p></div></div><div class="craft-layout"><div class="cat-list">`;
      for (const c of CATEGORIES) html += `<button class="cat-btn ${this.craftCat === c.id ? 'active' : ''}" data-action="craft-cat" data-cat="${c.id}">${c.name}</button>`;
      html += `</div><div class="recipe-grid">`;
      for (const r of RECIPES) {
        if (r.cat !== this.craftCat) continue;
        const it = ITEMS[r.out];
        const unlocked = !r.blueprint || g.blueprints.has(r.blueprint);
        const can = unlocked && g.canCraft(r);
        const cost = Object.entries(r.cost).filter(([, q]) => q > 0).map(([k, q]) => `<span class="chip-cost ${(g.inventory[k] || 0) >= q ? '' : 'miss'}">${ITEMS[k]?.name || k} ${g.mode === 'creative' ? '∞' : (g.inventory[k] || 0) + '/' + q}</span>`).join('');
        const isOwnedTool = it.cat === 'tool' && g.toolsOwned.has(r.out);
        const subOwned = r.out === 'seamoth' && g.seamoth.built;
        let btnLabel = isOwnedTool ? '<span class="owned-tag">✓ Уже в арсенале</span>' : !unlocked ? `Нет чертежа: ${r.blueprint === 'seamoth' ? '2 фрагмента «Нереиды»' : 'сейф «Одиссея»'}` : subOwned ? 'Отремонтировать и зарядить «Нереиду»' : `<button class="btn ${can ? 'btn-primary' : ''}" data-action="${subOwned ? 'repair-seamoth' : 'craft'}" data-recipe="${r.id}" ${can && !subOwned ? '' : (subOwned ? '' : 'disabled style="opacity:.5;cursor:not-allowed"')}>Синтезировать</button>`;
        if (isOwnedTool && r.out !== 'knife') btnLabel = `<span class="owned-tag">✓ Изготовлено и доступно (слот ${HOTBAR.indexOf(r.out) + 1})</span>`;
        html += `<div class="recipe-card ${can ? 'can' : ''} ${!unlocked ? 'locked' : ''}" style="${this.focusRecipe === r.out ? 'box-shadow:0 0 0 2px var(--cyan)' : ''}" id="rc_${r.out}">
          <div class="recipe-top"><div class="recipe-ic" style="--c:${it.color}">${iconSvg(it.icon)}</div><div><div class="recipe-name">${it.name}</div><div class="recipe-qty">${r.qty > 1 ? 'Выход: ×' + r.qty : ''}</div></div></div>
          <div class="recipe-desc">${it.desc}</div><div class="cost-chips">${cost}</div>${btnLabel}</div>`;
      }
      html += `</div></div>`;
      content.innerHTML = html;
      this.focusRecipe = null;
    } else if (tab === 'databank') {
      const keys = Object.keys(DATABANK);
      if (!this.selectedDb) this.selectedDb = Object.keys(g.databank)[0] || keys[0];
      let html = `<div class="sec-head"><div><h3>База данных КПК</h3><p>Отсканировано видов и объектов: ${Object.keys(g.databank).length} / ${keys.length}</p></div></div><div class="db-layout"><div class="db-list">`;
      for (const k of keys) {
        const d = DATABANK[k];
        const un = !!g.databank[k];
        html += `<button class="db-item ${!un ? 'locked' : ''} ${this.selectedDb === k ? 'active' : ''}" ${un ? `data-action="db-select" data-id="${k}"` : 'disabled'}><span>${un ? d.title : 'Неизвестные данные'}</span><small>${un ? '✓' : '—'}</small></button>`;
      }
      html += `</div><div class="db-view">`;
      if (this.selectedDb && g.databank[this.selectedDb] && DATABANK[this.selectedDb]) {
        const d = DATABANK[this.selectedDb];
        const catName = { fauna: 'Фауна планеты 4547-Б', flora: 'Флора планеты 4547-Б', tech: 'Технологии', alien: 'Чужая цивилизация' }[d.category] || d.category;
        html += `<div class="db-cat">${catName}</div><h3>${d.title}</h3>${creatureArt(d.icon)}<p>${d.text}</p>`;
      } else {
        const firstUn = Object.keys(g.databank)[0];
        if (firstUn) { this.selectedDb = firstUn; const d = DATABANK[firstUn]; html += `<div class="db-cat">Запись КПК</div><h3>${d.title}</h3>${creatureArt(d.icon)}<p>${d.text}</p>`; }
        else html += `<div class="empty-note">Возьмите Сканер [2] и удерживайте [ПКМ] или [R] на рыбах, кораллах и обломках, чтобы заполнить базу данных.</div>`;
      }
      html += `</div></div>`;
      content.innerHTML = html;
    } else if (tab === 'map') {
      content.innerHTML = `<div class="sec-head"><div><h3>Сонарная карта региона</h3><p>Рельеф дна планеты 4547-Б. Север вверху (направление —Z).</p></div></div>
        <div class="map-wrap"><canvas id="map-canvas" width="620" height="620"></canvas>
        <div class="map-legend">
          <div><span class="m-dot" style="background:#fff"></span> Ваша позиция</div>
          <div><span class="m-dot" style="background:#ff9b3d"></span> Капсула №7</div>
          <div><span class="m-dot" style="background:#ff5d6c"></span> «Одиссей» и радиация</div>
          <div><span class="m-dot" style="background:#8be67c"></span> Остров (сейф на маяке)</div>
          <div><span class="m-dot" style="background:#59ffe6"></span> Сигнал Древних</div>
          <div><span class="m-dot" style="background:#7dffb3"></span> Ваши базы и маяки</div>
          <div><span class="m-dot" style="background:#ffb257"></span> Фрагменты / «Нереида»</div>
          <div style="margin-top:12px;color:var(--cyan)">Масштаб: 1240 × 1240 м<br>Круг — безопасное мелководье (~105 м)</div>
        </div></div>`;
      this.drawMap();
    } else if (tab === 'journal') {
      const cur = g.objectiveIndex;
      let html = `<div class="sec-head"><div><h3>Журнал экспедиции</h3><p>Этапы выживания и основной сюжет</p></div></div><div class="journal-list">`;
      OBJECTIVES.forEach((o, i) => {
        const done = i < cur, active = i === cur;
        if (i > cur && i > 3) return; // progressive reveal, show next few
        html += `<div class="j-card ${active ? 'current' : ''} ${done ? 'done' : ''}"><div class="j-step">${done ? '✓' : '0' + (i + 1)}</div><div><h4>${o.title}</h4><p>${o.desc}</p></div>${done ? '<span class="j-badge">ВЫПОЛНЕНО</span>' : active ? '<span class="j-badge" style="color:var(--cyan)">ТЕКУЩАЯ</span>' : ''}</div>`;
      });
      html += `</div><div class="sec-head" style="margin-top:20px"><h3 style="font-size:17px">Статистика</h3></div><div class="cost-chips">`;
      const s = g.stats;
      html += `<span class="chip-cost">Время: ${Math.floor(s.playTime / 60)} мин</span><span class="chip-cost">Макс. глубина: ${Math.round(s.maxDepth)} м</span><span class="chip-cost">Скрафчено: ${s.crafted}</span><span class="chip-cost">Сканирований: ${s.scans}</span><span class="chip-cost">Построено модулей: ${s.built}</span><span class="chip-cost">Пройдено: ${Math.round(s.distance)} м</span>`;
      html += `</div>`;
      content.innerHTML = html;
    }
  }
}
