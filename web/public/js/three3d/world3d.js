// The 3D level: tiles, liquids, sky, fog and the scenery of each world.
//
// Conversion from game coordinates (x right, y down, 32 units a tile) to
// the 3D world: X = x / 32, Y = ROWS - y / 32, the play plane is z = 0.
// Solid tiles are bevelled blocks with depth; the scenery stands behind
// the play plane and is placed from a seed, so a level always looks the same.

import * as THREE from '../../vendor/three/build/three.module.js';
import { RoundedBoxGeometry } from '../../vendor/three/addons/geometries/RoundedBoxGeometry.js';
import { WORLDS } from '../art/world.js';
import { ROWS } from '../levels.js';
import { rng } from '../util.js';

export const DEPTH = 2.4; // depth of the ground (z from -DEPTH/2 to +DEPTH/2)
const TAU = Math.PI * 2;

// ---- textures ---------------------------------------------------------------

const texCache = new Map();
export function canvasTexture(key, w, h, draw, { repeat, srgb = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  texCache.set(key, t);
  return t;
}

function dirtTex(w) {
  return canvasTexture('dirt' + w.id, 256, 256, (g, W, H) => {
    const R = rng(w.id.length * 97 + 3);
    g.fillStyle = w.dirt;
    g.fillRect(0, 0, W, H);
    // Strata.
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)';
      g.fillRect(0, i * (H / 6), W, H / 12);
    }
    // Pebbles and specks.
    for (let i = 0; i < 160; i++) {
      const x = R() * W, y = R() * H, r = 1 + R() * (i < 30 ? 7 : 2.5);
      g.fillStyle = R() < 0.5 ? w.dirtDark : 'rgba(255,255,255,0.18)';
      g.beginPath();
      g.ellipse(x, y, r * 1.3, r, R() * 3, 0, TAU);
      g.fill();
    }
  });
}

function brickTex(color) {
  return canvasTexture('brick' + color, 128, 128, (g, W, H) => {
    g.fillStyle = new THREE.Color(color).multiplyScalar(0.55).getStyle();
    g.fillRect(0, 0, W, H);
    const c = new THREE.Color(color);
    for (let row = 0; row < 4; row++) {
      for (let i = -1; i < 3; i++) {
        const x = i * 64 + (row % 2) * 32 + 3, y = row * 32 + 3;
        const k = 0.9 + ((row * 7 + i * 3) % 5) * 0.04;
        const grd = g.createLinearGradient(0, y, 0, y + 26);
        grd.addColorStop(0, c.clone().multiplyScalar(k * 1.15).getStyle());
        grd.addColorStop(1, c.clone().multiplyScalar(k * 0.85).getStyle());
        g.fillStyle = grd;
        g.beginPath();
        g.roundRect(x, y, 58, 26, 4);
        g.fill();
      }
    }
  });
}

function stoneTex(color, key) {
  return canvasTexture('stone' + key + color, 128, 128, (g, W, H) => {
    const R = rng(key.length * 31 + 7);
    const c = new THREE.Color(color);
    g.fillStyle = c.getStyle();
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + R() * 0.08})`;
      g.beginPath();
      g.arc(R() * W, R() * H, 2 + R() * 10, 0, TAU);
      g.fill();
    }
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, W - 3, H - 3);
  });
}

function bonusTex(color, spent) {
  return canvasTexture('bonus' + color + spent, 128, 128, (g, W, H) => {
    const c = new THREE.Color(color);
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, c.clone().lerp(new THREE.Color('#ffffff'), spent ? 0.1 : 0.35).getStyle());
    grd.addColorStop(1, c.clone().multiplyScalar(spent ? 0.5 : 0.8).getStyle());
    g.fillStyle = spent ? '#8a7a6a' : grd;
    g.fillRect(0, 0, W, H);
    if (spent) {
      g.fillStyle = 'rgba(0,0,0,0.15)';
      for (const [x, y] of [[18, 18], [110, 18], [18, 110], [110, 110]]) {
        g.beginPath();
        g.arc(x, y, 6, 0, TAU);
        g.fill();
      }
      return;
    }
    // Crescent moon and a star, like the 2D block.
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(60, 64, 34, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(78, 54, 30, 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#fff6b0';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 6 : 14;
      g.lineTo(92 + Math.cos(a) * r, 82 + Math.sin(a) * r);
    }
    g.fill();
  });
}

function waterNormalTex() {
  return canvasTexture('waterN', 256, 256, (g, W, H) => {
    // A soft, tileable wave normal map.
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const a = (x / W) * TAU, b = (y / H) * TAU;
        const dx = Math.cos(a * 3 + Math.sin(b * 2) * 1.5) * 0.5 + Math.cos(a * 7 + b * 3) * 0.2;
        const dy = Math.cos(b * 4 + Math.sin(a * 2)) * 0.5 + Math.sin(b * 9 - a * 2) * 0.15;
        const i = (y * W + x) * 4;
        img.data[i] = 128 + dx * 90;
        img.data[i + 1] = 128 + dy * 90;
        img.data[i + 2] = 255;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false });
}

function lavaTex() {
  return canvasTexture('lava', 256, 256, (g, W, H) => {
    const R = rng(77);
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#ffd24a');
    grd.addColorStop(1, '#ff4a10');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(${R() < 0.5 ? '120,20,10' : '255,250,200'},${0.25 + R() * 0.35})`;
      g.beginPath();
      g.ellipse(R() * W, R() * H, 6 + R() * 26, 4 + R() * 12, R() * 3, 0, TAU);
      g.fill();
    }
  });
}

