import * as THREE from 'three';
import { maps, leafTexture } from './TextureGenerator.js';
// Shared uniforms: one write per frame updates every patched material.
export const G = {
  uTime: { value: 0 }, uWet: { value: 0 }, uPuddle: { value: 0 }, uSnow: { value: 0 }, uNight: { value: 0 }, uSSS: { value: 1 }, uRain: { value: 0 }, uWind: { value: 0.3 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uPrevCol: { value: null }, uPrevDepth: { value: null }, uPrevVP: { value: new THREE.Matrix4() }, uPrevNF: { value: new THREE.Vector2(0.1, 1000) }, uSSR: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
};
export const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float puddleN(vec2 p){return smoothstep(.45,1.25,sin(p.x*.31+sin(p.y*.17)*2.)*sin(p.y*.27+sin(p.x*.13)*2.)+.3*sin(p.x*.9)*sin(p.y*.8));}`;
const SSR = `
uniform sampler2D uPrevCol;uniform sampler2D uPrevDepth;uniform mat4 uPrevVP;uniform vec2 uPrevNF;uniform float uSSR;
float linZ(float d){return uPrevNF.x*uPrevNF.y/(uPrevNF.y-d*(uPrevNF.y-uPrevNF.x));}
vec4 ssr(vec3 P,vec3 R,float rough){
  if(uSSR<1.)return vec4(0.);
  float t=.25,jit=h21(gl_FragCoord.xy+fract(uTime)*61.);float grow=uSSR>20.?1.18:1.36;t*=.6+jit*.8;
  for(float i=0.;i<40.;i++){ if(i>=uSSR)break;
    vec4 c=uPrevVP*vec4(P+R*t,1.);if(c.w<=0.)break;vec2 uv=c.xy/c.w*.5+.5;
    if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)break;
    float sz=linZ(texture2D(uPrevDepth,uv).x),d=c.w-sz;
    if(d>0.&&d<.35+t*.22&&sz<uPrevNF.y*.9){vec2 e=smoothstep(vec2(0.),vec2(.12),uv)*smoothstep(vec2(0.),vec2(.12),1.-uv);vec2 px=vec2(rough*.02,rough*.05);
      vec3 col=min(texture2D(uPrevCol,uv).rgb,vec3(14.))*.4+min(texture2D(uPrevCol,uv+px).rgb,vec3(14.))*.3+min(texture2D(uPrevCol,uv-px).rgb,vec3(14.))*.3;return vec4(col,e.x*e.y);}
    t=t*grow+.05;}
  return vec4(0.);}`;
export function patch(mat, key, f) { mat.onBeforeCompile = s => { for (const k in G) s.uniforms[k] = G[k]; f(s); }; mat.customProgramCacheKey = () => key; return mat; }
const cache = {};
export const surfaceNames = ['asphalt', 'oldasphalt', 'concrete', 'gravel', 'dirt', 'grass', 'snow', 'polished'];
const TILE = { asphalt: 3, oldasphalt: 4, concrete: 5, gravel: 2.5, dirt: 4, grass: 3, snow: 5, polished: 6 };
// Ground material: used by roads (ROAD), shoulders and terrain (TERRAIN)
export function groundMaterial(name, kind = 'road') {
  const id = name + kind; if (cache[id]) return cache[id];
  const m = maps(name), mat = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.orm, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.8, 0.8) });
  mat.userData = { tex: name, kind }; const loose = /gravel|dirt|grass|snow/.test(name), T = TILE[name].toFixed(1);
  if (kind !== 'terrain') { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -1; }
  const extra = kind === 'terrain' ? maps(name === 'grass' ? 'dirt' : 'asphalt') : null;
  return cache[id] = patch(mat, id, s => {
    if (extra) { s.uniforms.uTex2 = { value: extra.map }; s.uniforms.uNrm2 = { value: extra.normalMap }; mat.userData.extra = s.uniforms; }
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aRoad;varying vec4 vRoad;varying vec3 vWP;varying vec2 vLS;varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRoad=aRoad;vWP=(modelMatrix*vec4(position,1.)).xyz;vLS=uv;vWN=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vRoad;varying vec3 vWP;varying vec2 vLS;varying vec3 vWN;uniform float uTime,uWet,uPuddle,uSnow,uRain;${extra ? 'uniform sampler2D uTex2,uNrm2;' : ''}${NOISE}${SSR}
float gWet,gPud,gSnow,gPaint;vec2 gUv;vec4 gOrm;float gMix;`)
      .replace('#include <map_fragment>', `
gUv=${kind === 'terrain' ? 'vWP.xz' : 'vLS'}/${T};float dist=length(vViewPosition);float far=smoothstep(18.,90.,dist);
vec4 tx=mix(texture2D(map,gUv),texture2D(map,gUv.yx*.23+.37),.25+.45*far);gOrm=mix(texture2D(roughnessMap,gUv),texture2D(roughnessMap,gUv.yx*.23+.37),.25+.45*far);
float big=vn(vWP.xz*.045)*.6+vn(vWP.xz*.21)*.4;diffuseColor*=tx;diffuseColor.rgb*=.78+.44*big;gPaint=0.;gMix=0.;
${kind === 'terrain' ? (name === 'grass' ? `float slope=1.-vWN.y;gMix=smoothstep(.16,.34,slope+(big-.5)*.12);gMix=max(gMix,smoothstep(.5,-1.8,vWP.y+5.4+big)*step(vRoad.x,-.5));vec3 t2=texture2D(uTex2,gUv*.8).rgb*mix(vec3(1.),vec3(1.7,1.6,1.4),step(vRoad.x,-.5));diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(1.),vec3(1.22,1.05,.7),smoothstep(.45,.8,vn(vWP.xz*.02+7.))),t2,gMix);` : '') : `
float lat=vRoad.w,hw=vRoad.x,al=abs(lat),s0=vLS.y;`}
${kind === 'road' ? `
{ // wear: polished racing line, patches, stains
 float track=exp(-pow((al-hw*.42)/(hw*.2),2.));diffuseColor.rgb*=1.-.22*track*(.4+big);
 float pt=smoothstep(.62,.66,vn(floor(vec2(lat/3.1,s0/7.3))+3.3))*${loose ? '0.' : '1.'};diffuseColor.rgb*=1.-.2*pt;
 float oil=smoothstep(.72,.95,vn(vec2(lat*.7,s0*.18)+vWP.xz*.01));diffuseColor.rgb*=1.-.25*oil;
 float mk=vRoad.y;float worn=smoothstep(.12,.55,vn(vWP.xz*2.3)*.6+vn(vWP.xz*.4)*.4+${name === 'oldasphalt' ? '-.08' : '.12'});float fw=fwidth(lat)*1.2;
 float e1=1.-smoothstep(.06,.06+fw,abs(al-(hw-.35)));float cd=(1.-smoothstep(.06,.06+fw,al))*step(fract(s0/8.),.5);
 vec3 pc=vec3(.72);float pa=0.;
 if(mk>.5&&mk<1.5)pa=e1;if(mk>1.5&&mk<2.5){pa=max(e1,cd);if(cd>e1)pc=vec3(.72,.56,.2);}
 if(mk>2.5&&mk<3.5){pa=e1;float kb=smoothstep(.007,.011,abs(vRoad.z))*step(hw-.9,al);if(kb>.01){pa=kb;pc=mix(vec3(.6,.04,.03),vec3(.74),step(.5,fract(s0/2.)));worn=max(worn,.8);}}
 if(mk>3.5){float ds=step(fract(s0/9.),.36),q=1.-smoothstep(.055,.055+fw,abs(al-.16)); // city streets
  if(mk<4.5){float d1=(1.-smoothstep(.06,.06+fw,abs(al-hw*.5)))*ds;pa=max(q,d1);if(q>d1)pc=vec3(.72,.56,.2);} // avenue: double centre line, lane dashes
  else if(mk<5.5){float a1=1.-smoothstep(.07,.07+fw,abs(al-6.4)),d1=(1.-smoothstep(.06,.06+fw,abs(al-11.3)))*ds;pa=max(a1,d1);if(al<6.4&&fract((s0+lat)*.16)<.1){pa=max(pa,.8);}} // under the flyover
  else if(mk<6.5){float c1=(1.-smoothstep(.06,.06+fw,al))*step(fract(s0/7.),.5),p1=1.-smoothstep(.05,.05+fw,abs(al-(hw-2.25)));pa=max(c1,p1*.8);if(c1>p1)pc=vec3(.72,.56,.2);} // side street with parking
  else if(mk>9.5&&mk<10.5){float d1=(1.-smoothstep(.06,.06+fw,abs(al-hw*.5)))*ds,c1=1.-smoothstep(.08,.08+fw,al);pa=max(max(c1,d1),e1*.8);if(c1>max(d1,e1))pc=vec3(.76,.5,.08);} // Tokyo avenue: one solid yellow centre line
  else if(mk>10.5){float c1=(1.-smoothstep(.06,.06+fw,al))*step(fract(s0/10.),.5),p1=1.-smoothstep(.07,.07+fw,abs(al-(hw-2.25)));pa=max(c1,p1);} // Tokyo side street: all white
  else if(mk<7.5)pa=smoothstep(.0,.02+fw,abs(fract(lat/1.1)-.5)-.24)*step(al,hw-.5); // crossing
  else pa=step(0.,lat*(mk<8.5?1.:-1.))*step(al,hw-.4);} // stop line
 pa*=worn*${loose ? '0.' : '1.'};gPaint=pa;diffuseColor.rgb=mix(diffuseColor.rgb,pc*(.7+.3*gOrm.a),pa*.9);
}` : ''}
gSnow=smoothstep(1.-uSnow*1.15,1.25-uSnow*.95,vn(vWP.xz*.5)*.5+vn(vWP.xz*2.)*.25+.25${kind === 'road' ? '-.25*exp(-pow((al-1.)/.7,2.))' : '+.12'});diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),gSnow*.93);
gWet=clamp(uWet${kind === 'road' ? '+max(0.,vTexWet)' : ''},0.,1.)*(1.-gSnow);float pn=puddleN(vWP.xz)+.25*vn(vWP.xz*1.7)-.12;
gPud=${loose ? '.45*' : ''}smoothstep(.35,.75,pn*uPuddle*1.3*gWet+(1.-gOrm.a)*.25)*step(.25,gWet)${kind === 'terrain' ? '*(1.-smoothstep(.02,.08,1.-vWN.y))' : ''};
diffuseColor.rgb*=1.-${loose ? '.4' : '.5'}*gWet*(1.-gPud*.3);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness*gOrm.g;roughnessFactor=mix(roughnessFactor,.55,gPaint*.6);roughnessFactor=mix(roughnessFactor,.7,gSnow);roughnessFactor=mix(roughnessFactor,${loose ? '.62' : '.3+.18*gOrm.a'},gWet*.85);roughnessFactor=mix(roughnessFactor,.045,gPud);`)
      .replace('#include <normal_fragment_maps>', `
vec3 nT=texture2D(normalMap,gUv).xyz*2.-1.;${extra && name === 'grass' ? 'nT=mix(nT,texture2D(uNrm2,gUv*.8).xyz*2.-1.,gMix);' : ''}nT.xy*=normalScale*(1.-.75*far)*(1.-.45*gWet)*(1.-gPud)*(1.-.6*gSnow);
if(uRain>.02&&gWet>.2){for(int a=0;a<3;a++){vec2 rp=vWP.xz*(3.1+2.3*float(a))+float(a)*7.3;vec2 c=floor(rp);float r=h21(c),tt=fract(uTime*(1.25+.3*float(a))+r);vec2 o=c+.5+.3*vec2(sin(r*40.),cos(r*70.))-rp;float dd=length(o);nT.xy+=normalize(o+1e-4)*sin((dd-tt*.62)*34.)*smoothstep(.13,0.,abs(dd-tt*.62))*(1.-tt)*.6*uRain*(.3+gPud)*(1.-far);}}
vec3 wT=normalize(cross(vec3(0.,0.,1.),vWN)),wB=cross(vWN,wT);${kind === 'terrain' ? 'wT=normalize(cross(vWN,vec3(0.,0.,1.)));wB=cross(wT,vWN);' : ''}
vec3 wN=normalize(vWN*nT.z+wT*nT.x+wB*nT.y);normal=normalize((viewMatrix*vec4(wN,0.)).xyz);`)
      .replace('#include <aomap_fragment>', `float aoT=mix(gOrm.r,1.,max(gPud,far*.5));reflectedLight.indirectDiffuse*=aoT;`)
      .replace('#include <opaque_fragment>', `
{ float shin=max(gPud,gWet*.55)${name === 'polished' ? '+.4' : ''};if(shin>.02&&uSSR>0.&&dist<140.){vec3 V=normalize(vWP-cameraPosition);vec3 R=reflect(V,normalize(mix(vWN,wN,.35)));float F=.03+.97*pow(1.-max(dot(-V,vWN),0.),4.);vec4 r=ssr(vWP+vWN*.02,R,roughnessFactor);outgoingLight=mix(outgoingLight,r.rgb,r.a*clamp(F*1.15,0.,1.)*clamp(shin,0.,1.));}}
#include <opaque_fragment>`);
    if (kind === 'road') { s.vertexShader = s.vertexShader.replace('attribute vec4 aRoad;', 'attribute vec4 aRoad;attribute float aWet;varying float vTexWet;').replace('vRoad=aRoad;', 'vRoad=aRoad;vTexWet=aWet;'); s.fragmentShader = s.fragmentShader.replace('varying vec4 vRoad;', 'varying vec4 vRoad;varying float vTexWet;'); }
  });
}
export function refreshGroundTextures() { for (const k in cache) { const m = cache[k]; if (!m.userData?.tex) continue; const t = maps(m.userData.tex); m.map = t.map; m.normalMap = t.normalMap; m.roughnessMap = t.orm; const e = m.userData.extra; if (e) { const x = maps(m.userData.tex === 'grass' ? 'dirt' : 'asphalt'); e.uTex2.value = x.map; e.uNrm2.value = x.normalMap; } } }
// Vertex-coloured props. aE > 0 glows at night, aE < 0 draws lit windows from uv in metres.
export function propMaterial(side) {
  const id = 'prop' + (side || ''); if (cache[id]) return cache[id];
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05, side: side ? THREE.DoubleSide : THREE.FrontSide });
  return cache[id] = patch(mat, id, s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aE;varying float vE;varying vec2 vU;varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE=aE;vU=uv;vP=(modelMatrix*\n#ifdef USE_INSTANCING\ninstanceMatrix*\n#endif\nvec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vE;varying vec2 vU;varying vec3 vP;uniform float uNight,uWet,uSnow;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat dirt=vn(vP.xz*.7+vP.y*.9)*.5+vn(vP.xy*3.+vP.z*2.)*.3;diffuseColor.rgb*=.82+.3*dirt;vec3 glow=vec3(0.);float win=0.;
if(vE<-.5){vec2 c=vU/vec2(2.6,3.2),f=fract(c),id=floor(c);vec2 fw=clamp(fwidth(c),.01,.5);win=smoothstep(.14-fw.x,.14+fw.x,f.x)*smoothstep(.86+fw.x,.86-fw.x,f.x)*smoothstep(.24-fw.y,.24+fw.y,f.y)*smoothstep(.82+fw.y,.82-fw.y,f.y);float r=h21(id+floor(vP.xz*.03));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.045,.06),win);glow=win*step(.62,r)*mix(vec3(1.,.72,.38),vec3(.75,.88,1.),step(.86,r))*(.35+r)*uNight*1.1;}
else glow=diffuseColor.rgb*vE*mix(.04,1.,uNight);diffuseColor.rgb*=1.-.25*uWet;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.12,win);roughnessFactor*=1.-.45*uWet;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glow;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec3 uW=(vec4(normal,0.)*viewMatrix).xyz;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),smoothstep(.4,.8,uW.y)*uSnow*.9);');
  });
}
// Foliage cards with light transmitted from behind (the subsurface option)
export function leafMaterial(kind) {
  const id = 'leaf' + kind; if (cache[id]) return cache[id];
  const mat = new THREE.MeshStandardMaterial({ map: leafTexture(kind), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
  return cache[id] = patch(mat, id, s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime,uWind;varying vec3 vLW;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 wp0=(modelMatrix*\n#ifdef USE_INSTANCING\ninstanceMatrix*\n#endif\nvec4(position,1.)).xyz;float sw=${kind === 'grass' ? 'position.y*.45' : 'position.y*.035'};transformed.x+=sin(uTime*1.7+wp0.x*.35+wp0.z*.2)*sw*uWind;transformed.z+=cos(uTime*1.3+wp0.z*.4)*sw*uWind*.7;vLW=wp0;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLW;uniform float uSSS,uSnow,uWet;uniform vec3 uSunDir,uSunCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=1.-.25*uWet;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.92),uSnow*.75*smoothstep(.0,.7,(vec4(normal,0.)*viewMatrix).y));')
      .replace('#include <opaque_fragment>', 'if(uSSS>.5){vec3 V=normalize(cameraPosition-vLW);float bk=pow(max(dot(-V,uSunDir),0.),4.)*.9+.18*max(0.,dot(-(vec4(normal,0.)*viewMatrix).xyz,uSunDir));outgoingLight+=diffuseColor.rgb*vec3(1.35,1.2,.55)*uSunCol*bk*.32;}\n#include <opaque_fragment>');
  });
}
export const waterMaterial = () => cache.water ||= patch(new THREE.MeshStandardMaterial({ color: 0x0b2a33, roughness: 0.08, metalness: 0.1 }), 'water', s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;uniform float uTime,uWind;${NOISE}`).replace('#include <normal_fragment_maps>', `vec2 q=vWP.xz;float t=uTime;vec2 g=vec2(0.);for(int i=0;i<4;i++){float f=.12*pow(2.1,float(i));vec2 d=normalize(vec2(sin(float(i)*2.4),cos(float(i)*1.7)));g+=d*cos(dot(q,d)*f*6.28+t*(1.+float(i)*.6))*.10;}g+=(vec2(vn(q*1.3+t),vn(q*1.3-t))-.5)*.35;g*=smoothstep(900.,20.,length(vViewPosition))*(.4+uWind);normal=normalize((viewMatrix*vec4(normalize(vec3(-g.x*.5,1.,-g.y*.5)),0.)).xyz);`);
});
