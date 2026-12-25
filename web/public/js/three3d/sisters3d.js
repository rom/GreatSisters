// Lova and Maja as rigged 3D models for the 3D view.
//
// The model is built from smooth primitives (spheres, capsules, lathed
// dress, extruded star clip) with physically based materials, and is driven
// by exactly the same data as the 2D art: the joint angles of sisterPose(),
// the spring-driven sway and squash of the animation state, eyeOpen() for
// blinking and the expression names. So both views always move alike.
//
// Units inside the model are the 2D art's units (a sister is ~58 tall, a
// tile is 32), with y up; the root is scaled by 1/32 so 1 unit = 1 tile.
// Origin: between the feet. The model faces +X; the renderer turns it.

import * as THREE from '../../vendor/three/build/three.module.js';
import { sisterPose, exprFor, eyeOpen } from '../art/sisters.js';

const TAU = Math.PI * 2;
const OUTLINE = 0x2b1533;

// ---- shared geometry --------------------------------------------------------

const G = {};
function geo(key, make) {
  return G[key] || (G[key] = make());
}
const sphere = (r, w = 32, h = 24) => geo(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
const capsule = (r, len) => geo(`c${r},${len}`, () => {
  // A capsule hanging down from the origin (joint at the top).
  const g = new THREE.CapsuleGeometry(r, len, 8, 20);
  g.translate(0, -len / 2, 0);
  return g;
});

// ---- textures ---------------------------------------------------------------

const texCache = new Map();
function canvasTex(key, w, h, draw, repeat) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  texCache.set(key, tex);
  return tex;
}

/** Iris with limbal ring, pupil and two catch lights. */
function irisTex(color) {
  return canvasTex('iris' + color, 128, 128, (g, w) => {
    const c = w / 2;
    const base = new THREE.Color(color);
    const light = base.clone().lerp(new THREE.Color('#ffffff'), 0.45).getStyle();
    const dark = base.clone().multiplyScalar(0.45).getStyle();
    const gr = g.createRadialGradient(c, c * 1.15, 4, c, c, c);
    gr.addColorStop(0, light);
    gr.addColorStop(0.55, base.getStyle());
    gr.addColorStop(0.86, dark);
    gr.addColorStop(1, '#1a0d24');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(c, c, c, 0, TAU);
    g.fill();
    // Fibres.
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * c * 0.38, c + Math.sin(a) * c * 0.38);
      g.lineTo(c + Math.cos(a) * c * 0.8, c + Math.sin(a) * c * 0.8);
      g.stroke();
    }
    g.fillStyle = '#140818';
    g.beginPath();
    g.arc(c, c * 1.04, c * 0.34, 0, TAU);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(c * 0.66, c * 0.6, c * 0.2, c * 0.25, -0.4, 0, TAU);
    g.fill();
    g.globalAlpha = 0.8;
    g.beginPath();
    g.arc(c * 1.35, c * 1.38, c * 0.1, 0, TAU);
    g.fill();
  });
}

/** Fabric print: dots (Lova) or little stars (Maja). */
function printTex(p) {
  return canvasTex('print' + p.dress + p.dressPrint + p.collar, 256, 128, (g, w, h) => {
    g.fillStyle = p.dress;
    g.fillRect(0, 0, w, h);
    // Weave.
    g.globalAlpha = 0.06;
    g.fillStyle = '#000';
    for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
    g.globalAlpha = 1;
    g.fillStyle = p.dressPrint === 'stars' ? '#ffe27a' : p.collar;
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 8; i++) {
        const x = (i + (row % 2) * 0.5) * (w / 8) + 8, y = row * (h / 4) + 16;
        g.beginPath();
        if (p.dressPrint === 'stars') {
          for (let k = 0; k < 10; k++) {
            const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? 3.2 : 7.5;
            g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          }
        } else g.arc(x, y, 5, 0, TAU);
        g.fill();
      }
    }
  }, [1, 1]);
}

