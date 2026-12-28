import * as THREE from 'three';
import { clamp, lerp, smooth, damp } from '../core/util.js';
import { G } from './Materials.js';
// Sun, moon, sky, ambient, fog colour and lamp pool, all driven by a 24 hour clock and the weather.
const K = [ // elevation, zenith, horizon, sun colour, sun power, ambient, exposure
  [-18, 0x02040b, 0x070b16, 0x9db4e8, 0.36, 0.27, 1.8], [-9, 0x060b1f, 0x16213f, 0x9db4e8, 0.26, 0.28, 1.65], [-4, 0x15234f, 0x53537c, 0xff9a6a, 0.05, 0.42, 1.5], [0, 0x2c4479, 0xd98b62, 0xff6a2e, 0.8, 0.55, 1.2],
  [5, 0x3d62a0, 0xe9b58e, 0xff9a58, 3.0, 0.72, 1.05], [12, 0x3f74bb, 0xe2c8ab, 0xffb878, 4.4, 0.85, 1.0], [25, 0x3a7bc8, 0xc4d5e2, 0xffdcb0, 5.0, 1.0, 0.95], [62, 0x2a6cc0, 0xb4d0e6, 0xfff4e4, 5.6, 1.05, 0.9]].map(k => [k[0], new THREE.Color(k[1]), new THREE.Color(k[2]), new THREE.Color(k[3]), k[4], k[5], k[6]]);
export const TIMES = [['Sunrise', 6.6], ['Morning', 9], ['Midday', 12.8], ['Afternoon', 15.5], ['Golden hour', 18.3], ['Sunset', 19.1], ['Blue hour', 19.85], ['Night', 23]];
const skyFrag = `varying vec3 vD;uniform vec3 uZen,uHor,uSunC,uSunD,uMoonD,uFogC,uGround;uniform float uCover,uTime,uNight,uFogA,uEnv,uFlash,uBack,uSunVis;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.07+11.3;a*=.5;}return s;}
void main(){vec3 d=normalize(vD);float y=max(d.y,0.),mu=dot(d,uSunD);
 vec3 c=mix(uHor,uZen,pow(smoothstep(0.,.75,y),.55));float low=1.-smoothstep(0.,.35,y);
 c+=uSunC*uSunVis*(pow(max(mu,0.),6.)*.10*low+pow(max(mu,0.),48.)*.22+pow(max(mu,0.),420.)*.8);c*=1.-.35*low*smoothstep(.1,-.9,mu)*(1.-uNight);
 float dim=1.-uCover;if(uEnv<.5){c+=uSunC*smoothstep(.99985,.99995,mu)*60.*dim*uSunVis;float m=dot(d,uMoonD);c+=vec3(.9,.95,1.)*uNight*(smoothstep(.99988,.99993,m)*(1.6+n(d.xy*400.))+pow(max(m,0.),900.)*.1)*dim;
  if(uNight>.05&&d.y>0.){vec2 q=d.xz/(1.+d.y)*160.;vec2 id=floor(q);float r=h(id);vec2 o=fract(q)-.5-vec2(h(id+3.)-.5,h(id+7.)-.5)*.7;c+=vec3(.8,.9,1.)*smoothstep(.09,.0,length(o))*step(.965,r)*uNight*dim*smoothstep(0.,.2,d.y)*(.7+.5*sin(uTime*2.+r*90.));}}
 if(d.y>.01){vec2 p=d.xz/(d.y+.09)*1.15+uTime*.0045;float f=fb(p),e=1.-uCover*.92-.08;float cl=smoothstep(e*.78,e*.78+.26,f+.06);float lit=clamp(1.15-(fb(p+uSunD.xz*.22)-f)*2.6-cl*.4,.25,1.3);vec3 cc=mix(uHor*1.05,uSunC*.17*uSunVis+uHor*.75,lit*(1.-uCover*.6));cc=mix(cc,uHor*mix(.8,.5,uCover),cl*uCover*.55);cc*=1.+uFlash*3.;c=mix(c,cc,cl*smoothstep(.01,.14,d.y)*.93*step(.01,uCover));}
 float a=atan(d.x,d.z);if(uBack>.5&&uEnv<.5){float r=0.;vec3 bc;
  if(uBack>2.5){float q=abs(atan(sin(a+1.5708),cos(a+1.5708)));r=min(.23*pow(max(0.,1.-q/.62),1.75),.178+.006*fb(vec2(a*60.,2.)));if(d.y<r){float sn=smoothstep(-.012,.012,d.y-.085-.09*fb(vec2(a*21.,3.)));vec3 rock=mix(uHor*.5,vec3(.09,.13,.22)*(1.-uNight*.9),.35),cap=uHor*.75+vec3(.28,.3,.34)*(1.-uNight*.93);c=mix(c,mix(rock,cap,sn),smoothstep(0.,.004,r-d.y)*.88*smoothstep(-.02,.09,d.y));}} // Mount Fuji, to the west
  if(uBack<1.5||uBack>2.5){r=.035+.05*fb(vec2(a*3.,1.))+.035*fb(vec2(a*9.,4.));bc=mix(uHor*.42,uHor*.8,.5);if(d.y<r)c=mix(bc,c,smoothstep(-.02,r,d.y)*.35);r=.012+.05*fb(vec2(a*5.+4.,7.));if(d.y<r)c=mix(uHor*.28,uHor*.5,.4);}
  else if(uBack<2.5){for(int k=0;k<2;k++){float sc=k==0?26.:15.;float id=floor(a*sc);r=(k==0?.03:.02)+.10*pow(h(vec2(id,float(k))),2.);if(d.y<r){c=mix(uHor,vec3(0.),k==0?.35:.6);vec2 w=vec2(fract(a*sc)*7.,d.y*150.);if(h(floor(w)+id)>.55&&fract(w.x)>.3&&fract(w.y)>.35)c+=vec3(1.,.75,.45)*uNight*.5;}}}}
 if(d.y<0.)c=mix(c,uEnv>.5?uGround:uFogC,smoothstep(0.,-.06,d.y));c=mix(c,uFogC,uFogA*(1.-smoothstep(0.,.45,d.y)*(1.-uFogA*.8)));c+=uFlash*vec3(.5,.6,.9);
 gl_FragColor=vec4(c,1.);}`;