export function skyTex(w) {
  return canvasTexture('sky' + w.id, 8, 512, (g, W, H) => {
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, w.sky[0]);
    grd.addColorStop(0.55, w.sky[1]);
    grd.addColorStop(0.8, w.sky[2]);
    grd.addColorStop(1, w.sky[2]);
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
  });
}

function clockFaceTex() {
  return canvasTexture('clockface', 128, 128, (g, W) => {
    const c = W / 2;
    g.fillStyle = '#fff4d8';
    g.beginPath();
    g.arc(c, c, c - 2, 0, TAU);
    g.fill();
    g.strokeStyle = '#5a3a1a';
    g.lineWidth = 6;
    g.stroke();
    g.fillStyle = '#5a3a1a';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.fillRect(c + Math.cos(a) * 48 - 3, c + Math.sin(a) * 48 - 3, 6, 6);
    }
  });
}

// ---- shared materials and geometry ------------------------------------------

const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

function std(opts) {
  return new THREE.MeshStandardMaterial(opts);
}

// ---- world palettes for lights ----------------------------------------------

/** Light and fog settings per world. */
export const LIGHTS = {
  meadow: { sun: '#fff1dc', sunI: 2.3, hemiSky: '#ffe6f2', hemiGround: '#5a7a4a', hemiI: 0.8, fog: 110, exposure: 0.86 },
  candy: { sun: '#ffd8f0', sunI: 2.2, hemiSky: '#ffc8e8', hemiGround: '#6a3a6a', hemiI: 0.95, fog: 85, exposure: 1.0 },
  clockwork: { sun: '#ffd9a8', sunI: 2.2, hemiSky: '#9a8ac8', hemiGround: '#3a2e4e', hemiI: 0.9, fog: 75, exposure: 1.05 },
  moonwood: { sun: '#b8c8ff', sunI: 1.6, hemiSky: '#5a6ac8', hemiGround: '#141433', hemiI: 0.85, fog: 65, exposure: 1.15 },
  lagoon: { sun: '#e0fff8', sunI: 2.2, hemiSky: '#a8f0ff', hemiGround: '#1f5a7a', hemiI: 0.95, fog: 80, exposure: 1.0 },
  clouds: { sun: '#fffaf0', sunI: 2.0, hemiSky: '#cfe6ff', hemiGround: '#6a88c8', hemiI: 0.8, fog: 110, exposure: 0.8 },
  lava: { sun: '#ffb070', sunI: 2.0, hemiSky: '#ff8a5a', hemiGround: '#3a0a08', hemiI: 0.85, fog: 70, exposure: 1.05 },
  nightmare: { sun: '#c8a0ff', sunI: 1.5, hemiSky: '#8a4ad8', hemiGround: '#140a22', hemiI: 0.8, fog: 60, exposure: 1.2 },
};

// ---- scenery props ----------------------------------------------------------