/** Fine hair strands, multiplied with the hair colour. */
function strandTex() {
  return canvasTex('strands', 256, 256, (g, w, h) => {
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * w;
      g.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '90,90,90'},${0.15 + Math.random() * 0.3})`;
      g.lineWidth = 0.6 + Math.random() * 1.4;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + 6, h * 0.33, x - 6, h * 0.66, x + Math.random() * 8 - 4, h);
      g.stroke();
    }
  }, [3, 1]);
}

function stripeTex(a, b) {
  return canvasTex('stripe' + a + b, 16, 64, (g, w, h) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.fillStyle = b;
    for (let y = 6; y < h; y += 16) g.fillRect(0, y, w, 6);
  }, [1, 1]);
}

// ---- helpers ----------------------------------------------------------------

function mesh(g, m, parent, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  if (parent) parent.add(o);
  return o;
}

function group(parent, x = 0, y = 0, z = 0) {
  const o = new THREE.Group();
  o.position.set(x, y, z);
  if (parent) parent.add(o);
  return o;
}

/** Unit direction on the head sphere: yaw around Y from +X, pitch up. */
function headDir(yaw, pitch) {
  return new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
}

/** Put a face feature on the head surface, oriented along the normal (+Z of the part). */
function onFace(obj, head, R, yaw, pitch, out = 0) {
  const d = headDir(yaw, pitch);
  obj.position.copy(d).multiplyScalar(R + out);
  obj.lookAt(d.clone().multiplyScalar(R * 4));
  head.add(obj);
  return obj;
}

function starShape(R, r, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / n, rad = i % 2 ? r : R;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (i) s.lineTo(x, y);
    else s.moveTo(x, y);
  }
  s.closePath();
  return s;
}

// ---- the model --------------------------------------------------------------

/**
 * Build a sister. pal: palette from sisterPalette(). Returns
 * { object, update(o) } with o = { t, pose, phase, punk, expr, st, flash, shield, alpha }.
 */
export function createSister(pal) {
  const mats = [];
  const M = (opts, Cls = THREE.MeshStandardMaterial) => {
    const m = new Cls(opts);
    mats.push(m);
    return m;
  };
  const skin = M({ color: pal.skin, roughness: 0.55, emissive: new THREE.Color(pal.skin).multiplyScalar(0.06), sheen: 0.4, sheenColor: new THREE.Color('#ffc8b0') }, THREE.MeshPhysicalMaterial);
  const skinShade = M({ color: pal.skinShade, roughness: 0.6 });
  const hairTex = strandTex();
  const hair = M({ color: pal.hair, map: hairTex, roughness: 0.42, sheen: 0.8, sheenColor: new THREE.Color(pal.hairLight), sheenRoughness: 0.35 }, THREE.MeshPhysicalMaterial);
  const hairDark = M({ color: pal.hairDark, map: hairTex, roughness: 0.5 });
  const dress = M({ color: '#ffffff', map: printTex(pal), roughness: 0.78, sheen: 1, sheenColor: new THREE.Color(pal.dress).lerp(new THREE.Color('#ffffff'), 0.5), sheenRoughness: 0.6 }, THREE.MeshPhysicalMaterial);
  const sleeve = M({ color: pal.dress, roughness: 0.75, sheen: 1, sheenColor: new THREE.Color(pal.dress).lerp(new THREE.Color('#ffffff'), 0.5) }, THREE.MeshPhysicalMaterial);
  const collar = M({ color: pal.collar, roughness: 0.7 });
  const sock = M({ color: '#ffffff', map: stripeTex(pal.sock, pal.sockStripe), roughness: 0.85 });
  const shoe = M({ color: pal.shoe, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 }, THREE.MeshPhysicalMaterial);
  const sole = M({ color: '#2b1533', roughness: 0.8 });
  const ribbon = M({ color: pal.ribbon, roughness: 0.35, clearcoat: 0.6 }, THREE.MeshPhysicalMaterial);
  const white = M({ color: '#ffffff', roughness: 0.15, clearcoat: 1 }, THREE.MeshPhysicalMaterial);
  const iris = M({ map: irisTex(pal.eye), roughness: 0.1, emissive: '#ffffff', emissiveMap: irisTex(pal.eye), emissiveIntensity: 0.12 });
  const ink = M({ color: OUTLINE, roughness: 0.6 });
  const mouthIn = M({ color: '#8a2342', roughness: 0.6, side: THREE.DoubleSide });
  const tongue = M({ color: '#ff7a96', roughness: 0.5 });
  const blush = M({ color: '#ff7f9a', transparent: true, opacity: 0.35, roughness: 1, depthWrite: false });
  const gold = M({ color: '#ffd34a', roughness: 0.25, metalness: 0.6, emissive: '#ffb000', emissiveIntensity: 0.25 });
  const punkMat = M({ vertexColors: true, roughness: 0.35, emissive: pal.punkA, emissiveIntensity: 0.3, clearcoat: 0.5 }, THREE.MeshPhysicalMaterial);
  const baseEmissive = mats.map((m) => (m.emissive ? m.emissive.clone() : null));
  const baseEmissiveI = mats.map((m) => m.emissiveIntensity ?? 1);

  const root = new THREE.Group();
  root.scale.setScalar(1 / 32);
  const body = group(root); // squash, bob, lean

  // Legs (hip joints; the near leg is +Z, towards the camera).
  const legs = [];
  for (const z of [2.6, -2.6]) {
    const hip = group(body, 0, 15, z);
    mesh(capsule(2.7, 6.5), skin, hip);
    const knee = group(hip, 0, -8.5, 0);
    const shin = mesh(capsule(2.55, 6.6), sock, knee);
    shin.scale.set(1, 1, 1);
    const foot = group(knee, 0, -8.6, 0);
    const s = mesh(sphere(1), shoe, foot, 1.6, -0.6, 0);
    s.scale.set(4.6, 2.5, 3.0);
    const so = mesh(sphere(1), sole, foot, 1.6, -1.9, 0);
    so.scale.set(4.5, 0.9, 2.8);
    // Strap with a button.
    mesh(sphere(0.6, 12, 8), gold, foot, 0.8, 2.9 * 0 + 0.2, z > 0 ? 2.75 : -2.75);
    legs.push({ hip, knee });
  }

  // Dress: lathed bell with a waist sash; flare is rebuilt from a few presets.
  const dressGroup = group(body, 0, 0, 0);
  const dressMeshes = [];
  for (let f = 0; f <= 4; f++) {
    const pts = [];
    const flare = f * 0.9;
    for (let i = 0; i <= 16; i++) {
      const k = i / 16; // 0 at the waist, 1 at the hem
      const y = 27.5 - k * 15.5;
      const r = 4.6 + Math.pow(k, 1.25) * (5.2 + flare) + Math.sin(k * Math.PI) * 0.6;
      pts.push(new THREE.Vector2(r, y));
    }
    pts.push(new THREE.Vector2(pts[pts.length - 1].x - 0.6, 11.6));
    const g = geo('dress' + f, () => new THREE.LatheGeometry(pts, 48));
    const m = mesh(g, dress, dressGroup);
    // Lace frill along the hem.
    const rh = pts[16].x;
    const frill = [];
    for (let i = 0; i <= 6; i++) {
      const k = i / 6;
      frill.push(new THREE.Vector2(rh + 0.35 + Math.sin(k * Math.PI) * 0.5, 13.4 - k * 2.2));
    }
    mesh(geo('frill' + f, () => new THREE.LatheGeometry(frill, 48)), collar, m);
    m.visible = f === 0;
    dressMeshes.push(m);
  }
  // Sash.
  const sash = mesh(geo('sash', () => new THREE.TorusGeometry(5.0, 0.9, 10, 40)), ribbon, dressGroup, 0, 22.5, 0);
  sash.rotation.x = Math.PI / 2;
  sash.scale.set(1, 1, 0.9);
  // Bow at the back of the sash.
  for (const s of [-1, 1]) {
    const b = mesh(sphere(1, 16, 12), ribbon, dressGroup, -5.2, 22.5, s * 1.8);
    b.scale.set(1.2, 1.6, 2.4);
  }
  // Collar.
  const col = mesh(geo('collar', () => new THREE.TorusGeometry(3.4, 1.1, 10, 32)), collar, body, 0, 28.6, 0);
  col.rotation.x = Math.PI / 2;
  col.scale.set(1, 1, 0.55);

  // Arms (shoulders).
  const arms = [];
  for (const z of [5.4, -5.4]) {
    const sh = group(body, 0, 26.5, z);
    const puff = mesh(sphere(3.2, 20, 16), sleeve, sh, 0, -0.8, 0);
    puff.scale.set(1, 0.9, 1);
    mesh(capsule(2.1, 5.2), skin, sh);
    const el = group(sh, 0, -7, 0);
    mesh(capsule(1.85, 4.8), skin, el);
    const hand = mesh(sphere(2.15, 20, 16), skin, el, 0, -6.8, 0);
    hand.scale.set(1, 1.05, 0.85);
    arms.push({ sh, el });
  }

  // Neck and head.
  mesh(geo('neck', () => new THREE.CylinderGeometry(2, 2.2, 4.5, 16)), skinShade, body, 0, 30, 0);
  const headPivot = group(body, 0, 29.5, 0);
  const head = group(headPivot, 0.6, 11.6, 0);
  const R = 11.4;
  const skull = mesh(sphere(R, 48, 36), skin, head);
  skull.scale.set(1, 0.96, 1.02);
  // Cheeks (a softer, rounder lower face).
  const jaw = mesh(sphere(8.4, 32, 24), skin, head, 2.6, -3.6, 0);
  jaw.scale.set(1, 0.85, 1.15);
  // Ears.
  for (const s of [-1, 1]) {
    const e = mesh(sphere(2.1, 16, 12), skin, head, -0.8, -1.5, s * 10.8);
    e.scale.set(0.8, 1.2, 0.6);
  }
  // Nose.
  onFace(mesh(sphere(0.9, 12, 10), skinShade), head, R, 0, -0.2, -0.3);

  // Eyes: sclera, textured iris, lash line, closed-lid arcs, brows.
  const eyes = [];
  for (const side of [1, -1]) {
    const yaw = side * 0.44;
    const eg = onFace(new THREE.Group(), head, R, yaw, 0.02, -1.0);
    const sclera = mesh(sphere(1, 24, 18), white, eg);
    sclera.scale.set(3.0, 3.9, 1.5);
    const ir = mesh(geo('irisDisc', () => new THREE.CircleGeometry(2.35, 32)), iris, eg, 0.15, -0.25, 1.38);
    ir.scale.set(1, 1.18, 1);
    const lash = mesh(geo('lash', () => new THREE.TorusGeometry(3.1, 0.5, 8, 24, Math.PI * 0.95)), ink, eg, 0, 0.3, 1.0);
    lash.rotation.z = Math.PI * 0.025;
    lash.scale.set(1, 1.2, 1);
    // Outer lash flick.
    const flick = mesh(geo('flick', () => new THREE.ConeGeometry(0.45, 2.2, 6)), ink, eg, side * 0 + 2.9, 3.0, 1.0);
    flick.rotation.z = -0.9;
    const closed = mesh(geo('lid', () => new THREE.TorusGeometry(2.6, 0.45, 8, 24, Math.PI)), ink, eg, 0, -0.5, 1.4);
    const brow = onFace(new THREE.Group(), head, R, yaw * 0.95, 0.43, 0.25);
    const bm = mesh(geo('brow', () => new THREE.CapsuleGeometry(0.5, 3.2, 6, 12)), hairDark, brow);
    bm.rotation.z = Math.PI / 2;
    eyes.push({ eg, open: [sclera, ir, lash, flick], closed, brow });
  }
  // Blush and (Lova) freckles.
  for (const side of [1, -1]) {
    const b = onFace(mesh(geo('blush', () => new THREE.CircleGeometry(2.4, 24)), blush), head, R, side * 0.72, -0.3, 0.15);
    b.scale.set(1.25, 0.8, 1);
    if (pal.style === 'braids') {
      for (let i = 0; i < 3; i++) onFace(mesh(sphere(0.28, 8, 6), skinShade), head, R, side * (0.5 + i * 0.09), -0.16 - (i % 2) * 0.06, -0.05);
    }
  }
  // Mouths for the expressions.
  const mouth = onFace(new THREE.Group(), head, R, 0, -0.42, -0.2);
  const mSmile = mesh(geo('smile', () => new THREE.TorusGeometry(2.0, 0.42, 8, 20, Math.PI)), ink, mouth, 0, 0.6, 0.4);
  mSmile.rotation.z = Math.PI;
  const mGrin = new THREE.Group();
  mouth.add(mGrin);
  const grinHalf = mesh(geo('grin', () => new THREE.CircleGeometry(2.6, 24, Math.PI, Math.PI)), mouthIn, mGrin, 0, 0.6, 0.5);
  grinHalf.scale.set(1, 0.9, 1);
  mesh(geo('teeth', () => new THREE.BoxGeometry(3.6, 0.7, 0.3)), white, mGrin, 0, 0.25, 0.55);
  mesh(sphere(1, 12, 8), tongue, mGrin, 0, -1.3, 0.45).scale.set(1.3, 0.6, 0.3);
  const mOpen = new THREE.Group();
  mouth.add(mOpen);
  mesh(sphere(1, 20, 14), mouthIn, mOpen, 0, 0, 0.2).scale.set(1.5, 1.9, 0.8);
  mesh(sphere(1, 12, 8), tongue, mOpen, 0, -0.9, 0.7).scale.set(1.0, 0.6, 0.3);
  const mFlat = mesh(capsule(0.45, 2.8), ink, mouth, -1.6, 0, 0.4);
  mFlat.rotation.z = Math.PI / 2;

  // Hair.
  const hairGroup = group(head);
  const cap = mesh(geo('cap', () => new THREE.SphereGeometry(R + 0.9, 48, 32, 0, TAU, 0, Math.PI * 0.56)), hair, hairGroup);
  cap.rotation.z = 0.5; // covers the crown and back, leaves the face free
  const back = mesh(sphere(R + 0.5, 40, 30), hairDark, hairGroup, -2.0, -1.0, 0);
  back.scale.set(0.95, 0.95, 1.0);
  // Fringe: a row of soft locks across the forehead.
  const fringe = group(hairGroup);
  for (let i = -3; i <= 3; i++) {
    const lock = new THREE.Mesh(sphere(1, 16, 12), hair);
    lock.castShadow = true;
    lock.scale.set(1.6, 3.8 - Math.abs(i) * 0.25, 2.2);
    onFace(lock, fringe, R, i * 0.2, 0.58 - Math.abs(i) * 0.02, -0.3);
    lock.rotateX(0.0);
  }
  const normalHair = [fringe];
  let swingers = [];
  let bob = null;
  if (pal.style === 'braids') {
    // Two braids from behind the ears, each a chain of plaited beads ending in a bow.
    for (const s of [-1, 1]) {
      const chain = [];
      let parent = group(hairGroup, -3.0, -4.5, s * 9.6);
      const start = parent;
      for (let i = 0; i < 7; i++) {
        const r = 2.7 - i * 0.12;
        const seg = group(parent, 0, i ? -3.0 : 0, 0);
        const bead = mesh(sphere(1, 18, 14), i % 2 ? hairDark : hair, seg);
        bead.scale.set(r * 1.05, r * 0.85, r);
        bead.rotation.z = (i % 2 ? 0.35 : -0.35);
        chain.push(seg);
        parent = seg;
      }
      const tip = group(parent, 0, -2.6, 0);
      for (const k of [-1, 1]) {
        const lobe = mesh(sphere(1, 14, 10), ribbon, tip, 0, 0, k * 1.6);
        lobe.scale.set(1.0, 1.4, 1.9);
      }
      mesh(sphere(0.9, 10, 8), ribbon, tip);
      const tuft = mesh(geo('tuft', () => new THREE.ConeGeometry(1.6, 3.2, 12)), hair, tip, 0, -2.2, 0);
      tuft.rotation.z = Math.PI;
      swingers.push({ start, chain, side: s });
      normalHair.push(start);
    }
    // Bow on top.
    const bow = group(hairGroup, 4.5, R - 1.0, 4.5);
    for (const s of [-1, 1]) {
      const lobe = mesh(sphere(1, 16, 12), ribbon, bow, 0, 0, s * 2.2);
      lobe.scale.set(1.6, 2.4, 2.6);
      lobe.rotation.x = s * 0.5;
    }
    mesh(sphere(1.2, 12, 10), ribbon, bow);
    normalHair.push(bow);
  } else {
    // Bob: a full volume around the back and sides, cut open at the face.
    bob = group(hairGroup, 0, 0, 0);
    const shell = mesh(geo('bob', () => new THREE.SphereGeometry(R + 1.8, 48, 32, Math.PI * 1.36, Math.PI * 1.28, Math.PI * 0.12, Math.PI * 0.62)), hair, bob, -0.4, -1.2, 0);
    shell.material = hair;
    shell.scale.set(1.02, 1.05, 1.06);
    // Inner side of the bob, darker.
    const inner = mesh(geo('bobIn', () => new THREE.SphereGeometry(R + 1.2, 40, 24, Math.PI * 1.36, Math.PI * 1.28, Math.PI * 0.4, Math.PI * 0.36)), hairDark, bob, -0.4, -1.2, 0);
    inner.material = new THREE.MeshStandardMaterial({ color: pal.hairDark, roughness: 0.6, side: THREE.BackSide });
    mats.push(inner.material);
    // Curled-in ends.
    for (const s of [-1, 1]) {
      const end = mesh(sphere(1, 18, 12), hair, bob, 1.5, -8.5, s * 10.4);
      end.scale.set(4.6, 2.4, 2.0);
    }
    // Star clip.
    const star = mesh(geo('starClip', () => new THREE.ExtrudeGeometry(starShape(3.6, 1.6), { depth: 1.0, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.35, bevelSegments: 3 })), gold, hairGroup);
    onFace(star, hairGroup, R + 1.4, 0.9, 0.52, 0);
    normalHair.push(bob, star);
  }

  // Punk crest: a row of flame-coloured spikes from forehead to nape.
  const punk = group(hairGroup);
  punk.visible = false;
  const spikes = [];
  const spikeGeo = geo('spike' + pal.punkA + pal.punkB, () => {
    const g = new THREE.ConeGeometry(2.6, 11, 16, 6);
    g.translate(0, 5.5, 0);
    const cA = new THREE.Color(pal.punkA), cB = new THREE.Color(pal.punkB);
    const cols = [];
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = THREE.MathUtils.clamp(pos.getY(i) / 11, 0, 1);
      const c = cA.clone().lerp(cB, k);
      cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  });
  for (let i = 0; i < 7; i++) {
    const a = 0.95 - i * 0.36; // from the forehead (+X) over the top to the back
    const s = new THREE.Mesh(spikeGeo, punkMat);
    s.castShadow = true;
    s.position.set(Math.sin(a) * (R - 1), Math.cos(a) * (R - 1), 0);
    s.rotation.z = -a;
    s.scale.set(1, 1.1 - Math.abs(i - 3) * 0.08, 1);
    punk.add(s);
    spikes.push(s);
  }
  const punkCap = mesh(geo('punkCap', () => new THREE.SphereGeometry(R + 0.4, 40, 24, 0, TAU, 0, Math.PI * 0.5)), hairDark, punk);
  punkCap.rotation.z = 0.35;

  // Water-drop shield.
  const shieldMat = new THREE.MeshPhysicalMaterial({
    color: '#9fe0ff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22,
    iridescence: 1, iridescenceIOR: 1.3, emissive: '#3aa8ff', emissiveIntensity: 0.15, depthWrite: false,
  });
  const shield = mesh(sphere(1, 40, 28), shieldMat, root, 0, 30, 0);
  shield.scale.set(24, 33, 24);
  shield.castShadow = false;
  shield.visible = false;

  // Sleeping z's are left to the film; nothing extra here.

  const all = [];
  root.traverse((o) => o.isMesh && all.push(o));
  let lastAlpha = 1;

  function setExpr(expr, open) {
    const closed = open < 0.25 || expr === 'sleep' || expr === 'happyClosed';
    for (const e of eyes) {
      for (const o of e.open) o.visible = !closed;
      e.closed.visible = closed;
      e.closed.rotation.z = expr === 'happyClosed' ? 0 : Math.PI;
      e.eg.scale.y = closed ? 1 : Math.max(0.15, open);
    }
    mSmile.visible = expr === 'smile';
    mGrin.visible = expr === 'grin' || expr === 'happyClosed';
    mOpen.visible = expr === 'open' || expr === 'surprised' || expr === 'hurt' || expr === 'sleep';
    mOpen.scale.setScalar(expr === 'sleep' ? 0.5 : expr === 'hurt' ? 0.75 : 1);
    mFlat.visible = expr === 'determined';
    // Brows: angry for determined, worried for hurt, raised when surprised.
    eyes.forEach((e, i) => {
      const side = i === 0 ? 1 : -1;
      const tilt = expr === 'determined' ? -0.35 : expr === 'hurt' ? 0.35 : 0;
      e.brow.rotation.z = 0;
      e.brow.children[0].rotation.z = Math.PI / 2 + side * tilt;
      e.brow.position.setLength(R + (expr === 'surprised' || expr === 'open' ? 0.9 : 0.25));
    });
  }

  return {
    object: root,
    update(o) {
      const t = o.t || 0;
      const st = o.st || { sway: 0, squash: 0, blinkSeed: 0 };
      const P = sisterPose(o.pose || 'idle', t, o.phase || 0);
      const expr = o.expr || exprFor(o.pose);
      const sq = st.squash || 0;
      body.scale.set(1 + sq * 0.22, 1 - sq * 0.25, 1 + sq * 0.22);
      body.position.y = -P.by;
      body.rotation.z = -P.lean;
      legs[0].hip.rotation.z = P.lf[0];
      legs[0].knee.rotation.z = P.lf[1];
      legs[1].hip.rotation.z = P.lb[0];
      legs[1].knee.rotation.z = P.lb[1];
      arms[0].sh.rotation.z = P.af[0];
      arms[0].el.rotation.z = P.af[1];
      arms[1].sh.rotation.z = P.ab[0];
      arms[1].el.rotation.z = P.ab[1];
      // Arms a little out from the body, so the dress never swallows them.
      arms[0].sh.rotation.x = -0.12;
      arms[1].sh.rotation.x = 0.12;
      const fl = Math.max(0, Math.min(4, Math.round((P.flare || 0) * 1.1)));
      dressMeshes.forEach((m, i) => (m.visible = i === fl));
      dressGroup.rotation.z = st.sway * 0.08;
      headPivot.rotation.z = st.sway * 0.12 + (o.pose === 'headbutt' ? 0.3 : 0);
      setExpr(expr, eyeOpen(st, t, expr));

      // Hair: normal or punk.
      const isPunk = !!o.punk;
      punk.visible = isPunk;
      for (const h of normalHair) h.visible = !isPunk;
      cap.visible = !isPunk;
      back.visible = !isPunk;
      if (isPunk) {
        spikes.forEach((s, i) => {
          const f = 1 + Math.sin(t * 13 + i * 1.7) * 0.08 + Math.sin(t * 31 + i) * 0.04;
          s.scale.y = (1.1 - Math.abs(i - 3) * 0.08) * f;
          s.rotation.x = Math.sin(t * 5 + i) * 0.06;
        });
        punkMat.emissiveIntensity = 0.35 + Math.sin(t * 9) * 0.08;
      }
      // Braids hang and swing with the spring; each bead lags a bit more.
      for (const b of swingers) {
        b.start.rotation.z = -0.15 + st.sway * 0.55;
        b.start.rotation.x = b.side * 0.12;
        b.chain.forEach((seg, i) => {
          if (i) seg.rotation.z = st.sway * 0.12 + Math.sin(t * 2 + i * 0.6) * 0.02;
        });
      }
      if (bob) bob.rotation.z = st.sway * 0.1;

      // Flash (invulnerability, transformation) as an emissive glow.
      const fl2 = o.flash || 0;
      mats.forEach((m, i) => {
        if (!m.emissive || !baseEmissive[i]) return;
        if (fl2 > 0) {
          m.emissive.setRGB(1, 1, 1);
          m.emissiveIntensity = fl2 * 0.9;
        } else if (m !== punkMat) {
          m.emissive.copy(baseEmissive[i]);
          m.emissiveIntensity = baseEmissiveI[i];
        }
      });
      shield.visible = !!o.shield;
      if (o.shield) {
        const w = Math.sin(t * 5) * 0.6;
        shield.scale.set(24 + w, 33 - w, 24 + w);
        shieldMat.emissiveIntensity = 0.15 + Math.sin(t * 3) * 0.05;
      }
      // Fading (walking into the dream gate).
      const a = o.alpha ?? 1;
      if (a !== lastAlpha) {
        for (const m of mats) {
          if (m === blush) continue;
          m.transparent = a < 1;
          m.opacity = a;
          m.depthWrite = a >= 1;
        }
        lastAlpha = a;
      }
    },
  };
}
