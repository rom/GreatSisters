// The 3D view: draws a running Game with three.js (WebGL).
//
// It only reads the game state; the game logic is the same in 2D and 3D.
// Every frame the camera follows the game camera, and every entity (sister,
// creature, boss, item, shot) is matched to a 3D model from a pool. The
// HUD stays 2D: Game.renderOverlay() draws it on the canvas above.

import * as THREE from '../../vendor/three/build/three.module.js';
import { EffectComposer } from '../../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../../vendor/three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../../vendor/three/addons/postprocessing/OutputPass.js';
import { Level3D, LIGHTS, skyTex } from './world3d.js';
import { createSister } from './sisters3d.js';
import { createEnemy, createBoss, createItem, createEnemyShot, createGate } from './creatures3d.js';
import { WORLDS } from '../art/world.js';
import { ROWS } from '../levels.js';
import { settings } from '../settings.js';

const T = 32;
const FOV = 30;
const toX = (x) => x / T;
const toY = (y) => ROWS - y / T;

/** True when the browser can create a WebGL context. */
export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

// ---- particles ----------------------------------------------------------------

function particleMaterial(additive) {
  return new THREE.ShaderMaterial({
    uniforms: { scale: { value: 300 } },
    vertexShader: `
      attribute float size;
      attribute vec4 rgba;
      varying vec4 vColor;
      uniform float scale;
      void main() {
        vColor = rgba;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * scale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec4 vColor;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.0, r);
        gl_FragColor = vec4(vColor.rgb * (1.0 + a * 0.8), vColor.a * a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

class PointCloud {
  constructor(n, additive) {
    this.n = n;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    this.size = new Float32Array(n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('rgba', new THREE.BufferAttribute(this.col, 4));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.mat = particleMaterial(additive);
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.count = 0;
  }
  begin() {
    this.count = 0;
  }
  add(x, y, z, c, a, s) {
    if (this.count >= this.n) return;
    const i = this.count++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.col[i * 4] = c.r;
    this.col[i * 4 + 1] = c.g;
    this.col[i * 4 + 2] = c.b;
    this.col[i * 4 + 3] = a;
    this.size[i] = s;
  }
  end() {
    this.geo.setDrawRange(0, this.count);
    for (const k of ['position', 'rgba', 'size']) this.geo.attributes[k].needsUpdate = true;
  }
}

// ---- the renderer -------------------------------------------------------------

export class Renderer3D {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'gl';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.5, 1200);

    this.hemi = new THREE.HemisphereLight('#ffffff', '#444444', 1.4);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun, this.sun.target);
    // A cool rim light from behind gives the characters a bright edge.
    this.rim = new THREE.DirectionalLight('#bcd8ff', 0.9);
    this.scene.add(this.rim, this.rim.target);
    // A soft fill from the camera side.
    this.fill = new THREE.DirectionalLight('#ffe8f0', 0.5);
    this.scene.add(this.fill, this.fill.target);

    this.sparks = new PointCloud(2500, true);
    this.puffs = new PointCloud(800, false);
    this.ambient = new PointCloud(400, true);
    this.scene.add(this.sparks.points, this.puffs.points, this.ambient.points);
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.8, 0.6), new THREE.MeshStandardMaterial({ roughness: 0.7 }), 300);
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    this.debris.count = 0;
    this.scene.add(this.debris);

    this.boltMat = new THREE.MeshBasicMaterial({ color: '#fff36a', transparent: true, opacity: 0.25, depthWrite: false });
    this.strikeMat = new THREE.MeshStandardMaterial({ color: '#fffbe0', emissive: '#fff6c0', emissiveIntensity: 6 });
    this.boltGeo = new THREE.BoxGeometry(1, 1, 0.6);
    this.boltPool = [];

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Bloom runs on the linear HDR image: a threshold above 1 lets only
    // emissive things (crystals, fire, lava, lightning) glow, not sunlit white.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.45, 1.15);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envs = new Map(); // world id → environment map
    this.live = new Map(); // game object → { model, key }
    this.pool = new Map(); // key → [models]
    this.level = null;
    this.game = null;
    this.quality = 1;
    this.w = 0;
    this.h = 0;
    this.amb = null;
    this.tmpV = new THREE.Vector3();
    this.tmpO = new THREE.Object3D();
    this.tmpC = new THREE.Color();
  }

  setQuality(q) {
    const nq = q === 'low' ? 0 : 1;
    if (nq === this.quality) return;
    this.quality = nq;
    this.renderer.shadowMap.enabled = nq > 0;
    this.bloom.enabled = nq > 0;
    this.level = null; // rebuild with the new detail level
    this.resize(this.w, this.h, this.pr, true);
  }

  /** Size the WebGL canvas (CSS pixels) and the drawing buffer. */
  resize(w, h, pr, force) {
    pr = Math.min(pr || 1, this.quality ? 2 : 1);
    if (!force && w === this.w && h === this.h && pr === this.pr) return;
    this.w = w;
    this.h = h;
    this.pr = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  // ---- model pool ----

  take(key, make) {
    const list = this.pool.get(key);
    const m = list && list.length ? list.pop() : make();
    m.object.visible = true;
    this.scene.add(m.object);
    return m;
  }

  sync(obj, key, make) {
    let e = this.live.get(obj);
    if (e && e.key !== key) {
      this.release(obj, e);
      e = null;
    }
    if (!e) {
      e = { model: this.take(key, make), key };
      this.live.set(obj, e);
    }
    e.seen = this.frame;
    return e.model;
  }

  release(obj, e) {
    this.scene.remove(e.model.object);
    if (!this.pool.has(e.key)) this.pool.set(e.key, []);
    this.pool.get(e.key).push(e.model);
    this.live.delete(obj);
  }

  clearLive() {
    for (const [obj, e] of [...this.live]) this.release(obj, e);
  }

  /** Image-based lighting: an environment map made from the world's sky, so glossy and metal things reflect it. */
  envFor(w) {
    if (!this.envs.has(w.id)) {
      const env = new THREE.Scene();
      env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex(w), side: THREE.BackSide })));
      // A couple of soft bright panels: highlights in glossy surfaces.
      const panel = new THREE.MeshBasicMaterial({ color: new THREE.Color(LIGHTS[w.id].sun).multiplyScalar(4) });
      const a = new THREE.Mesh(new THREE.PlaneGeometry(30, 18), panel);
      a.position.set(20, 30, 20);
      a.lookAt(0, 0, 0);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(w.sky[2]).multiplyScalar(1.6) }));
      b.position.set(-25, 10, 30);
      b.lookAt(0, 0, 0);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: new THREE.Color(w.ground).lerp(new THREE.Color(w.dirtDark), 0.5) }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -8;
      env.add(a, b, ground);
      this.envs.set(w.id, this.pmrem.fromScene(env, 0.04).texture);
    }
    return this.envs.get(w.id);
  }

  // ---- level ----

  loadLevel(game) {
    this.endTitle();
    if (this.level) {
      this.scene.remove(this.level.root);
      this.level.dispose();
    }
    this.clearLive();
    // Sister models carry the player's colours: never reuse them across games.
    for (const k of [...this.pool.keys()]) if (k.startsWith('sister')) this.pool.delete(k);
    this.game = game;
    this.level = new Level3D(game, this.quality);
    this.scene.add(this.level.root);
    const w = WORLDS[game.world];
    const L = LIGHTS[w.id];
    this.world = w;
    this.scene.fog = new THREE.Fog(new THREE.Color(w.sky[2]).lerp(new THREE.Color(w.sky[1]), 0.2), 34, 34 + L.fog);
    this.hemi.color.set(L.hemiSky);
    this.hemi.groundColor.set(L.hemiGround);
    this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
    this.rim.color.set(w.id === 'lava' ? '#ff7a3a' : w.id === 'nightmare' ? '#c06aff' : '#bcd8ff');
    this.renderer.toneMappingExposure = L.exposure;
    this.scene.environment = this.envFor(w);
    this.scene.environmentIntensity = 0.55;
    // Ambient motes in the world's style.
    const R = (i) => ((Math.sin(i * 12.9898 + game.n * 78.233) * 43758.5453) % 1 + 1) % 1;
    this.amb = Array.from({ length: this.quality ? 260 : 90 }, (_, i) => ({
      x: R(i) * 60 - 30, y: R(i + 0.5) * 16, z: -6 + R(i + 0.7) * 9, s: 0.5 + R(i + 0.3), ph: R(i + 0.9) * 6.28,
    }));
    this.ambColor = new THREE.Color({ petal: '#ffb0d8', sprinkle: '#7dffd8', gear: '#ffd36a', firefly: '#d8ff6a', bubble: '#c8f8ff', feather: '#ffffff', ember: '#ff8a3a', wisp: '#d08aff' }[w.particle] || '#ffffff');
  }

  // ---- frame ----

  /**
   * Draw the game. viewW/viewH: the game's view size in game units (as the
   * 2D renderer uses), w/h/pr: the canvas size in CSS pixels and pixel ratio.
   */
  render(game, w, h, pr) {
    this.resize(w, h, pr);
    if (!this.level || this.game !== game || this.level.game !== game) this.loadLevel(game);
    this.frame = (this.frame || 0) + 1;
    const t = game.time;
    const viewW = game.viewW || (480 * w) / h;
    const cx = toX(game.camX + viewW / 2);

    // Camera: looks slightly down on the action; shakes with the game.
    let sx = 0, sy = 0;
    if (game.shake > 0 && settings.shake && !settings.reducedMotion) {
      sx = (Math.random() - 0.5) * game.shake * 0.45;
      sy = (Math.random() - 0.5) * game.shake * 0.45;
    }
    const halfH = ROWS / 2;
    const dist = halfH / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.position.set(cx + sx, halfH + 2.4 + sy, dist + 1.2);
    this.camera.lookAt(cx + sx, halfH - 0.15 + sy, 0);
    // Lights follow the camera so shadows cover the visible area.
    const span = (viewW / T) / 2 + 4;
    this.sun.position.set(cx + 7, 22, 16);
    this.sun.target.position.set(cx, 4, 0);
    const sc = this.sun.shadow.camera;
    if (sc.right !== span) {
      sc.left = -span - 4;
      sc.right = span + 4;
      sc.top = 16;
      sc.bottom = -10;
      sc.near = 1;
      sc.far = 80;
      sc.updateProjectionMatrix();
    }
    this.rim.position.set(cx - 6, 14, -14);
    this.rim.target.position.set(cx, 4, 0);
    this.fill.position.set(cx - 4, 9, 30);
    this.fill.target.position.set(cx, 5, 0);

    this.level.update(t, cx);
    this.drawEntities(game, t);
    this.drawParticles(game, t, cx);

    for (const [obj, e] of [...this.live]) if (e.seen !== this.frame) this.release(obj, e);

    this.sparks.mat.uniforms.scale.value = this.puffs.mat.uniforms.scale.value = this.ambient.mat.uniforms.scale.value = (h * pr) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    if (this.quality > 0) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Game coordinates → canvas pixels (CSS px times pr), or null when behind the camera. */
  project(x, y, w, h) {
    const v = this.tmpV.set(toX(x), toY(y), 0.3).project(this.camera);
    if (v.z > 1) return null;
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  }

  drawEntities(game, t) {
    const camX = game.camX, viewW = game.viewW;
    const inView = (x) => x > camX - 90 && x < camX + viewW + 90;
    const turn = (o, facing) => (o.rotation.y = facing >= 0 ? -0.5 : Math.PI + 0.5);
    const frozen = game.freezeT > 0;

    // Gate and checkpoints.
    if (!game.L.boss) {
      const gate = this.sync(game.L.exit, 'gate', () => createGate(WORLDS[game.world].accent));
      gate.object.position.set(game.L.exit.x + 0.5, ROWS - game.L.exit.y, 0);
      gate.update({ t });
    }
    for (const cp of game.L.checkpoints) {
      if (!inView(cp.x * T)) continue;
      const m = this.sync(cp, 'item:checkpoint', () => createItem('checkpoint'));
      m.object.position.set(cp.x + 0.5, ROWS - (cp.y + 1), 0);
      m.object.rotation.y = 0;
      m.update({ t, on: game.cpReached.has(cp.x) });
    }

    // Items.
    for (const it of game.items) {
      if (it.gone || !inView(it.x)) continue;
      const kind = it.kind;
      const m = this.sync(it, 'item:' + kind + (kind === 'gem' ? ':' + it.color : ''), () => createItem(kind));
      let y = kind === 'firewheel' && it.y0 ? it.y - 9 : it.y;
      if (it.static && kind === 'gem') y += Math.sin(it.t * 2) * 2;
      m.object.position.set(toX(it.x), toY(y), 0.15);
      m.object.rotation.y = 0;
      m.update({ t: it.t ?? t, color: it.color, compress: it.compress, on: false });
    }

    // Creatures.
    for (const e of game.enemies) {
      if (!inView(e.x)) continue;
      if (!e.alive && e.flat && e.deadT > 0.6) continue;
      const m = this.sync(e, 'enemy:' + e.type, () => createEnemy(e.type));
      m.object.position.set(toX(e.x), toY(e.y), 0);
      turn(m.object, e.facing);
      m.update({ t: frozen && e.alive ? 0 : e.t, frozen: frozen && e.alive, dead: !e.alive && !e.flat, flat: e.flat, roll: e.roll, air: !e.onGround });
    }

    // Boss.
    if (game.boss) {
      const b = game.boss;
      const m = this.sync(b, 'boss:' + b.kind, () => createBoss(b.kind));
      m.object.position.set(toX(b.x), toY(b.y), 0);
      turn(m.object, b.facing);
      m.update({ t: frozen ? 0 : b.t, hurt: b.hurt, charging: b.charging, flying: b.flying, dead: b.dead });
    }

    // Lightning bolts: a warning column, then the strike.
    let bi = 0;
    for (const bo of game.bolts) {
      if (bo.t < 0) continue;
      let m = this.boltPool[bi];
      if (!m) {
        m = new THREE.Mesh(this.boltGeo, this.boltMat);
        this.boltPool.push(m);
        this.scene.add(m);
      }
      bi++;
      m.visible = true;
      const groundY = toY((game.bossInfo ? game.bossInfo.y : 12) * T);
      if (!bo.struck) {
        m.material = this.boltMat;
        this.boltMat.opacity = 0.18 + 0.15 * Math.sin(bo.t * 30);
        m.scale.set(1.1, ROWS - groundY + 2, 1.2);
        m.position.set(toX(bo.x), groundY + (ROWS - groundY) / 2 + 1, 0);
      } else {
        m.material = this.strikeMat;
        m.scale.set(0.18, ROWS - groundY + 2, 0.18);
        m.position.set(toX(bo.x) + (Math.random() - 0.5) * 0.3, groundY + (ROWS - groundY) / 2 + 1, 0.2);
      }
    }
    for (; bi < this.boltPool.length; bi++) this.boltPool[bi].visible = false;

    // Sisters.
    for (const p of game.players) {
      if (p.out) continue;
      const m = this.sync(p, 'sister:' + p.id + ':' + p.sister, () => createSister(p.pal));
      const o = m.object;
      o.position.set(toX(p.x), toY(p.y), 0.05);
      if (p.inGate && game.state === 'clear') {
        const a = Math.max(0, 1 - p.gateT * 1.2);
        o.visible = a > 0;
        o.scale.setScalar((1 / 32) * (1 - p.gateT * 0.3));
        turn(o, 1);
        m.update({ t, pose: 'win', punk: p.punk, st: p.st, alpha: a });
        continue;
      }
      o.scale.setScalar(1 / 32);
      o.visible = !(p.inv > 0 && !p.dead && Math.floor(p.inv * 12) % 2 && game.state === 'play');
      turn(o, p.facing);
      m.update({ t, pose: game.poseOf(p), phase: p.phase, punk: p.punk, st: p.st, shield: p.shield, flash: p.transform > 0 ? 1 : 0, alpha: 1 });
    }

    // Shots.
    for (const s of game.shots) {
      const k = s.kind === 'homing' ? 'homing' : 'dreamball';
      const m = this.sync(s, 'item:' + k, () => createItem(k));
      m.object.position.set(toX(s.x), toY(s.y), 0.3);
      m.update({ t: s.t * 3 });
    }
    for (const s of game.eshots) {
      const m = this.sync(s, 'eshot:' + s.kind, () => createEnemyShot(s.kind));
      m.object.position.set(toX(s.x), toY(s.y), 0.3);
      m.update({ t, vx: s.vx, vy: s.vy });
    }
  }

  drawParticles(game, t, cx) {
    const sp = this.sparks, pf = this.puffs, c = this.tmpC;
    sp.begin();
    pf.begin();
    let nd = 0;
    const o = this.tmpO;
    for (let i = 0; i < game.particles.length; i++) {
      const p = game.particles[i];
      if (p.type === 'text') continue;
      const a = Math.max(0, Math.min(1, p.life / (p.max || 1)));
      const X = toX(p.x), Y = toY(p.y), Z = 0.35 + ((i * 37) % 10) * 0.04;
      switch (p.type) {
        case 'debris':
          if (nd < 300) {
            o.position.set(X, Y, Z);
            o.rotation.set(p.rot || 0, (p.rot || 0) * 0.7, p.rot || 0);
            o.scale.setScalar((p.size || 6) / T);
            o.updateMatrix();
            this.debris.setMatrixAt(nd, o.matrix);
            this.debris.setColorAt(nd, c.set(p.color || '#c08060'));
            nd++;
          }
          break;
        case 'smoke':
          pf.add(X, Y, Z, c.set(p.color || '#ffffff'), a * 0.45, ((p.size || 5) * (2 - a) * 2.2) / T);
          break;
        case 'feather':
          pf.add(X, Y, Z, c.set('#ffffff'), Math.min(1, a * 2), 0.35);
          break;
        case 'star':
          sp.add(X, Y, Z, c.set(p.color || '#ffffff').multiplyScalar(1.6), a, ((p.size || 4) * 3) / T);
          break;
        default:
          sp.add(X, Y, Z, c.set(p.color || '#ffffff').multiplyScalar(1.3), a, ((p.size || 3) * 2.6) / T);
      }
    }
    this.debris.count = nd;
    this.debris.instanceMatrix.needsUpdate = true;
    if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
    // Ambient motes drift around the camera.
    const am = this.ambient;
    am.begin();
    for (const m of this.amb || []) {
      const wx = ((((m.x + cx - t * 0.3 * m.s) % 60) + 60) % 60) - 30 + cx;
      const wy = (((m.y - t * 0.25 * m.s * (this.world.particle === 'bubble' || this.world.particle === 'ember' ? -1 : 1)) % 16) + 16) % 16;
      am.add(wx + Math.sin(t + m.ph) * 0.4, wy, m.z, this.ambColor, 0.35 + 0.35 * Math.sin(t * 2 + m.ph), 0.12 * m.s);
    }
    am.end();
    sp.end();
    pf.end();
  }

  // ---- title screen ----

  /**
   * The title backdrop: a strip of the world (cycling every 20 s), both
   * sisters on either side of the menu and the Giant Dream Diamond.
   * o = { t, w, h, pr, pals: [lova, maja], states: [st, st], punk, wide }
   */
  renderTitle(o) {
    this.resize(o.w, o.h, o.pr);
    const world = Math.floor(o.t / 20) % WORLDS.length;
    if (!this.title || this.title.world !== world || this.title.quality !== this.quality) {
      if (this.level) {
        this.scene.remove(this.level.root);
        this.level.dispose();
        this.level = null;
        this.game = null;
      }
      this.clearLive();
      // A plain stretch of ground for the backdrop.
      const cols = 160;
      const grid = Array.from({ length: ROWS }, (_, cy) => Array.from({ length: cols }, (_, cx) => (cy >= 12 ? '#' : '.')));
      const fake = {
        world, n: 900 + world, cols, grid, bumps: new Map(), tileVersion: 0, L: { exit: { x: 0, y: 0 }, checkpoints: [] },
        tile: (cx, cy) => (cy < 0 || cy >= ROWS || cx < 0 || cx >= cols ? '.' : grid[cy][cx]),
      };
      if (this.title) {
        this.scene.remove(this.title.level.root);
        this.title.level.dispose();
      }
      const level = new Level3D(fake, this.quality);
      this.scene.add(level.root);
      const w = WORLDS[world], L = LIGHTS[w.id];
      this.world = w;
      this.scene.fog = new THREE.Fog(new THREE.Color(w.sky[2]).lerp(new THREE.Color(w.sky[1]), 0.2), 34, 34 + L.fog);
      this.hemi.color.set(L.hemiSky);
      this.hemi.groundColor.set(L.hemiGround);
      this.hemi.intensity = L.hemiI;
      this.sun.color.set(L.sun);
      this.sun.intensity = L.sunI;
      this.renderer.toneMappingExposure = L.exposure;
    this.scene.environment = this.envFor(w);
    this.scene.environmentIntensity = 0.55;
      this.title = { world, level, quality: this.quality, sisters: this.title ? this.title.sisters : null, diamond: this.title ? this.title.diamond : null };
      this.amb = this.amb || Array.from({ length: 160 }, (_, i) => ({ x: (i * 7.3) % 60 - 30, y: (i * 3.7) % 16, z: -6 + ((i * 1.9) % 9), s: 0.5 + ((i * 0.37) % 1), ph: i }));
      this.ambColor = new THREE.Color('#ffffff');
    }
    const T3 = this.title;
    if (!T3.sisters || T3.palKey !== JSON.stringify(o.pals)) {
      if (T3.sisters) for (const m of T3.sisters) this.scene.remove(m.object);
      T3.sisters = o.pals.map((pal) => createSister(pal));
      T3.palKey = JSON.stringify(o.pals);
      for (const m of T3.sisters) this.scene.add(m.object);
    }
    if (!T3.diamond) {
      T3.diamond = createItem('giantDiamond');
      this.scene.add(T3.diamond.object);
    }
    const t = o.t;
    const cx = 40 + t * 0.9;
    const aspect = o.w / Math.max(1, o.h);
    this.camera.position.set(cx, 6.6, 21);
    this.camera.lookAt(cx, 5.2, 0);
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 21 * aspect;
    const spread = o.wide ? Math.min(half * 0.74, 7.5) : Math.min(half * 0.55, 3.2);
    const [lova, maja] = T3.sisters;
    lova.object.position.set(cx - spread, 3, 1.2);
    lova.object.rotation.y = -0.15;
    maja.object.position.set(cx + spread, 3, 1.2);
    maja.object.rotation.y = Math.PI + 0.15;
    const s = (o.wide ? 2.2 : 1.6) / 32;
    lova.object.scale.setScalar(s);
    maja.object.scale.setScalar(s);
    lova.update({ t, pose: o.punk ? 'win' : 'wave', punk: o.punk, st: o.states[0] });
    maja.update({ t: t + 0.7, pose: o.punk ? 'wave' : 'idle', punk: o.punk, st: o.states[1] });
    T3.diamond.object.position.set(cx + half * 0.55, 12.5 + Math.sin(t * 1.2) * 0.3, -10);
    T3.diamond.object.scale.setScalar(1.4);
    T3.diamond.update({ t });
    this.sun.position.set(cx + 7, 22, 16);
    this.sun.target.position.set(cx, 4, 0);
    const sc = this.sun.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 16;
    sc.bottom = -10;
    sc.updateProjectionMatrix();
    this.rim.position.set(cx - 6, 14, -14);
    this.rim.target.position.set(cx, 4, 0);
    this.fill.position.set(cx - 4, 9, 30);
    this.fill.target.position.set(cx, 5, 0);
    T3.level.update(t, cx);
    this.sparks.begin();
    this.sparks.end();
    this.puffs.begin();
    this.puffs.end();
    this.debris.count = 0;
    const am = this.ambient;
    am.begin();
    for (const m of this.amb) am.add(cx + ((((m.x - t * 0.3 * m.s) % 60) + 60) % 60) - 30, (m.y + t * 0.2 * m.s) % 16, m.z, this.ambColor, 0.25 + 0.25 * Math.sin(t * 2 + m.ph), 0.12 * m.s);
    am.end();
    this.sparks.mat.uniforms.scale.value = this.puffs.mat.uniforms.scale.value = this.ambient.mat.uniforms.scale.value = (o.h * this.pr) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    if (this.quality > 0) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** Leave the title backdrop (a game is about to be drawn). */
  endTitle() {
    if (!this.title) return;
    this.scene.remove(this.title.level.root);
    this.title.level.dispose();
    for (const m of this.title.sisters || []) this.scene.remove(m.object);
    if (this.title.diamond) this.scene.remove(this.title.diamond.object);
    this.title = null;
  }

  dispose() {
    this.endTitle();
    this.clearLive();
    if (this.level) this.level.dispose();
    this.renderer.dispose();
  }
}
