// app/src/game/mobile.js
export function initMobileControls(game) {
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (!isTouch) return;

  game.isMobile = true;
  // Отключаем блокировку курсора на мобильных устройствах
  game.requestPointerLock = () => {};
  game.exitPointerLock = () => {};

  const layer = document.createElement('div');
  layer.id = 'mobile-controls';
  layer.innerHTML = `
    <div id="mob-joy-zone"><div id="mob-joy-base"><div id="mob-joy-stick"></div></div></div>
    <div id="mob-look-zone"></div>
    <div id="mob-top-btns">
      <button class="mob-btn mob-sm" data-action="pda">КПК</button>
      <button class="mob-btn mob-sm" data-action="pause">❚❚</button>
    </div>
    <div id="mob-actions">
      <button class="mob-btn mob-act" data-key="Space">▲</button>
      <button class="mob-btn mob-act" data-key="KeyC">▼</button>
      <button class="mob-btn mob-act" data-key="ShiftLeft">⚡</button>
      <button class="mob-btn mob-act" data-action="flashlight">🔦</button>
      <button class="mob-btn mob-act" data-action="build">🔨</button>
      <button class="mob-btn mob-big" data-action="scan">Скан</button>
      <button class="mob-btn mob-big" data-action="use">Удар</button>
      <button class="mob-btn mob-big mob-e" data-action="interact">E</button>
    </div>
  `;
  document.body.appendChild(layer);

  // Показываем кнопки только во время игры
  const syncVisibility = () => {
    layer.style.display = game.state === 'playing' ? 'block' : 'none';
  };
  setInterval(syncVisibility, 150);

  // 1. Виртуальный джойстик (WASD)
  const joyZone = document.getElementById('mob-joy-zone');
  const joyBase = document.getElementById('mob-joy-base');
  const joyStick = document.getElementById('mob-joy-stick');
  let joyId = null, startX = 0, startY = 0;

  joyZone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (joyId !== null) return;
    const t = e.changedTouches[0];
    joyId = t.identifier;
    startX = t.clientX;
    startY = t.clientY;
    joyBase.style.left = startX + 'px';
    joyBase.style.top = startY + 'px';
    joyBase.classList.add('active');
  }, { passive: false });

  joyZone.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      const maxR = 45;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxR);
      const ang = Math.atan2(dy, dx);
      const kx = Math.cos(ang) * clamped;
      const ky = Math.sin(ang) * clamped;
      joyStick.style.transform = `translate(${kx}px, ${ky}px)`;

      // Имитация клавиш WASD
      game.keys.toggle ? null : null;
      const setKey = (code, on) => on ? game.keys.add(code) : game.keys.delete(code);
      setKey('KeyW', ky < -14);
      setKey('KeyS', ky > 14);
      setKey('KeyA', kx < -14);
      setKey('KeyD', kx > 14);
    }
  }, { passive: false });

  const resetJoy = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      joyId = null;
      joyBase.classList.remove('active');
      joyStick.style.transform = 'translate(0px, 0px)';
      ['KeyW', 'KeyA', 'KeyS', 'KeyD'].forEach(k => game.keys.delete(k));
    }
  };
  joyZone.addEventListener('touchend', resetJoy);
  joyZone.addEventListener('touchcancel', resetJoy);

  // 2. Поворот камеры свайпами (правая половина экрана)
  const lookZone = document.getElementById('mob-look-zone');
  let lookId = null, lastX = 0, lastY = 0;

  lookZone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (lookId !== null) return;
    const t = e.changedTouches[0];
    lookId = t.identifier;
    lastX = t.clientX;
    lastY = t.clientY;
    game.sound.init();
  }, { passive: false });

  lookZone.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== lookId) continue;
      const dx = t.clientX - lastX;
      const dy = t.clientY - lastY;
      lastX = t.clientX;
      lastY = t.clientY;
      const sens = 0.0045 * (game.settings.sensitivity || 1);
      game.player.yaw -= dx * sens;
      game.player.pitch -= dy * sens * (game.settings.invertY ? -1 : 1);
      game.player.pitch = Math.max(-1.46, Math.min(1.46, game.player.pitch));
    }
  }, { passive: false });

  const endLook = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === lookId) lookId = null;
    }
  };
  lookZone.addEventListener('touchend', endLook);
  lookZone.addEventListener('touchcancel', endLook);

  // 3. Обработка экранных кнопок
  layer.querySelectorAll('.mob-btn').forEach((btn) => {
    const key = btn.dataset.key;
    const action = btn.dataset.action;

    btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      game.sound.init();
      btn.classList.add('pressed');

      if (key) game.keys.add(key);
      if (action === 'interact') game.handleInteract();
      if (action === 'use') { game.mouseLeft = true; game.useTool(); }
      if (action === 'scan') { game.keyR = true; }
      if (action === 'pda') game.openPDA('inventory');
      if (action === 'pause') game.pause();
      if (action === 'build') game.toggleBuildMode();
      if (action === 'flashlight') {
        if (game.player.mode === 'seamoth') {
          if (game.equipment.has('seamoth_shield')) game.triggerPerimeter();
          else { game.seamoth.lightsOn = !game.seamoth.lightsOn; game.ui.toast('Фары: ' + (game.seamoth.lightsOn ? 'вкл' : 'выкл')); }
        } else {
          game.flashlightOn = !game.flashlightOn;
          game.ui.toast('Фонарь: ' + (game.flashlightOn ? 'вкл' : 'выкл'));
        }
      }
    }, { passive: false });

    const release = (e) => {
      e.preventDefault();
      btn.classList.remove('pressed');
      if (key) game.keys.delete(key);
      if (action === 'use') game.mouseLeft = false;
      if (action === 'scan') game.keyR = false;
    };
    btn.addEventListener('touchend', release);
    btn.addEventListener('touchcancel', release);
  });
}