// Three.js 场景：所有几何均来自 baseline.json + 方案差异；坐标映射 (x, y, h) → three (x, h, -y)。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { A, ZONES } from '../src/core/model.js';
import { directE, occluders } from '../src/core/lighting.js';

const V = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.0, ...o });

function textSprite(text, { size = 0.22, color = '#18232c', bg = 'rgba(255,255,255,0.88)' } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const fs = 44; g.font = `600 ${fs}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 28; c.width = w; c.height = fs + 22;
  g.font = `600 ${fs}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, c.height, 14); g.fill();
  g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 14, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set((size * w) / c.height, size, 1); s.renderOrder = 10;
  return s;
}

export class Scene3D {
  constructor(el) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.persp = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
    this.ortho = new THREE.OrthographicCamera(-10, 10, 5, -5, 0.1, 100);
    this.pov = new THREE.PerspectiveCamera(62, 1, 0.02, 60);
    this.camera = this.persp;
    this.controls = new OrbitControls(this.persp, this.renderer.domElement);
    this.controls.addEventListener('change', () => this.render());
    this.groups = {};
    for (const k of ['static', 'devices', 'labels', 'people', 'agents', 'zones', 'paths', 'trail', 'glow', 'lamps', 'curtain']) {
      this.groups[k] = new THREE.Group(); this.scene.add(this.groups[k]);
    }
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xb8c4cc, 1.1); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.6); this.sun.position.set(14, 18, 8); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); Object.assign(this.sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 });
    this.sun.target.position.set(9, 0, -2); this.scene.add(this.sun, this.sun.target);
    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
  }

  resize() {
    const w = this.el.clientWidth || 800, h = this.el.clientHeight || 500;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.persp.aspect = w / h; this.persp.updateProjectionMatrix();
    this.pov.aspect = w / h; this.pov.updateProjectionMatrix();
    const span = 19.6, cx = 9, cy = 1.9;
    let hw = span / 2, hh = hw * h / w;
    if (hh < 5.2) { hh = 5.2; hw = hh * w / h; }
    Object.assign(this.ortho, { left: cx - hw, right: cx + hw, top: hh, bottom: -hh });
    this.ortho.position.set(cx, 30, -cy); this.ortho.up.set(0, 0, -1); this.ortho.lookAt(cx, 0, -cy); this.ortho.updateProjectionMatrix();
    this.render();
  }

  clear(k) { const g = this.groups[k]; while (g.children.length) { const c = g.children.pop(); c.traverse?.((o) => { o.geometry?.dispose?.(); }); } }

  // ---------- 静态建筑 ----------
  build(m) {
    this.m = m; this.clear('static'); this.clear('devices'); this.clear('labels');
    const G = this.groups.static;
    const floors = [['ward', 0xf1ebe1], ['nurse', 0xe6edf2], ['training', 0xe4efe6], ['corridor', 0xdfe3e6]];
    for (const [k, c] of floors) {
      const r = m.rooms[k];
      const p = new THREE.Mesh(new THREE.PlaneGeometry(r.x[1] - r.x[0], r.y[1] - r.y[0]), mat(c));
      p.rotation.x = -Math.PI / 2; p.position.copy(V((r.x[0] + r.x[1]) / 2, (r.y[0] + r.y[1]) / 2, 0)); p.receiveShadow = true; G.add(p);
    }
    const bath = m.rooms.bathroom;
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(2.4, bath.y[1]), mat(0xdde7ea)); bp.rotation.x = -Math.PI / 2; bp.position.copy(V(1.2, bath.y[1] / 2, 0.002)); G.add(bp);
    const base = new THREE.Mesh(new THREE.BoxGeometry(19.4, 0.2, 9.8), mat(0xc9d2d9)); base.position.set(9, -0.101, -1.8); base.receiveShadow = true; G.add(base);
    // 墙：单线原图 → 显示用墙厚（不参与计算）
    this.wallMeshes = [];
    const t = A('wallVisualT'), wm = mat(0xfafbfc), cap = mat(0x2e3b45);
    for (const [[ax, ay], [bx, by]] of m.walls_raw) {
      const L = Math.hypot(bx - ax, by - ay) + t;
      const w = new THREE.Mesh(new THREE.BoxGeometry(L, 1, t), wm);
      w.position.copy(V((ax + bx) / 2, (ay + by) / 2, 0.5)); w.rotation.y = Math.atan2(by - ay, bx - ax);
      w.castShadow = true; w.receiveShadow = true;
      const top = new THREE.Mesh(new THREE.BoxGeometry(L, 0.012, t + 0.004), cap); top.position.y = 0.5; w.add(top);
      G.add(w); this.wallMeshes.push(w);
    }
    this.setWallHeight(1.15);
    // 家具
    const f = m.furniture, bt = A('bedTopH');
    const add = (geo, material, x, y, h) => { const o = new THREE.Mesh(geo, material); o.position.copy(V(x, y, h)); o.castShadow = true; o.receiveShadow = true; G.add(o); return o; };
    for (const k of ['bed1', 'bed2']) {
      const r = f[k], w = r.x1 - r.x0, l = r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
      add(new THREE.BoxGeometry(w, bt - 0.15, l), mat(0xb9c3ca), cx, cy, (bt - 0.15) / 2 + 0.03);
      add(new THREE.BoxGeometry(w - 0.04, 0.15, l - 0.04), mat(0xf7f9fb), cx, cy, bt - 0.075);
      add(new THREE.BoxGeometry(w, 0.5, 0.05), mat(0x8fa2ae), cx, r.y1 - 0.025, bt + 0.1);
      const p = f[k === 'bed1' ? 'pillow1' : 'pillow2'];
      add(new THREE.BoxGeometry(p.x1 - p.x0, 0.1, p.y1 - p.y0), mat(0xffffff), (p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, bt + 0.05);
    }
    for (const k of ['cabinet1', 'cabinet2']) { const r = f[k]; add(new THREE.BoxGeometry(r.x1 - r.x0, 0.75, r.y1 - r.y0), mat(0xd6c3a5), (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.375); }
    { const r = f.nurse_storage; add(new THREE.BoxGeometry(r.x1 - r.x0, 0.9, r.y1 - r.y0), mat(0xc8d3dc), (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.45); }
    { const r = f.nurse_workbench; add(new THREE.BoxGeometry(r.x1 - r.x0, 0.75, r.y1 - r.y0), mat(0xa9bccb), (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.375); }
    for (const ch of f.nurse_chairs) add(new THREE.CylinderGeometry(ch.r, ch.r, 0.45, 24), mat(0x7f95a5), ch.cx, ch.cy, 0.225);
    const cc = A('carerChair'); add(new THREE.BoxGeometry(cc.x1 - cc.x0, 0.42, cc.y1 - cc.y0), mat(0xc9b9a0), (cc.x0 + cc.x1) / 2, (cc.y0 + cc.y1) / 2, 0.21);
    const pb = f.parallel_bars, steel = mat(0x8c99a3, { metalness: 0.6, roughness: 0.35 });
    for (const y of pb.rails_y) {
      const len = pb.x[1] - pb.x[0];
      const rail = add(new THREE.CylinderGeometry(0.02, 0.02, len, 12), steel, (pb.x[0] + pb.x[1]) / 2, y, 0.85); rail.rotation.z = Math.PI / 2;
      for (const x of pb.posts_x) add(new THREE.CylinderGeometry(0.03, 0.035, 0.85, 12), steel, x, y, 0.425);
    }
    // 设计设备（标记 + 标签）
    const colors = { sensor: 0x16a3b8, light: 0xf0a429, ui: 0x7a5cc7, space: 0x1a8a55 };
    for (const d of m.devices) {
      if (d.kind === 'space' || d.x === undefined) continue;
      const mk = new THREE.Mesh(new THREE.SphereGeometry(d.kind === 'light' ? 0.06 : 0.07, 16, 12), new THREE.MeshStandardMaterial({ color: colors[d.kind], emissive: colors[d.kind], emissiveIntensity: 0.5 }));
      mk.position.copy(V(d.x, d.y, d.h ?? 0.1)); mk.userData.id = d.id; this.groups.devices.add(mk);
    }
    const dock = m.devices.find((d) => d.id === 'dock');
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(dock.x1 - dock.x0, dock.y1 - dock.y0), new THREE.MeshBasicMaterial({ color: 0x1a8a55, transparent: true, opacity: 0.35 }));
    dm.rotation.x = -Math.PI / 2; dm.position.copy(V((dock.x0 + dock.x1) / 2, (dock.y0 + dock.y1) / 2, 0.006)); this.groups.devices.add(dm);
    const labels = [['双人病房', 3.0, 2.9, 1.6], ['卫生间', 1.2, 1.1, 1.6], ['护士站', 8.4, 3.3, 1.6], ['康复训练区', 14.4, 5.0, 1.6], ['共用走廊 2.4 m', 7.0, -1.2, 0.3], ['电梯厅 →', 17.4, -1.2, 0.3], ['1床', 1.56, 4.2, 1.0], ['2床', 4.51, 4.2, 1.0], ['D1 机器人交接位', 10.15, 2.65, 1.2]];
    for (const [tx, x, y, h] of labels) { const s = textSprite(tx); s.position.copy(V(x, y, h)); this.groups.labels.add(s); }
    this.setCamera('axo');
  }

  setWallHeight(h) { for (const w of this.wallMeshes || []) { w.scale.y = h; w.position.y = h / 2; w.children[0].position.y = 0.5; } this.wallH = h; }

  setCurtain(on) {
    this.clear('curtain');
    if (!on) return;
    const c = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.95), new THREE.MeshStandardMaterial({ color: 0x8fb3c9, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    c.position.copy(V(3.0, 4.7, 0.15 + 1.95 / 2)); c.rotation.y = Math.PI / 2; this.groups.curtain.add(c);
  }

  // ---------- 昼夜 ----------
  setMode(mode) {
    this.mode = mode;
    if (mode === 'night') {
      this.scene.background = new THREE.Color(0x070b11);
      this.hemi.intensity = 0.05; this.sun.intensity = 0.0;
      this.renderer.toneMappingExposure = 1.0;
    } else {
      this.scene.background = new THREE.Color(0xe8edf1);
      this.hemi.intensity = 1.1; this.sun.intensity = 1.6;
      this.renderer.toneMappingExposure = 1.0;
      this.clear('glow'); this.clear('lamps');
    }
  }

  /** 夜间：用逐点法计算的地面直射照度生成"光斑"贴图（显示的是计算值，不是渲染效果）。 */
  setNightLights(lightList, { curtain }) {
    this.clear('glow'); this.clear('lamps');
    const on = lightList.filter((L) => (L.dim ?? 1) > 0.001);
    const key = on.map((L) => `${L.id}:${(L.dim ?? 1).toFixed(2)}`).join('|') + curtain;
    this._glowCache ??= new Map();
    let tex = this._glowCache.get(key);
    const N = 90, size = 6.0;
    if (!tex) {
      const occ = occluders(this.m, { curtain, bathDoorOpen: false });
      const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
      const img = g.createImageData(N, N);
      let maxE = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i + 0.5) * size / N, y = size - (j + 0.5) * size / N;
        let E = 0;
        for (const L of on) E += (L.dim ?? 1) * directE(L, [x, y, 0.01], [0, 0, 1], occ);
        maxE = Math.max(maxE, E);
        const a = Math.max(0, Math.min(1, (Math.log10(E + 1e-4) + 1.5) / 2.3));   // 0.03 lx → 0，6 lx → 1
        const warm = L_isWhite(on) ? [255, 238, 205] : [255, 176, 74];
        const p = (j * N + i) * 4; img.data[p] = warm[0]; img.data[p + 1] = warm[1]; img.data[p + 2] = warm[2]; img.data[p + 3] = Math.round(a * 235);
      }
      g.putImageData(img, 0, 0);
      tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.userData = { maxE };
      this._glowCache.set(key, tex);
    }
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    plane.rotation.x = -Math.PI / 2; plane.position.copy(V(3, 3, 0.012)); this.groups.glow.add(plane);
    for (const L of on) {
      const white = L.id === 'L_pir_ceiling' || L.id === 'L_bath';
      const pl = new THREE.PointLight(white ? 0xffe8c8 : 0xffa64a, (white ? 6 : 0.9) * (L.dim ?? 1), white ? 7 : 2.2, 2);
      pl.position.copy(V(L.x, L.y, L.h)); this.groups.lamps.add(pl);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: white ? 0xfff1d6 : 0xffb35c }));
      bulb.position.copy(V(L.x, L.y, L.h)); this.groups.lamps.add(bulb);
    }
    return tex.userData.maxE;
  }

  // ---------- 人物 ----------
  person(color, posture) {
    const g = new THREE.Group(), m = mat(color);
    if (posture === 'lying') {
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.3, 6, 12), m); b.rotation.x = Math.PI / 2; b.position.y = 0.16; g.add(b);
    } else if (posture === 'edge' || posture === 'chair') {
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.45, 6, 12), m); b.position.y = 0.42; g.add(b);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), m); hd.position.y = 0.92; g.add(hd);
    } else {
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.95, 6, 12), m); b.position.y = 0.66; g.add(b);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), m); hd.position.y = 1.45; g.add(hd);
    }
    g.traverse((o) => { o.castShadow = true; });
    return g;
  }

  setNightPeople(gt) {
    this.clear('people');
    const bt = A('bedTopH');
    const put = (p, color, label) => {
      if (p.posture === 'bath' && this.mode === 'night') { /* 卫生间内：仍显示，便于理解 */ }
      const o = this.person(color, p.posture);
      const h = p.posture === 'lying' ? bt : p.posture === 'edge' ? bt - 0.42 : p.posture === 'chair' ? 0.0 : 0;
      o.position.copy(V(p.x, p.y, h)); this.groups.people.add(o);
      const s = textSprite(label, { size: 0.2 }); s.position.copy(V(p.x, p.y, h + (p.posture === 'lying' ? 0.6 : 1.85))); this.groups.people.add(s);
    };
    put(gt.zhou, 0x2f6fd6, '老周'); put(gt.carer, 0x2e9d6a, '陪护'); put(gt.bed2pt, 0x8b98a3, '2床');
  }

  // ---------- 早 8 点 ----------
  setZones(claims) {
    this.clear('zones');
    const cl = new Map(claims.map((c) => [c.zid, c.by]));
    for (const [k, Z] of Object.entries(ZONES)) {
      if (!(k.endsWith('Door') || k === 'nurseThroat')) continue;
      const by = cl.get(k);
      const color = by === 'wc' ? 0x2f6fd6 : by === 'nurse' ? 0xd2453a : 0x8a9aa6;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(Z.x1 - Z.x0, Z.y1 - Z.y0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: by ? 0.22 : 0.07, depthWrite: false }));
      p.rotation.x = -Math.PI / 2; p.position.copy(V((Z.x0 + Z.x1) / 2, (Z.y0 + Z.y1) / 2, 0.008 + (k === 'nurseThroat' ? 0.002 : 0))); this.groups.zones.add(p);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(Z.x1 - Z.x0, Z.y1 - Z.y0)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: by ? 0.9 : 0.35 }));
      e.rotation.x = -Math.PI / 2; e.position.copy(p.position); e.position.y += 0.003; this.groups.zones.add(e);
    }
  }

  setPaths(pathsByAgent) {
    this.clear('paths');
    const col = { wc: 0x2f6fd6, nurse: 0xd2453a, robot: 0x1a8a55 };
    for (const [id, path] of Object.entries(pathsByAgent)) {
      const pts = []; for (let s = 0; s <= path.length; s += 0.1) { const p = path.at(s); pts.push(V(p.x, p.y, 0.02)); }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: col[id], dashSize: 0.18, gapSize: 0.12 }));
      line.computeLineDistances(); this.groups.paths.add(line);
    }
  }

  setTrail(polys) {
    this.clear('trail');
    for (const P of polys) {
      const pts = [...P, P[0]].map(([x, y]) => V(x, y, 0.015));
      this.groups.trail.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2f6fd6, transparent: true, opacity: 0.35 })));
    }
  }

  setAgents(fr, run) {
    this.clear('agents');
    for (const a of fr.agents) {
      const g = new THREE.Group();
      if (a.id === 'wc') {
        const L = A('wcUnitL');
        const chair = new THREE.Group();
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.7), mat(0x3b4a56)); seat.position.y = 0.45; chair.add(seat);
        for (const s of [-1, 1]) { const wh = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 8, 24), mat(0x22282e)); wh.position.set(-0.1, 0.3, s * 0.36); chair.add(wh); }
        const pat = this.person(0x2f6fd6, 'edge'); pat.position.set(0.05, 0.25, 0); chair.add(pat);
        chair.position.x = L / 2 - 0.6; g.add(chair);
        const carer = this.person(0x2e9d6a, 'standing'); carer.position.x = -(L / 2 - 0.3); g.add(carer);
      } else if (a.id === 'nurse') {
        g.add(this.person(0xf4f6f8, 'standing'));
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.22), mat(0xd2453a)); cap.position.y = 1.6; g.add(cap);
      } else {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.6), mat(0xeef2f5)); body.position.y = 0.5; g.add(body);
        const st = a.moving ? 0x1a8a55 : (run?.events && a.wait > 0 ? 0xe09a2b : 0x7d8b96);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 20), new THREE.MeshStandardMaterial({ color: st, emissive: st, emissiveIntensity: 0.8 })); ring.position.y = 1.0; g.add(ring);
        if (a.moving) {
          const f = A('robotFront'), s = A('robotSide');
          const fld = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.8 + f, 0.6 + 2 * s)), new THREE.LineBasicMaterial({ color: 0x1a8a55 }));
          fld.rotation.x = -Math.PI / 2; fld.position.set(f / 2, 0.02, 0); g.add(fld);
        }
      }
      g.position.copy(V(a.x, a.y, 0)); g.rotation.y = a.h;
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      if (!a.active) g.visible = a.id !== 'nurse' || true;
      this.groups.agents.add(g);
    }
  }

  // ---------- 相机 ----------
  setCamera(kind) {
    this.camKind = kind;
    if (kind === 'plan') { this.camera = this.ortho; this.controls.enabled = false; this.groups.labels.visible = true; }
    else if (kind === 'pov') {
      this.camera = this.pov; this.controls.enabled = false;
      const p2 = this.m.furniture.pillow2;
      this.pov.position.copy(V((p2.x0 + p2.x1) / 2 + 0.05, (p2.y0 + p2.y1) / 2 - 0.1, A('eyeH_lying') + 0.05));
      this.pov.lookAt(V(2.3, 2.6, 0.35));
      this.groups.labels.visible = false;
    } else {
      this.camera = this.persp; this.controls.enabled = true; this.groups.labels.visible = true;
      const focus = this.focus ?? [9, 1.8];
      this.persp.position.copy(V(focus[0] + 6.5, focus[1] - 13.5, 13.5));
      this.controls.target.copy(V(focus[0], focus[1], 0)); this.controls.update();
    }
    this.setWallHeight(kind === 'pov' ? A('ceilingH') : kind === 'plan' ? 1.2 : 1.15);
    this.render();
  }

  setFocus(x, y) { this.focus = [x, y]; if (this.camKind === 'axo') this.setCamera('axo'); }

  render() { this.renderer.render(this.scene, this.camera); }

  async exportPNG(name, scale = 2) {
    const r = this.renderer, old = r.getPixelRatio();
    r.setPixelRatio(scale); this.resize(); this.render();
    const blob = await new Promise((res) => r.domElement.toBlob(res, 'image/png'));
    r.setPixelRatio(old); this.resize();
    return blob;
  }
}

function L_isWhite(on) { return on.some((L) => L.id === 'L_pir_ceiling'); }
