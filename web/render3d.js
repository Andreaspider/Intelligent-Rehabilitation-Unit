// 汇报用建筑剖切轴测白模渲染（第五轮新增）。
// 几何全部来自 model/baseline.json（PDF 矢量）+ 主方案差异 W1+T1（+D1 停靠位）；轮椅位姿来自 space.js 的 BFS 搜索结果。
// 不做任何新的设计假设：墙厚 0.12 m 仅用于显示（与 ASSUMPTIONS.wallVisualT 一致）；人物、路线为示意。
// 用法：render3d.html?view=cover|overall|bedside|before&w=3200&h=1800&save=名字
//   渲染完成后 POST 到 /api/save：<名字>.png 与 <名字>_anchors.json（锚点的像素坐标，供 PPT 放置原生标注）。
import * as THREE from 'three';
import { buildModel, A } from '../src/core/model.js';
import { bedsideCheck, barEndCheck, barModel, WC } from '../src/core/space.js';

const Q = new URLSearchParams(location.search);
const VIEW = Q.get('view') || 'overall';
const W = +(Q.get('w') || 2400), H = +(Q.get('h') || 1350);
const SAVE = Q.get('save');
const V = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

// ---------- 材质 ----------
const C = {
  white: 0xf7f7f5, wall: 0xfbfbfa, poche: 0x30363d, slab: 0xffffff, edge: 0x59606a,
  ward: 0xf6f3ee, nurse: 0xf1f4f6, training: 0xf0f4f0, corridor: 0xeceef0, bath: 0xe9eef0,
  furn: 0xe7e9ec, furn2: 0xd9dde1, steel: 0x9aa3ab, wood: 0xe6dccb,
  blue: 0x1f4fd1, red: 0xd2302c, green: 0x14845a, amber: 0xf29a1f, violet: 0x6e56c9, teal: 0x0f8fa6,
  person: 0xf3f3f1, zhou: 0x3d72e3,
};
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...o });
const EDGE = new THREE.LineBasicMaterial({ color: C.edge, transparent: true, opacity: 0.55 });
const EDGE_DARK = new THREE.LineBasicMaterial({ color: 0x2b3036 });

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);
const hemi = new THREE.HemisphereLight(0xffffff, 0xe2ded6, 2.1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.35);
sun.position.set(-4, 26, 10); sun.target.position.set(9, 0, -1.8);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 4; sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12, near: 1, far: 70 });
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight(0xffffff, 0.55); fill.position.set(34, 14, 26); scene.add(fill);

const root = new THREE.Group(); scene.add(root);
const anchors = {};

function edges(mesh, mat = EDGE, thr = 25) {
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, thr), mat);
  mesh.add(e); return mesh;
}
function box(w, h, d, color, x, y, z, { edge = true, shadow = true, mat } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || std(color));
  m.position.copy(V(x, y, z)); m.castShadow = shadow; m.receiveShadow = true;
  if (edge) edges(m); root.add(m); return m;
}
function flat(w, d, color, x, y, z = 0.004, opacity = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
  m.rotation.x = -Math.PI / 2; m.position.copy(V(x, y, z)); m.receiveShadow = true; root.add(m); return m;
}
function polyline(pts, color, { z = 0.012, dashed = false, width = 1, opacity = 1 } = {}) {
  const g = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => V(x, y, z)));
  const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.14, gapSize: 0.09, transparent: true, opacity })
    : new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
  const l = new THREE.Line(g, mat); if (dashed) l.computeLineDistances(); root.add(l); return l;
}
/** 地面"缎带"路线（有宽度，便于在小尺寸下看清）。 */
function ribbon(pts, color, { width = 0.12, z = 0.014, opacity = 0.9, arrow = true } = {}) {
  const shape = []; const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    L.push([pts[i][0] - dy * width / 2, pts[i][1] + dx * width / 2]); R.push([pts[i][0] + dy * width / 2, pts[i][1] - dx * width / 2]);
  }
  const verts = [], idx = [];
  for (let i = 0; i < pts.length; i++) { verts.push(...V(L[i][0], L[i][1], z).toArray(), ...V(R[i][0], R[i][1], z).toArray()); }
  for (let i = 0; i < pts.length - 1; i++) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); g.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
  root.add(new THREE.Mesh(g, mat));
  if (arrow) {
    const p = pts[pts.length - 1], q = pts[pts.length - 2]; let dx = p[0] - q[0], dy = p[1] - q[1]; const l = Math.hypot(dx, dy); dx /= l; dy /= l;
    const s = width * 2.4, tri = [[p[0] + dx * s, p[1] + dy * s], [p[0] - dy * s, p[1] + dx * s], [p[0] + dy * s, p[1] - dx * s]];
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(([x, y]) => V(x, y, z + 0.001).toArray()), 3));
    root.add(new THREE.Mesh(tg, mat));
  }
}
function contactShadow(w, d, x, y, strength = 0.22) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, `rgba(40,44,50,${strength})`); gr.addColorStop(1, 'rgba(40,44,50,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.35, d * 1.35), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(V(x, y, 0.006)); root.add(m);
}
const anchor = (id, x, y, h) => { anchors[id] = V(x, y, h); };

