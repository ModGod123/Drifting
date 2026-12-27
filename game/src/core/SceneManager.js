import * as THREE from 'three';
// Owns the driving scene and its camera; the garage keeps a separate scene so the world stays loaded behind the menus.
export class SceneManager { constructor() { this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.12, 2600); } }
