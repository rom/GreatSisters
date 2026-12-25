// Developer gallery for the 3D models (web/public/dev/gallery3d.html).
// ?s=creatures|bosses|items|shots|gate|states|bossStates|all  ?t=<fixed time>
import * as THREE from '../vendor/three/build/three.module.js';
import { EffectComposer } from '../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/addons/postprocessing/OutputPass.js';
import { createEnemy, createBoss, createItem, createEnemyShot, createGate } from '../js/three3d/creatures3d.js';

const q = new URLSearchParams(location.search);
const section = q.get('s') || 'all';
const fixedT = q.has('t') ? Number(q.get('t')) : null;

const ENEMIES = ['snoozle', 'moth', 'beetle', 'hopper', 'glim', 'jelly', 'imp', 'burr', 'gumdrop', 'cloudlet'];
const BOSSES = ['pillowKing', 'gummyGolem', 'clockOwl', 'thornWitch', 'jellyQueen', 'stormRam', 'magmaWyrm', 'nightmareKing'];
const ITEMS = ['gem', 'bigGem', 'firewheel', 'dreamball', 'homing', 'clock', 'lightning', 'waterdrop', 'heart', 'lollipop', 'moonShard', 'key', 'giantDiamond', 'spring', 'checkpoint'];
const SHOTS = ['rain', 'lolli', 'thorn', 'gear', 'fire', 'ember', 'spark', 'orb'];
const GEM_COLORS = ['#ff4f9a', '#4fd8ff', '#ffd23a', '#7dff6a', '#b37bff'];
const FACE_R = -0.55, FACE_L = Math.PI + 0.55;

const nav = document.getElementById('nav');
for (const s of ['all', 'creatures', 'bosses', 'items', 'shots', 'gate', 'states', 'bossStates']) {
  const a = document.createElement('a');
  a.href = '?s=' + s;
  a.textContent = s;
  if (s === section) a.className = 'on';
  nav.appendChild(a);
}

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a2050');

// Soft image-based lighting from a tiny procedural "room" (gives metals and
// clearcoat something to reflect).
function makeEnv() {
  const env = new THREE.Scene();
  const sky = new THREE.SphereGeometry(10, 32, 16);
  const col = new Float32Array(sky.attributes.position.count * 3);
  const top = new THREE.Color('#c9d6ff'), bot = new THREE.Color('#3a2a5a'), c = new THREE.Color();
  for (let i = 0; i < sky.attributes.position.count; i++) {
    const f = sky.attributes.position.getY(i) / 20 + 0.5;
    c.copy(bot).lerp(top, f);
    col.set([c.r, c.g, c.b], i * 3);
  }
  sky.setAttribute('color', new THREE.BufferAttribute(col, 3));
  env.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (x, y, z, w, h, k, color = '#ffffff') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(-5, 7, 5, 6, 3, 6, '#fff4e0');
  panel(6, 3, 4, 3, 5, 2.5, '#d8e4ff');
  panel(0, 4, -8, 8, 3, 2, '#e0d0ff');
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.03);
  pm.dispose();
  return rt.texture;
}
scene.environment = makeEnv();
scene.environmentIntensity = 0.45;

scene.add(new THREE.HemisphereLight('#d8dcff', '#4a3a6a', 0.9));
const key = new THREE.DirectionalLight('#fff1dc', 1.9);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
 key.shadow.radius = 3;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight('#9fb4ff', 1.0);
rim.position.set(4, 6, -8);
scene.add(rim);

// Layout: rows of cells on shelves.
const models = [];
const labelsDiv = document.getElementById('labels');
let rowY = 0;
let maxW = 0;
const shelfMat = new THREE.MeshStandardMaterial({ color: '#4a3d78', roughness: 0.85 });
function row(entries, cell, height, opts = {}) {
  const w = entries.length * cell;
  maxW = Math.max(maxW, w);
  rowY -= height;
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.12, Math.max(2.4, cell * 1.4)), shelfMat);
  shelf.position.set(0, rowY - 0.06, 0);
  shelf.receiveShadow = true;
  scene.add(shelf);
  entries.forEach((e, i) => {
    const x = -w / 2 + cell * (i + 0.5);
    const m = e.make();
    m.object.position.set(x, rowY + (e.lift || 0), 0);
    if (e.rot !== undefined) m.object.rotation.y = e.rot;
    scene.add(m.object);
    const lab = document.createElement('div');
    lab.textContent = e.label;
    labelsDiv.appendChild(lab);
    models.push({ m, state: e.state || {}, kind: e.kind, lab, anchor: new THREE.Vector3(x, rowY - 0.12, Math.max(1.2, cell * 0.7)), t0: i * 0.37 });
  });
}
const enemy = (type, state = {}, label = type, rot = FACE_R) => ({ make: () => createEnemy(type), state, kind: 'enemy', label, rot });
const boss = (k, state = {}, label = k, rot = FACE_R) => ({ make: () => createBoss(k), state, kind: 'boss', label, rot });
const item = (k, i) => ({
  make: () => createItem(k), kind: 'item', label: k,
  lift: k === 'spring' || k === 'checkpoint' ? 0 : k === 'giantDiamond' ? 1.4 : 0.55,
  state: { color: k === 'gem' ? GEM_COLORS[i % 5] : undefined, on: true, compress: 0 },
});
const shot = (k) => ({ make: () => createEnemyShot(k), kind: 'shot', label: k, lift: 0.5, state: { vx: 200, vy: -60 } });

