// Turns a finished drift into plain-language feedback.
export function grade(a) { const s = a.score; return s > 40000 ? 'S' : s > 18000 ? 'A' : s > 8000 ? 'B' : s > 3000 ? 'C' : 'D'; }
export function advice(a) {
  const t = []; if (a.max > 65) t.push('The angle went past 65°. Ease off the throttle or add countersteer earlier to hold it below a spin.'); else if (a.avg < 22) t.push('Average angle was shallow. A stronger flick or a short handbrake pull will set a bigger angle on entry.');
  if (a.keep < 0.55) t.push('You lost a lot of speed. Enter faster, or use less steering lock mid-corner.'); if (a.smooth < 0.45) t.push('The angle moved around a lot. Try smaller, slower throttle changes.'); if (a.transitionQ != null && a.transitionQ < 0.55) t.push('Transitions were slow. Lift the throttle as the car swings, then pick it up as it catches.'); if (a.line != null && a.line < 0.5) t.push('The clipping points were missed by a car width or more. Aim the front corner at the inside marker.'); if (!t.length) t.push('Clean, steady and quick. Try the same corner a gear higher.'); return t;
}