function propFactory(w, R, quality) {
  const far = new THREE.Color(w.far), mid = new THREE.Color(w.mid), acc = new THREE.Color(w.accent);
  const mat = (c, o = {}) => std({ color: c, roughness: 0.7, ...o });
  const glossy = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.2, ...o });
  const S = (r, a = 24, b = 16) => geo(`ps${r}${a}${b}`, () => new THREE.SphereGeometry(r, a, b));
  const shadowy = (o) => {
    o.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = quality > 0;
        m.receiveShadow = true;
      }
    });
    return o;
  };
  const M = (g, m, x = 0, y = 0, z = 0, parent) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    if (parent) parent.add(o);
    return o;
  };
  const trunkMat = mat('#8a5a3a');
  const canopyMats = ['#ff8ac0', '#ffb0d8', '#ff6fa8'].map((c) => glossy(c));
  const hillMat = mat(mid.clone().lerp(new THREE.Color('#ffffff'), 0.05), { roughness: 0.9 });
  const farMat = mat(far, { roughness: 1 });
  const islandMat = mat(far.clone().lerp(new THREE.Color('#ffffff'), 0.2), { roughness: 0.9 });
  const caneTex = canvasTexture('cane', 64, 64, (g, W, H) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#ff3a6a';
    for (let i = -2; i < 4; i++) {
      g.beginPath();
      g.moveTo(i * 24, 0);
      g.lineTo(i * 24 + 12, 0);
      g.lineTo(i * 24 + 12 + 32, H);
      g.lineTo(i * 24 + 32, H);
      g.fill();
    }
  }, { repeat: [1, 6] });
  const gearShape = (r, teeth) => {
    const s = new THREE.Shape();
    for (let i = 0; i < teeth * 2; i++) {
      const a0 = (i / (teeth * 2)) * TAU, a1 = ((i + 1) / (teeth * 2)) * TAU;
      const rr = i % 2 ? r : r * 1.18;
      if (!i) s.moveTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
      s.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
      s.lineTo(Math.cos(a1) * rr, Math.sin(a1) * rr);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, r * 0.3, 0, TAU, true);
    s.holes.push(hole);
    return s;
  };

  const makers = {
    hill(scale = 1) {
      const o = new THREE.Group();
      const h = M(S(1, 32, 16), hillMat, 0, 0, 0, o);
      h.scale.set(4 + R() * 4, 2 + R() * 2.5, 3 + R() * 2);
      return o;
    },
    lollipopTree() {
      const o = new THREE.Group();
      const hgt = 2.5 + R() * 2.5;
      M(geo('trunk', () => new THREE.CylinderGeometry(0.12, 0.16, 1, 10)), trunkMat, 0, hgt / 2, 0, o).scale.y = hgt;
      const c = M(S(1, 32, 24), canopyMats[Math.floor(R() * 3)], 0, hgt + 0.6, 0, o);
      c.scale.setScalar(0.9 + R() * 0.6);
      return o;
    },
    island() {
      const o = new THREE.Group();
      const top = M(geo('isl', () => new THREE.CylinderGeometry(1, 1, 0.3, 32)), islandMat, 0, 0, 0, o);
      top.scale.set(1.6, 1, 1.1);
      const cone = M(geo('islc', () => new THREE.ConeGeometry(1, 2.6, 24)), farMat, 0, -1.45, 0, o);
      cone.rotation.x = Math.PI;
      cone.scale.set(1.5, 0.8, 1.0);
      return o;
    },
    candyCane() {
      const o = new THREE.Group();
      const m = new THREE.MeshPhysicalMaterial({ map: caneTex, roughness: 0.2, clearcoat: 1 });
      const h = 3 + R() * 3;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h, 0), new THREE.Vector3(0.4, h + 0.9, 0),
        new THREE.Vector3(1.2, h + 0.9, 0), new THREE.Vector3(1.5, h + 0.2, 0),
      ]);
      M(new THREE.TubeGeometry(curve, 40, 0.28, 14), m, 0, 0, 0, o);
      return o;
    },
    gumdropHill() {
      const o = new THREE.Group();
      const c = ['#ff7ab0', '#7dffd8', '#ffd36a', '#b78aff'][Math.floor(R() * 4)];
      const g = M(geo('gd', () => new THREE.SphereGeometry(1, 32, 20, 0, TAU, 0, Math.PI / 2)), glossy(c, { transmission: 0, sheen: 0.5 }), 0, 0, 0, o);
      g.scale.set(2 + R() * 2, 2.5 + R() * 2, 2 + R());
      return o;
    },
    tower() {
      const o = new THREE.Group();
      const h = 3.5 + R() * 4;
      const m = mat(mid, { roughness: 0.85 });
      M(geo('tw', () => new THREE.BoxGeometry(1, 1, 1)), m, 0, h / 2, 0, o).scale.set(2.2, h, 2.2);
      const roof = M(geo('roof', () => new THREE.ConeGeometry(1.75, 2.6, 4)), mat(far.clone().multiplyScalar(1.4), { roughness: 0.6 }), 0, h + 1.3, 0, o);
      roof.rotation.y = Math.PI / 4;
      const face = M(geo('cf', () => new THREE.CircleGeometry(0.8, 32)), std({ map: clockFaceTex(), emissive: '#ffe8b0', emissiveIntensity: 0.4, emissiveMap: clockFaceTex() }), 0, h - 1.4, 1.12, o);
      const hands = new THREE.Group();
      hands.position.copy(face.position).add(new THREE.Vector3(0, 0, 0.02));
      const hm = std({ color: '#3a2412' });
      M(geo('hh', () => new THREE.BoxGeometry(0.06, 0.45, 0.02).translate(0, 0.22, 0)), hm, 0, 0, 0, hands);
      M(geo('mh', () => new THREE.BoxGeometry(0.04, 0.65, 0.02).translate(0, 0.32, 0)), hm, 0, 0, 0, hands);
      o.add(hands);
      o.userData.spin = { obj: hands.children[1], speed: -0.6 };
      return o;
    },
    gear() {
      const o = new THREE.Group();
      const r = 0.8 + R() * 1.4;
      const g = M(geo('gear' + Math.round(r * 4), () => new THREE.ExtrudeGeometry(gearShape(Math.round(r * 4) / 4, 10 + Math.round(r * 3)), { depth: 0.35, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05 })), std({ color: '#c9a25a', metalness: 0.8, roughness: 0.35 }), 0, 0, 0, o);
      o.userData.spin = { obj: g, speed: (R() < 0.5 ? -1 : 1) * (0.2 + R() * 0.4) };
      return o;
    },
    pine() {
      const o = new THREE.Group();
      const h = 3 + R() * 4;
      const m = mat(mid.clone().lerp(new THREE.Color('#2a6a6a'), 0.3), { roughness: 0.9 });
      M(geo('trunk', () => new THREE.CylinderGeometry(0.12, 0.16, 1, 10)), trunkMat, 0, 0.5, 0, o);
      for (let i = 0; i < 3; i++) {
        const c = M(geo('pc', () => new THREE.ConeGeometry(1, 1.6, 12)), m, 0, 1 + i * (h / 4), 0, o);
        c.scale.set((1.4 - i * 0.3) * (h / 5), h / 4, (1.4 - i * 0.3) * (h / 5));
      }
      return o;
    },
    coral() {
      const o = new THREE.Group();
      const c = ['#ff7a8a', '#ffb05a', '#c87aff', '#5affd8'][Math.floor(R() * 4)];
      const m = std({ color: c, roughness: 0.6 });
      const branch = (p, len, a, depth) => {
        const b = M(geo('cb', () => new THREE.CapsuleGeometry(0.16, 1, 4, 10).translate(0, 0.5, 0)), m, p.x, p.y, 0, o);
        b.scale.set(1, len, 1);
        b.rotation.z = a;
        if (depth < 3) {
          const tip = new THREE.Vector3(p.x - Math.sin(a) * len, p.y + Math.cos(a) * len, 0);
          branch(tip, len * 0.7, a + 0.5, depth + 1);
          branch(tip, len * 0.7, a - 0.45, depth + 1);
        }
      };
      branch(new THREE.Vector3(0, 0, 0), 1.2 + R(), (R() - 0.5) * 0.3, 0);
      return o;
    },
    seaweed() {
      const o = new THREE.Group();
      const m = std({ color: '#2ac88a', roughness: 0.7, side: THREE.DoubleSide });
      const h = 2 + R() * 3;
      const pts = [];
      for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(Math.sin(i * 0.9) * 0.3, (i / 8) * h, 0));
      M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.12, 6), m, 0, 0, 0, o);
      o.userData.sway = 0.08;
      return o;
    },
    cloud() {
      const o = new THREE.Group();
      const m = std({ color: '#ffffff', roughness: 0.95, emissive: '#dfeaff', emissiveIntensity: 0.15 });
      const n = 5 + Math.floor(R() * 4);
      for (let i = 0; i < n; i++) {
        const s = M(S(1, 20, 14), m, (i - n / 2) * 0.8 + R() * 0.3, R() * 0.6, R() * 0.6, o);
        s.scale.setScalar(0.8 + R() * 0.9);
      }
      o.userData.drift = 0.15 + R() * 0.2;
      return o;
    },
    castle() {
      const o = new THREE.Group();
      const m = mat('#f4f8ff', { roughness: 0.6 });
      const roofM = mat(acc, { roughness: 0.4 });
      for (const [x, h] of [[-1.5, 4], [0, 6], [1.5, 4.5]]) {
        M(geo('ct', () => new THREE.CylinderGeometry(0.7, 0.8, 1, 16)), m, x, h / 2, 0, o).scale.y = h;
        M(geo('cr', () => new THREE.ConeGeometry(0.95, 1.6, 16)), roofM, x, h + 0.8, 0, o);
      }
      return o;
    },
    volcano() {
      const o = new THREE.Group();
      const h = 3 + R() * 3;
      M(geo('vol', () => new THREE.CylinderGeometry(0.6, 1, 1, 24)), mat('#3a1a18', { roughness: 0.95 }), 0, h / 2, 0, o).scale.set(h * 0.8, h, h * 0.8);
      const lava = M(geo('volL', () => new THREE.CylinderGeometry(0.62, 0.62, 0.1, 24)), std({ color: '#ff6a1a', emissive: '#ff5a10', emissiveIntensity: 2.2 }), 0, h + 0.01, 0, o);
      lava.scale.set(h * 0.8, 1, h * 0.8);
      // A glowing lava stream down the front.
      const s = M(geo('volS', () => new THREE.BoxGeometry(0.25, 1, 0.05)), std({ color: '#ff8a2a', emissive: '#ff6a10', emissiveIntensity: 2 }), 0, h * 0.55, h * 0.62, o);
      s.scale.y = h * 0.9;
      s.rotation.x = -0.2;
      return o;
    },
    rock() {
      const o = new THREE.Group();
      const r = M(geo('rock', () => new THREE.DodecahedronGeometry(1, 0)), mat(new THREE.Color(w.dirtDark).multiplyScalar(1.3), { roughness: 0.95, flatShading: true }), 0, 0.4, 0, o);
      r.scale.set(0.8 + R() * 1.5, 0.6 + R(), 0.8 + R());
      r.rotation.set(R() * 3, R() * 3, R() * 3);
      return o;
    },
    spire() {
      const o = new THREE.Group();
      const h = 6 + R() * 8;
      M(geo('sp', () => new THREE.ConeGeometry(1, 1, 6)), mat('#1a0a2e', { roughness: 0.6, metalness: 0.2 }), 0, h / 2, 0, o).scale.set(1.2, h, 1.2);
      const gem = M(geo('spg', () => new THREE.OctahedronGeometry(0.4)), std({ color: acc, emissive: acc, emissiveIntensity: 2.5 }), 0, h * 0.55, 0.9, o);
      o.userData.spin = { obj: gem, speed: 1.2 };
      return o;
    },
    crystal() {
      const o = new THREE.Group();
      const m = new THREE.MeshPhysicalMaterial({ color: acc, emissive: acc, emissiveIntensity: 0.6, roughness: 0.1, transparent: true, opacity: 0.85 });
      for (let i = 0; i < 3; i++) {
        const c = M(geo('cry', () => new THREE.OctahedronGeometry(0.5, 0)), m, (i - 1) * 0.4, 0.6, 0, o);
        c.scale.set(0.6, 1.6 + R(), 0.6);
        c.rotation.z = (i - 1) * 0.35;
      }
      return o;
    },
    moon() {
      const o = new THREE.Group();
      M(S(1, 48, 32), std({ color: '#fff8e0', emissive: '#fff0c0', emissiveIntensity: 1.6 }), 0, 0, 0, o);
      return o;
    },
    sun() {
      const o = new THREE.Group();
      M(S(1, 48, 32), std({ color: '#fffaf0', emissive: '#fff4d0', emissiveIntensity: 2.2 }), 0, 0, 0, o);
      return o;
    },
    rainbow() {
      const o = new THREE.Group();
      const cols = ['#ff5a5a', '#ffa84a', '#ffe84a', '#6ae86a', '#4ab8ff', '#9a6aff'];
      cols.forEach((c, i) => {
        M(geo('rb' + i, () => new THREE.TorusGeometry(8 - i * 0.35, 0.18, 8, 64, Math.PI)), std({ color: c, emissive: c, emissiveIntensity: 0.35, transparent: true, opacity: 0.75 }), 0, 0, 0, o);
      });
      return o;
    },
  };

  const sets = {
    meadow: { mid: ['lollipopTree', 'lollipopTree', 'hill', 'lollipopTree'], far: ['hill', 'island', 'hill'], sky: 'sun' },
    candy: { mid: ['candyCane', 'gumdropHill', 'lollipopTree'], far: ['gumdropHill', 'island'], sky: null },
    clockwork: { mid: ['tower', 'tower', 'gear', 'rock'], far: ['tower', 'gear'], sky: 'moon' },
    moonwood: { mid: ['pine', 'pine', 'rock', 'crystal'], far: ['pine', 'hill'], sky: 'moon' },
    lagoon: { mid: ['coral', 'seaweed', 'seaweed', 'rock'], far: ['rock', 'hill'], sky: 'sun' },
    clouds: { mid: ['cloud', 'cloud', 'castle'], far: ['cloud', 'castle'], sky: 'sun', rainbow: true },
    lava: { mid: ['volcano', 'rock', 'rock'], far: ['volcano'], sky: null },
    nightmare: { mid: ['spire', 'crystal', 'rock'], far: ['spire', 'spire'], sky: 'moon' },
  };
  return { makers, set: sets[w.id], shadowy };
}