// ---------- 人物（白色比例人，主角着色） ----------
function figure(color = C.person, pose = 'stand') {
  const g = new THREE.Group(), m = std(color), e = (o) => { o.castShadow = true; edges(o, EDGE, 40); g.add(o); return o; };
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
  if (pose === 'stand') {
    for (const s of [-1, 1]) { const leg = e(new THREE.Mesh(cap(0.065, 0.72), m)); leg.position.set(0, 0.43, s * 0.09); }
    const t = e(new THREE.Mesh(cap(0.15, 0.42), m)); t.position.set(0, 1.1, 0); t.scale.set(0.75, 1, 1.15);
    for (const s of [-1, 1]) { const arm = e(new THREE.Mesh(cap(0.05, 0.55), m)); arm.position.set(0.02, 1.08, s * 0.22); }
    const hd = e(new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), m)); hd.position.set(0, 1.58, 0);
  } else if (pose === 'reach') {            // 扶持：双臂前伸
    for (const s of [-1, 1]) { const leg = e(new THREE.Mesh(cap(0.065, 0.66), m)); leg.position.set(-0.05, 0.4, s * 0.12); leg.rotation.z = 0.08; }
    const t = e(new THREE.Mesh(cap(0.15, 0.4), m)); t.position.set(0.06, 1.02, 0); t.rotation.z = -0.25; t.scale.set(0.75, 1, 1.15);
    for (const s of [-1, 1]) { const arm = e(new THREE.Mesh(cap(0.05, 0.5), m)); arm.position.set(0.32, 1.05, s * 0.17); arm.rotation.z = -1.25; }
    const hd = e(new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), m)); hd.position.set(0.2, 1.48, 0);
  } else if (pose === 'sit') {              // 坐姿（座面高 0.48）
    for (const s of [-1, 1]) {
      const th = e(new THREE.Mesh(cap(0.07, 0.36), m)); th.rotation.z = Math.PI / 2; th.position.set(0.2, 0.55, s * 0.1);
      const sh = e(new THREE.Mesh(cap(0.06, 0.36), m)); sh.position.set(0.42, 0.3, s * 0.1);
    }
    const t = e(new THREE.Mesh(cap(0.15, 0.4), m)); t.position.set(-0.02, 0.98, 0); t.scale.set(0.75, 1, 1.15);
    for (const s of [-1, 1]) { const arm = e(new THREE.Mesh(cap(0.05, 0.42), m)); arm.position.set(0.12, 0.85, s * 0.22); arm.rotation.z = -0.9; }
    const hd = e(new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), m)); hd.position.set(0, 1.44, 0);
  } else if (pose === 'lie') {
    const b = e(new THREE.Mesh(cap(0.15, 1.25), m)); b.rotation.z = Math.PI / 2; b.position.set(0, 0.14, 0); b.scale.set(1, 1, 1.3);
    const hd = e(new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), m)); hd.position.set(0.82, 0.18, 0);
  }
  return g;
}
const place = (o, x, y, h = 0, th = 0) => { o.position.copy(V(x, y, h)); o.rotation.y = th; root.add(o); return o; };

