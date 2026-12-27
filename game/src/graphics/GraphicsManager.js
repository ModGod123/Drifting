import * as THREE from 'three';
import { textureConfig, disposeSize } from './TextureGenerator.js';
import { refreshGroundTextures, G } from './Materials.js';
import { clamp, damp } from '../core/util.js';
// One place that turns graphics settings into renderer state. Editing any single option switches the preset to Custom.
export const GFX = {
  Effects: [['golden', 'Golden-hour lighting', 'b'], ['soft', 'Soft shadows', 'b'], ['ao', 'Ambient occlusion', 'b'], ['refl', 'Reflections', 'b'], ['sss', 'Subsurface scattering', 'b'], ['vol', 'Volumetric fog', 'b'], ['bloom', 'Bloom', 'b'], ['mb', 'Motion blur', 'b'], ['aces', 'ACES tone mapping', 'b'], ['dof', 'Depth of field', 'b'], ['aa', 'Anti-aliasing', 'b'], ['hiTex', 'High-resolution textures', 'b'], ['auto', 'Dynamic exposure', 'b']],
  Quality: [['shadow', 'Shadow resolution', [[0, 'Off'], [1024, '1024'], [2048, '2048'], [4096, '4096']]], ['reflQ', 'Reflection quality', [[0, 'Sky only'], [1, 'Medium'], [2, 'High'], [3, 'Ultra']]], ['texQ', 'Texture quality', [[128, 'Low'], [256, 'Medium'], [512, 'High']]], ['scale', 'Render resolution', [0.4, 1.5, 0.05]], ['adaptive', 'Adaptive resolution', 'b'], ['smoke', 'Tyre smoke quality', [0, 1.5, 0.1]], ['part', 'Particle quality', [0, 1.5, 0.1]], ['view', 'View distance', [200, 1000, 20]], ['lod', 'LOD distance', [0.4, 2, 0.1]], ['grass', 'Grass density', [0, 1.5, 0.1]], ['bright', 'Brightness', [0.5, 1.6, 0.05]]],
};
const on = { golden: true, soft: true, ao: true, refl: true, sss: true, vol: true, bloom: true, mb: true, aces: true, dof: false, aa: true, hiTex: false, auto: true, adaptive: true };
export const GFX_PRESETS = {
  potato: { golden: true, soft: false, ao: false, refl: false, sss: false, vol: false, bloom: false, mb: false, aces: true, dof: false, aa: false, hiTex: false, auto: false, shadow: 0, reflQ: 0, texQ: 128, scale: 0.6, adaptive: true, smoke: 0.3, part: 0.2, view: 240, lod: 0.5, grass: 0 },
  low: { ...on, ao: false, vol: false, mb: false, soft: false, refl: true, sss: false, aa: false, shadow: 1024, reflQ: 0, texQ: 128, scale: 0.8, smoke: 0.5, part: 0.5, view: 320, lod: 0.6, grass: 0.2 },
  medium: { ...on, vol: false, mb: false, shadow: 2048, reflQ: 1, texQ: 256, scale: 1, smoke: 0.8, part: 0.7, view: 420, lod: 0.8, grass: 0.5 },
  high: { ...on, shadow: 2048, reflQ: 2, texQ: 512, scale: 1, smoke: 1, part: 1, view: 540, lod: 1, grass: 0.8 },
  ultra: { ...on, hiTex: true, shadow: 4096, reflQ: 3, texQ: 512, scale: 1, smoke: 1.2, part: 1.2, view: 720, lod: 1.4, grass: 1.2 },
  cinematic: { ...on, dof: true, hiTex: true, shadow: 4096, reflQ: 3, texQ: 512, scale: 1.25, adaptive: false, smoke: 1.5, part: 1.5, view: 860, lod: 1.6, grass: 1.4 },
};
export class GraphicsManager {
  constructor(game) { this.g = game; this.auto = 1; this.avg = 16; this.t = 0; this.tex = 0; }
  get s() { return this.g.settings.gfx; }
  setPreset(p) { const s = this.s; if (p === 'custom') { Object.assign(s, s.custom || {}); s.preset = 'custom'; } else { const c = s.preset === 'custom' ? this.pick() : s.custom; Object.assign(s, GFX_PRESETS[p]); s.preset = p; s.custom = c; } this.apply(); }
  pick() { const o = {}; for (const [k] of [...GFX.Effects, ...GFX.Quality]) o[k] = this.s[k]; return o; }
  set(k, v) { this.s[k] = v; if (k !== 'bright') { this.s.preset = 'custom'; this.s.custom = this.pick(); } this.apply(k); }
  apply() {
    const s = this.s, g = this.g, r = g.renderer, L = g.light, P = g.post.o; this.auto = s.adaptive ? this.auto : 1;
    L.golden = s.golden; L.envKey = ''; const type = s.soft ? THREE.PCFShadowMap : THREE.BasicShadowMap, need = r.shadowMap.type !== type || r.shadowMap.enabled !== s.shadow > 0; r.shadowMap.enabled = s.shadow > 0; r.shadowMap.type = type; L.setShadow(s.shadow, s.shadow > 2048 ? 90 : s.shadow > 1024 ? 70 : 45); L.sun.shadow.radius = 2.2;
    if (need) { L.sun.shadow.map?.dispose(); L.sun.shadow.map = null; for (const sc of [g.scene, g.garage?.scene]) sc?.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); }); if (g.garage) { g.garage.key.shadow.map?.dispose(); g.garage.key.shadow.map = null; } }
    G.uSSS.value = s.sss ? 1 : 0; P.ao = s.ao; P.aoN = s.preset === 'low' ? 8 : s.reflQ > 2 ? 18 : 12; P.vol = s.vol; P.volN = s.reflQ > 2 ? 24 : 14; P.bloom = s.bloom; P.mb = s.mb; P.aces = s.aces; P.dof = s.dof; P.aa = s.aa; P.auto = s.auto; P.exposure = s.bright; P.ssr = s.refl ? [0, 14, 24, 40][s.reflQ] : 0;
    L.setLampCount(s.preset === 'potato' ? 1 : s.reflQ > 1 ? 5 : 3); g.fx.quality(s.smoke, s.part);
    const size = s.texQ * (s.hiTex ? 2 : 1), old = this.tex; textureConfig({ size, aniso: s.texQ >= 512 ? 12 : s.texQ >= 256 ? 6 : 2 }); if (old && old !== size) { refreshGroundTextures(); disposeSize(old); } this.tex = size;
    const o = g.streamer.opt, ch = o.view !== s.view || o.lod !== s.lod || o.grass !== s.grass; o.view = s.view; o.lod = s.lod; if (ch) { const gr = o.grass !== s.grass; o.grass = s.grass; if (gr) g.streamer.rebuildTiles(); } this.resize();
  }
  // frame: part of the window the picture fills, out: exact pixel size while making a video. Both are only set by the replay editor
  resize() { const g = this.g, F = this.frame, O = this.out, w = O?.w || F?.w || innerWidth, h = O?.h || F?.h || innerHeight, d = O ? 1 : Math.min(devicePixelRatio || 1, 1.5) * this.s.scale * this.auto, cs = g.renderer.domElement.style; cs.inset = F ? 'auto' : ''; cs.left = F ? F.x + 'px' : ''; cs.top = F ? F.y + 'px' : ''; cs.width = F ? F.w + 'px' : ''; cs.height = F ? F.h + 'px' : ''; g.renderer.setPixelRatio(1); g.renderer.setSize(Math.max(2, Math.round(w * Math.min(1.5, Math.max(d, 0.5)))), Math.max(2, Math.round(h * Math.min(1.5, Math.max(d, 0.5)))), false); g.post.resize(w * d, h * d, this.s.aa && this.s.scale <= 1.01 ? 4 : 0); g.camera.aspect = w / h; g.camera.updateProjectionMatrix(); if (g.garage) { g.garage.cam.aspect = w / h; g.garage.cam.updateProjectionMatrix(); } }
  tick(ms) { // adaptive resolution
    this.avg += (Math.min(ms, 100) - this.avg) * 0.04; if (!this.s.adaptive) return; this.t += ms; if (this.t < 1500) return; this.t = 0; let a = this.auto; if (this.avg > 21) a *= 0.88; else if (this.avg < 14.5 && a < 1) a *= 1.07; a = clamp(a, 0.5, 1); if (Math.abs(a - this.auto) > 0.02) { this.auto = a; this.resize(); }
  }
}
// live cube-map reflections for the player's car, one face per frame
export class CarProbe {
  constructor(renderer, scene) { this.r = renderer; this.scene = scene; this.rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false }); this.cams = new THREE.CubeCamera(0.3, 400, this.rt); this.pm = new THREE.PMREMGenerator(renderer); this.f = 0; this.out = null; }
  update(car, q) { if (!q) { if (this.out) this.apply(car, null); return; } const every = [0, 3, 1, 1][q]; if (++this.tick % every) return; const c = this.cams; if (this.f === 0) c.position.copy(car.root.position).y += 0.6; c.coordinateSystem ??= this.r.coordinateSystem; if (c.coordinateSystem !== this.r.coordinateSystem || !this.init) { c.coordinateSystem = this.r.coordinateSystem; c.updateCoordinateSystem(); this.init = 1; } c.updateMatrixWorld(); const vis = car.root.visible; car.root.visible = false; const sh = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; const old = this.r.getRenderTarget(), ssr = G.uSSR.value; G.uSSR.value = 0; this.r.setRenderTarget(this.rt, this.f); this.r.clear(); this.r.render(this.scene, c.children[this.f]); this.r.setRenderTarget(old); G.uSSR.value = ssr; this.r.shadowMap.autoUpdate = sh; car.root.visible = vis; if (++this.f > 5) { this.f = 0; this.out = this.pm.fromCubemap(this.rt.texture, this.out); this.apply(car, this.out.texture); } }
  tick = 0;
  apply(car, tex) { for (const k of ['paint', 'paint2', 'glass', 'trimPaint', 'carbon', 'lampBase', 'chrome']) { const m = car.mats[k]; if (m) { if (!!m.envMap !== !!tex) m.needsUpdate = true; m.envMap = tex; m.envMapIntensity = 1; } } if (!tex) this.out = null; }
}
