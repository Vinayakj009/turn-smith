/* The 3D cube (three.js): drawing, turn animations, swipe-to-turn, drag-to-look, hint glow and arrows.
 *
 * The cubies never really move: a turn rotates the layer's cubies for the animation, then puts them
 * back and repaints every sticker from the cube state. So nothing drifts, however many turns.
 * It renders only while something moves.
 */
import * as THREE from 'three';
import { STICKERS, BASE_MOVES, parseMove, solved, applyMove, isRotation } from './cube.js';

export const COLOURS = [0xF7F7F2, 0xD7263D, 0x16A34A, 0xFFD60A, 0xFF8C1A, 0x1E5BD8, 0x9AA3AE];
export const COLOUR_CSS = ['#F7F7F2', '#D7263D', '#16A34A', '#FFD60A', '#FF8C1A', '#1E5BD8', '#9AA3AE'];
const AXIS_VEC = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const HOME_VIEW = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.52, -0.62, 0, 'XYZ'));

function roundedSquare(size, r) {
  const s = size / 2, shape = new THREE.Shape();
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s); shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r); shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s); shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r); shape.quadraticCurveTo(-s, -s, -s + r, -s);
  return new THREE.ShapeGeometry(shape, 4);
}

export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

export class CubeView {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'cube-canvas';
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.camera.position.set(0, 0, 11);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(3, 6, 8);
    this.scene.add(sun);
    this.root = new THREE.Group();
    this.root.quaternion.copy(HOME_VIEW);
    this.scene.add(this.root);