// ---- the level --------------------------------------------------------------

export class Level3D {
  /**
   * Build the static 3D level for a Game. quality: 0 (fast) or 1 (high).
   */
  constructor(game, quality = 1) {
    this.game = game;
    this.w = WORLDS[game.world];
    this.quality = quality;
    this.root = new THREE.Group();
    this.tiles = new THREE.Group();
    this.root.add(this.tiles);
    this.animated = [];
    this.buildMaterials();
    this.buildTiles();
    this.buildScenery();
    this.version = game.tileVersion || 0;
  }

  buildMaterials() {
    const w = this.w;
    const dirt = dirtTex(w);
    this.mat = {
      dirt: std({ map: dirt, roughness: 0.92 }),
      top: new THREE.MeshPhysicalMaterial({ color: w.ground, roughness: 0.65, sheen: 0.6, sheenColor: new THREE.Color(w.ground).lerp(new THREE.Color('#ffffff'), 0.5) }),
      stone: std({ map: stoneTex(new THREE.Color(w.dirt).lerp(new THREE.Color('#9a9aaa'), 0.5).getStyle(), 'blk' + w.id), roughness: 0.8 }),
      brick: std({ map: brickTex(w.brick), roughness: 0.7 }),
      wall: std({ map: stoneTex(new THREE.Color(w.dirtDark).multiplyScalar(1.4).getStyle(), 'wall' + w.id), roughness: 0.85 }),
      bonus: new THREE.MeshPhysicalMaterial({ map: bonusTex(w.block, false), roughness: 0.25, clearcoat: 1, emissive: new THREE.Color(w.block), emissiveMap: bonusTex(w.block, false), emissiveIntensity: 0.4 }),
      spent: std({ map: bonusTex(w.block, true), roughness: 0.8 }),
      plank: std({ color: new THREE.Color(w.brick).lerp(new THREE.Color('#ffffff'), 0.15), roughness: 0.6 }),
      spike: std({ color: '#eef0f8', metalness: 0.45, roughness: 0.3 }),
      water: new THREE.MeshPhysicalMaterial({
        color: w.id === 'nightmare' ? '#5a2a8a' : '#3ab8ff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.72,
        normalMap: waterNormalTex(), normalScale: new THREE.Vector2(0.6, 0.6), clearcoat: 1, emissive: '#0a4a8a', emissiveIntensity: 0.3, depthWrite: false,
      }),
      lava: std({ map: lavaTex(), emissive: '#ff5a10', emissiveMap: lavaTex(), emissiveIntensity: 1.8, roughness: 0.6 }),
    };
    this.mat.water.normalMap.repeat.set(0.5, 0.5);
  }

