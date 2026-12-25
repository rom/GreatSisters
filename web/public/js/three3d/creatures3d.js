// 3D models of the dream creatures, bosses, items, enemy shots and the level
// gate, built from three.js primitives and procedural canvas textures.
// They mirror the 2D vector art in ../art/enemies.js.
//
// Conventions (see the renderer):
// - 1 three.js unit = 1 tile = 32 game units, Y up, play plane z = 0.
// - Every model is built in game units inside an inner group scaled by 1/32,
//   so the numbers below can be compared directly with the 2D art
//   (2D y is down, 3D y is up: a 2D y of -10 is a 3D y of +10).
// - Creatures and bosses: origin at the bottom centre (feet on the ground),
//   front/face looking along +X. The renderer sets root.rotation.y for facing;
//   update() only animates children.
// - Items, shots and the gate face the camera (+Z) and are not turned.
//   Anchors: see createItem().
//
// API: createEnemy(type), createBoss(kind), createItem(kind),
//      createEnemyShot(kind), createGate(accentColor)
//      -> { object: THREE.Object3D, update(state) }

import * as THREE from '../../vendor/three/build/three.module.js';
import { RoundedBoxGeometry } from '../../vendor/three/addons/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const PI = Math.PI;
const U = 1 / 32;

export const ENEMY_SIZE = {
  snoozle: [26, 22], moth: [26, 20], beetle: [28, 20], hopper: [24, 22], glim: [24, 22],
  jelly: [24, 28], imp: [22, 26], burr: [24, 22], gumdrop: [24, 24], cloudlet: [30, 20],
};
export const BOSS_SIZE = {
  pillowKing: [96, 84], gummyGolem: [100, 110], clockOwl: [100, 96], thornWitch: [80, 100],
  jellyQueen: [110, 110], stormRam: [120, 90], magmaWyrm: [110, 120], nightmareKing: [120, 140],
};

// ---------------------------------------------------------------------------
// Caches and small helpers
// ---------------------------------------------------------------------------

const GEO = new Map();
const MAT = new Map();
const TEX = new Map();

