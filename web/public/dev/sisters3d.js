// Developer page: both sisters in 3D, in every pose, normal and punk.
// ?pose=run&punk=1&zoom=1 picks one pose for a close-up.
import * as THREE from '../vendor/three/build/three.module.js';
import { createSister } from '../js/three3d/sisters3d.js';
import { sisterPalette, newAnimState } from '../js/art/sisters.js';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a1a4a');
scene.add(new THREE.HemisphereLight('#ffe9f5', '#4a3a6a', 1.4));
const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
sun.position.set(4, 8, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 8, bottom: -4 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshStandardMaterial({ color: '#7fd36a', roughness: 0.9 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const poses = q.get('pose') ? [q.get('pose')] : ['idle', 'walk', 'run', 'jump', 'fall', 'crouch', 'headbutt', 'throw', 'hurt', 'win', 'wave', 'dead'];
const zoom = q.has('zoom');
const models = [];
poses.forEach((pose, i) => {
  for (const [k, id] of ['lova', 'maja'].entries()) {
    const m = createSister(sisterPalette(id));
    const x = zoom ? (k - 0.5) * 2.6 : (i - (poses.length - 1) / 2) * 1.55;
    const z = zoom ? 0 : (k ? -1.6 : 1.4);
    m.object.position.set(x, 0, z);
    m.object.rotation.y = -0.55;
    scene.add(m.object);
    models.push({ m, pose, st: newAnimState(i + k), punk: q.get('punk') === '1' || (!zoom && i % 3 === 2) });
  }
});
const camera = new THREE.PerspectiveCamera(zoom ? 30 : 38, 1, 0.1, 200);
camera.position.set(0, zoom ? 1.5 : 3.6, zoom ? 6.5 : 15);
camera.lookAt(0, zoom ? 1.0 : 0.6, 0);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
let t0 = performance.now();
function frame(now) {
  const t = (now - t0) / 1000 + Number(q.get('t') || 0);
  for (const { m, pose, st, punk } of models) m.update({ t, pose, phase: t * 12, st, punk });
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__ready = true;