    // 27 cubies, each a dark rounded-looking box with its stickers as children.
    const body = new THREE.BoxGeometry(0.97, 0.97, 0.97);
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x15171c });
    const stickerGeo = roundedSquare(0.84, 0.12);
    this.cubies = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.userData.home = new THREE.Vector3(x, y, z);
      const b = new THREE.Mesh(body, bodyMat);
      b.userData.cubie = g;
      g.add(b);
      this.root.add(g);
      this.cubies.push(g);
    }
    this.stickers = STICKERS.map((s, i) => {
      const mat = new THREE.MeshLambertMaterial({ color: COLOURS[s.face === 'U' ? 0 : 0], emissive: 0x000000 });
      const m = new THREE.Mesh(stickerGeo, mat);
      const n = new THREE.Vector3(...s.normal);
      m.position.copy(n.clone().multiplyScalar(0.487));
      m.lookAt(n.clone().multiplyScalar(2)); // planes face +z by default
      m.userData.sticker = i;
      const cubie = this.cubies.find((c) => c.userData.home.equals(new THREE.Vector3(...s.pos)));
      m.userData.cubie = cubie;
      cubie.add(m);
      return m;
    });
    this.letterMeshes = [];
    this.state = solved();
    this.paint();

    this.queue = [];
    this.anim = null;
    this.speed = 150;
    this.onTurn = null;      // (move) => void, a turn made by swipe
    this.onIdle = null;      // all queued animations done
    this.dirty = true;
    this.highlight = null;
    this.arrow = null;
    this.enabled = true;     // swipes turn layers
    this.looking = true;     // background drags turn the view
    this.slot = null;
    this._raf = this._raf.bind(this);
    this._bindPointer();
    requestAnimationFrame(this._raf);
  }

  // ---------- Placement ----------
  mount(slot) {
    if (this.slot === slot) { this.resize(); return; }
    this.slot = slot;
    slot.appendChild(this.canvas);
    this.resize();
    if (!this._ro) {
      this._ro = new ResizeObserver(() => this.resize());
    }
    this._ro.disconnect();
    this._ro.observe(slot);
  }
  resize() {
    if (!this.slot) return;
    const w = this.slot.clientWidth, h = this.slot.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    // Keep the whole cube in view in a narrow (phone) or wide box.
    const fit = 4.7;
    const vfov = 2 * Math.atan(Math.tan((32 * Math.PI) / 360) * Math.min(1, w / h));
    this.camera.position.z = fit / (2 * Math.tan(vfov / 2)) + 1.6;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // ---------- State ----------
  setState(s) {
    this.queue = [];
    if (this.anim) this._finishAnim(false);
    this.state = Uint8Array.from(s);
    this.paint();
  }
  paint() {
    for (let i = 0; i < 54; i++) this.stickers[i].material.color.setHex(COLOURS[this.state[i]]);
    this.dirty = true;
  }
  resetView(animated = true) {
    if (!animated) { this.root.quaternion.copy(HOME_VIEW); this.dirty = true; return; }
    this.viewAnim = { from: this.root.quaternion.clone(), to: HOME_VIEW.clone(), t0: performance.now(), dur: 300 };
  }
  // A quick full spin round the vertical axis (when a puzzle is solved).
  spin() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.spinAnim = { base: this.root.quaternion.clone(), t0: performance.now(), dur: 750 };
  }
  randomView(rand = Math.random) {
    const e = new THREE.Euler(0.35 + rand() * 0.4, (rand() * 2 - 1) * Math.PI, 0, 'XYZ');
    this.root.quaternion.setFromEuler(e);
    this.dirty = true;
  }
  setLetters(on) {
    this.letterMeshes.forEach((m) => m.parent.remove(m));
    this.letterMeshes = [];
    if (!on) return void (this.dirty = true);
    [4, 13, 22, 31, 40, 49].forEach((i) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      g.font = 'bold 84px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(0,0,0,.55)';
      g.fillText('URFDLB'[Math.floor(i / 9)], 64, 70);
      const tex = new THREE.CanvasTexture(c);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      const s = this.stickers[i];
      m.position.copy(s.position).multiplyScalar(1.003);
      m.quaternion.copy(s.quaternion);
      s.parent.add(m);
      this.letterMeshes.push(m);
    });
    this.dirty = true;
  }

  // ---------- Turns ----------
  // Queue a move for animation; the state used for painting changes when it finishes.
  turn(move, opts = {}) {
    this.queue.push({ move, dur: opts.dur || (isRotation(move) ? this.speed * 1.4 : this.speed) });
    this.dirty = true;
  }
  get busy() { return !!this.anim || this.queue.length > 0; }
  _startAnim(item) {
    const { base, turns } = parseMove(item.move);
    const d = BASE_MOVES[base];
    const axis = AXIS_VEC[d.axis];
    const angle = (Math.PI / 2) * d.sign * (turns === 3 ? -1 : turns);
    const pivot = new THREE.Group();
    this.root.add(pivot);
    for (const c of this.cubies) {
      const coord = Math.round(c.userData.home.dot(axis));
      if (d.layers.includes(coord)) pivot.attach(c);
    }
    this.anim = { item, pivot, axis, angle, t0: performance.now(), dur: item.dur * (turns === 2 ? 1.5 : 1) };
  }
  _finishAnim(apply = true) {
    const a = this.anim;
    if (!a) return;
    for (const c of [...a.pivot.children]) {
      this.root.attach(c);
      c.position.copy(c.userData.home);
      c.quaternion.identity();
    }
    this.root.remove(a.pivot);
    if (apply) this.state = applyMove(this.state, a.item.move);
    this.anim = null;
    this.paint();
    this._placeHelpers();
  }

  _raf(now) {
    requestAnimationFrame(this._raf);
    if (this.viewAnim) {
      const v = this.viewAnim, t = Math.min(1, (now - v.t0) / v.dur);
      this.root.quaternion.slerpQuaternions(v.from, v.to, 1 - Math.pow(1 - t, 3));
      if (t >= 1) { this.viewAnim = null; this._placeHelpers(); }
      this.dirty = true;
    }
    if (this.spinAnim) {
      const v = this.spinAnim, t = Math.min(1, (now - v.t0) / v.dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.root.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), e * Math.PI * 2).multiply(v.base));
      if (t >= 1) { this.root.quaternion.copy(v.base); this.spinAnim = null; }
      this.dirty = true;
    }
    if (!this.anim && this.queue.length) this._startAnim(this.queue.shift());
    if (this.anim) {
      const a = this.anim;
      const t = Math.min(1, (now - a.t0) / a.dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      a.pivot.quaternion.setFromAxisAngle(a.axis, a.angle * e);
      this.dirty = true;
      if (t >= 1) {
        this._finishAnim(true);
        if (!this.anim && !this.queue.length && this.onIdle) this.onIdle();
      }
    }
    if (this.highlight) {
      const k = 0.16 + 0.12 * Math.sin(now / 160);
      for (const i of this.highlight.stickers) this.stickers[i].material.emissive.setScalar(k);
      this.dirty = true;
    }
    if (this.dirty && this.slot) { this.renderer.render(this.scene, this.camera); this.dirty = false; }
  }

  // ---------- Hint glow and arrow ----------
  // Light up the layer of `move` and draw a curved arrow showing which way it turns.
  showMove(move) {
    this.clearMove();
    if (!move) return;
    this.highlightMove = move;
    this._placeHelpers();
  }
  clearMove() {
    if (this.highlight) for (const i of this.highlight.stickers) this.stickers[i].material.emissive.setScalar(0);
    this.highlight = null;
    this.highlightMove = null;
    if (this.arrow) { this.root.remove(this.arrow); this.arrow = null; }
    this.dirty = true;
  }
  _placeHelpers() {
    const move = this.highlightMove;
    if (!move) return;
    if (this.highlight) for (const i of this.highlight.stickers) this.stickers[i].material.emissive.setScalar(0);
    if (this.arrow) { this.root.remove(this.arrow); this.arrow = null; }
    const { base, turns } = parseMove(move);
    const d = BASE_MOVES[base];
    const axis = AXIS_VEC[d.axis];
    const stickers = [];
    STICKERS.forEach((s, i) => { if (d.layers.includes(new THREE.Vector3(...s.pos).dot(axis))) stickers.push(i); });
    this.highlight = { stickers };
    // Arrow: an arc round the turning axis. For a face you can see, it is drawn on the face itself;
    // otherwise (hidden faces, middle layers) it rings the layer on the side facing the camera.
    const sign = d.sign * (turns === 3 ? -1 : 1);
    const camLocal = this.camera.position.clone().applyQuaternion(this.root.quaternion.clone().invert()).normalize();
    const layer = d.layers.length === 1 ? d.layers[0] : 0;
    const onFace = layer !== 0 && axis.clone().multiplyScalar(layer).dot(camLocal) > 0.25;
    const arcLen = onFace ? (turns === 2 ? Math.PI * 1.7 : Math.PI * 1.25) : (turns === 2 ? Math.PI * 0.95 : Math.PI * 0.55);
    const radius = onFace ? 0.95 : 2.05;
    const tubeR = onFace ? 0.075 : 0.07;
    const grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x111827, depthTest: false, transparent: true, opacity: 0.85 });
    const tube = new THREE.Mesh(new THREE.TorusGeometry(radius, tubeR, 8, 48, arcLen), mat);
    grp.add(tube);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(onFace ? 0.22 : 0.2, 0.42, 16), mat);
    cone.position.set(radius * Math.cos(arcLen), radius * Math.sin(arcLen), 0);
    cone.rotation.z = arcLen; // cone points +y; at the arc end the anticlockwise direction is angle + 90°
    grp.add(cone);
    grp.renderOrder = 10; tube.renderOrder = 10; cone.renderOrder = 10;
    // The arc runs anticlockwise about +z. Point +z along the turn axis (flipped for clockwise turns).
    const axisSigned = axis.clone().multiplyScalar(sign >= 0 ? 1 : -1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axisSigned);
    // Spin it round the axis so the middle of the arc faces the camera (or, on a face, the top).
    let want = camLocal.clone().sub(axisSigned.clone().multiplyScalar(camLocal.dot(axisSigned)));
    if (onFace) want = new THREE.Vector3(0, 1, 0).sub(axisSigned.clone().multiplyScalar(axisSigned.y));
    if (want.lengthSq() < 1e-4) want = new THREE.Vector3(0, 0, 1).sub(axisSigned.clone().multiplyScalar(axisSigned.z));
    if (want.lengthSq() > 1e-4) {
      want.normalize();
      const mid = new THREE.Vector3(Math.cos(arcLen / 2), Math.sin(arcLen / 2), 0).applyQuaternion(q);
      const ang = Math.atan2(mid.clone().cross(want).dot(axisSigned), mid.dot(want));
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(axisSigned, ang));
    }
    grp.quaternion.copy(q);
    grp.position.copy(axis.clone().multiplyScalar(onFace ? layer * 1.56 : layer * 1.0));
    this.arrow = grp;
    this.root.add(grp);
    this.dirty = true;
  }

  // ---------- Pointer: swipe a layer, or drag the background to look around ----------
  _bindPointer() {
    const el = this.canvas;
    el.style.touchAction = 'none';
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let drag = null;
    const hitAt = (e) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const hits = ray.intersectObjects(this.cubies, true);
      return hits[0] || null;
    };
    el.addEventListener('pointerdown', (e) => {
      if (drag) return;
      el.setPointerCapture(e.pointerId);
      const hit = hitAt(e);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, hit, used: false };
      if (hit) {
        // Where on the cube, in cube coordinates, and which face was touched.
        const inv = this.root.quaternion.clone().invert();
        const p = hit.point.clone().applyQuaternion(inv);
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).applyQuaternion(inv).round();
        const cubie = hit.object.userData.cubie;
        drag.cube = { p, n, home: cubie.userData.home.clone() };
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.cube && this.enabled) {
        if (drag.used) return;
        const r = el.getBoundingClientRect();
        if (Math.hypot(dx, dy) < Math.max(10, r.width * 0.025)) return;
        drag.used = true;
        const m = this._swipeMove(drag.cube, dx, dy);
        if (m && this.onTurn) this.onTurn(m);
        return;
      }
      if (!this.looking) return;
      // Look around: turn the whole view (does not change the cube).
      const mx = e.clientX - drag.lx, my = e.clientY - drag.ly;
      drag.lx = e.clientX; drag.ly = e.clientY;
      const k = 0.008;
      const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), mx * k);
      const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), my * k);
      this.root.quaternion.premultiply(qy).premultiply(qx);
      this.dirty = true;
      this._looked = true;
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      if (this._looked) { this._looked = false; this._placeHelpers(); }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  // Which layer turn a swipe means: of the two axes along the touched face, the one whose turning
  // direction (seen on screen) best matches the swipe.
  _swipeMove(c, dx, dy) {
    const n = c.n;
    const axes = ['x', 'y', 'z'].filter((a) => Math.abs(AXIS_VEC[a].dot(n)) < 0.5);
    const swipe = new THREE.Vector2(dx, -dy).normalize();
    let best = null;
    for (const a of axes) {
      const axis = AXIS_VEC[a];
      // Moving direction of the touched point when the layer turns anticlockwise about +axis.
      const tangent = axis.clone().cross(c.p).normalize();
      if (tangent.lengthSq() < 1e-6) continue;
      const p0 = c.p.clone().applyQuaternion(this.root.quaternion).project(this.camera);
      const p1 = c.p.clone().add(tangent.multiplyScalar(0.3)).applyQuaternion(this.root.quaternion).project(this.camera);
      // project() gives -1..1 on both axes; scale x by the aspect ratio so angles match the screen.
      const fix = new THREE.Vector2((p1.x - p0.x) * this.camera.aspect, p1.y - p0.y).normalize();
      const score = fix.dot(swipe);
      if (!best || Math.abs(score) > Math.abs(best.score)) best = { a, score };
    }
    if (!best) return null;
    const layer = Math.round(c.home.dot(AXIS_VEC[best.a]));
    const positive = best.score > 0; // anticlockwise about +axis
    return layerMove(best.a, layer, positive);
  }
}

// The move name for turning `layer` (-1, 0, 1) on `axis` anticlockwise (positive) or clockwise about +axis.
export function layerMove(axis, layer, positive) {
  const names = { x: ['L', 'M', 'R'], y: ['D', 'E', 'U'], z: ['B', 'S', 'F'] }[axis];
  const base = names[layer + 1];
  const d = BASE_MOVES[base];
  // d.sign is the direction of a clockwise (plain) turn; positive = sign +1.
  const plain = (d.sign > 0) === positive;
  return base + (plain ? '' : "'");
}