/** 手动轮椅：原点 = 后轮轴中心（与 space.js 一致，后缘在 -0.35，前缘在 +0.85），航向 +x。 */
function wheelchair({ color = 0x3e4a56, footrest = true } = {}) {
  const g = new THREE.Group(), m = std(color, { roughness: 0.6 }), mt = std(0x262b30, { roughness: 0.5 });
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; edges(o, EDGE, 40); g.add(o); return o; };
  add(new THREE.BoxGeometry(0.48, 0.06, 0.46), m, 0.02, 0.48, 0);
  add(new THREE.BoxGeometry(0.05, 0.46, 0.46), m, -0.24, 0.72, 0);
  for (const s of [-1, 1]) {
    const wh = add(new THREE.TorusGeometry(0.29, 0.022, 8, 32), mt, 0, 0.3, s * 0.32); wh.rotation.y = 0;
    add(new THREE.BoxGeometry(0.42, 0.03, 0.04), m, 0.02, 0.68, s * 0.25);
    const cs = add(new THREE.TorusGeometry(0.07, 0.02, 6, 16), mt, 0.6, 0.08, s * 0.24);
  }
  if (footrest) add(new THREE.BoxGeometry(0.16, 0.025, 0.4), m, 0.72, 0.1, 0);
  return g;
}
function robot() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.95, 0.6), std(0xfafafa)); body.position.y = 0.52; body.castShadow = true; edges(body, EDGE_DARK); g.add(body);
  for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.5), std(0xd7dce1)); d.position.set(0.41, 0.3 + i * 0.22, 0); g.add(d); }
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 24), new THREE.MeshStandardMaterial({ color: C.green, emissive: C.green, emissiveIntensity: 0.6 }));
  ring.position.y = 1.02; g.add(ring);
  return g;
}

// ---------- 建筑 ----------
function building(m, { cutH = 1.0, before = null } = {}) {
  // 楼板与地面
  const slab = new THREE.Mesh(new THREE.BoxGeometry(18.7, 0.16, 8.9), std(C.slab)); slab.position.set(9, -0.08, -1.8); slab.receiveShadow = true; edges(slab, EDGE_DARK); root.add(slab);
  const fl = { ward: C.ward, nurse: C.nurse, training: C.training, corridor: C.corridor };
  for (const [k, c] of Object.entries(fl)) { const r = m.rooms[k]; flat(r.x[1] - r.x[0], r.y[1] - r.y[0], c, (r.x[0] + r.x[1]) / 2, (r.y[0] + r.y[1]) / 2, 0.002); }
  flat(2.4, 2.27, C.bath, 1.2, 1.135, 0.003);
  // 墙（剖切：顶面为截面涂黑）
  const t = A('wallVisualT');
  const wallMat = [std(C.wall), std(C.wall), std(C.poche, { roughness: 1 }), std(C.wall), std(C.wall), std(C.wall)];
  for (const [[ax, ay], [bx, by]] of m.walls_raw) {
    const L = Math.hypot(bx - ax, by - ay) + t;
    // 走廊南侧外墙（y = -2.4）与走廊段西端墙剖得更低，露出走廊地面上的路线
    const low = (ay === -2.4 && by === -2.4) ? 0.3 : cutH;
    const w = new THREE.Mesh(new THREE.BoxGeometry(L, low, t), wallMat);
    w.position.copy(V((ax + bx) / 2, (ay + by) / 2, low / 2)); w.rotation.y = Math.atan2(by - ay, bx - ax);
    w.castShadow = true; w.receiveShadow = true; edges(w, EDGE_DARK, 30); root.add(w);
  }
  // 家具
  const f = m.furniture, bt = A('bedTopH');
  for (const k of ['bed1', 'bed2']) {
    const r = f[k], w = r.x1 - r.x0, l = r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    box(w, bt - 0.16, l, C.furn2, cx, cy, (bt - 0.16) / 2 + 0.02);
    box(w - 0.06, 0.14, l - 0.06, 0xffffff, cx, cy, bt - 0.07);
    box(w, 0.55, 0.05, C.furn2, cx, r.y1 - 0.025, bt + 0.12);
    box(w, 0.3, 0.04, C.furn2, cx, r.y0 + 0.02, bt - 0.02);
    const p = f[k === 'bed1' ? 'pillow1' : 'pillow2'];
    box(p.x1 - p.x0, 0.09, p.y1 - p.y0, 0xffffff, (p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, bt + 0.045);
    contactShadow(w, l, cx, cy);
  }
  for (const k of ['cabinet1', 'cabinet2']) { const r = f[k]; box(r.x1 - r.x0, 0.75, r.y1 - r.y0, C.wood, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.375); contactShadow(r.x1 - r.x0, r.y1 - r.y0, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2); }
  { const r = f.nurse_storage, n = r.modules || 5, w = (r.x1 - r.x0) / n; for (let i = 0; i < n; i++) box(w - 0.02, 0.95, r.y1 - r.y0, C.furn, r.x0 + w * (i + 0.5), (r.y0 + r.y1) / 2, 0.475); }
  { const r = f.nurse_workbench; box(r.x1 - r.x0, 0.05, r.y1 - r.y0, C.furn2, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.75); box(r.x1 - r.x0 - 0.1, 0.7, 0.04, C.furn, (r.x0 + r.x1) / 2, r.y0 + 0.05, 0.36); contactShadow(r.x1 - r.x0, r.y1 - r.y0, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2); }
  for (const ch of f.nurse_chairs) { const c = new THREE.Mesh(new THREE.CylinderGeometry(ch.r, ch.r, 0.45, 28), std(C.furn2)); c.position.copy(V(ch.cx, ch.cy, 0.225)); c.castShadow = true; edges(c, EDGE, 40); root.add(c); }
  const cc = A('carerChair'); box(cc.x1 - cc.x0, 0.42, cc.y1 - cc.y0, C.wood, (cc.x0 + cc.x1) / 2, (cc.y0 + cc.y1) / 2, 0.21);
  // 平行杠
  const pb = f.parallel_bars, steel = std(C.steel, { metalness: 0.5, roughness: 0.35 });
  for (const y of pb.rails_y) {
    const len = pb.x[1] - pb.x[0];
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 12), steel); rail.rotation.z = Math.PI / 2; rail.position.copy(V((pb.x[0] + pb.x[1]) / 2, y, 0.85)); rail.castShadow = true; root.add(rail);
    for (const x of pb.posts_x) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.85, 14), steel); p.position.copy(V(x, y, 0.425)); p.castShadow = true; root.add(p); }
  }
  return { pb };
}

