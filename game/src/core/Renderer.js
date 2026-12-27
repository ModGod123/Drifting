import * as THREE from 'three';
export function createRenderer(canvas) { const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.setClearColor(0x000000, 1); r.toneMapping = THREE.NoToneMapping; return r; }