export class LightingManager {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene; this.hour = 18.3; this.golden = true;
    this.sun = new THREE.DirectionalLight(0xffffff, 4); this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.035; scene.add(this.sun, this.sun.target); this.range = 70; this.setShadow(2048, 70);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.2); scene.add(this.hemi);
    this.u = {}; for (const k of ['uZen', 'uHor', 'uSunC', 'uFogC', 'uGround']) this.u[k] = { value: new THREE.Color() }; for (const k of ['uSunD', 'uMoonD']) this.u[k] = { value: new THREE.Vector3(0, 1, 0) }; for (const k of ['uCover', 'uTime', 'uNight', 'uFogA', 'uEnv', 'uFlash', 'uBack', 'uSunVis']) this.u[k] = { value: 0 };
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 vD;void main(){vD=(modelMatrix*vec4(position,0.)).xyz;gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position.z=gl_Position.w*.99999;}', fragmentShader: skyFrag });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat); this.sky.frustumCulled = false; this.sky.renderOrder = -10; scene.add(this.sky);
    this.envScene = new THREE.Scene(); const es = this.sky.clone(); es.material = mat.clone(); es.material.uniforms = { ...this.u, uEnv: { value: 1 } }; this.envScene.add(es); this.pm = new THREE.PMREMGenerator(renderer); this.envKey = ''; this.envT = 0;
    scene.fog = new THREE.FogExp2(0xffffff, 0.001);
    this.heads = [0, 1].map(() => { const s = new THREE.SpotLight(0xfff1d6, 0, 95, 0.62, 0.7, 1.25); scene.add(s, s.target); return s; }); this.pool = []; this.setLampCount(4); this.lampT = 0; this.exposure = 1; this.wx = { cover: 0, fog: 0, wet: 0, snow: 0, flash: 0 };
  }
  setLampCount(n) { while (this.pool.length < n) { const l = new THREE.PointLight(0xffc98a, 0, 34, 1.7); this.scene.add(l); this.pool.push(l); } while (this.pool.length > n) { const l = this.pool.pop(); l.removeFromParent(); l.dispose(); } }
  setShadow(size, range) { const s = this.sun.shadow; this.sun.castShadow = size > 0; this.range = range; if (size > 0 && s.mapSize.x !== size) { s.mapSize.set(size, size); s.map?.dispose(); s.map = null; } const c = s.camera; c.left = c.bottom = -range; c.right = c.top = range; c.near = 1; c.far = 420; c.updateProjectionMatrix(); }
  sunVector(h, out) { const day = [6.2, 19.4]; let a = h >= day[0] && h <= day[1] ? (h - day[0]) / (day[1] - day[0]) * Math.PI : Math.PI + ((h > day[1] ? h - day[1] : h + 24 - day[1]) / (24 - day[1] + day[0])) * Math.PI; const el = Math.sin(a) * 1.02 * (a > Math.PI ? 0.75 : 1), az = -Math.cos(a) * 1.45 + 0.5; this.el = el * 57.3; return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); }
  update(dt, cam, focus, lamps, opts) {
    const U = this.u, wx = this.wx, S = U.uSunD.value; this.sunVector(this.hour, S); const e = clamp(this.el, -18, 62); let i = 0; while (i < K.length - 2 && K[i + 1][0] < e) i++; const a = K[i], b = K[i + 1], t = clamp((e - a[0]) / (b[0] - a[0]), 0, 1);
    U.uZen.value.lerpColors(a[1], b[1], t); U.uHor.value.lerpColors(a[2], b[2], t); const sc = U.uSunC.value.lerpColors(a[3], b[3], t); let pw = lerp(a[4], b[4], t), amb = lerp(a[5], b[5], t), ex = lerp(a[6], b[6], t);
    if (!this.golden && e > 0) { const f = smooth(30, 8, e); sc.lerp(new THREE.Color(0xfff1df), f * 0.85); U.uHor.value.lerp(new THREE.Color(0xb9cfe0), f * 0.8); U.uZen.value.lerp(new THREE.Color(0x3578c4), f * 0.6); }
    const night = smooth(-1, -8, this.el), cov = wx.cover, grey = smooth(0.35, 1, cov) * (1 - wx.flash * 0.3); U.uNight.value = night; U.uCover.value = cov; U.uFlash.value = wx.flash; U.uTime.value += dt * (0.4 + wx.wind * 3); U.uSunVis.value = (e > -5 ? smooth(-5, 1, this.el) : 0) * (1 - grey * 0.93);
    const lum = c => c.r * 0.3 + c.g * 0.5 + c.b * 0.2; for (const c of [U.uZen.value, U.uHor.value]) { const l = lum(c), g = l * lerp(1, 0.75, grey); c.lerp(new THREE.Color(g * 0.93, g * 0.98, g * 1.06), grey * 0.88); } U.uZen.value.lerp(U.uHor.value, grey * 0.6);
    this.moonDir ||= new THREE.Vector3(); this.moonDir.set(-S.x * 0.6 + 0.35, Math.max(0.45, -S.y), -S.z * 0.6 + 0.2).normalize(); U.uMoonD.value.copy(this.moonDir);
    const moon = this.el < -3, dir = moon ? this.moonDir : S, up = Math.max(dir.y, 0.045); this.dir ||= new THREE.Vector3(); this.dir.set(dir.x, up, dir.z).normalize();
    pw *= (1 - grey * 0.94) * (1 - wx.fog * 0.75) * (moon ? smooth(-3, -8, this.el) : smooth(-3.5, 1.5, this.el)); { const l = lum(sc); sc.lerp(new THREE.Color(l, l, l * 1.02), wx.fog * 0.7); } this.sun.color.copy(sc); this.sun.intensity = pw * (1 + 0) + wx.flash * 6; this.sunPower = pw;
    const fc = U.uFogC.value.copy(U.uHor.value).multiplyScalar(lerp(0.86, 1.0, grey)); { const l = lum(fc); fc.lerp(new THREE.Color(l * 0.96, l, l * 1.05), wx.fog * 0.75); } if (night > 0.3) fc.multiplyScalar(1.1); this.scene.fog.color.copy(fc); const vis = opts.view || 520; this.scene.fog.density = 0.9 / vis * (opts.far ? 0.5 : 1) * 0.75 + wx.fog * wx.fog * 0.075 + wx.fog * 0.006 + wx.rain * 0.0018 + wx.snow * 0.003; U.uFogA.value = clamp(wx.fog * 1.3 + wx.rain * 0.25 + wx.snowing * 0.4, 0, 0.98);
    U.uGround.value.copy(fc).multiplyScalar(0.32); this.hemi.color.copy(U.uHor.value).lerp(U.uZen.value, 0.72); this.hemi.groundColor.copy(U.uHor.value).multiplyScalar(0.35); this.hemi.intensity = amb * lerp(0.55, 0.95, grey) + wx.flash * 2; this.scene.environmentIntensity = (opts.reflections ? 1 : 0.35) * lerp(0.75, 0.9, grey); this.exposure = ex * lerp(1, 1.12, grey); this.night = Math.max(night, smooth(0.6, 1, cov) * smooth(12, 0, this.el) * 0.8);
    // glow for windows and lamps begins at dusk
    G.uNight.value = Math.max(smooth(3, -4, this.el), wx.dark || 0); G.uSunDir.value.copy(this.dir); G.uSunCol.value.copy(sc).multiplyScalar(pw * 0.32);
    // shadow frustum follows the car, snapped to texels
    const tx = this.range * 2 / this.sun.shadow.mapSize.x, L = this.dir; V0.copy(focus); R0.crossVectors(UPV, L).normalize(); U0.crossVectors(L, R0); const px = Math.round(V0.dot(R0) / tx) * tx, py = Math.round(V0.dot(U0) / tx) * tx, pz = V0.dot(L); this.sun.target.position.copy(R0).multiplyScalar(px).addScaledVector(U0, py).addScaledVector(L, pz); this.sun.position.copy(this.sun.target.position).addScaledVector(L, 200);
    this.sky.position.copy(cam.position);
    // nearest lamps get the real lights
    if ((this.lampT -= dt) <= 0 && this.pool.length) { this.lampT = 0.12; const near = (lamps || []).map(l => [(l.x - focus.x) ** 2 + (l.z - focus.z) ** 2 + (l.y - focus.y) ** 2 * 6, l]).sort((p, q) => p[0] - q[0]); this.pool.forEach((p, k) => { const n = near[k]; p.userData.want = n && n[0] < 90 * 90 ? n[1] : null; }); }
    for (const p of this.pool) { const w = p.userData.want; if (w && p.userData.cur !== w) { p.userData.f = (p.userData.f || 0) - dt * 6; if (p.userData.f <= 0) { p.userData.cur = w; p.position.set(w.x, w.y, w.z); p.color.set(w.c); p.userData.f = 0; } } else p.userData.f = Math.min(1, (p.userData.f || 0) + dt * 4); const c = p.userData.cur; p.intensity = c ? (c.always ? 60 : 240 * G.uNight.value) * clamp(p.userData.f, 0, 1) : 0; }
    // environment probe
    const key = [Math.round(this.el * 2.5), Math.round(cov * 14), Math.round(wx.fog * 14), this.golden].join(); this.envT -= dt; if (key !== this.envKey && this.envT <= 0) { this.envKey = key; this.envT = 0.7; const o = this.env; this.env = this.pm.fromScene(this.envScene, 0, 0.1, 10); this.scene.environment = this.env.texture; o?.dispose(); }
  }
  headlights(v, on) { const [l, r] = this.heads; for (const [i, s] of [l, r].entries()) { s.intensity = on && !v.dmg?.gone.has(i ? 'lampR' : 'lampL') ? 260 : 0; if (!on) continue; const p = v.lightPos, d = i ? -1 : 1; s.position.set(p.headX * d, p.headY - v.phys.cgh, p.headZ + 0.1).applyMatrix4(v.root.matrixWorld); s.target.position.set(p.headX * d * 1.6, -2.6 - v.phys.cgh * 0, p.headZ + 26).applyMatrix4(v.root.matrixWorld); s.color.set(v.cfg.look.beam); } }
}
const V0 = new THREE.Vector3(), R0 = new THREE.Vector3(), U0 = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