// ---------- 方案标注元素 ----------
function designLayer(m, base, { routes = true, devices = true } = {}) {
  const f = m.furniture, b1 = f.bed1, b2 = f.bed2, pb = f.parallel_bars;
  // W1：2床床头柜原位置（虚线）→ 新位置（红色描边）
  const c0 = base.furniture.cabinet2, c1 = f.cabinet2;
  polyline([[c0.x0, c0.y0], [c0.x1, c0.y0], [c0.x1, c0.y1], [c0.x0, c0.y1], [c0.x0, c0.y0]], C.red, { dashed: true, z: 0.02 });
  { const o = box(c1.x1 - c1.x0 + 0.02, 0.77, c1.y1 - c1.y0 + 0.02, C.red, (c1.x0 + c1.x1) / 2, (c1.y0 + c1.y1) / 2, 0.385, { mat: new THREE.MeshStandardMaterial({ color: C.red, transparent: true, opacity: 0.18 }) }); o.children[0].material = new THREE.LineBasicMaterial({ color: C.red }); }
  anchor('W1', (c1.x0 + c1.x1) / 2, (c1.y0 + c1.y1) / 2, 0.8);
  anchor('W1from', (c0.x0 + c0.x1) / 2, (c0.y0 + c0.y1) / 2, 0.02);
  // T1：平行杠原位置（虚线）+ 东移 0.40 m
  const pb0 = base.furniture.parallel_bars;
  for (const y of pb0.rails_y) polyline([[pb0.x[0], y], [pb0.x[1], y]], C.blue, { dashed: true, z: 0.02, opacity: 0.8 });
  anchor('T1', pb.x[0], (pb.rails_y[0] + pb.rails_y[1]) / 2, 0.9);
  // 杠内压力步道
  const yc = (pb.rails_y[0] + pb.rails_y[1]) / 2;
  const mat = box(pb.x[1] - pb.x[0] - 0.2, 0.02, pb.rails_y[1] - pb.rails_y[0] - 0.12, 0x3c5a78, (pb.x[0] + pb.x[1]) / 2, yc, 0.011, { shadow: false });
  mat.material = std(0x9fb2c6, { roughness: 0.8 });
  anchor('gaitmat', (pb.x[0] + pb.x[1]) / 2, yc, 0.03);
  // 杠端反馈屏、左手暂停开关
  box(0.06, 0.45, 0.7, 0x2a3038, pb.x[1] + 0.35, yc, 1.25); box(0.05, 0.05, 1.0, C.steel, pb.x[1] + 0.35, yc, 0.55);
  anchor('gaitscreen', pb.x[1] + 0.35, yc, 1.5);
  const grip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshStandardMaterial({ color: C.violet, emissive: C.violet, emissiveIntensity: 0.5 }));
  grip.position.copy(V(pb.x[0] + 0.8, pb.rails_y[1], 0.88)); root.add(grip); anchor('pausegrip', pb.x[0] + 0.8, pb.rails_y[1], 0.9);
  anchor('barload', pb.posts_x[1], pb.rails_y[0], 0.5);
  // D1 停靠位
  const D = m.devices.find((d) => d.id === 'dock');
  flat(D.x1 - D.x0, D.y1 - D.y0, C.green, (D.x0 + D.x1) / 2, (D.y0 + D.y1) / 2, 0.009, 0.28);
  polyline([[D.x0, D.y0], [D.x1, D.y0], [D.x1, D.y1], [D.x0, D.y1], [D.x0, D.y0]], C.green, { z: 0.02 });
  anchor('D1', (D.x0 + D.x1) / 2, (D.y0 + D.y1) / 2, 1.1);
  // 隔帘
  const cur = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.9), new THREE.MeshStandardMaterial({ color: 0x9fbad0, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  cur.position.copy(V(3.0, 4.7, 0.15 + 0.95)); cur.rotation.y = Math.PI / 2; root.add(cur);
  polyline([[3.0, 3.4], [3.0, 6.0]], 0x6f8fa8, { z: 2.06 });
  anchor('curtain', 3.0, 4.0, 1.6);
  if (devices) {
    const dev = (id, x, y, h, color, r = 0.06) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45 }));
      s.position.copy(V(x, y, h)); root.add(s); anchor(id, x, y, h);
    };
    // 吸顶毫米波雷达：画在 2.4 m 高度（墙已剖切，顶棚不显示），用细线落到地面示意投影
    for (const d of m.devices.filter((d) => d.id.startsWith('radar'))) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 24), new THREE.MeshStandardMaterial({ color: C.teal, emissive: C.teal, emissiveIntensity: 0.35 }));
      disc.position.copy(V(d.x, d.y, 2.3)); root.add(disc); polyline([[d.x, d.y], [d.x, d.y]], C.teal);
      const g = new THREE.BufferGeometry().setFromPoints([V(d.x, d.y, 2.28), V(d.x, d.y, 0.01)]);
      const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: C.teal, dashSize: 0.08, gapSize: 0.06 })); l.computeLineDistances(); root.add(l);
      anchor(d.id, d.x, d.y, 2.3);
    }
    for (const id of ['bedload1', 'bedload2']) { const d = m.devices.find((q) => q.id === id); const r = f[id === 'bedload1' ? 'bed1' : 'bed2'];
      for (const [x, y] of [[r.x0 + 0.06, r.y0 + 0.06], [r.x1 - 0.06, r.y0 + 0.06], [r.x0 + 0.06, r.y1 - 0.06], [r.x1 - 0.06, r.y1 - 0.06]]) box(0.09, 0.05, 0.09, C.teal, x, y, 0.025, { mat: std(C.teal) });
      anchor(id, r.x1 - 0.06, r.y0 + 0.06, 0.05); }
    for (const d of m.devices.filter((d) => d.kind === 'light' && d.room === 'ward')) dev(d.id, d.x, d.y, d.h, C.amber, 0.05);
    for (const id of ['callpad1', 'receipt1', 'doorpad', 'board']) { const d = m.devices.find((q) => q.id === id); dev(id, d.x, d.y, d.h, C.violet, 0.055); }
  }
  if (routes) {
    // 示意路线（与早 8 点情景的路径走向一致，仅示意）
    ribbon([[4.3, 1.4], [4.3, 0.2], [4.6, -1.0], [8.0, -1.25], [12.2, -1.25], [12.5, -0.2], [12.5, 1.6], [11.6, 3.23]], C.blue, { width: 0.11 });
    ribbon([[17.9, -1.75], [13.0, -1.75], [10.15, -1.75], [10.15, -0.4], [10.15, 1.45]], C.green, { width: 0.11 });
    ribbon([[9.75, 1.0], [9.75, -0.65], [5.6, -0.6], [4.75, -0.2], [4.55, 1.2], [4.55, 3.2]], C.red, { width: 0.09, opacity: 0.85 });
    anchor('route_wc', 8.0, -1.25, 0.02); anchor('route_robot', 15.5, -1.75, 0.02); anchor('route_nurse', 7.2, -0.6, 0.02);
  }
  anchor('ward', 3.0, 1.0, 1.3); anchor('nurse', 8.0, 3.2, 1.3); anchor('training', 14.4, 1.2, 1.3); anchor('corridor', 2.0, -1.2, 0.02); anchor('elevator', 18.0, -1.2, 0.3); anchor('bath', 1.2, 1.1, 1.3);
}

