import { clamp, damp, approach, lerp } from './util.js';
import { G } from '../graphics/Materials.js';
// Clock and weather state. Physics, lighting, particles and audio all read the same live values.
export const WEATHER = {
  clear: { name: 'Clear', cover: 0.05, rain: 0, fog: 0, wind: 0.15, wet: 0, snow: 0 }, partly: { name: 'Partly cloudy', cover: 0.42, rain: 0, fog: 0, wind: 0.3, wet: 0, snow: 0 }, overcast: { name: 'Overcast', cover: 0.92, rain: 0, fog: 0.08, wind: 0.35, wet: 0.05, snow: 0 }, light: { name: 'Light rain', cover: 0.8, rain: 0.3, fog: 0.12, wind: 0.3, wet: 0.55, snow: 0 }, heavy: { name: 'Heavy rain', cover: 1, rain: 0.85, fog: 0.25, wind: 0.55, wet: 1, snow: 0 }, storm: { name: 'Thunderstorm', cover: 1, rain: 1, fog: 0.28, wind: 0.95, wet: 1, snow: 0, storm: 1 }, fog: { name: 'Fog', cover: 0.55, rain: 0, fog: 0.5, wind: 0.08, wet: 0.15, snow: 0 }, thick: { name: 'Heavy fog', cover: 0.8, rain: 0, fog: 0.92, wind: 0.04, wet: 0.25, snow: 0 }, snow: { name: 'Snow', cover: 0.9, rain: 0, fog: 0.18, wind: 0.25, wet: 0.1, snow: 0.8 },
};
export const WX_SLIDERS = [['rain', 'Rain intensity'], ['fog', 'Fog density'], ['cover', 'Cloud coverage'], ['wind', 'Wind intensity'], ['wet', 'Ground wetness'], ['snow', 'Snowfall']];
export class EnvironmentManager {
  constructor(s) { this.s = s; this.wx = { cover: 0, rain: 0, fog: 0, wind: 0.2, wet: 0, snow: 0, snowing: 0, flash: 0, windDir: 0.8, inside: false, dark: 0 }; this.snapNow(); this.bolt = 6; this.left = this.s.weather.duration * 60; }
  get t() { return this.s.weather; }
  snapNow() { const t = this.t, w = this.wx; for (const k of ['cover', 'rain', 'fog', 'wind', 'wet']) w[k] = t[k]; w.snowing = t.snow; w.snow = t.snow > 0.05 ? Math.min(1, t.snow * 1.2) : 0; }
  preset(id) { const p = WEATHER[id]; Object.assign(this.t, { id, storm: 0 }, p); delete this.t.name; this.left = this.t.duration * 60; }
  update(dt, light, audio, world) {
    const T = this.s.time, t = this.t, w = this.wx; if (T.auto && !T.locked) { T.hour = (T.hour + dt * T.speed / 60 + 24) % 24; } light.hour = T.hour;
    const k = 0.035 * t.speed; for (const n of ['cover', 'rain', 'fog', 'wind']) w[n] = approach(w[n], t[n], dt * k * 1.6); w.snowing = approach(w.snowing, t.snow, dt * k * 1.6); w.snow = approach(w.snow, t.snow > 0.05 ? Math.min(1, t.snow * 1.2) : 0, dt * k * 0.6); // ground follows the sky with a delay: it soaks quickly and dries slowly
    const wetT = Math.max(t.wet, w.rain * 0.9); w.wet = approach(w.wet, wetT, dt * k * (wetT > w.wet ? 1.2 : 0.6)); w.windDir += Math.sin(performance.now() * 0.0001) * dt * 0.02;
    if (t.cycle) { this.left -= dt; if (this.left <= 0) { const ids = Object.keys(WEATHER).filter(i => i !== t.id && (i !== 'snow' || w.snow > 0.2)); this.preset(ids[Math.random() * ids.length | 0]); this.onCycle?.(t.id); } }
    w.flash = damp(w.flash, 0, 9, dt); if (t.storm && w.rain > 0.6 && (this.bolt -= dt) < 0) { this.bolt = 5 + Math.random() * 14; w.flash = 1; const d = 0.4 + Math.random() * 2.6; setTimeout(() => { w.flash = Math.max(w.flash, 0.6); }, 110); setTimeout(() => audio.play('thunder', clamp(1.4 - d * 0.35, 0.3, 1)), d * 1000); }
    world.wet = w.inside ? w.wet * 0.15 : w.wet; world.puddles = clamp((w.wet - 0.45) * 1.8, 0, 1); world.snow = w.inside ? 0 : w.snow; G.uWet.value = w.inside ? 0 : w.wet; G.uPuddle.value = world.puddles; G.uSnow.value = w.snow; G.uRain.value = w.inside ? 0 : w.rain; G.uWind.value = 0.25 + w.wind; G.uTime.value = (G.uTime.value + dt) % 3600; Object.assign(light.wx, { cover: w.cover, fog: w.fog, wet: w.wet, snow: w.snow, flash: w.flash, rain: w.rain, wind: w.wind, snowing: w.snowing, dark: w.dark });
  }
  get ambient() { return clamp(19 - this.wx.snow * 24 - this.wx.rain * 6 + 8 * Math.sin((this.s.time.hour - 8) / 24 * 6.283), -8, 34); }
}
