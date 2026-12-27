import { Game } from './core/Game.js';
import { UI } from './ui/MainMenu.js';
const boot = document.getElementById('boot'), bar = boot.querySelector('i'), msg = boot.querySelector('p');
const game = window.game = new Game();
try {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('webgl');
  await document.fonts?.load('700 20px "Saira Condensed"').catch(() => { });
  await game.init(document.getElementById('view'), (p, t) => { bar.style.width = p * 100 + '%'; msg.textContent = t; });
  window.ui = new UI(game); boot.classList.add('out'); setTimeout(() => boot.remove(), 600);
} catch (e) { console.error(e); boot.classList.add('err'); msg.textContent = e.message === 'webgl' ? 'This game needs WebGL 2. Turn on hardware acceleration in your browser, or try a current version of Chrome, Edge or Firefox.' : 'The game could not start: ' + e.message; }