const S = section;
if (S === 'creatures' || S === 'all') {
  row(ENEMIES.slice(0, 5).map((t) => enemy(t)), 1.8, 1.6);
  row(ENEMIES.slice(5).map((t) => enemy(t)), 1.8, 1.6);
}
if (S === 'bosses' || S === 'all') {
  row(BOSSES.slice(0, 4).map((k) => boss(k)), 5, 5.4);
  row(BOSSES.slice(4).map((k) => boss(k)), 5, 6.2);
}
if (S === 'items' || S === 'all') {
  row(ITEMS.slice(0, 6).map(item), 1.5, 1.6);
  row(ITEMS.slice(6, 12).map((k, i) => item(k, i + 6)), 1.5, 1.6);
  row(ITEMS.slice(12).map((k, i) => item(k, i + 12)), 3, 3.4);
}
if (S === 'shots' || S === 'all') row(SHOTS.map(shot), 1.1, 1.3);
if (S === 'gate' || S === 'all') {
  row([
    { make: () => createGate('#b37bff'), kind: 'gate', label: 'gate (#b37bff)' },
    { make: () => createGate('#4fd8ff'), kind: 'gate', label: 'gate (#4fd8ff)' },
    { make: () => createGate('#ff7a3a'), kind: 'gate', label: 'gate (#ff7a3a)' },
  ], 3.6, 4);
}
if (S === 'states') {
  for (const [label, st, rot] of [['', {}, FACE_R], ['frozen', { frozen: true }, FACE_R], ['dead', { dead: true }, FACE_R], ['flat', { flat: true }, FACE_R], ['facing left', {}, FACE_L]]) {
    row(ENEMIES.map((t) => enemy(t, st, label ? `${t} ${label}` : t, rot)), 1.5, 1.5);
  }
  row([item('checkpoint', 0), { ...item('checkpoint', 0), state: { on: false }, label: 'checkpoint off' },
    { ...item('spring', 0), label: 'spring 0' }, { ...item('spring', 0), state: { compress: 0.5 }, label: 'spring .5' }, { ...item('spring', 0), state: { compress: 1 }, label: 'spring 1' },
    { ...enemy('hopper', { air: true }), label: 'hopper air' }, { ...enemy('burr', { roll: 1.2 }), label: 'burr roll' }], 1.5, 2.2);
}
if (S === 'one') {
  // ?s=one&m=enemy:moth  -> facing right, facing left, side view, front view
  const [kind, name] = (q.get('m') || 'enemy:moth').split(':');
  const mk = { enemy: createEnemy, boss: createBoss, item: createItem, shot: createEnemyShot, gate: createGate }[kind];
  const sz = kind === 'boss' ? 4.6 : kind === 'gate' ? 3.6 : 1.6;
  row([[FACE_R, 'facing right'], [FACE_L, 'facing left'], [0, 'side (+X right)'], [-Math.PI / 2, 'front (+X to camera)']].map(([rot, label]) => ({
    make: () => mk(name), kind, label: name + ' ' + label, rot: kind === 'enemy' || kind === 'boss' ? rot : rot * 0.5,
    lift: kind === 'item' || kind === 'shot' ? 0.5 : 0, state: { color: '#ff4f9a', on: true },
  })), sz, sz * 1.1);
}
if (S === 'bossStates') {
  for (const [label, st] of [['charging', { charging: true }], ['hurt', { hurt: 0.07 }], ['dead .5', { dead: 0.5 }]]) {
    row(BOSSES.map((k) => boss(k, st, `${k} ${label}`)), 4.6, 5.2);
  }
}

// Camera framing.
const totalH = -rowY;
const camera = new THREE.PerspectiveCamera(24, innerWidth / innerHeight, 0.1, 500);
function frame() {
  const aspect = innerWidth / innerHeight;
  camera.aspect = aspect;
  const fov = THREE.MathUtils.degToRad(camera.fov / 2);
  const d = Math.max((totalH + 1) / 2 / Math.tan(fov), (maxW + 0.6) / 2 / (Math.tan(fov) * aspect)) * 1.04;
  const cy = rowY + totalH / 2 + 0.2;
  camera.position.set(0, cy + d * 0.16, d);
  camera.lookAt(0, cy - 0.1, 0);
  camera.updateProjectionMatrix();
  const span = Math.max(maxW, totalH) * 0.7 + 4;
  key.position.set(-span * 0.6, cy + span, span);
  key.target.position.set(0, cy, 0);
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.1, far: span * 4 });
  key.shadow.camera.updateProjectionMatrix();
}
frame();

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.4, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  frame();
});

const v = new THREE.Vector3();
let started = performance.now();
function tick(now) {
  const t = fixedT ?? (now - started) / 1000;
  for (const e of models) {
    const tt = t + e.t0;
    const st = { ...e.state, t: tt };
    if (e.kind === 'shot') { st.vx = Math.cos(tt) * 200; st.vy = Math.sin(tt) * 200; }
    if (e.state.hurt) st.hurt = 0.07; // flash frame
    e.m.update(st);
    v.copy(e.anchor).project(camera);
    e.lab.style.left = ((v.x + 1) / 2) * innerWidth + 'px';
    e.lab.style.top = ((1 - v.y) / 2) * innerHeight + 2 + 'px';
  }
  composer.render();
  window.__frames = (window.__frames || 0) + 1;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
window.__tris = () => renderer.info.render.triangles;
window.__models = models;
window.__triCount = () => models.map((e) => {
  let n = 0;
  e.m.object.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    const c = (g.index ? g.index.count : g.attributes.position.count) / 3;
    n += c * (o.isInstancedMesh ? o.count : 1);
  });
  return e.lab.textContent + ' ' + Math.round(n);
});