// ---------- 场景 ----------
const baseline = await (await fetch('../model/baseline.json')).json();
const base = buildModel(baseline, []);
const model = VIEW === 'before' ? base : buildModel(baseline, ['W1', 'T1']);
const info = { view: VIEW, variants: model.variants };

building(model);
const ROUTES = Q.has('routes') ? Q.get('routes') === '1' : ['overall', 'corridor'].includes(VIEW);
if (VIEW !== 'before') designLayer(model, base, { routes: ROUTES, devices: VIEW !== 'cover' });

// 床旁转移位姿：主方案 W1，床头侧 45°，坐位 y=4.60（只有 W1 可达的工况）
if (['cover', 'overall', 'bedside', 'corridor'].includes(VIEW)) {
  const r = bedsideCheck(model, { side: 'head', phi: 45, seatY: 4.6, carerOffset: 0.3 });
  info.bedside = { found: r.found, expanded: r.expanded, goal: r.goal, steps: r.path?.length };
  if (r.found) {
    const g = r.goal;
    if (VIEW === 'bedside') {
      // 搜索得到的行驶轨迹：每隔若干步画一个足迹轮廓
      const P = r.path; const every = Math.max(1, Math.floor(P.length / 26));
      for (let i = 0; i < P.length - 1; i += every) {
        const p = P[i], back = WC.axle, front = WC.L - WC.axle, c = Math.cos(p.th), s = Math.sin(p.th);
        const pts = [[-back, -0.35], [front, -0.35], [front, 0.35], [-back, 0.35], [-back, -0.35]].map(([a, b]) => [p.x + a * c - b * s, p.y + a * s + b * c]);
        polyline(pts, C.blue, { z: 0.016 + i * 0.00002, opacity: 0.35 });
      }
      polyline(P.map((p) => [p.x, p.y]), C.blue, { z: 0.02 });
      // 陪护站位区（0.5×0.6 m）
      const cr = r.carer; flat(0.5, 0.6, C.green, cr.cx, cr.cy, 0.012, 0.3);
      polyline([[cr.cx - 0.25, cr.cy - 0.3], [cr.cx + 0.25, cr.cy - 0.3], [cr.cx + 0.25, cr.cy + 0.3], [cr.cx - 0.25, cr.cy + 0.3], [cr.cx - 0.25, cr.cy - 0.3]], C.green, { z: 0.022 });
      anchor('carerZone', cr.cx, cr.cy, 0.02); anchor('startPose', P[0].x, P[0].y, 0.02);
      anchor('seat', r.seat.x, r.seat.y, 0.6);
    }
    place(wheelchair({ footrest: false }), g.x, g.y, 0, g.th);
    place(figure(C.zhou, 'sit'), g.x + Math.cos(g.th) * 0.0, g.y + Math.sin(g.th) * 0.0, 0, g.th);
    place(figure(C.person, 'reach'), r.carer.cx + 0.05, r.carer.cy, 0, Math.PI);
    anchor('wcGoal', g.x, g.y, 1.2); anchor('carer', r.carer.cx, r.carer.cy, 1.6);
  }
  // 2床患者（卧位）
  const b2 = model.furniture.bed2; place(figure(C.person, 'lie'), (b2.x0 + b2.x1) / 2, 4.55, A('bedTopH') + 0.02, Math.PI / 2);
}
if (['cover', 'overall', 'training', 'corridor'].includes(VIEW)) {
  const D = model.devices.find((d) => d.id === 'dock');
  place(robot(), (D.x0 + D.x1) / 2, (D.y0 + D.y1) / 2, 0, Math.PI / 2);
  place(figure(C.person, 'stand'), 7.6, 1.25, 0, -Math.PI / 2);       // 护士在工作台
  const pb = model.furniture.parallel_bars, yc = (pb.rails_y[0] + pb.rails_y[1]) / 2;
  place(figure(C.person, 'stand'), pb.x[0] + 1.9, yc, 0.02, 0);         // 杠内训练者
  place(figure(C.person, 'stand'), pb.x[0] + 1.6, pb.rails_y[0] - 0.45, 0, 0);   // 治疗师在杠外
}
if (VIEW === 'before') {
  const b2 = model.furniture.bed2; place(figure(C.person, 'lie'), (b2.x0 + b2.x1) / 2, 4.55, A('bedTopH') + 0.02, Math.PI / 2);
}