  /** (Re)build every tile; cheap enough to do when a block breaks. */
  buildTiles() {
    const g = this.game;
    for (const c of [...this.tiles.children]) {
      this.tiles.remove(c);
      if (c.isInstancedMesh) c.dispose();
      if (c.userData.ownMat) {
        c.material.map.dispose();
        c.material.dispose();
      }
    }
    const cols = g.cols;
    const lists = { ground: [], top: [], stone: [], brick: [], wall: [], bonus: [], spent: [], plank: [], spike: [] };
    this.index = new Map(); // "cx,cy" → [kind, i]
    const liquids = [];
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const ch = g.grid[cy][cx];
        const X = cx + 0.5, Y = ROWS - cy - 0.5;
        const add = (k) => {
          this.index.set(cx + ',' + cy, [k, lists[k].length]);
          lists[k].push([X, Y, cx, cy]);
        };
        switch (ch) {
          case '#':
            lists.ground.push([X, Y, cx, cy]);
            if (g.tile(cx, cy - 1) !== '#') lists.top.push([X, Y + 0.38, cx, cy]);
            break;
          case '=': add('stone'); break;
          case 'B': add('brick'); break;
          case 'X': add('wall'); break;
          case '?': add('bonus'); break;
          case 'U': add('spent'); break;
          case '-': add('plank'); break;
          case '^': lists.spike.push([X, Y, cx, cy]); break;
          case '~':
          case 'L': liquids.push([cx, cy, ch]); break;
        }
      }
    }
    const shadows = this.quality > 0;
    const inst = (name, geometry, material, list, place) => {
      if (!list.length) return null;
      const m = new THREE.InstancedMesh(geometry, material, list.length);
      const o = new THREE.Object3D();
      const col = new THREE.Color();
      list.forEach((p, i) => {
        place(o, p, i);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        const v = Number.isInteger(p[2]) && Number.isInteger(p[3]) ? 0.92 + (((p[2] * 7 + p[3] * 13) % 5) / 5) * 0.12 : 1;
        m.setColorAt(i, col.setScalar(v));
      });
      m.castShadow = shadows;
      m.receiveShadow = true;
      m.name = name;
      this.tiles.add(m);
      return m;
    };
    const box = (w, h, d, r) => geo(`rb${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r));
    const at = (o, p, sy = 1) => {
      o.position.set(p[0], p[1], 0);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, sy, 1);
    };
    // Ground: deep blocks; the open tops get a rounded grass/frosting cap.
    inst('ground', geo('groundBox', () => new THREE.BoxGeometry(1, 1, DEPTH)), this.mat.dirt, lists.ground, (o, p) => at(o, p));
    // One rounded cap per run of open ground tops, so the surface is seamless.
    const caps = [];
    for (const p of lists.top) {
      const last = caps[caps.length - 1];
      if (last && last.cy === p[3] && last.cx1 === p[2] - 1) last.cx1 = p[2];
      else caps.push({ cx0: p[2], cx1: p[2], cy: p[3], y: p[1] });
    }
    for (const c of caps) {
      const w = c.cx1 - c.cx0 + 1;
      const m = new THREE.Mesh(geo('cap' + w, () => new RoundedBoxGeometry(w + 0.06, 0.3, DEPTH + 0.14, 3, 0.13)), this.mat.top);
      m.position.set(c.cx0 + w / 2, c.y, 0);
      m.castShadow = shadows;
      m.receiveShadow = true;
      this.tiles.add(m);
    }
    this.inst = {};
    this.inst.stone = inst('stone', box(0.98, 0.98, 1.6, 0.08), this.mat.stone, lists.stone, (o, p) => at(o, p));
    this.inst.brick = inst('brick', box(0.98, 0.98, 1.6, 0.06), this.mat.brick, lists.brick, (o, p) => at(o, p));
    this.inst.wall = inst('wall', box(1.0, 1.0, DEPTH, 0.04), this.mat.wall, lists.wall, (o, p) => at(o, p));
    this.inst.bonus = inst('bonus', box(0.96, 0.96, 1.2, 0.12), this.mat.bonus, lists.bonus, (o, p) => at(o, p));
    this.inst.spent = inst('spent', box(0.96, 0.96, 1.2, 0.12), this.mat.spent, lists.spent, (o, p) => at(o, p));
    this.inst.plank = inst('plank', box(1.0, 0.22, 1.4, 0.08), this.mat.plank, lists.plank, (o, p) => {
      at(o, p);
      o.position.y += 0.38;
    });
    this.lists = lists;
    // Spikes: three metal cones per tile.
    const sp = [];
    for (const p of lists.spike) for (let k = -1; k <= 1; k++) for (const z of [-0.35, 0.35]) sp.push([p[0] + k * 0.3, p[1] - 0.5, z]);
    inst('spikes', geo('spike', () => new THREE.ConeGeometry(0.14, 0.6, 12).translate(0, 0.3, 0)), this.mat.spike, sp, (o, p) => {
      o.position.set(p[0], p[1], p[2]);
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
    });
    // Grass tufts on the tops (green worlds only).
    if (this.quality > 0 && ['meadow', 'moonwood', 'lagoon'].includes(this.w.id)) {
      const R = rng(g.n * 13 + 5);
      const tufts = [];
      for (const p of lists.top) {
        if (R() < 0.55) tufts.push([p[0] + (R() - 0.5) * 0.8, p[1] + 0.12, (R() - 0.5) * 1.6, R()]);
      }
      const tuftGeo = geo('tuft', () => {
        const gg = new THREE.ConeGeometry(0.05, 0.32, 4).translate(0, 0.16, 0);
        return gg;
      });
      inst('grass', tuftGeo, std({ color: new THREE.Color(this.w.ground).multiplyScalar(0.85), roughness: 0.8 }), tufts.flatMap((t) => [t, [t[0] + 0.07, t[1], t[2] + 0.05, t[3]], [t[0] - 0.06, t[1], t[2] - 0.04, t[3]]]), (o, p) => {
        o.position.set(p[0], p[1], p[2]);
        o.rotation.set((p[3] - 0.5) * 0.6, 0, (p[3] - 0.5) * 0.8);
        o.scale.set(1, 0.7 + p[3] * 0.8, 1);
      });
    }
    // Skirts: dirt below the bottom row and beyond both ends of the level,
    // so the world never ends in view.
    const skirtMat = (rx, ry) => {
      const t = this.mat.dirt.map.clone();
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
      return std({ map: t, roughness: 0.92 });
    };
    const under = new THREE.Mesh(geo('skirtU', () => new THREE.BoxGeometry(1, 1, DEPTH)), skirtMat(cols + 60, 8));
    under.scale.set(cols + 60, 8, 1);
    under.position.set(cols / 2, -4, 0);
    under.receiveShadow = true;
    under.userData.ownMat = true;
    this.tiles.add(under);
    for (const [cx, dir] of [[0, -1], [cols - 1, 1]]) {
      let top = ROWS;
      for (let cy = 0; cy < ROWS; cy++) if (g.grid[cy][cx] === '#' || g.grid[cy][cx] === 'X') { top = cy; break; }
      if (top >= ROWS) top = ROWS - 2;
      const h = ROWS - top;
      const side = new THREE.Mesh(geo('skirtS', () => new THREE.BoxGeometry(1, 1, DEPTH)), skirtMat(30, h));
      side.scale.set(30, h, 1);
      side.position.set(dir < 0 ? -15 : cols + 15, h / 2, 0);
      side.receiveShadow = true;
      side.userData.ownMat = true;
      this.tiles.add(side);
      const cap = new THREE.Mesh(geo('cap30', () => new RoundedBoxGeometry(30.06, 0.3, DEPTH + 0.14, 3, 0.13)), this.mat.top);
      cap.position.set(dir < 0 ? -15 : cols + 15, h - 0.12, 0);
      cap.receiveShadow = true;
      this.tiles.add(cap);
    }

    // Liquids: one slab per horizontal run, surface just below the tile top.
    this.liquids = [];
    const runs = [];
    for (const [cx, cy, ch] of liquids) {
      const last = runs[runs.length - 1];
      if (last && last.cy === cy && last.ch === ch && last.cx1 === cx - 1) last.cx1 = cx;
      else runs.push({ cx0: cx, cx1: cx, cy, ch });
    }
    for (const r of runs) {
      const top = g.tile(r.cx0, r.cy - 1) !== r.ch;
      const w = r.cx1 - r.cx0 + 1;
      const h = top ? 0.82 : 1.0;
      const m = new THREE.Mesh(geo(`liq${w},${h}`, () => new THREE.BoxGeometry(w, h, DEPTH - 0.1, Math.max(1, w * 4), 1, 1)), r.ch === 'L' ? this.mat.lava : this.mat.water);
      m.position.set(r.cx0 + w / 2, ROWS - r.cy - 1 + h / 2, 0);
      m.receiveShadow = true;
      m.renderOrder = 2;
      this.tiles.add(m);
      this.liquids.push(m);
    }
  }

  buildScenery() {
    const g = this.game, w = this.w;
    const R = rng(g.n * 7919 + 17);
    const { makers, set, shadowy } = propFactory(w, R, this.quality);
    const scenery = new THREE.Group();
    this.root.add(scenery);
    const width = g.cols;
    const place = (kinds, every, z0, z1, y, scale) => {
      for (let x = -10; x < width + 20; x += every * (0.6 + R() * 0.8)) {
        const k = kinds[Math.floor(R() * kinds.length)];
        const o = makers[k]();
        const z = z0 + R() * (z1 - z0);
        o.position.set(x, y + (k === 'island' ? 9 + R() * 5 : k === 'cloud' ? 5 + R() * 6 : k === 'gear' ? 1 + R() * 4 : 0), z);
        o.scale.multiplyScalar(scale * (0.8 + R() * 0.5));
        if (k === 'gear') o.rotation.y = (R() - 0.5) * 0.6;
        scenery.add(this.quality > 0 && z > -14 ? shadowy(o) : o);
        if (o.userData.spin || o.userData.drift || o.userData.sway) this.animated.push(o);
      }
    };
    // Ground level for the scenery: the bottom of the play area.
    const base = ROWS - 13;
    place(set.mid, this.quality > 0 ? 7 : 11, -8, -15, base, 0.85);
    place(set.far, 11, -26, -42, base - 1, 1.8);
    // A long ground plane behind the level, so the scenery stands on something.
    const floor = new THREE.Mesh(geo('floor', () => new THREE.PlaneGeometry(1, 1)), std({ color: new THREE.Color(w.mid).lerp(new THREE.Color(w.ground), 0.35), roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.scale.set(width + 400, 120, 1);
    floor.position.set(width / 2, base - 0.02, -60);
    floor.receiveShadow = true;
    scenery.add(floor);
    if (w.id === 'lagoon' || w.id === 'clouds') floor.visible = w.id === 'lagoon';
    // Sky dome with the world gradient.
    const sky = new THREE.Mesh(geo('skydome', () => new THREE.SphereGeometry(400, 32, 16)), new THREE.MeshBasicMaterial({ map: skyTex(w), side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10;
    this.sky = sky;
    this.root.add(sky);
    if (set.sky) {
      const s = makers[set.sky]();
      s.scale.setScalar(set.sky === 'moon' ? 7 : 9);
      s.position.set(0, 55, -170);
      s.traverse((m) => m.isMesh && (m.material.fog = false));
      this.skyBody = s;
      this.root.add(s);
    }
    if (set.rainbow) {
      const rb = makers.rainbow();
      rb.scale.setScalar(5);
      rb.position.set(0, -5, -150);
      rb.traverse((m) => m.isMesh && (m.material.fog = false));
      this.skyRainbow = rb;
      this.root.add(rb);
    }
  }

  /** Per-frame: animated scenery, liquids, bonus-block pulse, bumped blocks, tile changes. */
  update(t, camX) {
    const g = this.game;
    if ((g.tileVersion || 0) !== this.version) {
      this.version = g.tileVersion || 0;
      this.buildTiles();
    }
    for (const o of this.animated) {
      const u = o.userData;
      if (u.spin) u.spin.obj.rotation.z = t * u.spin.speed;
      if (u.drift) o.position.x += Math.sin(t * 0.2 + o.id) * 0.002;
      if (u.sway) o.rotation.z = Math.sin(t * 1.3 + o.id) * u.sway;
    }
    // Sky bodies stay with the camera (very far away).
    if (this.skyBody) this.skyBody.position.x = camX * 0.98 + 30;
    if (this.skyRainbow) this.skyRainbow.position.x = camX * 0.97;
    this.sky.position.x = camX;
    this.mat.water.normalMap.offset.set(t * 0.05, t * 0.02);
    this.mat.lava.map.offset.set(t * 0.02, -t * 0.03);
    this.mat.bonus.emissiveIntensity = 0.16 + Math.sin(t * 3) * 0.1;
    // Bumped blocks hop up.
    const o = this.tmp || (this.tmp = new THREE.Object3D());
    const touched = this.bumped || (this.bumped = new Set());
    const now = new Set();
    for (const [key, v] of g.bumps) {
      const e = this.index.get(key);
      if (!e) continue;
      now.add(key);
      this.placeBlock(o, e, key, Math.sin(v * Math.PI) * 0.25);
    }
    for (const key of touched) {
      if (!now.has(key)) {
        const e = this.index.get(key);
        if (e) this.placeBlock(o, e, key, 0);
      }
    }
    this.bumped = now;
  }

  placeBlock(o, [kind, i], key, dy) {
    const m = this.inst[kind];
    if (!m) return;
    const [cx, cy] = key.split(',').map(Number);
    o.position.set(cx + 0.5, ROWS - cy - 0.5 + dy + (kind === 'plank' ? 0.38 : 0), 0);
    o.rotation.set(0, 0, 0);
    o.scale.set(1, 1, 1);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    m.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.root.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
    });
    for (const m of Object.values(this.mat)) m.dispose();
  }
}