function geo(key, make) {
  let g = GEO.get(key);
  if (!g) { g = make(); GEO.set(key, g); }
  return g;
}
function tex(key, make) {
  let t = TEX.get(key);
  if (!t) { t = make(); TEX.set(key, t); }
  return t;
}
/** Cached MeshStandardMaterial / MeshPhysicalMaterial (phys = true). */
function mat(key, params, phys = false) {
  let m = MAT.get(key);
  if (!m) {
    m = phys ? new THREE.MeshPhysicalMaterial(params) : new THREE.MeshStandardMaterial(params);
    m.name = key;
    MAT.set(key, m);
  }
  return m;
}
function mesh(g, m, cast = true) {
  const o = new THREE.Mesh(g, m);
  o.castShadow = cast;
  return o;
}
function part(parent, g, m, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) {
  const o = mesh(g, m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  parent.add(o);
  return o;
}
function grp(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}
const tmpC = new THREE.Color();
function shade(hex, k) {
  // k > 0 lighter, k < 0 darker (sRGB space, like util.shade).
  const c = new THREE.Color(hex);
  const t = k > 0 ? new THREE.Color(1, 1, 1) : new THREE.Color(0, 0, 0);
  return '#' + c.lerp(t, Math.abs(k)).getHexString();
}

// Unit geometries.
const SPH = () => geo('sph', () => new THREE.SphereGeometry(1, 32, 22));
const SPH_M = () => geo('sphM', () => new THREE.SphereGeometry(1, 22, 14));
const SPH_LO = () => geo('sphLo', () => new THREE.SphereGeometry(1, 12, 8));
const SPH_S = () => geo('sphS', () => new THREE.SphereGeometry(1, 16, 10));
const HEMI = () => geo('hemi', () => new THREE.SphereGeometry(1, 40, 14, 0, TAU, 0, PI / 2));
const CYL = () => geo('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 32));
const CYL_LO = () => geo('cylLo', () => new THREE.CylinderGeometry(1, 1, 1, 12));
/** Cone with its base at y = 0 and tip at y = 1. */
const CONE = () => geo('cone', () => new THREE.ConeGeometry(1, 1, 24).translate(0, 0.5, 0));
const CONE_LO = () => geo('coneLo', () => new THREE.ConeGeometry(1, 1, 10).translate(0, 0.5, 0));
function capsule(r, len, radial = 16) {
  return geo(`caps${r},${len},${radial}`, () => new THREE.CapsuleGeometry(r, len, 4, radial));
}
function rbox(w, h, d, r, seg = 4) {
  return geo(`rbox${w},${h},${d},${r},${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, r));
}
function torus(R, r, arc = TAU, rs = 12, ts = 48) {
  return geo(`torus${R},${r},${arc},${rs},${ts}`, () => new THREE.TorusGeometry(R, r, rs, ts, arc));
}
function lathe(key, pts, seg = 40) {
  return geo(key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
}
function extrude(key, shapeFn, depth, bevel = 0, bevelSeg = 3, curveSeg = 24) {
  return geo(key, () => {
    const g = new THREE.ExtrudeGeometry(shapeFn(), {
      depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8,
      bevelSegments: bevelSeg, curveSegments: curveSeg,
    });
    g.translate(0, 0, -depth / 2);
    g.computeVertexNormals();
    return g;
  });
}

/** Bake a vertical colour gradient into a geometry. stops: [[f, '#hex'], ...]. */
function gradient(g, stops, y0, y1, axis = 'y') {
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const lo = y0 ?? bb.min[axis], hi = y1 ?? bb.max[axis];
  const pos = g.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  const cs = stops.map(([f, h]) => [f, new THREE.Color(h)]);
  const c = new THREE.Color();
  const get = axis === 'y' ? (i) => pos.getY(i) : axis === 'x' ? (i) => pos.getX(i) : (i) => pos.getZ(i);
  for (let i = 0; i < pos.count; i++) {
    const f = THREE.MathUtils.clamp((get(i) - lo) / (hi - lo || 1), 0, 1);
    let k = 0;
    while (k < cs.length - 2 && f > cs[k + 1][0]) k++;
    const [fa, ca] = cs[k], [fb, cb] = cs[k + 1];
    c.copy(ca).lerp(cb, THREE.MathUtils.clamp((f - fa) / (fb - fa || 1), 0, 1));
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
/** Shear: x += y * k (lean a lathe body forward). */
function lean(g, k) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + p.getY(i) * k);
  g.computeVertexNormals();
  return g;
}
function scaleGeo(g, sx, sy, sz) { g.scale(sx, sy, sz); return g; }

/** A tube along a curve whose radius is multiplied by taper(u). */
function taperTube(curve, segs, radius, radial, taper) {
  const g = new THREE.TubeGeometry(curve, segs, radius, radial, false);
  const pos = g.attributes.position;
  const p = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, p);
    const k = taper(i / segs);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(p).multiplyScalar(k).add(p);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  return g;
}

function shapeFrom(pts) {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}
function starShape(n, ro, ri, rot = PI / 2) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro, a = rot + (i * PI) / n;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return shapeFrom(pts);
}
function gearShape(teeth, ro, ri, hole) {
  const s = new THREE.Shape();
  const n = teeth * 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const r = (i % 4 === 0 || i % 4 === 1) ? ro : ri;
    const aa = a + (i % 4 === 1 || i % 4 === 3 ? -0.04 : 0.04);
    i ? s.lineTo(Math.cos(aa) * r, Math.sin(aa) * r) : s.moveTo(Math.cos(aa) * r, Math.sin(aa) * r);
  }
  s.closePath();
  if (hole) {
    const h = new THREE.Path();
    h.absarc(0, 0, hole, 0, TAU, true);
    s.holes.push(h);
  }
  return s;
}

// ---------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const glowTex = () => tex('glow', () => canvasTex(128, 128, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, w, w);
}));
const sparkleTex = () => tex('sparkle', () => canvasTex(128, 128, (g, w) => {
  const c = w / 2;
  const r = g.createRadialGradient(c, c, 0, c, c, c * 0.35);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, w, w);
  g.fillStyle = '#fff';
  for (const [a, l] of [[0, 1], [PI / 2, 1], [PI / 4, 0.45], [-PI / 4, 0.45]]) {
    g.save();
    g.translate(c, c);
    g.rotate(a);
    g.beginPath();
    g.moveTo(-c * l, 0);
    g.quadraticCurveTo(0, -3, c * l, 0);
    g.quadraticCurveTo(0, 3, -c * l, 0);
    g.fill();
    g.restore();
  }
}));
const clockFaceTex = () => tex('clockface', () => canvasTex(256, 256, (g, w) => {
  const c = w / 2;
  const r = g.createRadialGradient(c * 0.8, c * 0.7, 10, c, c, c);
  r.addColorStop(0, '#ffffff');
  r.addColorStop(1, '#f3e6c4');
  g.fillStyle = r;
  g.fillRect(0, 0, w, w);
  g.strokeStyle = '#2b1533';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU, big = i % 5 === 0;
    g.lineWidth = big ? 9 : 3;
    g.beginPath();
    g.moveTo(c + Math.cos(a) * c * (big ? 0.72 : 0.8), c + Math.sin(a) * c * (big ? 0.72 : 0.8));
    g.lineTo(c + Math.cos(a) * c * 0.9, c + Math.sin(a) * c * 0.9);
    g.stroke();
  }
  g.fillStyle = '#c9a25a';
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    g.beginPath();
    g.arc(c + Math.cos(a) * c * 0.55, c + Math.sin(a) * c * 0.55, 9, 0, TAU);
    g.fill();
  }
}));
const swirlTex = () => tex('swirl', () => canvasTex(256, 256, (g, w) => {
  const c = w / 2;
  g.fillStyle = '#ff6fb8';
  g.fillRect(0, 0, w, w);
  g.strokeStyle = '#fff6fb';
  g.lineCap = 'round';
  g.lineWidth = 16;
  g.beginPath();
  for (let a = 0; a < TAU * 3; a += 0.05) {
    const r = (a / (TAU * 3)) * c * 0.95;
    g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
  }
  g.stroke();
  g.strokeStyle = '#ffd23a';
  g.lineWidth = 6;
  g.beginPath();
  for (let a = PI; a < TAU * 3 + PI; a += 0.05) {
    const r = ((a - PI) / (TAU * 3)) * c * 0.95;
    g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
  }
  g.stroke();
}));
const eyeballTex = () => tex('eyeball', () => canvasTex(512, 256, (g, w, h) => {
  const lg = g.createLinearGradient(0, 0, 0, h);
  lg.addColorStop(0, '#ffffff');
  lg.addColorStop(1, '#d8d0ff');
  g.fillStyle = lg;
  g.fillRect(0, 0, w, h);
  // Veins: wiggly red branches.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = 'rgba(210,50,90,0.75)';
  for (let i = 0; i < 26; i++) {
    let x = rnd() * w, y = h * (0.15 + rnd() * 0.8);
    g.lineWidth = 2.5 + rnd() * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rnd() - 0.5) * 50;
      y += (rnd() - 0.5) * 30;
      g.lineTo(x, y);
      g.lineWidth *= 0.8;
    }
    g.stroke();
  }
}));
const irisTex = (a, b) => tex('iris' + a + b, () => canvasTex(64, 128, (g, w, h) => {
  // Sphere-cap UVs: v = 1 at the centre of the iris, 0 at its rim.
  const lg = g.createLinearGradient(0, 0, 0, h);
  lg.addColorStop(0, a);
  lg.addColorStop(1, b);
  g.fillStyle = lg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 16; i++) {
    g.beginPath();
    g.moveTo((i / 16) * w + 2, 0);
    g.lineTo((i / 16) * w, h);
    g.stroke();
  }
}));
const lavaTex = () => tex('lava', () => {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2a0805';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `rgba(${90 + (i % 5) * 12},${20 + (i % 3) * 8},12,0.35)`;
      g.beginPath();
      g.arc((i * 73) % w, (i * 151) % h, 4 + (i % 7), 0, TAU);
      g.fill();
    }
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // Glowing cracks between crust plates (drawn wrapped).
    for (let pass = 0; pass < 2; pass++) {
      g.strokeStyle = pass ? '#ffd24a' : '#c8320a';
      g.lineWidth = pass ? 2 : 6;
      g.filter = pass ? 'none' : 'blur(2px)';
      seed = 3;
      for (let i = 0; i < 22; i++) {
        let x = rnd() * w, y = rnd() * h;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += (rnd() - 0.5) * 70;
          y += (rnd() - 0.5) * 70;
          g.lineTo(x, y);
        }
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
          g.save();
          g.translate(ox, oy);
          g.stroke();
          g.restore();
        }
      }
    }
    g.filter = 'none';
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  return t;
});
const portalTex = (color) => tex('portal' + color, () => canvasTex(256, 256, (g, w) => {
  const c = w / 2;
  const base = new THREE.Color(color);
  const light = '#' + base.clone().lerp(new THREE.Color(1, 1, 1), 0.45).getHexString();
  const dark = '#' + base.clone().lerp(new THREE.Color(0, 0, 0), 0.6).getHexString();
  const r = g.createRadialGradient(c, c, 4, c, c, c * 1.1);
  r.addColorStop(0, '#ffffff');
  r.addColorStop(0.3, light);
  r.addColorStop(1, dark);
  g.fillStyle = r;
  g.fillRect(0, 0, w, w);
  for (let arm = 0; arm < 5; arm++) {
    g.strokeStyle = arm % 2 ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.25)';
    g.lineWidth = 7 - arm;
    g.beginPath();
    for (let a = 0; a < TAU * 1.3; a += 0.04) {
      const rr = (a / (TAU * 1.3)) * c * 1.1;
      const aa = a + (arm * TAU) / 5;
      g.lineTo(c + Math.cos(aa) * rr, c + Math.sin(aa) * rr);
    }
    g.stroke();
  }
}));
const raysTex = () => tex('rays', () => canvasTex(256, 256, (g, w) => {
  const c = w / 2;
  for (let i = 0; i < 12; i++) {
    g.save();
    g.translate(c, c);
    g.rotate((i / 12) * TAU);
    const lg = g.createLinearGradient(0, 0, c, 0);
    lg.addColorStop(0, i % 2 ? 'rgba(255,255,255,0.7)' : 'rgba(190,246,255,0.7)');
    lg.addColorStop(1, 'rgba(190,246,255,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(c, -c * 0.07);
    g.lineTo(c, c * 0.07);
    g.closePath();
    g.fill();
    g.restore();
  }
}));

// ---------------------------------------------------------------------------
// Shared materials
// ---------------------------------------------------------------------------

const M = {
  sclera: () => mat('sclera', { color: '#e9e6f0', roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.1 }, true),
  pupil: () => mat('pupil', { color: '#07020c', roughness: 0.1, clearcoat: 1 }, true),
  out: () => mat('out', { color: '#2b1533', roughness: 0.5 }),
  hl: () => {
    let m = MAT.get('hl');
    if (!m) { m = new THREE.MeshBasicMaterial({ color: '#ffffff' }); MAT.set('hl', m); }
    return m;
  },
  gold: () => mat('gold', { color: '#f2c14e', metalness: 1, roughness: 0.24, clearcoat: 0.4 }, true),
  brass: () => mat('brass', { color: '#d39a3a', metalness: 0.85, roughness: 0.3, clearcoat: 0.5 }, true),
  silver: () => mat('silver', { color: '#d4d9e4', metalness: 1, roughness: 0.22 }, true),
  white: () => mat('whiteGloss', { color: '#ffffff', roughness: 0.35, clearcoat: 0.6 }, true),
  ice: () => mat('ice', {
    color: '#bfeaff', transparent: true, opacity: 0.42, roughness: 0.05, metalness: 0,
    clearcoat: 1, emissive: '#5ab8ff', emissiveIntensity: 0.25, depthWrite: false,
  }, true),
  vc: (key, p = {}, phys = true) => mat('vc' + key, { color: '#ffffff', vertexColors: true, ...p }, phys),
  glow: (color, intensity = 2, p = {}) =>
    mat(`glow${color}${intensity}${JSON.stringify(p)}`, { color, emissive: color, emissiveIntensity: intensity, roughness: 0.4, ...p }),
  candy: (color) => mat('candy' + color, { color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.3, sheenColor: '#ffffff' }, true),
  cloth: (color) => mat('cloth' + color, { color, roughness: 0.85, sheen: 1, sheenRoughness: 0.5, sheenColor: '#ffffff' }, true),
  matte: (color, r = 0.7) => mat(`matte${color}${r}`, { color, roughness: r }),
};

function haloMat(color, opacity) {
  const key = `halo${color}${opacity}`;
  let m = MAT.get(key);
  if (!m) {
    m = new THREE.SpriteMaterial({
      map: glowTex(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    MAT.set(key, m);
  }
  return m;
}
function halo(color, size, opacity = 0.6, own = false) {
  const m = own ? haloMat(color, opacity).clone() : haloMat(color, opacity);
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}
function sparkle(size, color = '#ffffff') {
  const key = 'sparkle' + color;
  let m = MAT.get(key);
  if (!m) {
    m = new THREE.SpriteMaterial({ map: sparkleTex(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    MAT.set(key, m);
  }
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}

// ---------------------------------------------------------------------------
// Faces
// ---------------------------------------------------------------------------

/**
 * A cartoon eye looking along +X: sclera, iris, pupil, highlight, optional
 * eyelid (0 open .. 1 closed) and brow (angry tilt). side = +1 for the eye at
 * +Z, -1 at -Z (brows tilt towards the middle).
 */
function makeEye(r, o = {}) {
  const { iris = '#1a0d1c', lid, lidColor = '#6a4c96', brow = 0, side = 1, irisSize = 0.55, glow = 0, irisMap } = o;
  const g = new THREE.Group();
  const ball = grp(g);
  ball.scale.set(r, r * 1.1, r);
  part(ball, SPH_M(), M.sclera());
  const look = grp(ball);
  const irisMat = irisMap
    ? mat('irisT' + irisMap.uuid + glow, { map: irisMap, roughness: 0.15, clearcoat: 1, emissive: '#ffffff', emissiveMap: irisMap, emissiveIntensity: glow }, true)
    : mat('iris' + iris + glow, { color: iris, roughness: 0.18, clearcoat: 1, emissive: iris, emissiveIntensity: glow }, true);
  const ir = part(look, geo('cap' + irisSize, () => new THREE.SphereGeometry(1.015, 28, 6, 0, TAU, 0, irisSize)), irisMat);
  ir.rotation.z = -PI / 2;
  const pu = part(look, geo('capP' + irisSize, () => new THREE.SphereGeometry(1.025, 20, 4, 0, TAU, 0, irisSize * 0.5)), M.pupil());
  pu.rotation.z = -PI / 2;
  const hl = part(look, SPH_LO(), M.hl(), 0.82, 0.42, 0.3, 0.17);
  hl.position.normalize().multiplyScalar(1.02);
  const eye = { g, ball, look, lid: null, brow: null };
  if (lid !== undefined) {
    const lm = typeof lidColor === 'string' ? mat('lid' + lidColor, { color: lidColor, roughness: 0.5, clearcoat: 0.3 }, true) : lidColor;
    eye.lid = part(ball, geo('lidshell', () => new THREE.SphereGeometry(1.08, 22, 8, 0, TAU, 0, PI / 2)), lm);
    eye.setLid = (v) => { eye.lid.rotation.z = (0.5 - v) * PI; };
    eye.setLid(lid);
  }
  if (brow) {
    const bg = grp(g, r * 0.35, r * 1.45, 0);
    bg.scale.setScalar(r);
    const b = part(bg, capsule(0.2, 1.3, 10), M.out());
    b.rotation.x = PI / 2;
    bg.rotation.x = -side * 0.45 * brow;
    eye.brow = bg;
  }
  return eye;
}
/** Place a pair of eyes. Returns [left(+Z), right(-Z)]. */
function eyePair(parent, r, x, y, dz, o = {}, outward = 0.25) {
  return [1, -1].map((s) => {
    const e = makeEye(r, { ...o, side: s });
    e.g.position.set(x, y, s * dz);
    e.g.rotation.y = -s * outward;
    parent.add(e.g);
    return e;
  });
}
/** Smile/frown arc in the YZ plane facing +X. arc in radians; frown flips. */
function mouthArc(parent, R, tube, arc, x, y, m = M.out(), frown = false) {
  const g = grp(parent, x, y, 0);
  g.rotation.y = PI / 2;
  const t = part(g, torus(R, tube, arc, 8, 24), m);
  t.rotation.z = (frown ? PI / 2 : -PI / 2) - arc / 2;
  return g;
}

/** Gold crown with points, pearls and gems. radius/height in game units. */
function crown3d(parent, radius, height, gemColor, points = 6) {
  const g = grp(parent);
  const gold = M.gold();
  const band = part(g, geo(`crownband${radius},${height}`, () => new THREE.CylinderGeometry(radius, radius * 0.9, height * 0.42, 48, 1, true).translate(0, height * 0.21, 0)), mat('goldDS', { color: '#f2c14e', metalness: 1, roughness: 0.24, side: THREE.DoubleSide }, true));
  band.castShadow = true;
  part(g, torus(radius * 0.95, height * 0.07, TAU, 8, 48), gold, 0, 0, 0).rotation.x = PI / 2;
  part(g, torus(radius, height * 0.06, TAU, 8, 48), gold, 0, height * 0.42, 0).rotation.x = PI / 2;
  const gem = mat('gem' + gemColor, { color: gemColor, emissive: gemColor, emissiveIntensity: 0.9, roughness: 0.1, clearcoat: 1 }, true);
  for (let i = 0; i < points; i++) {
    const a = (i / points) * TAU;
    const cx = Math.cos(a) * radius * 0.98, cz = Math.sin(a) * radius * 0.98;
    const pt = part(g, CONE(), gold, cx, height * 0.38, cz, radius * 0.32, height * 0.62, radius * 0.18);
    pt.rotation.y = -a;
    part(g, SPH_M(), M.white(), cx, height, cz, height * 0.09);
    const ga = a + PI / points;
    part(g, SPH_M(), gem, Math.cos(ga) * radius * 0.97, height * 0.2, Math.sin(ga) * radius * 0.97, height * 0.085, height * 0.085, height * 0.085);
  }
  // Big front gem (+X).
  part(g, geo('octa', () => new THREE.OctahedronGeometry(1, 0)), gem, radius * 1.0, height * 0.25, 0, height * 0.05, height * 0.14, height * 0.12);
  return g;
}

/** A chain of capsule segments hanging along -Y (tentacles, arms). */
function chain(parent, n, len, rad, m, taper = 0.75) {
  const joints = [];
  let p = parent, r = rad;
  for (let i = 0; i < n; i++) {
    const j = grp(p, 0, i ? -len : 0, 0);
    // capsule(1, 1) is 3 units long; stretch it to len with a little overlap.
    part(j, capsule(1, 1, 8), m, 0, -len / 2, 0, r, (len / 3) * 1.2, r);
    joints.push(j);
    p = j;
    r *= taper;
  }
  return joints;
}

// ---------------------------------------------------------------------------
// Creatures
// ---------------------------------------------------------------------------

function buildSnoozle(b) {
  const body = grp(b);
  const g = geo('snoozleBody', () => gradient(lean(scaleGeo(new THREE.LatheGeometry([
    [0, 0], [10, 0], [12.8, 1.2], [14, 4.5], [13.6, 9], [11.8, 13.5], [8.6, 17.6], [4.5, 20.2], [0, 21],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 48), 1, 1, 0.82), 0.16), [[0, shade('#9fe0ff', -0.4)], [0.55, '#8fd6ff'], [1, '#d8f4ff']]));
  part(body, g, M.vc('snoozle', { roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.15, sheen: 0.4, sheenColor: '#ffffff' }));
  // Belly sheen patch and blush.
  part(body, SPH_M(), mat('snoozleBlush', { color: '#ff9ac8', roughness: 0.5, transparent: true, opacity: 0.55 }, true), 12.2, 7, 6.2, 2.2, 1.3, 1.6).rotation.y = -0.6;
  part(body, SPH_M(), mat('snoozleBlush', {}, true), 12.2, 7, -6.2, 2.2, 1.3, 1.6).rotation.y = 0.6;
  const eyes = eyePair(body, 3.3, 11.2, 11, 4.2, { lid: 0.55, lidColor: '#7cc0ea', brow: 0 }, 0.3);
  // Drool bubble.
  const bub = part(body, SPH_M(), mat('bubble', { color: '#e8f8ff', transparent: true, opacity: 0.35, roughness: 0, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.3, depthWrite: false }, true), 15, 4, 0, 1);
  bub.castShadow = false;
  // Nightcap: brim, cone, floppy tip with pompom.
  const cap = grp(body, 0.5, 15.8, 0);
  cap.rotation.z = 0.28;
  const pink = M.cloth('#ff6f9a');
  part(cap, torus(8.6, 2.2, TAU, 12, 40), M.cloth('#ffe6ee'), 0, 0, 0).rotation.x = PI / 2;
  part(cap, CONE(), pink, 0, 0.5, 0, 8.3, 8, 7.2);
  const tip = grp(cap, 0, 7.6, 0);
  part(tip, SPH_M(), pink, 0, 0, 0, 2.9);
  const tipCone = part(tip, CONE_LO(), pink, 0, 0, 0, 3.6, 9, 3.4);
  tipCone.rotation.z = 0;
  const pom = part(tip, SPH_M(), M.cloth('#ffffff'), 0, 9.2, 0, 2.8);
  pom.userData.k = 1;
  return (t) => {
    const sq = Math.sin(t * 6) * 0.08;
    body.scale.set(1 + sq, 1 - sq, 1 + sq * 0.5);
    tip.rotation.z = 1.25 + Math.sin(t * 3) * 0.22;
    tip.rotation.x = Math.sin(t * 2.1) * 0.15;
    const bb = (t * 0.6) % 1;
    bub.position.set(15.5 + bb * 2, 4.5 + bb * 1.5, 1.2);
    bub.scale.setScalar(0.8 + bb * 2.6);
    bub.visible = bb < 0.92;
    for (const e of eyes) e.setLid(0.55 + Math.max(0, Math.sin(t * 0.9)) * 0.3);
  };
}

function buildMoth(b) {
  const root = grp(b, 0, 10, 0);
  const cream = M.cloth('#fff2f8');
  part(root, rbox(10, 13, 9, 3.6, 5), cream, 0, 0, 0);
  // Stitched seam around the pillow body.
  part(root, torus(5.8, 0.35, TAU, 6, 40), M.matte('#d7a3c8', 0.8), 0, 0, 0, 0.92, 1.15, 1).rotation.y = PI / 2;
  // Fluffy collar.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    part(root, SPH_S(), M.cloth('#ffe0f0'), Math.cos(a) * 4.2, 5.6, Math.sin(a) * 3.8, 2.2);
  }
  eyePair(root, 1.9, 4.7, 0.6, 2.1, { iris: '#3a1d5c' }, 0.2);
  part(root, SPH_LO(), mat('mothBlush', { color: '#ffa6c9', roughness: 0.6 }, true), 5.1, -1.8, 3.2, 0.9, 0.6, 0.9);
  part(root, SPH_LO(), mat('mothBlush', {}, true), 5.1, -1.8, -3.2, 0.9, 0.6, 0.9);
  // Feathery antennae.
  for (const s of [1, -1]) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(1.5, 6, s * 1.3), new THREE.Vector3(2, 11, s * 2), new THREE.Vector3(5, 12, s * 5.5));
    part(root, geo('mothAnt' + s, () => new THREE.TubeGeometry(curve, 12, 0.35, 6)), M.out());
    part(root, SPH_LO(), M.glow('#ffd36a', 0.9), 5, 12, s * 5.5, 0.9);
  }
  // Wings: front pair and smaller hind pair, in the YZ plane, flapping about Y.
  const wingGeo = extrude('mothWing', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 2);
    s.bezierCurveTo(6, 16, 16, 14, 14, 3);
    s.bezierCurveTo(16, -4, 8, -8, 0, -2);
    s.closePath();
    return s;
  }, 0.5, 0.25, 2, 12);
  gradient(wingGeo, [[0, '#fff1d8'], [0.45, '#e2c6ff'], [1, '#b48aff']], 0, 16, 'x');
  const wingMat = M.vc('mothWing', { roughness: 0.6, sheen: 0.6, sheenColor: '#f0d8ff', side: THREE.DoubleSide });
  const spotA = mat('mothSpotA', { color: '#a77ef2', roughness: 0.4, clearcoat: 0.6 }, true);
  const spotB = M.glow('#ffd36a', 0.8);
  const wings = [];
  for (const s of [1, -1]) {
    for (const hind of [0, 1]) {
      const pv = grp(root, hind ? -2.5 : -1, hind ? -2 : 1, s * 3.5);
      const w = grp(pv);
      w.rotation.y = -PI / 2; // local +X (shape outward) -> +Z
      w.scale.set(1, 1, s);
      if (hind) { w.scale.multiplyScalar(0.62); w.rotation.x = 0; }
      const wing = grp(w);
      if (hind) wing.rotation.z = -0.7;
      part(wing, wingGeo, wingMat);
      part(wing, CYL(), spotA, 9, 5, 0, 2.8, 1.3, 2.8).rotation.x = PI / 2;
      part(wing, CYL(), spotB, 9, 5, 0, 1.2, 1.5, 1.2).rotation.x = PI / 2;
      wings.push({ pv, s, hind });
    }
  }
  return (t) => {
    const flap = Math.sin(t * 22);
    root.position.y = 10 + Math.sin(t * 5) * 1.2;
    for (const w of wings) {
      w.pv.rotation.y = -w.s * (0.25 + (flap * 0.5 + 0.5) * 0.9) * (w.hind ? 0.9 : 1);
      w.pv.rotation.x = -w.s * 0.15;
    }
    root.rotation.z = Math.sin(t * 5) * 0.06;
  };
}

function buildBeetle(b) {
  const brass = M.brass();
  const shell = grp(b, -1, 3, 0);
  part(shell, HEMI(), brass, 0, 0, 0, 14.5, 15, 11);
  // Rim and centre seam of the shell.
  part(shell, torus(1, 0.06, TAU, 6, 48), mat('brassDark', { color: '#8a5a1c', metalness: 0.8, roughness: 0.4 }, true), 0, 0.2, 0, 14.5, 11, 14).rotation.x = PI / 2;
  const seam = part(shell, torus(1, 0.025, PI, 6, 48), mat('brassDark', {}, true), 0, 0, 0, 14.6, 15.1, 1);
  seam.rotation.z = 0;
  // Rivets.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.3;
    part(shell, SPH_LO(), brass, Math.cos(a) * 13.8, 1.6, Math.sin(a) * 10.4, 0.8).castShadow = false;
  }
  part(b, CYL(), M.matte('#3a2a1f', 0.6), -1, 3, 0, 13.5, 2, 10.2);
  // Clock faces on both flanks.
  const faceMats = [brass, mat('clockFace', { map: clockFaceTex(), roughness: 0.35, clearcoat: 0.8 }, true), brass];
  const hands = [];
  for (const s of [1, -1]) {
    const flank = grp(shell, 0, 7.5, 0);
    flank.scale.z = s;
    const dial = grp(flank, 0, 0, 9.2);
    dial.rotation.x = -0.55;
    const d = part(dial, geo('dial', () => new THREE.CylinderGeometry(6.5, 7, 1.2, 40)), faceMats);
    d.rotation.x = PI / 2;
    const h1 = grp(dial, 0, 0, 0.75), h2 = grp(dial, 0, 0, 0.85);
    part(h1, rbox(0.9, 4.8, 0.3, 0.2, 1), M.out(), 0, 2.2, 0);
    part(h2, rbox(1.1, 3.2, 0.3, 0.2, 1), M.out(), 0, 1.4, 0);
    part(dial, SPH_LO(), M.gold(), 0, 0, 0.9, 0.8);
    hands.push([h1, h2, s]);
  }
  // Head.
  const head = grp(b, 13, 7.5, 0);
  const headMat = mat('beetleHead', { color: '#5a4030', roughness: 0.3, clearcoat: 1 }, true);
  part(head, SPH(), headMat, 0, 0, 0, 5.6, 5.3, 5.6);
  eyePair(head, 2.2, 3.8, 1.2, 2.5, { brow: 0.6 }, 0.35);
  for (const s of [1, -1]) {
    const md = part(head, CONE_LO(), headMat, 5, -2.5, s * 1.6, 0.8, 3, 0.8);
    md.rotation.z = -PI / 2 - 0.3;
    const ant = new THREE.QuadraticBezierCurve3(new THREE.Vector3(1, 4.5, s * 1.5), new THREE.Vector3(3, 9, s * 2.5), new THREE.Vector3(7, 9.5, s * 4));
    part(head, geo('beetleAnt' + s, () => new THREE.TubeGeometry(ant, 10, 0.32, 6)), M.out());
    part(head, SPH_LO(), brass, 7, 9.5, s * 4, 0.9);
  }
  // Legs.
  const legs = [];
  const legMat = mat('beetleLeg', { color: '#3a2a1f', roughness: 0.4, clearcoat: 0.6 }, true);
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) {
    const pv = grp(b, -8 + i * 8, 4, s * 8);
    const l = part(pv, capsule(0.9, 5, 8), legMat, 0, -1.4, s * 2.2);
    l.rotation.x = s * 1.0;
    part(pv, SPH_LO(), legMat, 0, -3.4, s * 4, 1.1);
    legs.push([pv, i, s]);
  }
  // Wind-up key at the back.
  const key = grp(b, -15.5, 11, 0);
  part(key, CYL(), M.silver(), 0, 0, 0, 0.9, 4, 0.9).rotation.z = PI / 2;
  const bows = grp(key, -2.6, 0, 0);
  for (const sy of [1, -1]) part(bows, torus(2.4, 0.9, TAU, 10, 28), M.silver(), -0.5, sy * 3, 0, 1, 1.15, 1).rotation.y = PI / 2;
  part(bows, SPH_M(), M.silver(), 0, 0, 0, 1.4);
  return (t) => {
    const step = Math.sin(t * 14);
    for (const [pv, i, s] of legs) pv.rotation.y = (i % 2 ? step : -step) * 0.45 * s;
    for (const [h1, h2] of hands) { h1.rotation.z = -t * 3; h2.rotation.z = -t * 0.4; }
    bows.rotation.x = t * 6;
    shell.position.y = 3 + Math.abs(step) * 0.4;
  };
}

function buildHopper(b) {
  const body = grp(b);
  const g = geo('hopperBody', () => gradient(lean(scaleGeo(new THREE.LatheGeometry([
    [0, 0], [7.5, 0.4], [11, 3.5], [12, 8.5], [10.8, 13.5], [7.5, 17], [0, 18.5],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 48), 1, 1, 0.85), 0.1), [[0, '#2f8a49'], [0.6, '#5fbf52'], [1, '#9be36a']]));
  const skin = M.vc('hopper', { roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  part(body, g, skin);
  // Spots.
  const spot = mat('hopperSpot', { color: '#2a7a3c', roughness: 0.5, clearcoat: 0.6 }, true);
  for (const [x, y, z, r] of [[-6, 13, 4, 2.2], [-3, 15.5, -3, 1.8], [-9, 9, -5, 1.6], [-8, 11, 6, 1.4]]) part(body, SPH_LO(), spot, x, y, z, r, r * 0.6, r);
  // Belly / chin.
  part(body, SPH_M(), mat('hopperBelly', { color: '#f7ffd8', roughness: 0.5, clearcoat: 0.4 }, true), 6, 5.3, 0, 6.2, 4.3, 7.6);
  // Thorn crest.
  const thorn = mat('hopperThorn', { color: '#6a3d8a', roughness: 0.35, clearcoat: 0.8 }, true);
  for (let i = 0; i < 4; i++) {
    const x = -7 + i * 4.5, top = 25 - Math.abs(i - 1.5) * 1.5, base = 16.5 - Math.abs(i - 1.5) * 1.2 - (i === 0 ? 1 : 0);
    const c = part(body, CONE(), thorn, x, base, 0, 2.3, top - base, 1.8);
    c.rotation.z = 0.3;
  }
  // Back legs (thighs + feet) and little front feet.
  const legs = [];
  for (const s of [1, -1]) {
    const pv = grp(body, -6, 5.5, s * 7.5);
    part(pv, SPH_M(), mat('hopperThigh', { color: '#3e9b4c', roughness: 0.38, clearcoat: 0.6 }, true), 0, 0, 0, 6.8, 4.4, 3.4).rotation.z = 0.35;
    const foot = part(pv, SPH_M(), mat('hopperThigh', {}, true), 3.5, -4.8, 0.8 * s, 4.5, 1.3, 2.3);
    legs.push([pv, foot]);
    part(body, SPH_M(), mat('hopperThigh', {}, true), 8, 1, s * 5, 2.6, 1.3, 2);
  }
  const eyes = eyePair(body, 3.6, 8.4, 14, 4.2, { iris: '#7a1f1f', lid: 0.15, lidColor: '#4aa54e' }, 0.35);
  for (const e of eyes) part(e.g, SPH_M(), mat('hopperThigh', {}, true), -1.8, -0.9, 0, 3.7, 3.4, 3.7);
  mouthArc(body, 4.2, 0.55, 1.6, 11.4, 9.5);
  return (t, s) => {
    const crouch = s.air ? -0.18 : Math.max(0, Math.sin(t * 4)) * 0.25;
    body.scale.set(1 + crouch * 0.4, 1 - crouch, 1 + crouch * 0.3);
    for (const [pv] of legs) pv.rotation.z = s.air ? -0.6 : crouch * 1.2;
    for (const e of eyes) e.setLid(0.15 + (Math.sin(t * 0.7) > 0.97 ? 0.8 : 0));
  };
}

function buildGlim(b) {
  const root = grp(b, 0, 12, 0);
  const ballMat = mat('glimBall', { map: eyeballTex(), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }, true);
  const ball = part(root, SPH(), ballMat, 0, 0, 0, 9);
  ball.rotation.y = 0.4;
  const look = grp(root);
  const ir = part(look, geo('glimIris', () => new THREE.SphereGeometry(9.06, 36, 8, 0, TAU, 0, 0.78)), mat('glimIris', { map: irisTex('#e0458a', '#ffd25a'), roughness: 0.15, clearcoat: 1, emissive: '#ffffff', emissiveMap: irisTex('#e0458a', '#ffd25a'), emissiveIntensity: 0.25 }, true));
  ir.rotation.z = -PI / 2;
  part(look, SPH_M(), M.pupil(), 8.5, 0, 0, 1.1, 4.4, 1.7);
  part(look, SPH_LO(), M.hl(), 8.1, 2.4, 2.4, 0.95);
  // Bat wings.
  const wingGeo = extrude('glimWing', () => shapeFrom([[6, 2], [18, 10], [16, 3], [21, 2], [15, -2], [17, -6], [7, -3]]), 0.6, 0.3, 2);
  const wm = mat('glimWing', { color: '#4b2a6e', roughness: 0.55, sheen: 1, sheenColor: '#b07adf', side: THREE.DoubleSide }, true);
  const wings = [];
  for (const s of [1, -1]) {
    const pv = grp(root, -1, 0, 0);
    const w = grp(pv);
    w.rotation.y = -PI / 2;
    w.scale.set(1, 1, s);
    part(w, wingGeo, wm);
    // Wing bones.
    for (const [x, y] of [[18, 10], [21, 2], [17, -6]]) {
      const len = Math.hypot(x - 6, y);
      const bone = part(w, CYL_LO(), mat('glimBone', { color: '#2f1748', roughness: 0.5 }, true), (6 + x) / 2, y / 2, 0.5, 0.45, len, 0.45);
      bone.rotation.z = Math.atan2(y, x - 6) - PI / 2;
    }
    wings.push([pv, s]);
  }
  // Tiny fangs.
  for (const s of [1, -1]) part(root, CONE_LO(), M.white(), 6.6, -5.6, s * 2, 0.8, 2, 0.8).rotation.z = PI - 0.4;
  return (t) => {
    const flap = Math.sin(t * 16);
    for (const [pv, s] of wings) { pv.rotation.x = -s * (flap * 0.55 - 0.1); pv.rotation.y = -s * 0.35; }
    root.position.y = 12 + Math.sin(t * 4) * 1;
    look.rotation.y = Math.sin(t * 1.3) * 0.35;
    look.rotation.z = Math.sin(t * 0.9) * 0.15 - 0.1;
  };
}

function buildJelly(b) {
  const root = grp(b, 0, 12.5, 0);
  const bellG = geo('jellyBell', () => gradient(new THREE.LatheGeometry([
    [0, 7], [7, 5.6], [9.8, 3.3], [11.2, 1.2], [12.2, 0.4], [12.5, 3], [12, 7], [10.5, 11], [7.5, 14], [3.8, 15.6], [0, 16],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 48), [[0, '#a94ee0'], [0.5, '#ff8ce0'], [1, '#fff0fb']]));
  const bellMat = M.vc('jellyBell', {
    roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.78, emissive: '#ff5ad0', emissiveIntensity: 0.25,
    side: THREE.DoubleSide, sheen: 0.5, sheenColor: '#ffffff',
  });
  const bell = grp(root);
  const bm = part(bell, bellG, bellMat);
  bm.renderOrder = 2;
  part(bell, SPH_M(), M.glow('#fff0a8', 1.6), 0, 7, 0, 4, 3.2, 4);
  // Scalloped rim.
  const rimMat = mat('jellyRim', { color: '#d66af0', roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.85, emissive: '#c040e0', emissiveIntensity: 0.3 }, true);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    part(bell, SPH_LO(), rimMat, Math.cos(a) * 12, 0.6, Math.sin(a) * 12, 2.3, 1.4, 2.3);
  }
  part(bell, SPH_LO(), mat('jellyShine', { color: '#ffffff', transparent: true, opacity: 0.7, roughness: 0 }, true), 3, 13.6, 5, 3.2, 1.4, 1.8).rotation.x = 0.5;
  const eyes = eyePair(bell, 2.3, 11.2, 6.5, 3.4, {}, 0.3);
  mouthArc(bell, 1.5, 0.4, 2.2, 12.2, 3.6);
  // Tentacles.
  const tm = mat('jellyTent', { color: '#ff9ae0', roughness: 0.3, clearcoat: 1, transparent: true, opacity: 0.85, emissive: '#ff5ad0', emissiveIntensity: 0.35 }, true);
  const tents = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    const r = i === 6 ? 0 : 6.5;
    const base = grp(root, Math.cos(a) * r, 1, Math.sin(a) * r);
    tents.push(chain(base, 4, 3.6, 1.1, tm, 0.8));
  }
  return (t) => {
    const pulse = Math.sin(t * 4);
    bell.scale.set(1 + pulse * 0.07, 1 - pulse * 0.06, 1 + pulse * 0.07);
    root.position.y = 12.5 + Math.sin(t * 2) * 1.2 + pulse * 0.6;
    tents.forEach((joints, i) => joints.forEach((j, k) => {
      j.rotation.z = Math.sin(t * 5 + i + k) * 0.28;
      j.rotation.x = Math.cos(t * 4 + i * 1.7 + k) * 0.22;
    }));
  };
}

function buildImp(b) {
  const body = grp(b);
  const g = geo('impBody', () => gradient(lean(scaleGeo(new THREE.LatheGeometry([
    [0, 0], [6.5, 0.4], [8.8, 3.5], [9.2, 9], [8, 14.5], [5.4, 18.6], [0, 20.5],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 44), 1, 1, 0.9), 0.08), [[0, '#c22a1f'], [1, '#ff9a3c']]));
  part(body, g, M.vc('imp', { roughness: 0.4, clearcoat: 0.5, emissive: '#ff3a0a', emissiveIntensity: 0.35 }));
  part(body, SPH_M(), mat('impBelly', { color: '#ffe7a0', roughness: 0.4, emissive: '#ffb040', emissiveIntensity: 0.6 }, true), 5.5, 6, 0, 4.2, 3.8, 5);
  const eyes = eyePair(body, 2.4, 7.6, 13, 3, { iris: '#1a0d1c', brow: 1.2 }, 0.3);
  // Fanged mouth.
  const mouth = part(body, CONE_LO(), M.out(), 9.6, 8.4, 0, 2.6, 2.6, 1.1);
  mouth.rotation.z = PI;
  mouth.geometry = geo('impMouth', () => new THREE.ConeGeometry(1, 1, 3).translate(0, 0.5, 0));
  mouth.rotation.set(0, PI / 2, PI);
  for (const s of [1, -1]) part(body, CONE_LO(), M.white(), 9.7, 7.8, s * 1.2, 0.45, 1.1, 0.45).rotation.z = PI;
  // Horns.
  const horn = mat('impHorn', { color: '#5a0f12', roughness: 0.3, clearcoat: 1 }, true);
  for (const s of [1, -1]) part(body, CONE(), horn, 2.5, 17, s * 4, 1.4, 4.5, 1.4).rotation.x = -s * 0.45;
  // Flame hair.
  const flameG = lathe('flame', [[0, 0], [1.6, 0.6], [2.3, 2], [2, 4], [1.2, 6.5], [0, 9.5]], 16);
  const flames = [];
  for (let i = 0; i < 5; i++) {
    const f = part(body, flameG, M.glow(i % 2 ? '#ffc23a' : '#ff5a1f', i % 2 ? 1.5 : 1.7), -5 + i * 2.6, 17.2 - Math.abs(i - 2) * 0.9, (i % 2 ? 1 : -1) * 1.5, 1.4, 1, 1.4);
    f.castShadow = false;
    flames.push(f);
  }
  // Tail with arrow tip.
  const tailC = new THREE.CubicBezierCurve3(new THREE.Vector3(-7, 3, 0), new THREE.Vector3(-13, 2, 0), new THREE.Vector3(-13, 9, 2), new THREE.Vector3(-11, 11, 3));
  part(body, geo('impTail', () => taperTube(tailC, 16, 0.8, 6, (u) => 1 - u * 0.4)), horn);
  const tipM = part(body, geo('impTailTip', () => new THREE.ConeGeometry(1.6, 2.6, 4).translate(0, 1.3, 0)), horn, -11, 11, 3);
  tipM.rotation.z = -0.6;
  const embers = [0, 1, 2].map(() => {
    const e = part(body, SPH_LO(), M.glow('#ffcf4a', 3), 0, 20, 0, 0.8);
    e.castShadow = false;
    return e;
  });
  const h = halo('#ff7a1f', 30, 0.18);
  h.position.set(0, 12, 0);
  body.add(h);
  return (t, s) => {
    const bob = Math.sin(t * 10) * 1;
    body.position.y = Math.max(0, bob);
    flames.forEach((f, i) => {
      f.scale.y = 1 + Math.sin(t * 18 + i * 2) * 0.3 + (i === 2 ? 0.4 : 0);
      f.rotation.z = Math.sin(t * 9 + i) * 0.15;
    });
    embers.forEach((e, i) => {
      const ph = (t * 1.5 + i / 3) % 1;
      e.visible = !s.frozen;
      e.position.set(Math.sin(i * 2.3 + t) * 6, 20 + ph * 14, Math.cos(i * 1.7 + t) * 4);
      e.scale.setScalar(0.9 * (1 - ph) + 0.1);
    });
    h.visible = !s.frozen;
    for (const e of eyes) e.look.rotation.z = Math.sin(t * 3) * 0.1;
  };
}

function buildBurr(b) {
  const core = grp(b, 0, 11, 0);
  const coreG = geo('burrCore', () => gradient(new THREE.IcosahedronGeometry(9, 3), [[0, '#4a1d70'], [1, '#d6b0ff']]));
  part(core, coreG, M.vc('burr', { roughness: 0.55, sheen: 1, sheenColor: '#e8c8ff' }));
  // Spikes on the vertices of an icosphere (instanced).
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const dirs = [];
  const p = ico.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    if (!dirs.some((d) => d.distanceTo(v) < 1e-3)) dirs.push(v.clone());
  }
  const spikeG = geo('burrSpike', () => new THREE.ConeGeometry(1.9, 6.5, 10).translate(0, 3.25, 0));
  const sm = mat('burrSpike', { color: '#b98ae6', roughness: 0.35, clearcoat: 0.8 }, true);
  const inst = new THREE.InstancedMesh(spikeG, sm, dirs.length);
  inst.castShadow = true;
  const q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  dirs.forEach((d, i) => {
    q.setFromUnitVectors(up, d);
    m4.compose(d.clone().multiplyScalar(7.8), q, new THREE.Vector3(1, 1, 1));
    inst.setMatrixAt(i, m4);
  });
  core.add(inst);
  const face = grp(b, 0, 11, 0);
  eyePair(face, 2.7, 8.4, 1.2, 3.2, { brow: 1.4 }, 0.3);
  mouthArc(face, 2, 0.5, 1.6, 9.4, -3.6, M.out(), true);
  return (t, s) => {
    core.rotation.z = -(s.roll || 0);
    core.rotation.y = Math.sin(t * 2) * 0.15;
    face.position.y = 11 + Math.sin(t * 5) * 0.4;
  };
}

function buildGumdrop(b) {
  const body = grp(b);
  const c = '#ff4f8b';
  const g = geo('gumdropBody', () => gradient(new THREE.LatheGeometry([
    [0, 2.2], [9.5, 2.2], [11.3, 3.6], [11.6, 7], [10.6, 12], [8.4, 16.8], [5, 20.6], [0, 22],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 48), [[0, shade(c, -0.3)], [0.6, c], [1, shade(c, 0.45)]]));
  part(body, g, M.vc('gumdrop', { roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12, sheen: 1, sheenColor: '#ffd6e6', emissive: '#ff2f70', emissiveIntensity: 0.12 }));
  // Sugar crystals.
  const sugar = new THREE.InstancedMesh(geo('sugar', () => new THREE.BoxGeometry(1, 1, 1)), mat('sugar', { color: '#fff4f8', roughness: 0.3, clearcoat: 1 }, true), 46);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4, y = 4 + ((i * 7.3) % 16);
    const f = (y - 2.2) / 20;
    const r = 11.4 * Math.sqrt(Math.max(0.02, 1 - f * f)) + 0.2;
    if (Math.cos(a) > 0.55 && y > 6 && y < 15) continue; // keep the face clear
    q.setFromEuler(e.set(i, i * 1.3, i * 0.7));
    m4.compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.9 + (i % 3) * 0.2));
    sugar.setMatrixAt(i, m4);
  }
  sugar.castShadow = false;
  body.add(sugar);
  const feet = [1, -1].map((s) => part(b, SPH_M(), M.white(), 0, 1.6, s * 5, 3.8, 2, 3));
  const eyes = eyePair(body, 2.8, 9.4, 12, 3.5, {}, 0.3);
  mouthArc(body, 2.4, 0.5, 2.2, 10.6, 7.6);
  return (t) => {
    const step = Math.sin(t * 12);
    feet[0].position.x = step * 2.2;
    feet[1].position.x = -step * 2.2;
    feet[0].position.y = 1.6 + Math.max(0, step) * 1;
    feet[1].position.y = 1.6 + Math.max(0, -step) * 1;
    body.position.y = Math.abs(step) * 0.7;
    body.rotation.x = step * 0.05;
  };
}

function buildCloudlet(b) {
  const root = grp(b, 0, 12, 0);
  const puffs = [[-8, 0, 0, 7], [-2, 6, 0, 7.2], [7, 3, 0, 7], [0, 1, 4.5, 6.4], [0, 1, -4.5, 6.4], [-6, 3, -3.5, 5.6], [5, 0, 3.5, 5.2], [-5, 2, 4, 5]];
  const cm = M.vc('cloud', { roughness: 0.9, sheen: 1, sheenColor: '#ffffff', sheenRoughness: 0.6 }, true);
  puffs.forEach(([x, y, z, r], i) => {
    const g = geo('cloudPuff' + i, () => {
      const s = new THREE.SphereGeometry(r, 24, 14).translate(x, y, z);
      return gradient(s, [[0, '#5e638c'], [0.55, '#a3a8cc'], [1, '#eef0fb']], -7, 13);
    });
    part(root, g, cm);
  });
  eyePair(root, 2.4, 11.4, 2.4, 3.3, { lid: 0.3, lidColor: '#8f94bb', brow: 1 }, 0.3);
  mouthArc(root, 1.8, 0.45, 1.8, 12.3, -1.6, M.out(), true);
  // Rain drops.
  const dropG = lathe('drop', [[0, -1], [0.7, -0.8], [1, 0], [0.6, 1.2], [0, 2.6]], 12);
  const dm = mat('rainDrop', { color: '#8ae8ff', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85, emissive: '#4fc8ff', emissiveIntensity: 0.6 }, true);
  const drops = [0, 1, 2, 3].map((i) => {
    const d = part(root, dropG, dm, -6 + i * 4, -6, (i % 2 ? 1 : -1) * 2);
    d.castShadow = false;
    return d;
  });
  const bolt = part(root, extrude('cloudBolt', () => shapeFrom([[0, -6], [-2.4, -10.5], [0.6, -10.5], [-1.4, -17.5], [3.4, -9], [0.4, -9], [2, -6]]), 1.2, 0.4, 2), M.glow('#ffe14a', 4), 1, 0, 0);
  bolt.castShadow = false;
  return (t) => {
    root.position.y = 12 + Math.sin(t * 2) * 0.8;
    drops.forEach((d, i) => {
      const ph = (t * 1.6 + i * 0.27) % 1;
      d.position.y = -6 - ph * 8;
      d.scale.setScalar(ph > 0.85 ? (1 - ph) * 6.6 : 1);
    });
    bolt.visible = Math.sin(t * 7) > 0.6;
  };
}

const ENEMY_BUILD = {
  snoozle: buildSnoozle, moth: buildMoth, beetle: buildBeetle, hopper: buildHopper, glim: buildGlim,
  jelly: buildJelly, imp: buildImp, burr: buildBurr, gumdrop: buildGumdrop, cloudlet: buildCloudlet,
};

/** A dream creature. Origin: bottom centre, facing +X. */
export function createEnemy(type) {
  const build = ENEMY_BUILD[type] || buildSnoozle;
  const [w, h] = ENEMY_SIZE[type] || [24, 24];
  const object = new THREE.Group();
  object.name = 'enemy:' + type;
  const pose = grp(object);
  const body = grp(pose);
  body.scale.setScalar(U);
  const anim = build(body);
  const iw = (w + 6) * U, ih = (h + 6) * U;
  const ice = mesh(geo(`ice${w},${h}`, () => new RoundedBoxGeometry(iw, ih, iw, 3, 0.1)), M.ice(), false);
  ice.position.y = ih / 2;
  ice.renderOrder = 5;
  ice.visible = false;
  object.add(ice);
  let lastT = 0;
  return {
    object,
    update(s = {}) {
      const frozen = !!s.frozen;
      ice.visible = frozen;
      const t = frozen ? lastT : (lastT = s.t || 0);
      pose.rotation.set(0, 0, 0);
      pose.position.set(0, 0, 0);
      pose.scale.set(1, 1, 1);
      if (s.dead) {
        pose.rotation.x = PI;
        pose.position.y = h * U;
      }
      if (s.flat) pose.scale.set(1.3, 0.3, 1.3);
      anim(t, s);
    },
  };
}

// ---------------------------------------------------------------------------
// Bosses
// ---------------------------------------------------------------------------

function buildPillowKing(b) {
  const body = grp(b);
  // A puffy cushion standing up: its face is the big +X side.
  const W = 66, H = 70, D = 92, R = 24;
  const bulge = (x, y, z) => {
    const nx = x / (W / 2), ny = y / (H / 2), nz = z / (D / 2);
    const k = (a, c) => Math.max(0, 1 - a * a) * Math.max(0, 1 - c * c);
    return [x * (1 + 0.24 * k(ny, nz)), y * (1 + 0.1 * k(nx, nz)), z * (1 + 0.07 * k(nx, ny))];
  };
  const pg = geo('pillowBody', () => {
    const g = new RoundedBoxGeometry(W, H, D, 7, R);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = bulge(p.getX(i), p.getY(i), p.getZ(i));
      p.setXYZ(i, x, y, z);
    }
    g.translate(0, H / 2, 0);
    return gradient(g, [[0, '#cfaaee'], [0.6, '#e8d8f6'], [1, '#f3eafb']]);
  });
  part(body, pg, M.vc('pillow', { roughness: 0.75, sheen: 1, sheenColor: '#ffffff', sheenRoughness: 0.4 }));
  // Piping seam around the middle of the cushion (YZ plane at x = 0).
  const seamPts = [];
  const hd = D / 2, hh = H / 2;
  for (let i = 0; i < 4; i++) {
    const cz = (i === 0 || i === 3) ? hd - R : -(hd - R), cy = i < 2 ? hh - R : -(hh - R);
    const a0 = (i * PI) / 2;
    for (let k = 0; k <= 10; k++) {
      const a = a0 + (k / 10) * (PI / 2);
      const [, y, z] = bulge(0, cy + Math.sin(a) * R * 1.01, cz + Math.cos(a) * R * 1.01);
      seamPts.push(new THREE.Vector3(0, y + hh, z));
    }
  }
  const seamCurve = new THREE.CatmullRomCurve3(seamPts, true);
  part(body, geo('pillowSeam', () => new THREE.TubeGeometry(seamCurve, 160, 2.2, 10, true)), M.cloth('#b48ad8'));
  // Stitches around the face.
  const st = M.matte('#b48ad8', 0.8);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    const z = Math.cos(a) * (hd - 10), y = Math.sin(a) * (hh - 9);
    const [x] = bulge(W / 2, y, z);
    const sm = part(body, capsule(0.5, 2.2, 6), st, x + 0.3, y + hh, z);
    sm.rotation.x = -a;
  }
  // Corner tassels.
  for (const [cz, cy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const [, y, z] = bulge(0, cy * (hh - R * 0.3), cz * (hd - R * 0.3));
    const tg = grp(body, 0, y + hh, z);
    part(tg, SPH_M(), M.gold(), 0, 0, 0, 4.4);
    const tas = part(tg, CONE(), M.cloth('#ffcf4a'), 0, -2, cz * 2, 3.4, 10, 3.4);
    tas.rotation.x = PI + cz * 0.6;
  }
  // Face on the +X side.
  const fx0 = (W / 2) * 1.22;
  const eyes = eyePair(body, 10, fx0 - 6, 40, 17, { iris: '#5a2a8a', lid: 0.35, lidColor: '#e6d2f6', brow: 1.4 }, 0.15);
  for (const s of [1, -1]) part(body, SPH_M(), mat('pillowBlush', { color: '#ff9ac8', roughness: 0.6, transparent: true, opacity: 0.6 }, true), fx0 - 3.5, 26, s * 29, 2, 4, 6.5);
  const mouth = grp(body, fx0 - 1.5, 20, 0);
  part(mouth, geo('hemiDown', () => new THREE.SphereGeometry(1, 32, 12, 0, TAU, PI / 2, PI / 2)), mat('pillowMouth', { color: '#7a2348', roughness: 0.5 }, true), 0, 0, 0, 3, 1, 12);
  part(mouth, SPH_M(), mat('tongue', { color: '#ff7aa0', roughness: 0.4, clearcoat: 0.6 }, true), 0.6, -0.65, 0, 2.2, 0.35, 6);
  const cr = crown3d(body, 17, 27, '#ff3d7f', 6);
  cr.position.set(-2, H * 1.08, 0);
  cr.rotation.z = -0.1;
  cr.rotation.x = 0.06;
  const crownGlow = halo('#ffd36a', 70, 0.0);
  crownGlow.position.set(0, 80, 0);
  body.add(crownGlow);
  return (t, s) => {
    const sq = Math.sin(t * 5) * 0.05;
    body.scale.set(1 + sq, 1 - sq, 1 + sq * 0.6);
    for (const e of eyes) {
      e.look.rotation.y = Math.sin(t) * 0.35;
      e.setLid(s.hurt > 0 ? 0 : 0.35);
    }
    mouth.scale.y = s.hurt > 0 ? 8 : s.charging ? 5 + Math.sin(t * 20) : 4;
    crownGlow.material.opacity = s.charging ? 0.4 + 0.2 * Math.sin(t * 15) : 0;
  };
}

function buildGummyGolem(b) {
  const cols = ['#ff4f8b', '#ffd23a', '#4fe08b', '#4fb8ff'];
  const gummy = (c) => mat('gummy' + c, { color: c, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, emissive: c, emissiveIntensity: 0.18, sheen: 0.6, sheenColor: '#ffffff', transmission: 0, thickness: 0 }, true);
  const legs = [1, -1].map((s) => {
    const l = grp(b, 0, 30, s * 20);
    part(l, rbox(26, 30, 22, 8), gummy(cols[s > 0 ? 2 : 3]), 0, -15, 0);
    part(l, rbox(30, 7, 25, 3), gummy(shade(cols[s > 0 ? 2 : 3], -0.2)), 3, -27, 0);
    return [l, s];
  });
  const torso = grp(b, 0, 0, 0);
  const cubes = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (const dx of [-1, 1]) {
    const k = cols[(r + c + (dx > 0 ? 0 : 1)) % 4];
    const cube = part(torso, rbox(23, 19.5, 23, 6, 3), gummy(k), dx * 11.5, 40 + r * 20, (c - 1) * 23.5);
    cubes.push([cube, r, c]);
    // Sugar sparkle highlight.
    if (dx > 0) part(cube, SPH_LO(), mat('gummyHL', { color: '#ffffff', transparent: true, opacity: 0.55, roughness: 0 }, true), 10, 5, -5, 1.2, 2.4, 3.4);
  }
  const arms = [1, -1].map((s) => {
    const sh = grp(b, 0, 86, s * 44);
    part(sh, rbox(15, 32, 15, 6, 3), gummy(cols[s > 0 ? 0 : 1]), 0, -14, 0);
    part(sh, CYL(), M.white(), 0, -36, 0, 1.4, 18, 1.4);
    const lolly = grp(sh, 0, -50, 0);
    const disc = part(lolly, geo('lollyDisc', () => new THREE.CylinderGeometry(1, 1, 1, 40)), [mat('lollyRim', { color: '#ff7ac0', roughness: 0.25, clearcoat: 1 }, true), mat('lollyFace', { map: swirlTex(), roughness: 0.25, clearcoat: 1 }, true), mat('lollyFace', {}, true)], 0, 0, 0, 10, 4, 10);
    disc.rotation.x = PI / 2;
    return [sh, s, lolly];
  });
  const head = grp(b, 0, 103, 0);
  part(head, rbox(40, 38, 44, 12, 4), gummy('#ffd23a'), 0, 0, 0);
  const eyes = eyePair(head, 6.2, 19, 3, 9.5, { brow: 1.4 }, 0.15);
  part(head, rbox(3, 4.5, 20, 1.6, 2), M.out(), 20.5, -8, 0);
  for (const s of [1, -1]) part(head, rbox(4, 5, 5, 2, 2), M.white(), 20.5, -6.3, s * 6.5);
  return (t, s) => {
    const step = Math.sin(t * 4);
    for (const [l, sd] of legs) { l.position.y = 30 + Math.max(0, sd * step) * 4; l.rotation.z = sd * step * 0.12; }
    for (const [cube, r, c] of cubes) cube.position.y = 40 + r * 20 + Math.sin(t * 3 + c + r) * 1.5;
    for (const [sh, sd, lolly] of arms) {
      const sw = s.charging ? Math.sin(t * 14) * 0.9 : Math.sin(t * 3) * 0.5;
      sh.rotation.x = -sd * (0.35 + Math.sin(t * 3) * 0.2);
      sh.rotation.z = sw * sd;
      lolly.rotation.z = 0;
      lolly.children[0].rotation.y = t * 4;
    }
    head.rotation.y = Math.sin(t * 1.3) * 0.12;
    for (const e of eyes) e.look.rotation.y = Math.sin(t) * 0.4;
  };
}

function buildClockOwl(b) {
  const body = grp(b);
  const bg = geo('owlBody', () => gradient(new THREE.SphereGeometry(1, 48, 36).scale(32, 44, 36).translate(0, 46, 0), [[0, '#7a4d24'], [0.5, '#b8874a'], [1, '#e8c88c']]));
  part(body, bg, M.vc('owl', { roughness: 0.75, sheen: 1, sheenColor: '#ffe6b8', sheenRoughness: 0.5 }));
  // Chest feathers: rows of scalloped plates.
  const fm = mat('owlChest', { color: '#f0d8a8', roughness: 0.8, sheen: 1, sheenColor: '#ffffff' }, true);
  for (let r = 0; r < 4; r++) for (let k = -2; k <= 2; k++) {
    const y = 14 + r * 7, z = k * 7 + (r % 2) * 3.5;
    if (Math.abs(z) > 17) continue;
    const yy = (y - 46) / 44, zz = z / 36;
    const x = 32 * Math.sqrt(Math.max(0, 1 - yy * yy - zz * zz));
    if (y > 20 && y < 42 && Math.abs(z) < 16) continue; // clock goes here
    part(body, SPH_LO(), fm, x - 1, y, z, 2.5, 3.5, 4);
  }
  // Chest clock with a turning gear.
  const clock = grp(body, 28.5, 31, 0);
  clock.rotation.z = -0.25;
  const gear = grp(clock);
  const gearG = extrude('owlGear', () => gearShape(14, 21, 18, 0), 3, 0.8, 2);
  const gm = part(gear, gearG, M.brass());
  gm.rotation.y = PI / 2;
  const face = part(clock, geo('dial', () => new THREE.CylinderGeometry(6.5, 7, 1.2, 40)), [M.gold(), mat('clockFace', { map: clockFaceTex(), roughness: 0.35, clearcoat: 0.8 }, true), M.gold()], 2.8, 0, 0, 2.3, 2.6, 2.3);
  face.rotation.z = -PI / 2;
  const handH = grp(clock, 5.2, 0, 0), handM = grp(clock, 5.5, 0, 0);
  part(handH, rbox(0.8, 9, 2, 0.4, 1), M.out(), 0, 4, 0);
  part(handM, rbox(0.8, 12, 1.4, 0.4, 1), M.out(), 0, 6, 0);
  part(clock, SPH_LO(), M.gold(), 5.8, 0, 0, 1.6);
  // Face: dark discs, monocle eyes, gold rings, beak.
  const eyes = [];
  for (const s of [1, -1]) {
    const eg = grp(body, 24, 66, s * 14);
    eg.rotation.y = -s * 0.35;
    part(eg, SPH_M(), mat('owlDisc', { color: '#4b2e14', roughness: 0.8 }, true), -2, 0, 0, 3, 14, 14);
    const e = makeEye(10, { iris: '#ff8a1f', lid: 0, lidColor: '#8a5a2c', side: s, irisSize: 0.7 });
    eg.add(e.g);
    const ring = part(eg, torus(12, 1.3, TAU, 10, 48), M.gold(), 4.5, 0, 0);
    ring.rotation.y = PI / 2;
    eyes.push(e);
  }
  // Monocle chain.
  const chainC = new THREE.CatmullRomCurve3([new THREE.Vector3(27, 56, 23), new THREE.Vector3(30, 40, 20), new THREE.Vector3(30, 33, 12)]);
  part(body, geo('owlChain', () => new THREE.TubeGeometry(chainC, 20, 0.6, 6)), M.gold());
  const beak = part(body, geo('beak', () => new THREE.ConeGeometry(4.5, 11, 16).translate(0, -5.5, 0)), mat('beak', { color: '#ffb02e', roughness: 0.35, clearcoat: 0.8 }, true), 31, 57, 0);
  beak.rotation.z = 0.35;
  // Ear tufts and brows.
  for (const s of [1, -1]) {
    const tuft = part(body, CONE(), mat('tuft', { color: '#7a4d24', roughness: 0.8, sheen: 1, sheenColor: '#ffd8a0' }, true), 4, 82, s * 16, 6, 24, 4);
    tuft.rotation.x = -s * 0.45;
    tuft.rotation.z = -0.2;
  }
  // Wings: fans of long feathers on both sides.
  const featherG = geo('feather', () => gradient(new THREE.SphereGeometry(1, 20, 12).scale(4, 1, 1).translate(-4, 0, 0), [[0, '#6b4523'], [1, '#d9b170']], -8, 0, 'x'));
  const fmat = M.vc('feather', { roughness: 0.75, sheen: 1, sheenColor: '#ffe0b0' });
  const wings = [1, -1].map((s) => {
    const pv = grp(body, -4, 66, s * 30);
    for (let i = 0; i < 6; i++) {
      const f = part(pv, featherG, fmat, 0, 0, 0, 1 + i * 0.12, 2.6, 4.5);
      f.rotation.z = -1.2 - i * 0.22 + PI;
      f.rotation.x = -s * (0.2 + i * 0.08);
      f.position.set(-i * 1.5, -i * 2, s * i * 0.7);
      f.scale.x = 2.2 + i * 0.25;
    }
    return [pv, s];
  });
  // Talons.
  for (const s of [1, -1]) for (let k = -1; k <= 1; k++) {
    const t = part(body, CONE_LO(), mat('beak', {}, true), 10 + Math.abs(k) * -1.5, 1.5, s * 12 + k * 2.8, 1.5, 6, 1.5);
    t.rotation.z = -PI / 2 + 0.2;
    t.rotation.y = -k * 0.4;
  }
  return (t, s) => {
    const flap = Math.sin(t * (s.flying ? 12 : 3));
    for (const [pv, sd] of wings) { pv.rotation.x = -sd * (0.15 + flap * 0.45); pv.rotation.y = sd * 0.1; }
    gear.rotation.x = t;
    handM.rotation.x = -t * (s.charging ? 12 : 2);
    handH.rotation.x = -t * 0.3;
    for (const e of eyes) {
      e.look.rotation.y = Math.sin(t * 0.7) * 0.4;
      e.setLid(s.hurt > 0 ? 0.6 : 0);
    }
  };
}

function buildThornWitch(b) {
  const root = grp(b);
  // Bramble skirt.
  const skirtG = geo('witchSkirt', () => {
    const g = new THREE.CylinderGeometry(19, 31, 42, 64, 6, true);
    g.translate(0, 21, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
      const a = Math.atan2(z, x);
      const f = 1 - y / 42;
      p.setY(i, y + f * f * 9 * Math.abs(Math.sin(a * 4.5)));
      const rr = 1 + 0.06 * Math.sin(a * 9 + y * 0.3);
      p.setX(i, x * rr);
      p.setZ(i, z * rr);
    }
    g.computeVertexNormals();
    return gradient(g, [[0, '#1d3d22'], [1, '#3e7a3a']]);
  });
  const skirt = part(root, skirtG, M.vc('witchSkirt', { roughness: 0.7, side: THREE.DoubleSide, sheen: 0.6, sheenColor: '#8ad08a' }));
  // Vines spiralling around the skirt.
  const vineM = mat('vine', { color: '#7a3a5a', roughness: 0.5, clearcoat: 0.4 }, true);
  for (let v = 0; v < 3; v++) {
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const f = i / 30, a = v * 2.1 + f * TAU * 0.9;
      const y = 40 - f * 34, r = 19.5 + (1 - y / 42) * 12.5;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    part(root, geo('vine' + v, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 1.3, 8)), vineM);
  }
  const thornG = geo('thornCone', () => new THREE.ConeGeometry(1.1, 4, 8).translate(0, 2, 0));
  const thornM = mat('thornTip', { color: '#d8c890', roughness: 0.4 }, true);
  for (let i = 0; i < 18; i++) {
    const a = i * 1.9, y = 6 + (i * 7) % 30, r = 19 + (1 - y / 42) * 12 + 0.5;
    const th = part(root, thornG, thornM, Math.cos(a) * r, y, Math.sin(a) * r);
    th.lookAt(Math.cos(a) * 100, y, Math.sin(a) * 100);
    th.rotateX(PI / 2);
  }
  // Flowers on the skirt.
  for (const [a, y] of [[0.3, 24], [-0.5, 12], [2.5, 30], [-2.2, 18]]) {
    const r = 19 + (1 - y / 42) * 12 + 1;
    const fl = grp(root, Math.cos(a) * r, y, Math.sin(a) * r);
    for (let k = 0; k < 5; k++) part(fl, SPH_LO(), M.candy('#ff4f8b'), 0, Math.cos(k * 1.256) * 2, Math.sin(k * 1.256) * 2, 1.5);
    part(fl, SPH_LO(), M.glow('#ffd23a', 1), 0.8, 0, 0, 1.2);
    fl.rotation.y = -a;
  }
  // Torso, belt and arms.
  const robe = M.cloth('#5a2a6e');
  part(root, rbox(22, 30, 26, 9, 4), robe, 0, 52, 0);
  part(root, torus(12.5, 1.8, TAU, 8, 40), M.matte('#2a1d3e', 0.5), 0, 40, 0, 0.9, 1, 1.05).rotation.x = PI / 2;
  part(root, rbox(2, 5, 5, 1, 2), M.gold(), 11.5, 40, 0);
  const skin = mat('witchSkin', { color: '#b9e6a8', roughness: 0.55, sheen: 0.6, sheenColor: '#e8ffe0' }, true);
  const arms = [1, -1].map((s) => {
    const sh = grp(root, 0, 62, s * 14);
    part(sh, capsule(4.2, 18, 12), robe, 0, -12, 0);
    const hand = grp(sh, 0, -26, 0);
    part(hand, SPH_M(), skin, 0, 0, 0, 4.6);
    for (let k = 0; k < 4; k++) {
      const f = part(hand, CONE_LO(), skin, 1.5, -2.5, (k - 1.5) * 1.8, 1, 4.5, 1);
      f.rotation.z = PI - 0.4 + k * 0.05;
    }
    const orb = part(hand, SPH_M(), M.glow('#7dff6a', 2.4), 3, -2, 0, 2.6);
    orb.castShadow = false;
    return [sh, s, orb];
  });
  // Head with hooked nose and hair.
  const head = grp(root, 0, 78, 0);
  part(head, SPH(), skin, 0, 0, 0, 13.5, 14.5, 13.5);
  const nose = part(head, geo('witchNose', () => {
    const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(8, 0, 0), new THREE.Vector3(9, -5, 0));
    return taperTube(c, 16, 3, 10, (u) => 1 - u * 0.85);
  }), skin, 12, -1, 0);
  part(nose, SPH_LO(), mat('wart', { color: '#7fb86a', roughness: 0.7 }, true), 6.5, 1.6, 1.8, 0.9);
  const eyes = eyePair(head, 4, 10.5, 3, 5.6, { iris: '#d61f5a', brow: 1.4, glow: 0.4 }, 0.3);
  const mouth = mouthArc(head, 4.5, 0.6, 1.4, 12.4, -6.5);
  const hairM = mat('witchHair', { color: '#3a1d4e', roughness: 0.6, sheen: 1, sheenColor: '#a070d0' }, true);
  part(head, SPH(), hairM, -4, -2, 0, 12, 15, 14.5);
  for (let i = 0; i < 7; i++) {
    const a = PI * 0.6 + (i / 6) * PI * 0.8;
    const c = new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -8, 0), new THREE.Vector3(-3, -14, Math.sin(i) * 3), new THREE.Vector3(-1, -22, Math.sin(i * 2) * 4));
    const strand = part(head, geo('witchStrand', () => taperTube(c, 16, 3, 8, (u) => 1 - u * 0.75)), hairM, Math.cos(a) * 10, -2, Math.sin(a) * 12.5);
    strand.rotation.y = -a + PI;
  }
  // Thorny witch hat with a floppy tip.
  const hat = grp(head, -1, 10, 0);
  hat.rotation.z = 0.08;
  const hatM = mat('witchHat', { color: '#2a1d3e', roughness: 0.65, sheen: 1, sheenColor: '#8a60c0' }, true);
  part(hat, CYL(), hatM, 0, 0, 0, 23, 1.6, 23);
  part(hat, torus(23, 1, TAU, 8, 48), hatM, 0, 0, 0).rotation.x = PI / 2;
  const h1 = grp(hat, 0, 0.5, 0);
  part(h1, geo('hatCone1', () => new THREE.CylinderGeometry(7, 12, 14, 32).translate(0, 7, 0)), hatM);
  part(h1, torus(11.4, 1.8, TAU, 8, 40), M.cloth('#ff4f8b'), 0, 2.4, 0).rotation.x = PI / 2;
  part(h1, SPH_M(), M.glow('#ff4f8b', 1.4), 11.8, 2.4, 0, 2.4, 2, 1.4);
  const h2 = grp(h1, 0, 13.5, 0);
  part(h2, geo('hatCone2', () => new THREE.CylinderGeometry(3.6, 7.2, 12, 28).translate(0, 6, 0)), hatM);
  const h3 = grp(h2, 0, 11.5, 0);
  part(h3, geo('hatCone3', () => new THREE.ConeGeometry(3.8, 13, 24).translate(0, 6.5, 0)), hatM);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    const th = part(h1, thornG, thornM, Math.cos(a) * 9.5, 8, Math.sin(a) * 9.5, 0.9);
    th.lookAt(Math.cos(a) * 100, 8, Math.sin(a) * 100);
    th.rotateX(PI / 2);
  }
  return (t, s) => {
    const bob = Math.sin(t * 2) * 3;
    root.position.y = 2 + bob;
    skirt.rotation.y = Math.sin(t * 4) * 0.05;
    skirt.scale.set(1 + Math.sin(t * 4) * 0.03, 1, 1 - Math.sin(t * 4) * 0.03);
    for (const [sh, sd, orb] of arms) {
      sh.rotation.x = -sd * (0.45 + Math.sin(t * 3 + sd) * 0.3);
      sh.rotation.z = s.charging ? 1.2 + Math.sin(t * 20) * 0.1 : 0.2;
      orb.visible = !!s.charging;
      orb.scale.setScalar(2.6 + Math.sin(t * 18) * 0.6);
    }
    h2.rotation.z = 0.35 + Math.sin(t * 2) * 0.15;
    h3.rotation.z = 0.6 + Math.sin(t * 2 + 0.6) * 0.25;
    mouth.scale.y = s.hurt > 0 ? -1 : 1;
    for (const e of eyes) e.look.rotation.y = Math.sin(t * 1.4) * 0.3;
  };
}

function buildJellyQueen(b) {
  const root = grp(b);
  const bell = grp(root, 0, 40, 0);
  const bellG = geo('queenBell', () => gradient(new THREE.LatheGeometry([
    [0, 22], [30, 16], [46, 6], [52, 0.5], [55, 3], [56, 14], [53.5, 30], [46, 46], [34, 59], [18, 67], [0, 70],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 64), [[0, '#6e3cdc'], [0.45, '#78c8ff'], [1, '#f4fbff']]));
  const bm = part(bell, bellG, M.vc('queenBell', {
    roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.72, emissive: '#5a8cff', emissiveIntensity: 0.28,
    side: THREE.DoubleSide, sheen: 0.6, sheenColor: '#ffffff', iridescence: 0.6,
  }));
  bm.renderOrder = 2;
  const organ = part(bell, SPH_M(), M.glow('#ffd84a', 1.5), -4, 32, 0, 12, 7, 12);
  organ.castShadow = false;
    part(bell, SPH_LO(), mat('queenShine', { color: '#ffffff', transparent: true, opacity: 0.5, roughness: 0 }, true), 12, 60, 24, 6, 2, 4).rotation.x = 0.6;
  // Scalloped frill.
  const frillM = mat('queenFrill', { color: '#c08cff', roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.85, emissive: '#8a5aff', emissiveIntensity: 0.35 }, true);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    part(bell, SPH_S(), frillM, Math.cos(a) * 54, 1, Math.sin(a) * 54, 8, 4.5, 8).rotation.y = -a;
  }
  // Pearl necklace on the bell.
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU;
    part(bell, SPH_LO(), M.white(), Math.cos(a) * 54.8, 10 + Math.sin(a * 3) * 0.1, Math.sin(a) * 54.8, 2);
  }
  const eyes = eyePair(bell, 7.5, 50, 24, 16, { lid: 0.2, lidColor: '#7aa8ff', brow: 1.5 }, 0.3);
  mouthArc(bell, 6, 1, 2, 54, 13, mat('queenLip', { color: '#5a1d7a', roughness: 0.4 }, true));
  const cr = crown3d(bell, 15, 22, '#4fe0ff', 5);
  cr.position.set(0, 68, 0);
  // Tentacles.
  const tm = mat('queenTent', { color: '#ff96e6', roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.88, emissive: '#ff5ad0', emissiveIntensity: 0.3 }, true);
  const tents = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.2;
    const base = grp(root, Math.cos(a) * 34, 42, Math.sin(a) * 34);
    tents.push(chain(base, 6, 6.8, 3.4, tm, 0.84));
  }
  // Charging sparks orbiting the bell.
  const sparks = grp(root, 0, 70, 0);
  for (let i = 0; i < 8; i++) {
    const sp = part(sparks, rbox(14, 2, 2, 0.9, 1), M.glow('#ffff96', 4), 0, 0, 0);
    const a = (i / 8) * TAU;
    sp.position.set(Math.cos(a) * 64, Math.sin(i * 1.7) * 18, Math.sin(a) * 64);
    sp.rotation.y = -a + PI / 2;
    sp.rotation.z = Math.sin(i) * 0.6;
    sp.castShadow = false;
  }
  const aura = halo('#ffffa0', 220, 0.25);
  aura.position.y = 70;
  root.add(aura);
  return (t, s) => {
    const pulse = Math.sin(t * 3);
    bell.scale.set(1 + pulse * 0.045, 1 - pulse * 0.035, 1 + pulse * 0.045);
    tents.forEach((js, i) => js.forEach((j, k) => {
      j.rotation.z = Math.sin(t * 3 + i + k * 0.8) * 0.22;
      j.rotation.x = Math.cos(t * 2.4 + i * 1.3 + k * 0.7) * 0.2;
    }));
    organ.material.emissiveIntensity = (s.charging ? 2.5 : 0.8) + pulse * 0.3;
    sparks.visible = !!s.charging;
    sparks.rotation.y = t * 3;
    aura.visible = !!s.charging;
    for (const e of eyes) e.look.rotation.y = Math.sin(t) * 0.35;
  };
}

function buildStormRam(b) {
  const root = grp(b);
  const puffs = [[-40, 40, 0, 22], [-18, 62, 0, 26], [12, 66, 0, 26], [38, 46, 0, 22], [10, 30, 0, 26], [-22, 28, 0, 24],
    [-12, 46, 20, 22], [-12, 46, -20, 22], [18, 48, 18, 21], [18, 48, -18, 21], [-34, 52, 12, 16], [-34, 52, -12, 16]];
  const cm = M.vc('stormCloud', { roughness: 0.92, sheen: 1, sheenColor: '#ffffff', sheenRoughness: 0.6 });
  const cloud = grp(root);
  puffs.forEach(([x, y, z, r], i) => {
    part(cloud, geo('stormPuff' + i, () => gradient(new THREE.SphereGeometry(r, 30, 18).translate(x, y, z), [[0, '#4a4e78'], [0.5, '#9aa0c8'], [1, '#eef0fb']], 4, 92)), cm);
  });
  // Legs with hooves.
  const legs = [];
  for (const [x, z] of [[24, 14], [24, -14], [-24, 14], [-24, -14]]) {
    const l = grp(root, x, 16, z);
    part(l, capsule(4, 9, 10), M.matte('#2a2e50', 0.6), 0, -6, 0);
    part(l, CYL(), mat('hoof', { color: '#1a1530', roughness: 0.3, clearcoat: 1 }, true), 0, -14, 0, 4.8, 4, 4.8);
    legs.push(l);
  }
  // Ram head.
  const head = grp(root, 50, 54, 0);
  const headM = mat('ramHead', { color: '#3a3f66', roughness: 0.5, sheen: 1, sheenColor: '#9aa0e0' }, true);
  part(head, SPH(), headM, 0, 0, 0, 20, 17, 16);
  part(head, SPH_M(), mat('ramMuzzle', { color: '#5a6090', roughness: 0.5 }, true), 15, -7, 0, 10, 8, 10);
  for (const s of [1, -1]) part(head, SPH_LO(), M.out(), 24, -5, s * 3.5, 1.2, 1.6, 1);
  const eyes = eyePair(head, 5, 13, 4, 9, { iris: '#ffe14a', brow: 1.6, glow: 0.8, irisSize: 0.7 }, 0.5);
  // Curled horns: tapered spirals.
  const hornG = geo('ramHorn', () => {
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const f = i / 60, a = PI * 0.35 + f * PI * 1.8;
      const r = 15 - f * 7;
      pts.push(new THREE.Vector3(-Math.cos(a) * r, Math.sin(a) * r, f * 10));
    }
    return taperTube(new THREE.CatmullRomCurve3(pts), 90, 5, 14, (u) => (1 - u * 0.6) * (1 + 0.1 * Math.sin(u * 60)));
  });
  const hornM = mat('ramHorn', { color: '#ffd36a', metalness: 0.5, roughness: 0.32, clearcoat: 0.8 }, true);
  for (const s of [1, -1]) {
    const hg = grp(head, -6, 9, s * 9);
    hg.scale.z = s;
    part(hg, hornG, hornM);
  }
  // Lightning crackle (three variants).
  const bolts = [];
  for (let v = 0; v < 3; v++) {
    const pts = [];
    let x = -10, y = 8, z = 0;
    let seed = v * 13 + 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 6; i++) { pts.push(new THREE.Vector3(x, y, z)); x += (rnd() - 0.5) * 16; y -= 2.2; z += (rnd() - 0.5) * 8; }
    const curve = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) curve.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    const bm = part(root, geo('ramBolt' + v, () => new THREE.TubeGeometry(curve, 40, 1.3, 6)), M.glow('#fff36a', 5));
    bm.castShadow = false;
    bolts.push(bm);
  }
  const hornSparks = grp(head, -6, 18, 0);
  for (let i = 0; i < 6; i++) {
    const sp = part(hornSparks, rbox(8, 1.4, 1.4, 0.6, 1), M.glow('#fff36a', 5), Math.cos(i) * 18, Math.sin(i * 2) * 10, Math.sin(i) * 18);
    sp.rotation.set(i, i * 2, i * 3);
    sp.castShadow = false;
  }
  return (t, s) => {
    cloud.position.y = Math.sin(t * 2) * 1.5;
    head.position.y = 54 + Math.sin(t * 2 + 0.5) * 2;
    head.rotation.z = s.charging ? -0.35 : Math.sin(t * 1.5) * 0.06;
    legs.forEach((l, i) => { l.rotation.z = Math.sin(t * 8 + i * PI) * 0.25 * (s.charging ? 2 : 0.4); });
    const on = Math.sin(t * 6) > 0.3 || s.charging;
    const v = Math.floor(t * 20) % 3;
    bolts.forEach((bm, i) => { bm.visible = on && i === v; });
    hornSparks.visible = !!s.charging && Math.floor(t * 30) % 2 === 0;
    hornSparks.rotation.y = t * 7;
    for (const e of eyes) e.look.rotation.y = Math.sin(t) * 0.2;
  };
}

function buildMagmaWyrm(b) {
  const root = grp(b);
  const lava = mat('lava', { map: lavaTex(), emissiveMap: lavaTex(), emissive: '#ffffff', emissiveIntensity: 1.1, roughness: 0.55, color: '#ffffff' });
  const crust = mat('crust', { color: '#3a0d08', roughness: 0.6, clearcoat: 0.3 }, true);
  // Lava pool.
  const pool = part(root, CYL(), M.glow('#ff6a1f', 1.6), 0, 0.4, 0, 46, 1, 34);
  pool.castShadow = false;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    part(root, geo('rock', () => new THREE.DodecahedronGeometry(1, 0)), crust, Math.cos(a) * 46, 2, Math.sin(a) * 34, 6 + (i % 3) * 2, 4, 6).rotation.y = i;
  }
  const segs = [];
  let lavaMesh = null;
  for (let i = 0; i < 8; i++) {
    const r = 18 - i * 0.8;
    const sg = grp(root);
    const sp = part(sg, SPH(), lava, 0, 0, 0, r, r * 0.92, r * 0.9);
    if (i === 0) lavaMesh = sp;
    sp.rotation.y = i * 1.3;
    const sc = part(sg, CONE(), crust, -r * 0.35, r * 0.75, 0, r * 0.3, r * 0.75, r * 0.22);
    sc.rotation.z = 0.5;
    segs.push([sg, i, r]);
  }
  // Head.
  const head = grp(root);
  const headLava = mat('lavaHead', { map: lavaTex(), emissiveMap: lavaTex(), emissive: '#ffffff', emissiveIntensity: 0.8, roughness: 0.55, color: '#ff9a7a' });
  part(head, SPH(), headLava, 0, 2, 0, 22, 16, 17);
  const upper = grp(head, 8, 0, 0);
  part(upper, SPH(), headLava, 12, 1, 0, 16, 7.5, 12);
  for (const s of [1, -1]) part(upper, SPH_LO(), M.glow('#ffd25a', 3), 25, 4, s * 4, 1.3, 1, 1.1);
  const jaw = grp(head, 4, -4, 0);
  part(jaw, SPH(), headLava, 14, -2, 0, 15, 5, 10.5);
  const mouthGlow = part(head, SPH_M(), M.glow('#ffd25a', 3.5), 14, -3, 0, 12, 3, 8);
  mouthGlow.castShadow = false;
  for (let k = 0; k < 4; k++) for (const s of [1, -1]) {
    const tooth = part(upper, CONE_LO(), M.white(), 6 + k * 5, -5.5, s * (8 - k * 1.2), 1.2, 3.4, 1.2);
    tooth.rotation.z = PI;
  }
  const eyes = eyePair(head, 6, 10, 9, 10, { iris: '#ffe14a', brow: 1.8, glow: 1.2, irisSize: 0.7 }, 0.55);
  for (let i = 0; i < 3; i++) {
    const sp = part(head, CONE(), crust, -12 + i * 8, 14 - i * 1.5, 0, 3.4, 15 + i * 2, 2.4);
    sp.rotation.z = 0.7;
  }
  for (const s of [1, -1]) {
    const hn = part(head, geo('wyrmHorn', () => {
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(-10, 6, 0), new THREE.Vector3(-18, 2, 0));
      return taperTube(c, 16, 3.4, 10, (u) => 1 - u * 0.9);
    }), crust, -4, 10, s * 11);
    hn.rotation.x = -s * 0.4;
  }
  const breath = halo('#ffb02e', 70, 0.7);
  breath.position.set(34, -2, 0);
  head.add(breath);
  const glow = halo('#ff5a12', 180, 0.18);
  glow.position.y = 50;
  root.add(glow);
  return (t, s) => {
    for (const [sg, i, r] of segs) {
      sg.position.set(Math.sin(t * 2 + i * 0.6) * 14 - i * 6, i * 13 + 4, 0);
      sg.rotation.z = Math.cos(t * 2 + i * 0.6) * 0.25;
    }
    head.position.set(Math.sin(t * 2 + 8 * 0.6) * 14 - 8 * 6 + 10, 8 * 13 + 10, 0);
    head.rotation.z = Math.sin(t * 2 + 4.8) * 0.12 + (s.charging ? 0.15 : 0);
    jaw.rotation.z = s.charging ? -0.55 - Math.sin(t * 20) * 0.05 : -0.08 - Math.max(0, Math.sin(t * 1.5)) * 0.12;
    mouthGlow.scale.y = s.charging ? 7 : 3;
    breath.visible = !!s.charging;
    breath.scale.setScalar(60 + Math.sin(t * 25) * 10);
    lavaMesh.material.emissiveIntensity = 1.0 + Math.sin(t * 3) * 0.25 + (s.charging ? 1 : 0);
    lavaMesh.material.map.offset.x = t * 0.02;
  };
}

function buildNightmareKing(b) {
  const root = grp(b);
  // Cloak.
  const prof = [[64, 0], [60, 12], [54, 32], [46, 56], [38, 78], [30, 94], [20, 102], [10, 106]];
  const cloakG = geo('nkCloak', () => gradient((() => {
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 96);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
      const a = Math.atan2(z, x);
      const k = 1 + 0.07 * Math.sin(a * 13) * Math.max(0, 1 - y / 100);
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    g.computeVertexNormals();
    return g;
  })(), [[0, '#07020f'], [0.6, '#1a0b30'], [1, '#2a1446']]));
  const cloakM = M.vc('nkCloak', { roughness: 0.65, side: THREE.DoubleSide, sheen: 1, sheenColor: '#8a4aff', sheenRoughness: 0.45 });
  const cloak = grp(root);
  part(cloak, cloakG, cloakM);
  const cloakR = (y) => {
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
      if (y >= y0 && y <= y1) return r0 + ((y - y0) / (y1 - y0)) * (r1 - r0);
    }
    return 10;
  };
  // Tattered hem.
  const tatters = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const tt = grp(cloak, Math.cos(a) * 62, 3, Math.sin(a) * 62);
    tt.rotation.y = -a;
    const c = part(tt, CONE(), mat('nkTatter', { color: '#0a0314', roughness: 0.7, sheen: 1, sheenColor: '#6a3acf' }, true), 0, 0, 0, 5, 12, 2.5);
    c.rotation.z = PI;
    tatters.push(tt);
  }
  // Eyes in the darkness of the cloak.
  const cloakEyes = [];
  for (let i = 0; i < 6; i++) {
    const ex = Math.sin(i * 2.1) * 40, ey = 20 + (i % 3) * 22;
    const a = (ex / 55) * 1.2;
    const r = cloakR(ey) + 1;
    const e = makeEye(6, { iris: '#ff2f6a', glow: 1.5, irisSize: 0.6 });
    e.g.position.set(Math.cos(a) * r - 2, ey, Math.sin(a) * r);
    e.g.rotation.y = -a;
    cloak.add(e.g);
    cloakEyes.push([e, i]);
  }
  // Collar of dark spikes.
  for (let i = 0; i < 7; i++) {
    const a = PI * 0.55 + (i / 6) * PI * 0.9;
    const sp = part(root, CONE(), mat('nkCollar', { color: '#1a0b30', roughness: 0.4, clearcoat: 0.8, emissive: '#3a1070', emissiveIntensity: 0.4 }, true), Math.cos(a) * 18, 100, Math.sin(a) * 18, 5, 34 - Math.abs(i - 3) * 4, 3);
    sp.rotation.z = Math.cos(a) * 0.5;
    sp.rotation.x = -Math.sin(a) * 0.5;
  }
  // Shoulder pauldrons.
  for (const s of [1, -1]) {
    const pd = grp(root, 0, 98, s * 30);
    part(pd, SPH_M(), mat('nkPauldron', { color: '#2a1446', roughness: 0.3, metalness: 0.6, clearcoat: 1 }, true), 0, 0, 0, 13, 10, 13);
    for (let k = 0; k < 3; k++) {
      const sp = part(pd, CONE(), mat('nkSpike', { color: '#c05aff', roughness: 0.2, emissive: '#8a2aff', emissiveIntensity: 0.6 }, true), (k - 1) * 7, 6, s * 4, 2.4, 10, 2.4);
      sp.rotation.x = -s * 0.5;
    }
  }
  // Skeletal claws from the cloak.
  const handM = mat('nkHand', { color: '#d8d2f0', roughness: 0.45, clearcoat: 0.5 }, true);
  const hands = [1, -1].map((s) => {
    const h = grp(root, 26, 54, s * 40);
    part(h, SPH_M(), handM, 0, 0, 0, 5, 4, 5);
    for (let k = 0; k < 4; k++) {
      const f = part(h, capsule(1.1, 7, 8), handM, 4, -2, (k - 1.5) * 2.6);
      f.rotation.z = -1.1 - k * 0.1;
    }
    return [h, s];
  });
  // Masked face.
  const face = grp(root, 6, 110, 0);
  const maskG = geo('nkMask', () => gradient(new THREE.SphereGeometry(1, 48, 32).scale(21, 26, 23), [[0, '#8a82b8'], [1, '#dcd8f0']]));
  part(face, maskG, M.vc('nkMask', { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }));
  const pupils = [];
  for (const s of [1, -1]) {
    const slit = part(face, SPH_M(), mat('nkSlit', { color: '#12061f', roughness: 0.4 }, true), 18.5, 5, s * 9, 3, 3.6, 7);
    slit.rotation.x = s * 0.35;
    const p = part(face, SPH_M(), mat('nkPupil', { color: '#ff2f6a', emissive: '#ff2f6a', emissiveIntensity: 3, roughness: 0.2 }, true), 21, 5, s * 9, 1.6, 2.4, 2.4);
    p.castShadow = false;
    pupils.push(p);
  }
  const zz = [];
  for (let i = 0; i <= 6; i++) zz.push(new THREE.Vector3(19 - Math.abs(i - 3) * 0.7, -12 + (i % 2 ? -2.6 : 0), -10 + i * 3.4));
  const zc = new THREE.CurvePath();
  for (let i = 0; i < zz.length - 1; i++) zc.add(new THREE.LineCurve3(zz[i], zz[i + 1]));
  part(face, geo('nkMouth', () => new THREE.TubeGeometry(zc, 36, 0.9, 6)), mat('nkSlit', {}, true));
  const cr = crown3d(face, 18, 30, '#a04fff', 7);
  cr.position.set(-2, 22, 0);
  // Orbiting nightmare orbs.
  const orbs = [];
  for (let i = 0; i < 3; i++) {
    const o = grp(root);
    const core = part(o, SPH_M(), M.glow('#c05aff', 3), 0, 0, 0, 6);
    core.castShadow = false;
    part(o, SPH_LO(), M.glow('#ffffff', 2), 0, 0, 0, 2.6).castShadow = false;
    o.add(halo('#c05aff', 34, 0.6));
    orbs.push(o);
  }
  const aura = halo('#a040ff', 260, 0.0);
  aura.position.y = 70;
  root.add(aura);
  return (t, s) => {
    cloak.scale.set(1 + Math.sin(t * 2) * 0.03, 1, 1 + Math.cos(t * 2) * 0.03);
    tatters.forEach((tt, i) => { tt.rotation.z = Math.sin(t * 4 + i) * 0.25; });
    for (const [e, i] of cloakEyes) {
      const open = s.charging ? 1 : Math.max(0, Math.sin(t * 1.5 + i * 1.3));
      e.g.visible = open > 0.15;
      e.g.scale.set(0.4 + open * 0.6, Math.max(0.05, open), 0.4 + open * 0.6);
      e.look.rotation.y = Math.sin(t + i) * 0.5;
    }
    for (const p of pupils) p.material.emissive.set(s.hurt > 0 ? '#ffffff' : '#ff2f6a');
    face.rotation.z = Math.sin(t * 1.2) * 0.05;
    face.position.y = 110 + Math.sin(t * 2) * 1.5;
    for (const [h, sd] of hands) { h.position.y = 54 + Math.sin(t * 3 + sd) * 4; h.rotation.x = sd * Math.sin(t * 2) * 0.3; }
    orbs.forEach((o, i) => {
      const a = t * 1.8 + (i * TAU) / 3;
      o.position.set(Math.cos(a) * 70, 70 + Math.sin(a * 2) * 10, Math.sin(a) * 50);
      o.scale.setScalar(s.charging ? 1.4 : 1);
    });
    aura.material.opacity = s.charging ? 0.35 + Math.sin(t * 12) * 0.1 : 0;
  };
}

const BOSS_BUILD = {
  pillowKing: buildPillowKing, gummyGolem: buildGummyGolem, clockOwl: buildClockOwl, thornWitch: buildThornWitch,
  jellyQueen: buildJellyQueen, stormRam: buildStormRam, magmaWyrm: buildMagmaWyrm, nightmareKing: buildNightmareKing,
};

/** A boss. Origin: bottom centre, facing +X. */
export function createBoss(kind) {
  const build = BOSS_BUILD[kind] || buildPillowKing;
  const object = new THREE.Group();
  object.name = 'boss:' + kind;
  const pose = grp(object);
  const body = grp(pose);
  body.scale.setScalar(U);
  const anim = build(body);
  // Per-instance material copies so hurt flashes, charging glow and the
  // death fade do not leak into other instances.
  const clones = new Map();
  const cl = (m) => {
    if (!m || !m.isMaterial) return m;
    let c = clones.get(m);
    if (!c) { c = m.clone(); clones.set(m, c); }
    return c;
  };
  body.traverse((o) => {
    if (o.isMesh || o.isSprite) o.material = Array.isArray(o.material) ? o.material.map(cl) : cl(o.material);
  });
  const mats = [...clones.values()].filter((m) => m.emissive);
  const base = mats.map((m) => ({ e: m.emissive.clone(), i: m.emissiveIntensity, o: m.opacity, tr: m.transparent }));
  const sprites = [...clones.values()].filter((m) => m.isSpriteMaterial);
  const warn = new THREE.Color('#ff3a2a');
  const white = new THREE.Color('#fff0f0');
  let fading = false;
  return {
    object,
    update(s = {}) {
      const t = s.t || 0;
      const flash = s.hurt > 0 && Math.floor(s.hurt * 20) % 2 === 1;
      const k = s.charging ? 0.22 + 0.13 * Math.sin(t * 18) : 0;
      mats.forEach((m, i) => {
        const bse = base[i];
        if (flash) {
          m.emissive.copy(white);
          m.emissiveIntensity = 0.35;
        } else if (k > 0) {
          m.emissive.copy(bse.e).multiplyScalar(bse.i).lerp(warn, k);
          m.emissiveIntensity = 1;
        } else {
          m.emissive.copy(bse.e);
          m.emissiveIntensity = bse.i;
        }
      });
      anim(t, s);
      const dead = s.dead || 0;
      pose.rotation.set(0, dead * 3, dead * 0.6);
      pose.scale.setScalar(1 - Math.min(0.4, dead * 0.3));
      if (dead > 0 || fading) {
        fading = dead > 0;
        mats.forEach((m, i) => {
          m.transparent = fading || base[i].tr;
          m.opacity = base[i].o * Math.max(0, 1 - dead);
          m.needsUpdate = true;
        });
        for (const sm of sprites) sm.visible = dead < 0.3;
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

/** Brilliant-cut gem: width S, height h, girdle above centre like the 2D art. */
function gemGeo(key, S, h, seg, extra = false) {
  return geo(key, () => {
    const pts = extra
      ? [[0, -h * 0.5], [S * 0.2, -h * 0.25], [S * 0.5, h * 0.18], [S * 0.43, h * 0.34], [S * 0.3, h * 0.5], [0, h * 0.5]]
      : [[0, -h * 0.5], [S * 0.5, h * 0.18], [S * 0.3, h * 0.5], [0, h * 0.5]];
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg).toNonIndexed();
    g.computeVertexNormals();
    return g;
  });
}
function gemMat(color, glow = 0.55) {
  return mat(`gemM${color}${glow}`, {
    color, roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0, flatShading: true,
    emissive: color, emissiveIntensity: glow, iridescence: 0.5, iridescenceIOR: 1.6, specularIntensity: 1, ior: 2.2,
  }, true);
}

function itemGem(b, size, big) {
  const spin = grp(b);
  const gm = part(spin, gemGeo('gem' + size, size, size * 1.05, 8), gemMat('#4fd8ff'));
  const hl = halo('#4fd8ff', size * 2.6, 0.35);
  b.add(hl);
  const tw = sparkle(size * 0.9);
  tw.position.set(size * 0.3, size * 0.35, size * 0.4);
  b.add(tw);
  let col = null;
  return (s) => {
    const c = s.color || (big ? '#ff4f9a' : '#4fd8ff');
    if (c !== col) {
      col = c;
      gm.material = gemMat(c);
      hl.material = haloMat(c, 0.35);
    }
    spin.rotation.y = s.t * 3;
    spin.rotation.z = Math.sin(s.t * 1.7) * 0.08;
    const ph = (s.t * 0.8) % 1;
    tw.visible = ph < 0.25;
    tw.scale.setScalar(size * 0.9 * (1 - ph * 4) + 0.01);
    tw.material.rotation = s.t * 2;
  };
}

function itemFirewheel(b) {
  const wheel = grp(b);
  const blade = extrude('fireBlade', () => {
    const s = new THREE.Shape();
    s.moveTo(4, 2);
    s.quadraticCurveTo(12, 6, 11, -2);
    s.quadraticCurveTo(8, -1, 4, -2);
    s.closePath();
    return s;
  }, 2.6, 0.7, 2);
  for (let i = 0; i < 8; i++) {
    const bl = part(wheel, blade, M.glow(i % 2 ? '#ffc21a' : '#ff4a12', i % 2 ? 1.1 : 1.3));
    bl.rotation.z = -((i + 1) / 8) * TAU;
  }
  const hub = part(wheel, CYL(), mat('fireHub', { color: '#fff3b0', emissive: '#ffb84a', emissiveIntensity: 0.6, roughness: 0.3, clearcoat: 1 }, true), 0, 0, 0, 5.5, 4, 5.5);
  hub.rotation.x = PI / 2;
  const star = part(wheel, extrude('star5', () => starShape(5, 3.4, 1.4), 1.2, 0.4, 2), M.glow('#ff5a1f', 2.5), 0, 0, 2.6);
  b.add(halo('#ff7a1f', 34, 0.3));
  return (s) => {
    wheel.rotation.z = -s.t * 8;
    star.rotation.z = s.t * 3;
    wheel.rotation.y = Math.sin(s.t * 2) * 0.25;
  };
}

function itemDreamball(b) {
  const shell = part(b, SPH(), mat('dreamShell', { color: '#d6a8ff', transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1, emissive: '#8a4aff', emissiveIntensity: 0.35, iridescence: 1, depthWrite: false }, true), 0, 0, 0, 8);
  shell.renderOrder = 2;
  part(b, SPH_M(), M.glow('#b37bff', 1.4), 0, 0, 0, 4.6).castShadow = false;
  part(b, SPH_LO(), M.glow('#ffffff', 2.5), -1, 1, 1, 2).castShadow = false;
  const rings = [0, 1].map((i) => {
    const r = grp(b);
    part(r, torus(5.6, 0.55, 2.2, 6, 24), M.glow('#ffffff', 2.4)).castShadow = false;
    r.rotation.x = i ? 1.1 : 0.2;
    return r;
  });
  part(b, SPH_LO(), M.hl(), -3.6, 4, 5, 1.3);
  b.add(halo('#b37bff', 32, 0.35));
  return (s) => {
    rings[0].rotation.z = -s.t * 4;
    rings[1].rotation.y = s.t * 5;
  };
}

function itemHoming(b) {
  const g = grp(b);
  const starG = geo('homingStar', () => gradient(extrude('homingStarRaw', () => starShape(5, 10, 4.6), 3.6, 1.4, 3).clone(), [[0, '#2aa8e0'], [1, '#e0fbff']], -10, 10));
  part(g, starG, M.vc('homing', { roughness: 0.2, clearcoat: 1, emissive: '#2aa8e0', emissiveIntensity: 0.7 }));
  for (const sx of [-1, 1]) part(g, SPH_LO(), M.pupil(), sx * 2.5, 0.8, 3.3, 1, 1.6, 0.6);
  part(g, SPH_LO(), mat('homingBlush', { color: '#ff9ac8', roughness: 0.5 }, true), 0, -2.6, 3.2, 1.4, 0.5, 0.5);
  const trail = grp(b);
  part(trail, torus(13, 0.8, 1.2, 6, 24), M.glow('#a0f0ff', 2)).castShadow = false;
  b.add(halo('#4fd8ff', 44, 0.5));
  return (s) => {
    g.rotation.z = -Math.sin(s.t * 3) * 0.3;
    g.rotation.y = Math.sin(s.t * 2) * 0.4;
    trail.rotation.z = -s.t * 5;
  };
}

function itemClock(b) {
  const g = grp(b);
  part(g, torus(8.4, 2.1, TAU, 16, 48), M.gold());
  const face = part(g, geo('itemDial', () => new THREE.CylinderGeometry(7, 7, 1.6, 40)), [M.gold(), mat('clockFace', { map: clockFaceTex(), roughness: 0.35, clearcoat: 0.8 }, true), M.gold()]);
  face.rotation.x = PI / 2;
  part(g, CYL(), M.gold(), 0, 11.2, 0, 2, 3, 2);
  part(g, torus(2.2, 0.7, TAU, 8, 20), M.gold(), 0, 14, 0);
  for (const sx of [-1, 1]) part(g, SPH_M(), M.gold(), sx * 6.5, 8.5, 0, 2.6, 2, 2.2);
  const hand = grp(g, 0, 0, 1);
  part(hand, rbox(5.4, 1, 0.5, 0.25, 1), M.out(), 2.4, 0, 0);
  const hand2 = part(g, rbox(1, 3.8, 0.5, 0.25, 1), M.out(), 0, 1.6, 1.05);
  part(g, SPH_LO(), M.gold(), 0, 0, 1.3, 0.9);
  b.add(halo('#9fe0ff', 38, 0.45));
  return (s) => {
    hand.rotation.z = -s.t * 4;
    g.rotation.y = Math.sin(s.t * 1.5) * 0.35;
    void hand2;
  };
}

function itemLightning(b) {
  const g = grp(b);
  const boltG = geo('itemBolt', () => gradient(extrude('itemBoltRaw', () => shapeFrom([[2, 12], [-7, -1], [-1, -1], [-3, -12], [7, 2], [1, 2]]), 3.2, 1.2, 3).clone(), [[0, '#ffb800'], [1, '#fffbd0']], -12, 12));
  part(g, boltG, M.vc('bolt', { roughness: 0.25, clearcoat: 1, emissive: '#ffb000', emissiveIntensity: 0.7 }));
  b.add(halo('#fff36a', 38, 0.35));
  return (s) => {
    g.rotation.y = Math.sin(s.t * 2) * 0.5;
    g.position.y = Math.sin(s.t * 3) * 1;
  };
}

function itemWaterdrop(b) {
  const g = grp(b);
  const dg = lathe('waterdrop', [[0, -10], [4, -9.5], [6.8, -7.5], [8, -4], [7.8, -1], [6.5, 2.5], [4.5, 5.8], [2.2, 8.8], [0, 11]], 40);
  const d = part(g, dg, mat('waterdrop', { color: '#4fb8ff', transparent: true, opacity: 0.82, roughness: 0.03, clearcoat: 1, emissive: '#1f7ae0', emissiveIntensity: 0.45, ior: 1.33, iridescence: 0.3 }, true));
  d.renderOrder = 2;
  part(g, SPH_M(), M.glow('#c8f0ff', 0.8), 0, -3, 0, 4, 4, 4).castShadow = false;
  part(g, SPH_LO(), M.hl(), -3, 1, 5.5, 1.3, 2.4, 0.8).rotation.z = 0.3;
  b.add(halo('#4fb8ff', 36, 0.5));
  return (s) => {
    g.position.y = Math.sin(s.t * 3) * 1.5;
    g.rotation.y = s.t * 1.5;
  };
}

function itemHeart(b) {
  const g = grp(b);
  const hg = extrude('heart', () => {
    const s = new THREE.Shape();
    s.moveTo(0, -8);
    s.bezierCurveTo(-12, 0, -8, 11, 0, 5);
    s.bezierCurveTo(8, 11, 12, 0, 0, -8);
    return s;
  }, 4, 2.4, 5, 32);
  part(g, hg, mat('heart', { color: '#ff4f7a', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05, emissive: '#e0204f', emissiveIntensity: 0.45, sheen: 0.5, sheenColor: '#ffb0c8' }, true));
  part(g, SPH_LO(), M.hl(), -4, 3.5, 4.4, 2, 1.2, 0.6).rotation.z = 0.5;
  b.add(halo('#ff4f7a', 36, 0.45));
  return (s) => {
    g.position.y = Math.sin(s.t * 4) * 1.2;
    g.scale.setScalar(1 + Math.sin(s.t * 8) * 0.06);
    g.rotation.y = Math.sin(s.t * 1.2) * 0.5;
  };
}

function lollipopModel(parent) {
  const g = grp(parent);
  part(g, CYL(), M.white(), 0, -6, 0, 1, 12, 1);
  const candy = grp(g, 0, 2, 0);
  const disc = part(candy, geo('lollyDisc', () => new THREE.CylinderGeometry(1, 1, 1, 40)), [mat('lollyRim', { color: '#ff7ac0', roughness: 0.25, clearcoat: 1 }, true), mat('lollyFace', { map: swirlTex(), roughness: 0.25, clearcoat: 1 }, true), mat('lollyFace', {}, true)], 0, 0, 0, 7, 3, 7);
  disc.rotation.x = PI / 2;
  part(candy, torus(7, 1.5, TAU, 10, 40), mat('lollyRim', {}, true));
  // Cellophane bow.
  const bow = grp(g, 0, -5.4, 0);
  for (const sx of [-1, 1]) part(bow, CONE_LO(), M.candy('#7ad0ff'), 0, 0, 0, 1.5, 3.4, 0.8).rotation.z = sx * (PI / 2);
  return candy;
}
function itemLollipop(b) {
  const candy = lollipopModel(b);
  return (s) => {
    candy.rotation.z = -s.t * 4;
  };
}

function itemMoonShard(b) {
  const g = grp(b);
  const mg = geo('moonShard', () => {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = PI * 0.3 + (i / 40) * PI * 1.4;
      pts.push([Math.cos(a) * 10, -Math.sin(a) * 10]);
    }
    for (let i = 0; i <= 40; i++) {
      const a = PI * 1.55 - (i / 40) * PI * 1.1;
      pts.push([4 + Math.cos(a) * 8, -Math.sin(a) * 8]);
    }
    const eg = new THREE.ExtrudeGeometry(shapeFrom(pts), { depth: 4, bevelEnabled: true, bevelThickness: 1.8, bevelSize: 1.4, bevelSegments: 4 });
    eg.translate(0, 0, -2);
    eg.computeVertexNormals();
    return gradient(eg, [[0, '#b7a6ff'], [1, '#ffffff']], -10, 10, 'x');
  });
  part(g, mg, M.vc('moonShard', { roughness: 0.3, clearcoat: 1, emissive: '#b8a8ff', emissiveIntensity: 0.35 }));
  const cr = mat('crater', { color: '#a08ce6', roughness: 0.5, emissive: '#8a74e0', emissiveIntensity: 0.5 }, true);
  part(g, SPH_LO(), cr, -6, 2, 3.4, 1.7, 1.7, 0.5);
  part(g, SPH_LO(), cr, -5, -4, 3.4, 1.1, 1.1, 0.4);
  part(g, SPH_LO(), cr, -2, 6.5, 3, 0.9, 0.9, 0.4);
  b.add(halo('#e8e0ff', 40, 0.35));
  const tw = sparkle(10);
  tw.position.set(3, 8, 3);
  b.add(tw);
  return (s) => {
    g.position.y = Math.sin(s.t * 2) * 2;
    g.rotation.z = -Math.sin(s.t) * 0.2;
    g.rotation.y = Math.sin(s.t * 0.8) * 0.5;
    tw.scale.setScalar(6 + Math.sin(s.t * 5) * 4);
  };
}

function itemKey(b) {
  const g = grp(b);
  const gold = M.gold();
  part(g, torus(4.9, 2.1, TAU, 16, 40), gold, 0, 6, 0);
  part(g, CYL(), gold, 0, -6.5, 0, 1.8, 13, 1.8);
  part(g, rbox(4.4, 2.4, 2.6, 0.6, 2), gold, 3.6, -8.2, 0);
  part(g, rbox(3.4, 2.4, 2.6, 0.6, 2), gold, 3.1, -12.2, 0);
  part(g, SPH_M(), gold, 0, -0.4, 0, 2.6, 1.4, 2.6);
  part(g, extrude('star4', () => starShape(5, 2.8, 1.2), 1.4, 0.4, 2), mat('keyGem', { color: '#ff4f9a', emissive: '#ff4f9a', emissiveIntensity: 1.6, roughness: 0.1, clearcoat: 1 }, true), 0, 6, 0);
  b.add(halo('#ffd36a', 50, 0.55));
  const tw = sparkle(9);
  tw.position.set(-4, 10, 4);
  b.add(tw);
  return (s) => {
    g.position.y = Math.sin(s.t * 2.5) * 2;
    g.rotation.z = -Math.sin(s.t * 1.5) * 0.2;
    g.rotation.y = s.t * 1.4;
    tw.scale.setScalar(Math.max(0.01, Math.sin(s.t * 3)) * 10);
  };
}

function itemGiantDiamond(b) {
  const S = 56;
  const rays = new THREE.Mesh(geo('raysPlane', () => new THREE.PlaneGeometry(1, 1)), (() => {
    let m = MAT.get('rays');
    if (!m) { m = new THREE.MeshBasicMaterial({ map: raysTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.22 }); MAT.set('rays', m); }
    return m;
  })());
  rays.scale.setScalar(S * 3.6);
  rays.position.z = -S * 0.6;
  b.add(rays);
  const g = grp(b);
  const dg = gemGeo('giantDiamond', S, S * 0.95, 12, true);
  gradient(dg, [[0, '#b37bff'], [0.35, '#6ab8ff'], [0.7, '#aef4ff'], [1, '#ffffff']]);
  part(g, dg, M.vc('giantDiamond', {
    roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0, flatShading: true, emissive: '#5ab0f0', emissiveIntensity: 0.3,
    iridescence: 1, iridescenceIOR: 1.8, ior: 2.4, specularIntensity: 1,
  }));
  part(g, SPH_M(), M.glow('#dff8ff', 1.2), 0, 2, 0, S * 0.12).castShadow = false;
  b.add(halo('#bff6ff', S * 2.6, 0.3));
  const tws = [0, 1, 2].map((i) => {
    const s = sparkle(14);
    s.position.set([0.2, -0.3, 0.05][i] * S, [0.3, 0.05, -0.2][i] * S, S * 0.45);
    b.add(s);
    return s;
  });
  return (s) => {
    g.position.y = Math.sin(s.t * 1.5) * 3;
    g.rotation.y = s.t * 0.8;
    rays.rotation.z = s.t * 0.3;
    tws.forEach((tw, i) => tw.scale.setScalar(Math.max(0.01, Math.sin(s.t * 3 + i * 2.1)) * 18));
  };
}

function itemSpring(b) {
  part(b, rbox(24, 4, 16, 1.5, 2), mat('springBase', { color: '#5a5f88', roughness: 0.45, metalness: 0.3, clearcoat: 0.6 }, true), 0, 2, 0);
  const coil = grp(b, 0, 4, 0);
  const coilG = geo('springCoil', () => {
    const pts = [];
    for (let i = 0; i <= 120; i++) {
      const f = i / 120, a = f * TAU * 3;
      pts.push(new THREE.Vector3(Math.cos(a) * 6.5, f * 11, Math.sin(a) * 6.5));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 1.1, 8);
  });
  part(coil, coilG, M.silver());
  const pad = part(b, rbox(24, 5, 16, 2, 3), M.candy('#ff4f8b'), 0, 15.5, 0);
  return (s) => {
    const c = s.compress || 0;
    pad.position.y = 15.5 - c * 10;
    coil.scale.y = Math.max(0.05, (13 - c * 10 - 4) / 11);
  };
}

const flagBase = () => geo('flagBase', () => {
  const g = new THREE.PlaneGeometry(21, 14, 14, 4);
  g.translate(10.5, 0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 21;
    p.setY(i, p.getY(i) * (1 - u * 0.92));
  }
  return g;
});
function itemCheckpoint(b) {
  part(b, CYL(), M.silver(), 0, 26, 0, 1.5, 52, 1.5);
  part(b, CYL(), M.matte('#6a5a8a', 0.8), 0, 1, 0, 6, 2, 6);
  part(b, SPH_M(), M.matte('#5a4a7a', 0.8), 0, 2, 0, 4.5, 2.5, 4.5);
  const flagG = flagBase().clone();
  const base = flagBase().attributes.position;
  const flagOn = mat('flagOn', { color: '#ffd23a', roughness: 0.6, emissive: '#ffb000', emissiveIntensity: 0.35, side: THREE.DoubleSide, sheen: 1, sheenColor: '#fff6c0' }, true);
  const flagOff = mat('flagOff', { color: '#8a8fb0', roughness: 0.75, side: THREE.DoubleSide, sheen: 1, sheenColor: '#d0d4f0' }, true);
  const flag = part(b, flagG, flagOff, 1.5, 45, 0);
  const star = part(b, extrude('star5', () => starShape(5, 3.4, 1.4), 1.2, 0.4, 2), M.glow('#ffffff', 1.5), 11, 45.5, 0, 0.9);
  const ballOn = mat('cpBallOn', { color: '#ffd23a', emissive: '#ffc000', emissiveIntensity: 1.8, roughness: 0.2, clearcoat: 1 }, true);
  const ball = part(b, SPH_M(), M.silver(), 0, 54.5, 0, 3);
  const h = halo('#ffd23a', 30, 0.6);
  h.position.y = 54.5;
  b.add(h);
  const p = flagG.attributes.position;
  return (s) => {
    for (let i = 0; i < p.count; i++) {
      const x = base.getX(i), u = x / 21;
      p.setZ(i, Math.sin(s.t * 5 - u * 4) * 2.2 * u);
    }
    p.needsUpdate = true;
    flagG.computeVertexNormals();
    flag.material = s.on ? flagOn : flagOff;
    star.visible = !!s.on;
    star.position.z = Math.sin(s.t * 5 - 2) * 1.1;
    ball.material = s.on ? ballOn : M.silver();
    h.visible = !!s.on;
  };
}

const ITEM_BUILD = {
  gem: (b) => itemGem(b, 12, false),
  bigGem: (b) => itemGem(b, 20, true),
  firewheel: itemFirewheel, dreamball: itemDreamball, homing: itemHoming, clock: itemClock,
  lightning: itemLightning, waterdrop: itemWaterdrop, heart: itemHeart, lollipop: itemLollipop,
  moonShard: itemMoonShard, key: itemKey, giantDiamond: itemGiantDiamond, spring: itemSpring, checkpoint: itemCheckpoint,
};

/**
 * A collectible / interactive item, facing +Z.
 * Anchor: the centre of the item (like the 2D drawItem x, y), except
 *  - 'spring': bottom centre (y = top of the floor tile it stands on),
 *  - 'checkpoint': bottom of the pole (y = top of the floor),
 *  - 'lollipop': centre of the candy is 2 units above (x, y); the stick hangs down (as in 2D).
 */
export function createItem(kind) {
  const object = new THREE.Group();
  object.name = 'item:' + kind;
  const body = grp(object);
  body.scale.setScalar(U);
  const anim = (ITEM_BUILD[kind] || ITEM_BUILD.gem)(body);
  return {
    object,
    update(s = {}) { anim({ t: s.t || 0, color: s.color, on: s.on, compress: s.compress || 0 }); },
  };
}

// ---------------------------------------------------------------------------
// Enemy shots (centred, oriented along velocity where it matters)
// ---------------------------------------------------------------------------

function shotRain(b) {
  const d = part(b, lathe('rainShot', [[0, -4], [1.8, -3.4], [2.6, -1.5], [2.2, 1], [1, 3], [0, 5]], 16), mat('rainDrop', { color: '#8ae8ff', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85, emissive: '#4fc8ff', emissiveIntensity: 0.6 }, true));
  d.rotation.z = PI / 2; // tip along -X (trailing), body leads +X
  return () => {};
}
function shotThorn(b) {
  const g = grp(b);
  const c = part(g, geo('thornShot', () => new THREE.ConeGeometry(3.2, 15, 6).toNonIndexed().rotateZ(-PI / 2).translate(1, 0, 0)), mat('thornShot', { color: '#3e7a3a', roughness: 0.4, clearcoat: 0.7, flatShading: true }, true));
  for (let i = 0; i < 3; i++) {
    const br = part(g, CONE_LO(), mat('thornTip', { color: '#d8c890', roughness: 0.4 }, true), -2 - i * 1.5, 0, 0, 0.7, 2.6, 0.7);
    br.rotation.x = (i * TAU) / 3;
    br.rotation.z = 0.8;
  }
  void c;
  return (s) => { g.rotation.x = s.t * 10; };
}
function shotGear(b) {
  const g = grp(b);
  part(g, extrude('gearShot', () => gearShape(8, 8.5, 6.2, 2.2), 3, 0.6, 2), M.brass());
  return (s) => { g.rotation.z = -s.t * 6; };
}
function shotFire(b) {
  const core = part(b, SPH_M(), M.glow('#fff0b0', 2), 0, 0, 0, 3.4);
  core.castShadow = false;
  const mid = part(b, SPH_M(), mat('fireMid', { color: '#ff8a1f', emissive: '#ff5a10', emissiveIntensity: 1.6, transparent: true, opacity: 0.7, depthWrite: false }), 0, 0, 0, 6);
  mid.castShadow = false;
  const tail = part(b, geo('fireTail', () => new THREE.ConeGeometry(1, 1, 16).rotateZ(PI / 2).translate(-0.5, 0, 0)), mat('fireTail', { color: '#ff5a12', emissive: '#ff3a00', emissiveIntensity: 1.4, transparent: true, opacity: 0.65, depthWrite: false }), -2, 0, 0, 12, 5.5, 5.5);
  tail.castShadow = false;
  b.add(halo('#ff8a1f', 26, 0.45));
  return (s) => {
    const f = 1 + Math.sin(s.t * 30) * 0.12;
    mid.scale.setScalar(6 * f);
    tail.scale.set(12 * (2 - f), 5.5, 5.5);
  };
}
function shotGlowBall(color) {
  return (b) => {
    part(b, SPH_M(), M.glow('#ffffff', 1.8), 0, 0, 0, 2.4).castShadow = false;
    const c = part(b, SPH_M(), mat('shotShell' + color, { color, emissive: color, emissiveIntensity: 1.5, transparent: true, opacity: 0.75, depthWrite: false }), 0, 0, 0, 5.5);
    c.castShadow = false;
    b.add(halo(color, 26, 0.45));
    const tw = sparkle(16, color);
    b.add(tw);
    return (s) => {
      c.scale.setScalar(5.5 + Math.sin(s.t * 20) * 0.6);
      tw.material.rotation = s.t * 4;
    };
  };
}
function shotLolli(b) {
  const candy = lollipopModel(b);
  return (s) => { candy.parent.rotation.z = -s.t * 3; };
}

const SHOT_BUILD = {
  rain: shotRain, lolli: shotLolli, thorn: shotThorn, gear: shotGear, fire: shotFire, ember: shotFire,
  spark: shotGlowBall('#fff36a'), orb: shotGlowBall('#c05aff'),
};
const SHOT_ORIENT = { rain: true, thorn: true, fire: true, ember: true };

/** An enemy projectile, centred on (x, y). update({ t, vx, vy }). */
export function createEnemyShot(kind) {
  const object = new THREE.Group();
  object.name = 'shot:' + kind;
  const body = grp(object);
  body.scale.setScalar(U);
  const anim = (SHOT_BUILD[kind] || SHOT_BUILD.orb)(body);
  const orient = SHOT_ORIENT[kind];
  return {
    object,
    update(s = {}) {
      if (orient && (s.vx || s.vy)) body.rotation.z = Math.atan2(-(s.vy || 0), s.vx || 0);
      anim({ t: s.t || 0 });
    },
  };
}

// ---------------------------------------------------------------------------
// Gate
// ---------------------------------------------------------------------------

/** The dream gate at the level exit. Origin: bottom centre, faces +Z. */
export function createGate(accentColor = '#b37bff') {
  const object = new THREE.Group();
  object.name = 'gate';
  const b = grp(object);
  b.scale.setScalar(U);
  // Portal surface with a swirling texture.
  const portalG = geo('portalShape', () => {
    const s = new THREE.Shape();
    s.moveTo(-26, 0);
    s.lineTo(-26, 60);
    s.absarc(0, 60, 26, PI, 0, true);
    s.lineTo(26, 0);
    s.closePath();
    const g = new THREE.ShapeGeometry(s, 32);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 43) / 86, (p.getY(i) - 2) / 86);
    return g;
  });
  const t1 = portalTex(accentColor).clone();
  t1.center.set(0.5, 0.5);
  t1.needsUpdate = true;
  const pm = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: t1, emissiveIntensity: 0.75, roughness: 1 });
  const portal = mesh(portalG, pm, false);
  portal.position.z = -1;
  b.add(portal);
  const t2 = portalTex(accentColor).clone();
  t2.center.set(0.5, 0.5);
  t2.needsUpdate = true;
  const pm2 = new THREE.MeshBasicMaterial({ map: t2, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  const portal2 = mesh(portalG, pm2, false);
  portal2.position.z = 0.5;
  b.add(portal2);
  const motes = [];
  for (let i = 0; i < 10; i++) {
    const m = part(b, SPH_LO(), M.glow('#ffffff', 1.6), 0, 0, 1, 1.4);
    m.castShadow = false;
    motes.push(m);
  }
  const ph = halo(accentColor, 110, 0.18, true);
  ph.position.set(0, 45, 2);
  b.add(ph);
  // Stone arch.
  const stone = (i) => mat('gateStone' + (i % 3), { color: ['#a99fd6', '#9389c4', '#b3aadf'][i % 3], roughness: 0.82, sheen: 0.3, sheenColor: '#e0d8ff' }, true);
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    part(b, rbox(11, 14.4, 15, 2.2, 2), stone(i + (sx > 0 ? 1 : 0)), sx * 31, 7.5 + i * 15, 0);
  }
  for (let i = 0; i <= 6; i++) {
    const a = PI - (i / 6) * PI;
    const blk = part(b, rbox(15.5, 11, 15, 2.2, 2), i === 3 ? M.gold() : stone(i), Math.cos(a) * 31, 60 + Math.sin(a) * 31, 0);
    blk.rotation.z = a - PI / 2;
  }
  part(b, rbox(84, 4, 22, 1.8, 2), stone(1), 0, 1.5, 0);
  // Moon on the keystone and the accent star above.
  const star = part(b, extrude('star5', () => starShape(5, 3.4, 1.4), 1.2, 0.4, 2), M.glow(accentColor, 2.5), 0, 98, 0, 1.6);
  const sh = halo(accentColor, 28, 0.6);
  sh.position.set(0, 98, 1);
  b.add(sh);
  return {
    object,
    update(s = {}) {
      const t = s.t || 0;
      t1.rotation = -t * 1.2;
      t2.rotation = t * 0.7;
      motes.forEach((m, i) => {
        const p = (t * 0.5 + i / motes.length) % 1;
        const a = i * 2.4 + t * 2;
        const r = 24 * (1 - p);
        m.position.set(Math.cos(a) * r, 45 + Math.sin(a) * r, 2 + p * 3);
        m.scale.setScalar(1.6 * (1 - p) + 0.2);
      });
      star.rotation.y = t * 1.5;
      ph.material.opacity = 0.16 + Math.sin(t * 2) * 0.05;
    },
  };
}