// ---------- 相机（正交轴测，自动取景） ----------
const cams = {
  cover:   { dir: [0.5, 1.3, -1.0], fit: [-0.3, 18.3, -2.7, 6.3], hMax: 1.0, pad: 0.0 },
  overall: { dir: [0.36, 1.5, -1.0], fit: [-0.3, 18.3, -2.7, 6.3], hMax: 1.2, pad: 0.015 },
  before:  { dir: [0.36, 1.5, -1.0], fit: [-0.3, 18.3, -2.7, 6.3], hMax: 1.2, pad: 0.015 },
  bedside: { dir: [0.42, 1.9, -1.0], fit: [0.0, 6.1, 0.0, 6.1], hMax: 0.6, pad: 0.01 },
  training: { dir: [0.45, 1.5, -1.0], fit: [10.7, 18.1, -0.3, 6.1], hMax: 1.0, pad: 0.01 },
  corridor: { dir: [0.4, 1.35, -1.0], fit: [2.8, 18.2, -2.6, 2.6], hMax: 1.0, pad: 0.01 },
};
const cv = cams[VIEW];
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
const [fx0, fx1, fy0, fy1] = cv.fit;
const tgt = V((fx0 + fx1) / 2, (fy0 + fy1) / 2, 0);
const d = new THREE.Vector3(cv.dir[0], cv.dir[1], -cv.dir[2]).normalize();   // dir 以 (东, 上, 北) 给出
cam.position.copy(tgt.clone().add(d.multiplyScalar(80))); cam.lookAt(tgt); cam.updateMatrixWorld();
{
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const x of [fx0, fx1]) for (const y of [fy0, fy1]) for (const h of [-0.16, cv.hMax]) {
    const p = V(x, y, h).applyMatrix4(cam.matrixWorldInverse); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  let w = x1 - x0, h = y1 - y0; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  w *= 1 + 2 * cv.pad; h *= 1 + 2 * cv.pad;
  if (w / h > W / H) h = w * H / W; else w = h * W / H;
  Object.assign(cam, { left: cx - w / 2, right: cx + w / 2, top: cy + h / 2, bottom: cy - h / 2 });
  cam.updateProjectionMatrix();
}

renderer.render(scene, cam);

// 锚点像素坐标
const px = {};
for (const [k, v] of Object.entries(anchors)) { const p = v.clone().project(cam); px[k] = [Math.round((p.x + 1) / 2 * W), Math.round((1 - p.y) / 2 * H)]; }
info.anchors = px; info.size = [W, H];
window.__info = info;
if (SAVE) {
  const blob = await new Promise((res) => renderer.domElement.toBlob(res, 'image/png'));
  await fetch(`/api/save?name=${encodeURIComponent(SAVE + '.png')}`, { method: 'POST', body: blob });
  await fetch(`/api/save?name=${encodeURIComponent(SAVE + '_anchors.json')}`, { method: 'POST', body: JSON.stringify(info, null, 1) });
}
document.title = 'DONE';
