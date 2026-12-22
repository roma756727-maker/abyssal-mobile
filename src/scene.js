import './style.css';
import { Game } from './game/Game.js';

try {
  window.__game = new Game();
} catch (err) {
  console.error('Fatal game init error:', err);
  const el = document.getElementById('loading-text');
  if (el) el.textContent = 'Ошибка инициализации WebGL: ' + err.message;
}
