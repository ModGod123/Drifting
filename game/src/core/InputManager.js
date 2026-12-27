import { clamp, approach, Emitter } from './util.js';
export const ACTIONS = [['throttle', 'Accelerate'], ['brake', 'Brake / reverse'], ['left', 'Steer left'], ['right', 'Steer right'], ['hand', 'Handbrake'], ['up', 'Shift up'], ['down', 'Shift down'], ['clutch', 'Clutch kick'], ['camera', 'Change camera'], ['reset', 'Reset vehicle'], ['pause', 'Pause'], ['lights', 'Headlights'], ['look', 'Look back'], ['telemetry', 'Telemetry'], ['replay', 'Instant replay'], ['play', 'Play / pause music'], ['next', 'Next song'], ['hud', 'Hide HUD'], ['map', 'City map']];
// Downshift defaults to Q rather than Ctrl: holding W and tapping Ctrl is Ctrl+W, which closes the browser tab and cannot be blocked.
// Ctrl can still be bound in Settings > Controls for players who accelerate with another key.
export const DEFAULT_KEYS = { throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], hand: ['Space'], up: ['ShiftLeft', 'KeyE'], down: ['KeyQ', ''], clutch: ['KeyF', ''], camera: ['KeyC', ''], reset: ['KeyR', ''], pause: ['Escape', 'KeyP'], lights: ['KeyL', ''], look: ['KeyB', ''], telemetry: ['KeyT', ''], replay: ['KeyV', ''], play: ['KeyM', ''], next: ['KeyN', ''], hud: ['KeyH', ''], map: ['KeyG', ''] };
export const PAD = { throttle: 7, brake: 6, hand: 0, up: 5, down: 4, clutch: 1, camera: 3, reset: 8, pause: 9, lights: 12, look: 11, telemetry: 13, play: 14, next: 15, replay: 10, hud: -1, map: -1 };
export const keyName = c => !c ? 'None' : c.replace(/^Key|^Digit/, '').replace('Arrow', '').replace('ShiftLeft', 'Left Shift').replace('ShiftRight', 'Right Shift').replace('ControlLeft', 'Left Ctrl').replace('ControlRight', 'Right Ctrl');
export class InputManager extends Emitter {
  constructor(settings) {
    super(); this.s = settings; this.keys = new Set(); this.steer = 0; this.thr = 0; this.brk = 0; this.padPrev = []; this.mode = 'key'; this.capture = null; this.enabled = true;
    addEventListener('keydown', e => { if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code === 'Escape' ? null : e.code === 'Backspace' || e.code === 'Delete' ? '' : e.code); return; } if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox' && e.code !== 'Escape') return; if (e.metaKey) return; const a = this.action(e.code); if (a && !(e.ctrlKey && !e.code.startsWith('Control'))) { if (this.enabled && !(e.target.tagName === 'BUTTON' && e.code === 'Space' && !this.driving) && (this.driving || a === 'pause')) e.preventDefault(); if (!e.repeat && !this.keys.has(e.code)) this.emit('action', a, 'key'); } if (this.driving && /Space|Arrow/.test(e.code)) e.preventDefault(); this.keys.add(e.code); this.emit('key', e); });
    addEventListener('keyup', e => { this.keys.delete(e.code); }); addEventListener('blur', () => this.keys.clear()); document.addEventListener('visibilitychange', () => this.keys.clear());
  }
  action(c) { for (const [a] of ACTIONS) if ((this.s.keys[a] || []).includes(c)) return a; return null; }
  down(a) { return (this.s.keys[a] || []).some(c => c && this.keys.has(c)); }
  pad() { let gs; try { gs = navigator.getGamepads?.() || []; } catch { return null; } const l = [...gs].filter(Boolean); return l.find(g => g.index === this.s.pad.index) || l[0] || null; }
  poll(dt, car) {
    const s = this.s.control, k = a => this.down(a) ? 1 : 0; let st = k('left') - k('right'), th = k('throttle'), br = k('brake'), hand = k('hand'), cl = k('clutch'), analog = false; const g = this.pad(), W = this.s.pad;
    if (g) {
      const dz = v => { const d = s.deadzone; return Math.abs(v) < d ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - d) / (1 - d), s.curve); }, ax = i => g.axes[i] ?? 0, bt = i => g.buttons[i]?.value || 0; let gs, gt, gb;
      if (W.wheel) { gs = -ax(W.steerAxis) * (W.invSteer ? -1 : 1); gs = Math.abs(gs) < s.deadzone * 0.3 ? 0 : clamp(gs * s.wheelGain, -1, 1); const ped = (i, inv) => i < 0 ? 0 : clamp((inv ? -ax(i) : ax(i)) * 0.5 + 0.5, 0, 1); gt = ped(W.thrAxis, W.invPedals); gb = ped(W.brkAxis, W.invPedals); this.seen ||= gt < 0.45 || gb < 0.45; if (!this.seen || Math.abs(ax(W.thrAxis)) < 1e-6) gt = 0; if (!this.seen || Math.abs(ax(W.brkAxis)) < 1e-6) gb = 0; } else { gs = -dz(ax(0)); gt = bt(PAD.throttle); gb = bt(PAD.brake); }
      if (Math.abs(gs) > 0.02 || gt > 0.05 || gb > 0.05 || g.buttons.some(b => b.pressed)) this.mode = 'pad'; if (st || th || br) this.mode = 'key'; if (this.mode === 'pad') { st = gs; th = gt; br = gb; analog = true; hand = Math.max(hand, bt(PAD.hand)); cl = Math.max(cl, bt(PAD.clutch)); }
      for (const a in PAD) { const i = PAD[a]; if (i < 0 || ['throttle', 'brake', 'hand', 'clutch'].includes(a)) continue; const p = !!g.buttons[i]?.pressed; if (p && !this.padPrev[i]) this.emit('action', a, 'pad'); this.padPrev[i] = p; }
    }
    if (analog) { this.steer = W.wheel ? st : approach(this.steer, st, dt * 9); this.thr = th; this.brk = br; } else { // digital keys are ramped, and return to centre faster than they wind on
      const back = st === 0 || Math.sign(st) !== Math.sign(this.steer) && this.steer; this.steer = approach(this.steer, st, dt * (back ? 7.5 : 4.2) * s.keySpeed); this.thr = approach(this.thr, th, dt * (th ? 4.2 : 8)); this.brk = approach(this.brk, br, dt * (br ? 5.5 : 10)); }
    const I = car.phys.in; I.steer = clamp(this.steer * s.sens, -1, 1); I.throttle = this.thr; I.brake = this.brk; I.hand = hand; I.clutch = cl; if (g && s.vibration) this.rumble(g, car);
  }
  rumble(g, car) { // gamepads rumble; wheels receive the same signal if the browser exposes an actuator
    const t = performance.now(); if (t - (this.lastR || 0) < 90) return; this.lastR = t; const A = g.vibrationActuator; const P = car.phys; let sl = 0, ro = 0; for (const w of P.wheels) { sl = Math.max(sl, clamp((w.tire.slip - 1) / 4, 0, 1) * clamp(w.tire.slipV / 8, 0, 1)); ro = Math.max(ro, w.g.rough + (w.g.surf >= 3 && w.g.surf < 7 ? 0.4 : 0)); } const hit = this.kick || 0; this.kick = 0; const weak = clamp(sl * 0.5 + ro * clamp(P.speed / 20, 0, 1) * 0.4, 0, 1) * this.s.control.vibration, strong = clamp(hit + sl * 0.12, 0, 1) * this.s.control.vibration; if (weak + strong < 0.03) return;
    if (A?.playEffect) A.playEffect('dual-rumble', { duration: 110, weakMagnitude: weak, strongMagnitude: strong }).catch(() => { }); else g.hapticActuators?.[0]?.pulse?.(Math.max(weak, strong), 110);
  }
}
