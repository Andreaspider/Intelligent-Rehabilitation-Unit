// 康复护理单元 · 整体三维演示动画（第五轮）
// ------------------------------------------------------------------
// 几何：model/baseline.json（任务书 PDF 矢量量取）+ 主方案差异 W1 + T1 + D1（src/core/model.js）。
// 数据：镜头二 = space.js bedsideCheck 的 BFS 位姿序列；镜头三 = corridor.js runMorning（情景 C）逐帧位姿；
//       镜头四 = training.js trainingSession 的模拟步态；镜头五 = night.js runNight 的灯具输出 + lighting.js 照度估算。
// 不修改任何算法与尺寸；人物动作（迈腿、推行姿态）为示意性动画，其平面位置全部取自上述计算结果。
// 用法：
//   anim3d.html                      实时播放（本机预览）
//   anim3d.html?frames=0,90,300      渲染指定帧并保存 exports/anim/pv_XXXXX.png
//   anim3d.html?from=0&to=599        逐帧渲染并保存 exports/anim/af_XXXXX.png（由 tools/render_anim.ps1 调用）
import * as THREE from 'three';
import { buildModel, A, ZONES } from '../src/core/model.js';
import { bedsideCheck, barEndCheck, WC } from '../src/core/space.js';
import { runMorning } from '../src/core/corridor.js';
import { trainingSession, GAIT_DEMO } from '../src/core/training.js';
import { runNight, nightMetrics } from '../src/core/night.js';
import { pathLightingTradeoff } from '../src/core/lighting.js';

const Q = new URLSearchParams(location.search);
const W = 1920, H = 1080, FPS = 30, DUR = 20.0, NF = Math.round(DUR * FPS);
const V = (x, y, h = 0) => new THREE.Vector3(x, h, -y);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, f) => a + (b - a) * f;
const ease = (f) => { f = clamp(f); return f * f * (3 - 2 * f); };
const fade = (t, a, b, c = Infinity, d = Infinity) => (t < a ? 0 : t < b ? ease((t - a) / (b - a)) : t < c ? 1 : t < d ? 1 - ease((t - c) / (d - c)) : 0);
const angLerp = (a, b, f) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * f; };
const FONT = '"Microsoft YaHei", "微软雅黑", "PingFang SC", sans-serif';

// ---------------- 数据（全部由工程模块现场计算） ----------------
const baseline = await (await fetch('../model/baseline.json')).json();
const MB = buildModel(baseline, []);
const MP = buildModel(baseline, ['W1', 'T1']);
const F = MP.furniture, PB = F.parallel_bars, YC = (PB.rails_y[0] + PB.rails_y[1]) / 2;
const BED = bedsideCheck(MP, { side: 'head', phi: 45, seatY: 4.6, carerOffset: 0.3 });
const BAR = barEndCheck(MP, { end: 'west' });
const MORN = runMorning(MP, { policy: 'proposed', dest: 'dock', caseId: 'C', tCall: 3, T: 90 });
const TRAIN = trainingSession(MP);
const NIGHT = runNight(MP, { variant: 'main', controller: 'proposed' });
const NM = nightMetrics(NIGHT, MP);
const TRADE = pathLightingTradeoff(MP, { ks: [A('nightDim')], rfs: [A('pathFloorRefl')] }).rows[0];
const DOCK = MP.devices.find((d) => d.id === 'dock');
const DATA = {
  bedside: { found: BED.found, steps: BED.path.length, expanded: BED.expanded, goal: BED.goal, carer: BED.carer,
    clearBefore: +(MB.furniture.cabinet2.x0 - MB.furniture.bed1.x1).toFixed(2), clearAfter: BED.clearHead },
  barWest: { found: BAR.found, goal: BAR.goal },
  morning: { caseId: 'C', tCall: 3, agents: MORN.metrics.agents, events: MORN.events },
  training: TRAIN.summary, pause: TRAIN.pause,
  night: { minE: NM.minEWhileNeeded, darkNeed: NM.darkWhileNeeded_s, pathMin75: TRADE.pathMin, indirect75: TRADE.indirect, k: TRADE.k, rf: TRADE.rf },
};
window.__data = DATA;

// ---------------- 渲染器 ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const comp = document.createElement('canvas'); comp.width = W; comp.height = H;
const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
document.body.appendChild(comp);
comp.style.width = '100%';

const scene = new THREE.Scene();
const BG_DAY = new THREE.Color(0xf4f4f2), BG_NIGHT = new THREE.Color(0xb7bfca);
const cam = new THREE.PerspectiveCamera(55, W / H, 0.05, 120);

// ---------------- 材质（米白墙 / 浅灰地面 / 浅木家具 / 低饱和蓝灰设备） ----------------
const COL = {
  wall: 0xefebe4, poche: 0x3b4047, floorWard: 0xd9d8d3, floorNurse: 0xd6d7d4, floorTrain: 0xd8d9d5, floorCorr: 0xcfd0cd, floorBath: 0xdde1e2,
  wood: 0xd7c29e, woodDark: 0xbfa77f, equip: 0x8494a3, equipDark: 0x5d6b78, steel: 0xaab2b9, mattress: 0xf6f6f3, blanket: 0xc8d2dc,
  zhou: 0x7f97b2, carer: 0xc8b89c, nurse: 0xf3f4f6, nursePants: 0xa3b5c7, therapist: 0x93aa9c, bed2pt: 0xb8c4cf, skin: 0xd8c2ad,
  red: 0xc0453a, green: 0x3d8a66, amber: 0xd98e2b, blue: 0x3f66a8, warm: 0xffb44a,
};
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, ...o });
const EDGE = new THREE.LineBasicMaterial({ color: 0x6a717a, transparent: true, opacity: 0.35 });
function edges(mesh, mat = EDGE, thr = 30) { mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, thr), mat)); return mesh; }
function tileTexture(size, tile, base, line) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256); g.strokeStyle = line; g.lineWidth = 2; g.strokeRect(1, 1, 254, 254);
  // 轻微的材质噪点
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.025})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(size[0] / tile, size[1] / tile); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

// ---------------- 灯光 ----------------
const hemi = new THREE.HemisphereLight(0xffffff, 0xd9d5cc, 1.75); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfffaf0, 1.45);
sun.position.set(-2, 22, 9); sun.target.position.set(9, 0, -1.8);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.radius = 5; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -10, near: 1, far: 60 });
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight(0xffffff, 0.45); fill.position.set(30, 10, 20); scene.add(fill);

const root = new THREE.Group(); scene.add(root);
function add(o, parent = root) { parent.add(o); return o; }
function box(w, h, d, color, x, y, z, { edge = true, shadow = true, mat, parent = root } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || std(color));
  m.position.copy(V(x, y, z)); m.castShadow = shadow; m.receiveShadow = true; if (edge) edges(m); parent.add(m); return m;
}
function flat(w, d, mat, x, y, z = 0.003, parent = root) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.copy(V(x, y, z)); m.receiveShadow = true; parent.add(m); return m;
}
function radialTex(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
const SHADOW_TEX = radialTex('rgba(30,34,40,0.28)', 'rgba(30,34,40,0)');
function contactShadow(w, d, x, y, parent = root) {
  const m = flat(w * 1.3, d * 1.3, new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false }), x, y, 0.006, parent); return m;
}
function lineLoop(pts, color, { h = 0.012, dashed = false, opacity = 1, parent = root } = {}) {
  const g = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(([x, y]) => V(x, y, h)));
  const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity }) : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const l = new THREE.Line(g, mat); if (dashed) l.computeLineDistances(); parent.add(l); return l;
}
const rect = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// ---------------- 建筑 ----------------
const T = A('wallVisualT'), CEIL = A('ceilingH');
const walls = [];
{
  const slab = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.2, 8.8), std(0xe9e8e4)); slab.position.set(9, -0.1, -1.8); slab.receiveShadow = true; root.add(slab);
  const floors = { ward: COL.floorWard, nurse: COL.floorNurse, training: COL.floorTrain, corridor: COL.floorCorr };
  for (const [k, c] of Object.entries(floors)) {
    const r = MP.rooms[k], w = r.x[1] - r.x[0], d = r.y[1] - r.y[0];
    flat(w, d, new THREE.MeshStandardMaterial({ map: tileTexture([w, d], 0.6, hex(c), 'rgba(120,122,124,0.22)'), roughness: 0.9 }), (r.x[0] + r.x[1]) / 2, (r.y[0] + r.y[1]) / 2, 0.002);
  }
  flat(2.4, 2.27, new THREE.MeshStandardMaterial({ map: tileTexture([2.4, 2.27], 0.3, hex(COL.floorBath), 'rgba(120,128,132,0.25)'), roughness: 0.8 }), 1.2, 1.135, 0.003);
  const wallMat = std(COL.wall, { roughness: 0.95 }), pocheMat = std(COL.poche, { roughness: 1 });
  const mats = [wallMat, wallMat, pocheMat, wallMat, wallMat, wallMat];
  const EDGE_W = new THREE.LineBasicMaterial({ color: 0x80868d, transparent: true, opacity: 0.45 });
  for (const [[ax, ay], [bx, by]] of MP.walls_raw) {
    const L = Math.hypot(bx - ax, by - ay) + T;
    const m = new THREE.Mesh(new THREE.BoxGeometry(L, 1, T), mats);
    m.position.copy(V((ax + bx) / 2, (ay + by) / 2, 0.5)); m.rotation.y = Math.atan2(by - ay, bx - ax);
    m.castShadow = true; m.receiveShadow = true; edges(m, EDGE_W, 30); root.add(m);
    let cls = 'other';
    if (ay === -2.4 && by === -2.4) cls = 'south';
    else if (ay === 0 && by === 0) cls = 'corrNorth';
    else if (ax === 10.8 && bx === 10.8) cls = 'part108';
    else if (ax === 6 && bx === 6) cls = 'part6';
    else if (ax === 18 && bx === 18) cls = 'east';
    else if (ay === 6 && by === 6) cls = 'north';
    else if (ax === 0 && bx === 0) cls = 'west';
    else cls = 'bath';
    walls.push({ m, cls, seg: [[ax, ay], [bx, by]] });
  }
}
function setWalls(fn) { for (const w of walls) { const h = fn(w); w.m.scale.y = h; w.m.position.y = h / 2; w.m.visible = h > 0.01; } }

// 家具（尺寸全部取自 baseline + W1/T1）
const bt = A('bedTopH');
function bed(r, pillow) {
  const w = r.x1 - r.x0, l = r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  box(w - 0.04, 0.12, l - 0.04, COL.equip, cx, cy, 0.32, { mat: std(COL.equip, { roughness: 0.55 }) });
  for (const [x, y] of [[r.x0 + 0.08, r.y0 + 0.08], [r.x1 - 0.08, r.y0 + 0.08], [r.x0 + 0.08, r.y1 - 0.08], [r.x1 - 0.08, r.y1 - 0.08]]) {
    box(0.05, 0.3, 0.05, COL.equipDark, x, y, 0.15, { edge: false });
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16), std(0x3a3f45)); wh.rotation.z = Math.PI / 2; wh.position.copy(V(x, y, 0.05)); root.add(wh);
  }
  box(w, 0.16, l, COL.mattress, cx, cy, bt - 0.08, { mat: std(COL.mattress, { roughness: 0.95 }) });
  box(w + 0.02, 0.62, 0.05, COL.equip, cx, r.y1 - 0.02, bt + 0.12, { mat: std(COL.equip, { roughness: 0.5 }) });
  box(w + 0.02, 0.36, 0.04, COL.equip, cx, r.y0 + 0.02, bt - 0.02, { mat: std(COL.equip, { roughness: 0.5 }) });
  box(pillow.x1 - pillow.x0, 0.1, pillow.y1 - pillow.y0, 0xffffff, (pillow.x0 + pillow.x1) / 2, (pillow.y0 + pillow.y1) / 2, bt + 0.05, { mat: std(0xffffff, { roughness: 1 }) });
  contactShadow(w, l, cx, cy);
}
bed(F.bed1, F.pillow1); bed(F.bed2, F.pillow2);
// 2 床被褥（2 床患者卧床）
box(1.0, 0.1, 1.45, COL.blanket, (F.bed2.x0 + F.bed2.x1) / 2, F.bed2.y0 + 0.78, bt + 0.05, { mat: std(COL.blanket, { roughness: 1 }) });
// 1 床被褥（掀开在床内侧）
const blanket1 = box(0.55, 0.08, 1.3, COL.blanket, F.bed1.x0 + 0.33, F.bed1.y0 + 0.85, bt + 0.04, { mat: std(COL.blanket, { roughness: 1 }) });
function cabinet(r) { const w = r.x1 - r.x0, d = r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; box(w, 0.72, d, COL.wood, cx, cy, 0.36); box(w + 0.02, 0.03, d + 0.02, COL.woodDark, cx, cy, 0.735); box(w - 0.06, 0.008, 0.01, 0x8a7a5e, cx, r.y0 - 0.001, 0.5, { edge: false }); contactShadow(w, d, cx, cy); }
cabinet(F.cabinet1); cabinet(F.cabinet2);
{ const r = F.nurse_storage, n = r.modules || 5, w = (r.x1 - r.x0) / n; for (let i = 0; i < n; i++) box(w - 0.02, 1.9, r.y1 - r.y0, COL.wood, r.x0 + w * (i + 0.5), (r.y0 + r.y1) / 2, 0.95); }
{ const r = F.nurse_workbench, w = r.x1 - r.x0, d = r.y1 - r.y0; box(w, 0.04, d, COL.wood, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0.76); box(w - 0.08, 0.72, 0.03, COL.woodDark, (r.x0 + r.x1) / 2, r.y0 + 0.04, 0.37);
  box(0.5, 0.32, 0.03, 0x39424c, 7.4, 0.25, 0.98); box(0.5, 0.32, 0.03, 0x39424c, 8.5, 0.25, 0.98); contactShadow(w, d, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2); }
for (const ch of F.nurse_chairs) { const c = new THREE.Mesh(new THREE.CylinderGeometry(ch.r * 0.9, ch.r, 0.46, 28), std(COL.equip)); c.position.copy(V(ch.cx, ch.cy, 0.23)); c.castShadow = true; root.add(c); }
{ const cc = A('carerChair'); box(cc.x1 - cc.x0, 0.42, cc.y1 - cc.y0, COL.wood, (cc.x0 + cc.x1) / 2, (cc.y0 + cc.y1) / 2, 0.21); box(0.08, 0.4, cc.y1 - cc.y0, COL.woodDark, cc.x1 - 0.04, (cc.y0 + cc.y1) / 2, 0.62); }
// 卫生间洁具（示意：位置不参与任何计算）
box(0.4, 0.42, 0.65, 0xf7f7f5, 0.3, 1.6, 0.21); box(0.55, 0.15, 0.45, 0xf7f7f5, 1.7, 2.0, 0.8);
// 平行杠（T1 东移 0.40 m 后）
const steel = std(COL.steel, { metalness: 0.45, roughness: 0.35 });
for (const y of PB.rails_y) {
  const len = PB.x[1] - PB.x[0];
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 14), steel); rail.rotation.z = Math.PI / 2; rail.position.copy(V((PB.x[0] + PB.x[1]) / 2, y, 0.85)); rail.castShadow = true; root.add(rail);
  for (const x of PB.posts_x) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.85, 14), steel); p.position.copy(V(x, y, 0.425)); p.castShadow = true; root.add(p); const bp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 20), std(COL.equipDark)); bp.position.copy(V(x, y, 0.01)); root.add(bp); }
}
// 压力步道（杠内）
const MAT = { x0: PB.x[0] + 0.1, x1: PB.x[1] - 0.1, y0: PB.rails_y[0] + 0.08, y1: PB.rails_y[1] - 0.08 };
{
  const w = MAT.x1 - MAT.x0, d = MAT.y1 - MAT.y0;
  const m = box(w, 0.012, d, 0xb7c2cc, (MAT.x0 + MAT.x1) / 2, YC, 0.006, { shadow: false, mat: new THREE.MeshStandardMaterial({ map: tileTexture([w, d], 0.1, '#b9c3cc', 'rgba(90,104,118,0.18)'), roughness: 0.8 }) });
}
// 杠端反馈屏（面向西）
const screenCanvas = document.createElement('canvas'); screenCanvas.width = 512; screenCanvas.height = 320;
const screenTex = new THREE.CanvasTexture(screenCanvas); screenTex.colorSpace = THREE.SRGBColorSpace;
{
  const sx = PB.x[1] + 0.38;
  box(0.06, 1.0, 0.08, COL.equipDark, sx, YC, 0.6);
  box(0.06, 0.06, 0.5, COL.equipDark, sx, YC, 0.03, { edge: false });
  const fr = box(0.05, 0.5, 0.78, 0x333a42, sx, YC, 1.3);
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.45), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
  sc.position.copy(V(sx - 0.028, YC, 1.3)); sc.rotation.y = -Math.PI / 2; root.add(sc);
}
function drawScreen(state, mL, mR, nL, nR, last) {
  const g = screenCanvas.getContext('2d'); g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, 512, 320);
  g.fillStyle = state === 'walk' ? '#3d7a5e' : state === 'wait' ? '#c27a1e' : '#3f66a8'; g.fillRect(0, 0, 512, 56);
  g.fillStyle = '#fff'; g.font = `bold 30px ${FONT}`; g.textBaseline = 'middle';
  g.fillText(state === 'walk' ? '训练中 · 步道记录' : state === 'wait' ? '已暂停 · 等待治疗师确认' : state === 'ack' ? '已暂停 · 治疗师已确认' : '准备', 18, 29);
  g.fillStyle = '#1f2a35'; g.font = `bold 40px ${FONT}`;
  g.fillText(`左 ${nL ? (mL * 100).toFixed(1) : '—'} cm`, 24, 112); g.fillText(`右 ${nR ? (mR * 100).toFixed(1) : '—'} cm`, 24, 172);
  g.font = `30px ${FONT}`; g.fillStyle = '#4a5560'; g.fillText(nL && nR ? `左右差 ${((mL - mR) * 100).toFixed(1)} cm` : '左右差 —', 24, 232);
  g.fillText(last ? `本步 ${last.foot === 'L' ? '左' : '右'} ${(last.lenMeas * 100).toFixed(1)} cm` : '', 24, 282);
  g.font = `22px ${FONT}`; g.fillStyle = '#7a848e'; g.fillText('模拟演示数据', 360, 290);
  screenTex.needsUpdate = true;
}
// 左杠握持位暂停开关（可沿杠滑动定位；演示中设在暂停时刻左手所在位置）
const pauseGrip = new THREE.Group(); root.add(pauseGrip);
{
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.12, 18), std(0x6c63a8, { roughness: 0.5 })); s.rotation.z = Math.PI / 2; pauseGrip.add(s);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), new THREE.MeshStandardMaterial({ color: 0xe8e4ff, emissive: 0x7a6fd0, emissiveIntensity: 0.0 })); b.position.set(0, 0.04, 0); pauseGrip.add(b); pauseGrip.userData.btn = b;
}

// D1 交接位
const DOCK_GROUP = new THREE.Group(); root.add(DOCK_GROUP);
flat(DOCK.x1 - DOCK.x0, DOCK.y1 - DOCK.y0, new THREE.MeshBasicMaterial({ color: COL.green, transparent: true, opacity: 0.22, depthWrite: false }), (DOCK.x0 + DOCK.x1) / 2, (DOCK.y0 + DOCK.y1) / 2, 0.008, DOCK_GROUP);
lineLoop(rect(DOCK.x0, DOCK.x1, DOCK.y0, DOCK.y1), COL.green, { h: 0.012, parent: DOCK_GROUP });

// 早 8 点地面标识：门前禁停区（三个门前区段）+ 机器人等待区（仿真中机器人停驻位置）+ D1
const ZONE_GROUP = new THREE.Group(); root.add(ZONE_GROUP);
function hatchTex(color) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.strokeStyle = color; g.lineWidth = 6; for (let i = -64; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
for (const k of ['wardDoor', 'nurseDoor', 'trainDoor']) {
  const Z = ZONES[k], y1 = Math.min(Z.y1, 0) - 0.06, y0 = Z.y0 + 0.06, w = Z.x1 - Z.x0, d = y1 - y0;
  const t = hatchTex('rgba(192,69,58,0.55)'); t.repeat.set(w / 0.35, d / 0.35);
  flat(w, d, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.55, depthWrite: false }), (Z.x0 + Z.x1) / 2, (y0 + y1) / 2, 0.007, ZONE_GROUP);
  lineLoop(rect(Z.x0, Z.x1, y0, y1), COL.red, { h: 0.011, opacity: 0.7, parent: ZONE_GROUP });
}
// 等待区：取仿真中机器人"让行"停驻的位置
const robotHold = (() => { const fr = MORN.frames.find((f) => { const r = f.agents.find((a) => a.id === 'robot'); return f.t > 6 && !r.moving && !r.done; }); return fr ? fr.agents.find((a) => a.id === 'robot') : { x: 14.64, y: -0.7 }; })();
const WAIT = { x0: robotHold.x - 0.55, x1: robotHold.x + 0.55, y0: robotHold.y - 0.45, y1: robotHold.y + 0.45 };
flat(WAIT.x1 - WAIT.x0, WAIT.y1 - WAIT.y0, new THREE.MeshBasicMaterial({ color: COL.amber, transparent: true, opacity: 0.2, depthWrite: false }), (WAIT.x0 + WAIT.x1) / 2, (WAIT.y0 + WAIT.y1) / 2, 0.008, ZONE_GROUP);
lineLoop(rect(WAIT.x0, WAIT.x1, WAIT.y0, WAIT.y1), COL.amber, { h: 0.012, dashed: true, parent: ZONE_GROUP });
DATA.robotHold = { x: +robotHold.x.toFixed(2), y: +robotHold.y.toFixed(2) };

// 镜头二：原床头柜位置（虚线）
const W1_GROUP = new THREE.Group(); root.add(W1_GROUP);
{ const c0 = MB.furniture.cabinet2; lineLoop(rect(c0.x0, c0.x1, c0.y0, c0.y1), COL.red, { h: 0.012, dashed: true, parent: W1_GROUP });
  const ghost = box(c0.x1 - c0.x0, 0.72, c0.y1 - c0.y0, COL.red, (c0.x0 + c0.x1) / 2, (c0.y0 + c0.y1) / 2, 0.36, { shadow: false, edge: false, parent: W1_GROUP, mat: new THREE.MeshBasicMaterial({ color: COL.red, transparent: true, opacity: 0.14, depthWrite: false }) });
  W1_GROUP.userData.ghost = ghost; }
// 镜头二：BFS 轨迹（逐步显现）
const TRAIL = new THREE.Group(); root.add(TRAIL);
const trailPts = BED.path.map((p) => V(p.x, p.y, 0.014));
const trailLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(trailPts), new THREE.LineBasicMaterial({ color: COL.blue })); TRAIL.add(trailLine);
const trailBoxes = [];
for (let i = 0; i < BED.path.length; i += 5) {
  const p = BED.path[i], back = WC.axle, front = WC.L - WC.axle, c = Math.cos(p.th), s = Math.sin(p.th);
  const pts = [[-back, -0.35], [front, -0.35], [front, 0.35], [-back, 0.35]].map(([a, b]) => [p.x + a * c - b * s, p.y + a * s + b * c]);
  trailBoxes.push({ i, l: lineLoop(pts, COL.blue, { h: 0.013 + i * 1e-5, opacity: 0.35, parent: TRAIL }) });
}
// 镜头二：地面尺寸线（三维，可被人物/家具自然遮挡）
function dimMesh(color, opacity = 1) {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.006, 0.03), m); g.add(bar);
  const t0 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.22), m), t1 = t0.clone(); g.add(t0, t1);
  g.userData = { bar, t0, t1, m }; root.add(g); return g;
}
function setDim(g, x0, x1, y, h = 0.016) { const { bar, t0, t1 } = g.userData; bar.scale.x = Math.max(0.001, x1 - x0); bar.position.copy(V((x0 + x1) / 2, y, h)); t0.position.copy(V(x0, y, h)); t1.position.copy(V(x1, y, h)); }
const DIM_OLD = dimMesh(0x9a5b52, 0.9), DIM_NEW = dimMesh(COL.red);
const CARER_ZONE = new THREE.Group(); root.add(CARER_ZONE);
{ const cr = BED.carer; flat(0.5, 0.6, new THREE.MeshBasicMaterial({ color: COL.green, transparent: true, opacity: 0.25, depthWrite: false }), cr.cx, cr.cy, 0.009, CARER_ZONE); lineLoop(rect(cr.cx - 0.25, cr.cx + 0.25, cr.cy - 0.3, cr.cy + 0.3), COL.green, { h: 0.013, parent: CARER_ZONE }); }

// 足印（镜头四）
const PRINTS = new THREE.Group(); root.add(PRINTS);
const printMeshes = TRAIN.steps.map((s) => {
  const m = box(GAIT_DEMO.footL, 0.004, GAIT_DEMO.footW, s.foot === 'L' ? 0x5878a8 : 0xc08a5c, s.heelTrue + GAIT_DEMO.footL / 2, s.y, 0.014, { shadow: false, edge: false, parent: PRINTS, mat: new THREE.MeshBasicMaterial({ color: s.foot === 'L' ? 0x5878a8 : 0xc08a5c, transparent: true, opacity: 0.85 }) });
  const heel = box(0.012, 0.006, GAIT_DEMO.footW + 0.04, 0x1f2a35, s.heelMeas, s.y, 0.016, { shadow: false, edge: false, parent: PRINTS, mat: new THREE.MeshBasicMaterial({ color: 0x1f2a35 }) });
  return { s, m, heel };
});

// 夜间：隔帘、灯具、暖色光斑
const NIGHT_GROUP = new THREE.Group(); root.add(NIGHT_GROUP);
{
  const cur = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.95), std(0xdfe4e8, { transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  cur.position.copy(V(3.0, 4.7, 0.2 + 0.975)); cur.rotation.y = Math.PI / 2; NIGHT_GROUP.add(cur);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.6, 8), steel); rod.rotation.x = Math.PI / 2; rod.position.copy(V(3.0, 4.7, 2.18)); NIGHT_GROUP.add(rod);
}
const POOL_TEX = radialTex('rgba(255,190,90,1)', 'rgba(255,190,90,0)');
const LAMPS = {
  L_underbed1: { pool: [2.5, 4.25, 0.65, 0.9], fix: [F.bed1.x1 + 0.01, 4.25, 0.12] },
  L_path1: { pool: [2.5, 3.25, 0.7, 0.75], fix: [F.bed1.x1 - 0.02, F.bed1.y0 - 0.04, 0.3] },
  L_path2: { pool: [2.9, 2.05, 0.75, 0.75], fix: [2.47, 2.05, 0.3] },
  L_bath: { pool: [1.25, 1.15, 1.25, 1.25], fix: null },
  L_underbed2: { pool: [3.65, 4.25, 0.5, 0.8], fix: [F.bed2.x0 - 0.01, 4.25, 0.12] },
};
for (const [id, L] of Object.entries(LAMPS)) {
  const [x, y, rx, ry] = L.pool;
  L.poolMesh = flat(rx * 2, ry * 2, new THREE.MeshBasicMaterial({ map: POOL_TEX, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), x, y, 0.01, NIGHT_GROUP);
  if (L.fix) {
    L.fixMesh = box(0.12, 0.04, 0.05, 0x8a8f95, L.fix[0], L.fix[1], L.fix[2], { edge: false, shadow: false, parent: NIGHT_GROUP, mat: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, emissive: COL.warm, emissiveIntensity: 0 }) });
    L.light = new THREE.PointLight(COL.warm, 0, 2.6, 1.6); L.light.position.copy(V(L.fix[0] + 0.15, L.fix[1], L.fix[2] + 0.1)); NIGHT_GROUP.add(L.light);
  } else { L.light = new THREE.PointLight(COL.warm, 0, 3.0, 1.6); L.light.position.copy(V(x, y, 1.6)); NIGHT_GROUP.add(L.light); }
}

// ---------------- 人物（统一简洁的比例人；高度约 1.65–1.72 m） ----------------
const UP = new THREE.Vector3(0, 1, 0);
function human(cloth, pants = cloth, scale = 1) {
  const g = new THREE.Group(); const mc = std(cloth, { roughness: 0.85 }), mp = std(pants, { roughness: 0.85 }), ms = std(COL.skin, { roughness: 0.7 }), msh = std(0x50565c, { roughness: 0.6 });
  const mk = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  const cyl = (r0, r1, m) => mk(new THREE.CylinderGeometry(r0, r1, 1, 16), m);
  const sph = (r, m) => mk(new THREE.SphereGeometry(r, 18, 14), m);
  const P = {
    torso: mk(new THREE.CapsuleGeometry(0.14, 0.3, 6, 16), mc), pelvis: mk(new THREE.SphereGeometry(0.135, 16, 12), mp),
    neck: cyl(0.045, 0.05, ms), head: sph(0.1, ms),
  };
  for (const s of ['L', 'R']) {
    P['thigh' + s] = cyl(0.068, 0.058, mp); P['shin' + s] = cyl(0.052, 0.042, mp); P['knee' + s] = sph(0.058, mp);
    P['foot' + s] = mk(new THREE.BoxGeometry(0.25, 0.07, 0.095), msh);
    P['uarm' + s] = cyl(0.046, 0.04, mc); P['farm' + s] = cyl(0.038, 0.032, mc); P['elbow' + s] = sph(0.041, mc); P['hand' + s] = sph(0.04, ms); P['shoulder' + s] = sph(0.05, mc);
  }
  g.userData.P = P; g.userData.scale = scale; g.scale.setScalar(scale);
  root.add(g); return g;
}
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
function seg(mesh, a, b) { const d = b.clone().sub(a), L = d.length(); mesh.position.copy(a).addScaledVector(d, 0.5); mesh.quaternion.setFromUnitVectors(UP, d.normalize()); mesh.scale.set(1, L, 1); }
function ik(A0, C0, l1, l2, pole) {
  const d0 = C0.clone().sub(A0); let d = d0.length(); const dir = d0.normalize(); d = Math.min(d, l1 + l2 - 1e-4);
  const C = A0.clone().addScaledVector(dir, d);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return { B: A0.clone().addScaledVector(dir, a).addScaledVector(p, h), C };
}
/** 姿态（局部坐标：+x 前，+y 上，-z 左）。 */
function pose(g, o) {
  const P = g.userData.P;
  const pel = v3(o.pelvis), ch = v3(o.chest), hd = v3(o.head);
  seg(P.torso, pel.clone().lerp(ch, 0.12), ch); P.torso.scale.set(0.78, 1, 1.18).multiply(new THREE.Vector3(1, 1, 1));
  // 躯干：CapsuleGeometry 自带长度 0.3+2r，这里按比例缩放到骨盆—胸口距离
  const tl = ch.distanceTo(pel); P.torso.scale.set(0.78, tl / 0.58, 1.18); P.torso.position.copy(pel.clone().lerp(ch, 0.55));
  P.pelvis.position.copy(pel); P.pelvis.scale.set(0.85, 0.75, 1.25);
  const neckTop = hd.clone().add(new THREE.Vector3(0, -0.09, 0)); seg(P.neck, ch.clone().add(new THREE.Vector3(0, 0.05, 0)), neckTop);
  P.head.position.copy(hd);
  for (const s of ['L', 'R']) {
    const sz = s === 'L' ? -1 : 1;
    const hip = pel.clone().add(new THREE.Vector3(0, -0.04, 0.095 * sz));
    const foot = v3(o['foot' + s]);
    const ankle = foot.clone().add(new THREE.Vector3(-0.07, 0.05, 0));
    const leg = ik(hip, ankle, 0.44, 0.43, new THREE.Vector3(1, o.kneeUp ?? 0.1, 0));
    seg(P['thigh' + s], hip, leg.B); seg(P['shin' + s], leg.B, leg.C); P['knee' + s].position.copy(leg.B);
    P['foot' + s].position.copy(leg.C.clone().add(new THREE.Vector3(0.07, -0.035, 0))); P['foot' + s].rotation.set(0, 0, o['footPitch' + s] ?? 0);
    const sh = ch.clone().add(new THREE.Vector3(-0.01, -0.02, 0.19 * sz));
    const hand = v3(o['hand' + s]);
    const arm = ik(sh, hand, 0.29, 0.27, new THREE.Vector3(-0.6, -0.5, 0.35 * sz));
    seg(P['uarm' + s], sh, arm.B); seg(P['farm' + s], arm.B, arm.C); P['elbow' + s].position.copy(arm.B); P['hand' + s].position.copy(arm.C); P['shoulder' + s].position.copy(sh);
  }
}
const STAND = { pelvis: [0, 0.93, 0], chest: [0.0, 1.36, 0], head: [0.02, 1.6, 0], footL: [0.02, 0.035, -0.1], footR: [0.02, 0.035, 0.1], handL: [0.03, 0.78, -0.25], handR: [0.03, 0.78, 0.25] };
function standPose(g, { stepL = 0, stepR = 0, liftL = 0, liftR = 0, lean = 0, handL, handR, swing = 0 } = {}) {
  pose(g, { ...STAND, pelvis: [lean * 0.3, 0.93 - Math.abs(stepL - stepR) * 0.04, 0], chest: [lean, 1.36, 0], head: [lean * 1.15 + 0.02, 1.6, 0],
    footL: [0.02 + stepL, 0.035 + liftL, -0.1], footR: [0.02 + stepR, 0.035 + liftR, 0.1],
    handL: handL ?? [0.03 - swing, 0.78, -0.25], handR: handR ?? [0.03 + swing, 0.78, 0.25] });
}
function walkPose(g, phase, { stride = 0.22, handL, handR, lean = 0.03 } = {}) {
  const s = Math.sin(phase), c = Math.cos(phase);
  standPose(g, { stepL: stride * s, stepR: -stride * s, liftL: Math.max(0, c) * 0.07, liftR: Math.max(0, -c) * 0.07, lean, handL, handR, swing: stride * 0.6 * s });
}
function sitPose(g, seatH, { hands, feet = [0.45, 0.035] } = {}) {
  pose(g, { pelvis: [-0.04, seatH + 0.1, 0], chest: [-0.08, seatH + 0.56, 0], head: [-0.05, seatH + 0.8, 0], kneeUp: 1.2,
    footL: [feet[0], feet[1], -0.11], footR: [feet[0], feet[1], 0.11], handL: hands?.L ?? [0.24, seatH + 0.2, -0.18], handR: hands?.R ?? [0.24, seatH + 0.2, 0.18] });
}
function liePose(g, h) {
  pose(g, { pelvis: [0, h + 0.1, 0], chest: [0.48, h + 0.12, 0], head: [0.76, h + 0.14, 0], kneeUp: 1, footL: [-0.86, h + 0.06, -0.1], footR: [-0.86, h + 0.06, 0.1], handL: [0.15, h + 0.1, -0.24], handR: [0.15, h + 0.1, 0.24] });
}
const placeG = (g, x, y, h, th) => { g.position.copy(V(x, y, h)); g.rotation.set(0, th, 0); g.visible = true; };
/** 世界点 → 人物局部坐标（用于手扶杠、手推把手） */
function toLocal(g, x, y, h) { g.updateMatrixWorld(); return g.worldToLocal(V(x, y, h)).toArray(); }

const zhou = human(COL.zhou, 0x6d7f94), carer = human(COL.carer, 0x8e8370), nurse = human(COL.nurse, COL.nursePants), therapist = human(COL.therapist, 0x6f7f76), bed2pt = human(COL.bed2pt);
const nurse2 = human(COL.nurse, COL.nursePants);

// ---------------- 轮椅（参考点 = 后轮轴中心；后缘 -0.35，前缘 +0.85；宽 0.70 m） ----------------
function wheelchair() {
  const g = new THREE.Group(), m = std(0x667482, { roughness: 0.45, metalness: 0.3 }), mt = std(0x2e3338, { roughness: 0.6 }), ms = std(0x46505a, { roughness: 0.9 });
  const a = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  a(new THREE.BoxGeometry(0.46, 0.05, 0.46), ms, 0.08, 0.5, 0);
  a(new THREE.BoxGeometry(0.04, 0.42, 0.44), ms, -0.17, 0.76, 0, 0, 0, 0.12);
  for (const s of [-1, 1]) {
    a(new THREE.TorusGeometry(0.3, 0.018, 8, 40), mt, 0, 0.3, s * 0.31);
    a(new THREE.TorusGeometry(0.27, 0.007, 6, 40), m, 0, 0.3, s * 0.34);
    a(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 8), m, 0, 0.3, s * 0.31, Math.PI / 2, 0, 0);
    a(new THREE.TorusGeometry(0.065, 0.02, 6, 20), mt, 0.66, 0.065, s * 0.24);
    a(new THREE.CylinderGeometry(0.013, 0.013, 0.42, 8), m, 0.66, 0.3, s * 0.24);
    a(new THREE.CylinderGeometry(0.013, 0.013, 0.9, 8), m, -0.2, 0.52, s * 0.23, 0, 0, 0.12);       // 靠背立管 + 推把
    a(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 8), mt, -0.28, 0.95, s * 0.23, 0, 0, Math.PI / 2 + 0.3);
    a(new THREE.BoxGeometry(0.38, 0.03, 0.05), ms, 0.08, 0.7, s * 0.25);
    a(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 8), m, 0.28, 0.33, s * 0.23, 0, 0, 1.15);
  }
  const fr = new THREE.Group(); g.add(fr);
  for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.02, 0.17), ms); o.position.set(0.76, 0.1, s * 0.1); o.castShadow = true; fr.add(o); }
  g.userData.footrest = fr;
  const cs = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.85), new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false })); cs.rotation.x = -Math.PI / 2; cs.position.set(0.25, 0.005, 0); g.add(cs);
  root.add(g); return g;
}
const wc = wheelchair(), wc2 = wheelchair();

// ---------------- 送药机器人 0.80 × 0.60 m ----------------
function robot() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.86, 0.6), std(0xf1f2f2, { roughness: 0.5 })); body.position.y = 0.5; body.castShadow = true; edges(body, new THREE.LineBasicMaterial({ color: 0x7d858d })); g.add(body);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.08, 0.62), std(COL.equipDark, { roughness: 0.6 })); base.position.y = 0.05; g.add(base);
  for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.006, 0.012), std(0x9aa3ab)); d.position.set(0, 0.32 + i * 0.22, 0.302); g.add(d); const d2 = d.clone(); d2.position.z = -0.302; g.add(d2); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.04), std(0x39424c)); top.position.set(0.25, 1.02, 0); top.rotation.z = -0.35; g.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 8, 24), new THREE.MeshStandardMaterial({ color: COL.green, emissive: COL.green, emissiveIntensity: 0.7 })); ring.rotation.x = Math.PI / 2; ring.position.set(-0.2, 0.94, 0); g.add(ring);
  g.userData.ring = ring;
  const cs = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.85), new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false })); cs.rotation.x = -Math.PI / 2; cs.position.y = 0.004; g.add(cs);
  root.add(g); return g;
}
const rb = robot();

// ---------------- 二维叠加层 ----------------
function proj(x, y, h) { const p = V(x, y, h).project(cam); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, front: p.z < 1 }; }
function pill(g, text, x, y, { size = 26, color = '#1d2733', bg = 'rgba(255,255,255,0.9)', border = null, align = 'left', bold = true } = {}) {
  g.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; const w = g.measureText(text).width + size * 0.9, h = size * 1.55;
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  g.fillStyle = bg; g.beginPath(); g.roundRect(x0, y - h / 2, w, h, h * 0.22); g.fill();
  if (border) { g.strokeStyle = border; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, x0 + size * 0.45, y + 1);
  return { x0, w, h };
}
function callout(g, P, text, dx, dy, alpha, opt = {}) {
  if (alpha <= 0.01) return; const p = proj(...P); if (!p.front) return;
  g.save(); g.globalAlpha *= alpha;
  const tx = p.x + dx, ty = p.y + dy;
  g.strokeStyle = opt.line ?? 'rgba(40,50,60,0.75)'; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(tx, ty); g.stroke();
  g.fillStyle = opt.line ?? 'rgba(40,50,60,0.9)'; g.beginPath(); g.arc(p.x, p.y, 4.5, 0, Math.PI * 2); g.fill();
  pill(g, text, tx + (dx >= 0 ? 0 : 0), ty, { align: dx >= 0 ? 'left' : 'right', ...opt });
  g.restore();
}
function title(g, t, sub, alpha) {
  if (alpha <= 0.01) return; g.save(); g.globalAlpha *= alpha;
  g.fillStyle = 'rgba(255,255,255,0.88)'; g.beginPath(); g.roundRect(48, 40, Math.max(380, sub ? measure(g, sub, 24) + 60 : 0, measure(g, t, 46, true) + 60), sub ? 128 : 84, 10); g.fill();
  g.fillStyle = '#2b4f8a'; g.fillRect(48, 40, 7, sub ? 128 : 84);
  g.fillStyle = '#17212b'; g.font = `bold 46px ${FONT}`; g.textBaseline = 'middle'; g.fillText(t, 76, 82);
  if (sub) { g.fillStyle = '#4b5763'; g.font = `24px ${FONT}`; g.fillText(sub, 78, 136); }
  g.restore();
}
function measure(g, s, size, bold) { g.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; return g.measureText(s).width; }
function footnote(g, s, alpha = 1) { if (alpha <= 0.01) return; g.save(); g.globalAlpha *= alpha; g.font = `22px ${FONT}`; const w = g.measureText(s).width; g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.roundRect(W - w - 76, H - 66, w + 28, 40, 8); g.fill(); g.fillStyle = '#4b5763'; g.textBaseline = 'middle'; g.fillText(s, W - w - 62, H - 45); g.restore(); }
function clockTag(g, s, alpha = 1) { if (alpha <= 0.01) return; g.save(); g.globalAlpha *= alpha; pill(g, s, W - 60, 78, { align: 'right', size: 28, bg: 'rgba(255,255,255,0.9)', color: '#24303b' }); g.restore(); }
function dimLine(g, a, b, text, alpha, color = '#c0453a', dashed = false, labelDy = -26) {
  if (alpha <= 0.01) return; const p = proj(...a), q = proj(...b); g.save(); g.globalAlpha *= alpha;
  g.strokeStyle = color; g.lineWidth = 3; if (dashed) g.setLineDash([10, 7]); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); g.setLineDash([]);
  const nx = -(q.y - p.y), ny = q.x - p.x, nl = Math.hypot(nx, ny) || 1;
  for (const r of [p, q]) { g.beginPath(); g.moveTo(r.x - nx / nl * 12, r.y - ny / nl * 12); g.lineTo(r.x + nx / nl * 12, r.y + ny / nl * 12); g.stroke(); }
  if (text) pill(g, text, (p.x + q.x) / 2, (p.y + q.y) / 2 + labelDy, { align: 'center', size: 26, color, border: color });
  g.restore();
}

// ---------------- 公共状态 ----------------
function resetActors() {
  for (const o of [zhou, carer, nurse, nurse2, therapist, bed2pt, wc, wc2, rb]) o.visible = false;
  for (const o of [W1_GROUP, TRAIL, CARER_ZONE, ZONE_GROUP, PRINTS, NIGHT_GROUP, DIM_OLD, DIM_NEW]) o.visible = false;
  carer.traverse((o) => { if (o.material) { o.material.transparent = false; o.material.opacity = 1; } });
  DOCK_GROUP.visible = true; pauseGrip.visible = true; blanket1.visible = true;
  wc.userData.footrest.visible = true; wc2.userData.footrest.visible = true;
  rb.userData.ring.material.color.set(COL.green); rb.userData.ring.material.emissive.set(COL.green);
  setDay(1);
}
function setDay(k) {   // k = 1 白天，0 夜间（可视化亮度经过调整）
  hemi.intensity = lerp(0.72, 1.75, k); hemi.color.setRGB(lerp(0.7, 1, k), lerp(0.77, 1, k), lerp(0.9, 1, k)); hemi.groundColor.setRGB(lerp(0.42, 0.85, k), lerp(0.44, 0.84, k), lerp(0.5, 0.8, k));
  sun.intensity = lerp(0.42, 1.45, k); sun.color.setRGB(lerp(0.66, 1, k), lerp(0.74, 0.98, k), lerp(0.95, 0.94, k)); fill.intensity = lerp(0.08, 0.45, k);
  scene.background = BG_DAY.clone().lerp(BG_NIGHT, 1 - k);
}
function bedPatient() { liePose(bed2pt, 0); placeG(bed2pt, (F.bed2.x0 + F.bed2.x1) / 2, 4.7, bt + 0.02, Math.PI / 2); }
function setCam(p, t, fov = 55) { cam.fov = fov; cam.position.copy(V(...p)); cam.lookAt(V(...t)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
const lerp3 = (a, b, f) => a.map((v, i) => lerp(v, b[i], f));

// ---------------- 镜头定义（全局时间，秒） ----------------
const X = 0.4;   // 叠化时长
const SHOTS = [
  { id: 'S1', t0: 0.0, t1: 3.4, setup: shot1, overlay: ov1 },
  { id: 'S2', t0: 3.0, t1: 7.6, setup: shot2, overlay: ov2 },
  { id: 'S3', t0: 7.2, t1: 12.4, setup: shot3, overlay: ov3 },
  { id: 'S4', t0: 12.0, t1: 16.2, setup: shot4, overlay: ov4 },
  { id: 'S5', t0: 15.8, t1: 20.0, setup: shot5, overlay: ov5 },
];

// 镜头一：整体空间（建筑透视，缓慢推进）
function shot1(t) {
  resetActors();
  setWalls((w) => (w.cls === 'south' ? 0.9 : w.cls === 'east' ? 1.2 : CEIL));
  const f = ease(t / 3.4);
  setCam(lerp3([17.5, -11.5, 15.5], [12.6, -8.8, 11.2], f), lerp3([8.8, 2.0, 0], [7.6, 2.1, 0.3], f), 48);
  bedPatient();
  sitPose(zhou, bt, { feet: [0.3, 0.035] }); placeG(zhou, F.bed1.x1 - 0.12, 4.6, 0, 0); blanket1.visible = true;
  standPose(nurse); placeG(nurse, 7.6, 1.25, 0, -Math.PI / 2);
  standPose(therapist); placeG(therapist, PB.x[0] + 1.8, PB.rails_y[0] - 0.5, 0, Math.PI / 2);
  placeG(wc2, BAR.goal.x, BAR.goal.y, 0, BAR.goal.th);
  placeG(rb, (DOCK.x0 + DOCK.x1) / 2, (DOCK.y0 + DOCK.y1) / 2, 0, Math.PI / 2);
}
function ov1(g, t) {
  const a = fade(t, 0.5, 1.0, 2.9, 3.4);
  callout(g, [3.0, 3.0, CEIL + 0.1], '双人病房', 0, -70, a, { size: 34 });
  callout(g, [8.4, 3.2, CEIL + 0.1], '护士站', 0, -70, a, { size: 34 });
  callout(g, [14.4, 3.2, CEIL + 0.1], '康复训练区', 0, -70, a, { size: 34 });
  callout(g, [6.5, -1.2, 0.95], '共用走廊', -40, 70, a * 0.9, { size: 26, bold: false });
  footnote(g, '建筑几何：任务书平面 PDF 矢量量取（±0.02 m）；层高 2.8 m 为假设', fade(t, 0.3, 0.8, 3.0, 3.4));
}

// 镜头二：床旁轮椅转移（BFS 位姿序列回放）
const BP = BED.path, BP_T0 = 0.5, BP_T1 = 3.2;
function bedPoseAt(t) {
  const f = clamp((t - BP_T0) / (BP_T1 - BP_T0)) * (BP.length - 1), i = Math.min(BP.length - 2, Math.floor(f)), r = f - i;
  const a = BP[i], b = BP[i + 1]; return { x: lerp(a.x, b.x, r), y: lerp(a.y, b.y, r), th: angLerp(a.th, b.th, r), i: Math.round(f) };
}
function shot2(t) {
  resetActors();
  setWalls(() => CEIL);
  const f = ease(t / 4.6);
  setCam(lerp3([1.25, 2.45, 2.55], [1.45, 2.6, 2.45], f), lerp3([3.15, 4.75, 0.45], [3.05, 4.8, 0.5], f), 60);
  bedPatient();
  // 双脚收回膝下：BFS 障碍物只含床、柜、陪护椅，不含坐姿人体，避免轮椅经过时与脚部穿插
  sitPose(zhou, bt, { feet: [0.3, 0.035], hands: { L: [0.2, bt + 0.12, -0.24], R: [0.2, bt + 0.12, 0.24] } }); placeG(zhou, F.bed1.x1 - 0.14, BED.seat.y, 0, 0);
  W1_GROUP.visible = true; W1_GROUP.userData.ghost.material.opacity = 0.14 * (1 - fade(t, 2.2, 3.0));
  { const c0 = MB.furniture.cabinet2, y = 5.56, ko = fade(t, 0.6, 1.0, 1.9, 2.4), kn = fade(t, 1.8, 2.6);
    DIM_OLD.visible = ko > 0.01; DIM_OLD.userData.m.opacity = 0.9 * ko; setDim(DIM_OLD, F.bed1.x1, c0.x0, y);
    DIM_NEW.visible = kn > 0.01; setDim(DIM_NEW, F.bed1.x1, lerp(c0.x0, F.bed2.x0, kn), y, 0.018); }
  const p = bedPoseAt(t);
  placeG(wc, p.x, p.y, 0, p.th); wc.userData.footrest.visible = t < BP_T1 + 0.15;
  TRAIL.visible = true; trailLine.geometry.setDrawRange(0, p.i + 1); for (const b of trailBoxes) b.l.visible = b.i <= p.i;
  const cz = fade(t, BP_T1 + 0.1, BP_T1 + 0.6); CARER_ZONE.visible = cz > 0;
  if (cz > 0) { standPose(carer, { lean: 0.12, handL: [0.42, 1.0, -0.2], handR: [0.42, 1.0, 0.2] }); placeG(carer, BED.carer.cx + 0.05, BED.carer.cy, 0, Math.PI); carer.scale.setScalar(1); carer.traverse((o) => { if (o.material) { o.material.transparent = cz < 1; o.material.opacity = cz; } }); }
  placeG(rb, (DOCK.x0 + DOCK.x1) / 2, (DOCK.y0 + DOCK.y1) / 2, 0, Math.PI / 2);
}
function ov2(g, t) {
  title(g, '床旁转移', `轮椅轨迹 = 位姿空间 BFS 搜索结果（${BP.length} 步，回放非实时）`, fade(t, 0.35, 0.7, 4.2, 4.6));
  const c0 = MB.furniture.cabinet2, y = 5.56;
  callout(g, [(F.bed1.x1 + c0.x0) / 2, y, 0.02], `床头段净宽：原 ${DATA.bedside.clearBefore.toFixed(2)} m`, 40, -230, fade(t, 0.7, 1.1, 1.8, 2.3), { size: 26, line: '#9a5b52', color: '#7d453d' });
  callout(g, [(F.bed1.x1 + F.bed2.x0) / 2 + 0.25, y, 0.02], `局部净宽 ${DATA.bedside.clearBefore.toFixed(2)} m → ${DATA.bedside.clearAfter.toFixed(2)} m`, 60, -230, fade(t, 2.4, 2.8, 4.2, 4.6), { size: 28, line: '#c0453a', color: '#a3372d', border: '#c0453a' });
  callout(g, [(F.cabinet2.x0 + F.cabinet2.x1) / 2, (F.cabinet2.y0 + F.cabinet2.y1) / 2, 0.75], '2床床头柜移至东侧（W1）', -40, -100, fade(t, 1.0, 1.5, 4.2, 4.6), { size: 24 });
  callout(g, [BED.carer.cx, BED.carer.cy, 0.05], '陪护辅助位（老周正前方）', 70, 70, fade(t, BP_T1 + 0.4, BP_T1 + 0.8, 4.2, 4.6), { size: 24, line: '#3d8a66', color: '#2f6e52' });
  callout(g, [BED.goal.x, BED.goal.y, 0.95], '转移位姿：床头侧 45°', -60, -110, fade(t, BP_T1, BP_T1 + 0.4, 4.2, 4.6), { size: 24, line: '#3f66a8', color: '#2b4f8a' });
  footnote(g, '几何可达性（必要条件），不代表转移动作或临床安全验证；转移方式须治疗师确认', fade(t, 0.4, 0.8, 4.2, 4.6));
}

// 镜头三：早 8 点人机通行（runMorning 情景 C 逐帧位姿，7 倍速）
const MF = MORN.frames, SPEED3 = 7, TS0 = 1.0;
function agentsAt(ts) {
  const i = clamp(Math.floor(ts / 0.2), 0, MF.length - 2), r = clamp((ts - MF[i].t) / 0.2);
  const out = {}; for (const a of MF[i].agents) { const b = MF[i + 1].agents.find((q) => q.id === a.id); out[a.id] = { ...a, x: lerp(a.x, b.x, r), y: lerp(a.y, b.y, r), h: angLerp(a.h, b.h, r) }; }
  return out;
}
const pathDist = {};   // 用于行走步相
function distAlong(id, ts) { let d = 0; for (let i = 1; i < MF.length && MF[i].t <= ts; i++) { const a = MF[i - 1].agents.find((q) => q.id === id), b = MF[i].agents.find((q) => q.id === id); d += Math.hypot(b.x - a.x, b.y - a.y); } return d; }
function shot3(t) {
  resetActors();
  setWalls((w) => (['corrNorth', 'part108'].includes(w.cls) ? 1.0 : CEIL));
  const f = ease(t / 5.2);
  setCam(lerp3([19.7, -1.85, 3.7], [19.4, -1.8, 3.55], f), lerp3([11.9, 0.3, 0], [11.7, 0.3, 0], f), 50);
  ZONE_GROUP.visible = true;
  const ts = clamp(TS0 + SPEED3 * t, 0, MF.at(-1).t), A_ = agentsAt(ts);
  // 轮椅 + 陪护（组合单元：轮椅在前，陪护在后 0.6 m）
  const u = A_.wc, ch = Math.cos(u.h), shh = Math.sin(u.h);
  placeG(wc, u.x + ch * 0.075, u.y + shh * 0.075, 0, u.h);
  sitPose(zhou, 0.53, { feet: [0.62, 0.13] }); placeG(zhou, u.x + ch * 0.075 + ch * 0.06, u.y + shh * 0.075 + shh * 0.06, 0, u.h);
  const cx = u.x - ch * 0.62, cy = u.y - shh * 0.62; placeG(carer, cx, cy, 0, u.h);
  const ph = distAlong('wc', ts) / 0.62 * Math.PI;
  const hl = [0.4, 0.95, -0.23], hr = [0.4, 0.95, 0.23];
  if (u.moving) walkPose(carer, ph, { stride: 0.2, handL: hl, handR: hr, lean: 0.08 }); else standPose(carer, { handL: hl, handR: hr, lean: 0.08 });
  // 护士
  const n = A_.nurse; placeG(nurse, n.x, n.y, 0, n.active ? n.h : -Math.PI / 2);
  if (n.moving) walkPose(nurse, distAlong('nurse', ts) / 0.7 * Math.PI, { stride: 0.26 }); else standPose(nurse);
  // 机器人
  const r = A_.robot; placeG(rb, r.x, r.y, 0, r.h);
  const holding = !r.moving && !r.done && ts > 5;
  rb.userData.ring.material.color.set(holding ? COL.amber : COL.green); rb.userData.ring.material.emissive.set(holding ? COL.amber : COL.green);
  bedPatient();
  standPose(nurse2); placeG(nurse2, 7.6, 4.7, 0, Math.PI / 2);
  shot3.state = { ts, holding, r, u, n };
}
function ov3(g, t) {
  const s = shot3.state, a = fade(t, 0.35, 0.7, 4.8, 5.2);
  title(g, '机器人让行', `早 8 点运动学情景仿真（情景 C，2床 t = 3 s 呼叫）· ${SPEED3} 倍速`, a);
  clockTag(g, `仿真时间 t = ${s.ts.toFixed(1)} s`, a);
  const ag = DATA.morning.agents;
  callout(g, [(ZONES.nurseDoor.x0 + ZONES.nurseDoor.x1) / 2, -1.9, 0.02], '门前禁停区', -30, 80, fade(t, 0.5, 0.9, 4.8, 5.2), { size: 24, line: '#c0453a', color: '#a3372d' });
  callout(g, [(WAIT.x0 + WAIT.x1) / 2, WAIT.y0, 0.02], '等待区', 40, 90, fade(t, 0.5, 0.9, 4.8, 5.2), { size: 24, line: '#c27a1e', color: '#9a5f12' });
  callout(g, [(DOCK.x0 + DOCK.x1) / 2, (DOCK.y0 + DOCK.y1) / 2, 0.05], 'D1 交接位', -40, -90, fade(t, 0.5, 0.9, 4.8, 5.2), { size: 24, line: '#3d8a66', color: '#2f6e52' });
  const r = s.r;
  const msg = r.done ? `已停入 D1（t = ${ag.robot.arrive} s）` : s.holding ? '让行：门前区段已预约给轮椅转运' : s.ts > 20 ? '区段释放 → 驶向 D1' : '驶向护士站';
  callout(g, [r.x, r.y, 1.1], msg, s.ts > 20 && !s.holding ? -70 : 40, s.ts > 20 && !s.holding ? -150 : -110, a, { size: 26, line: s.holding ? '#c27a1e' : '#3d8a66', color: s.holding ? '#8a5410' : '#2f6e52' });
  if (s.n.active && !s.n.done && s.n.y < 0.4) callout(g, [s.n.x, s.n.y, 1.75], '护士 → 2 床', 70, -20, fade(t, 0.4, 0.8), { size: 24 });
  if (!s.u.done || s.ts < 27) callout(g, [s.u.x, s.u.y, 1.25], s.u.done ? '轮椅到达训练区' : '轮椅转运 → 训练区', s.u.x < 8 ? 70 : -30, s.u.x < 8 ? 40 : -95, a, { size: 24, line: '#3f66a8', color: '#2b4f8a' });
  footnote(g, `结果：机器人让行 ${ag.robot.holdTotal} s，无僵持；速度、安全距离为可调假设`, fade(t, 3.6, 4.0, 4.8, 5.2));
}

// 镜头四：康复训练（trainingSession 模拟步态）
const TS4 = (t) => 1.6 + 2.2 * t;
function footAt(foot, ts) {
  const G = GAIT_DEMO, start = PB.x[0] + G.startGap; let prev = start;
  for (const s of TRAIN.steps.filter((q) => q.foot === foot)) {
    const swing = 0.5;
    if (ts < s.t - swing) return { x: prev, lift: 0 };
    if (ts < s.t) { const f = (ts - (s.t - swing)) / swing; return { x: lerp(prev, s.heelTrue, ease(f)), lift: Math.sin(f * Math.PI) * 0.07 }; }
    prev = s.heelTrue;
  }
  return { x: prev, lift: 0 };
}
function shot4(t) {
  resetActors();
  setWalls(() => CEIL);
  const f = ease(t / 4.2);
  setCam(lerp3([14.75, 5.8, 3.35], [14.5, 5.75, 3.25], f), lerp3([14.75, 2.7, 0.3], [14.5, 2.7, 0.35], f), 68);
  const ts = TS4(t); shot4.ts = ts;
  PRINTS.visible = true; for (const p of printMeshes) { const on = p.s.t <= ts; p.m.visible = on; p.heel.visible = on; }
  const L = footAt('L', ts), R = footAt('R', ts), G = GAIT_DEMO;
  const bx = (L.x + R.x) / 2 + G.footL / 2 - 0.05;
  placeG(zhou, bx, YC, 0, 0);
  const paused = TRAIN.pause && ts >= TRAIN.pause.tStart && ts < TRAIN.pause.tResume;
  const gripX = (TRAIN.pause ? (footAt('L', TRAIN.pause.tStart).x + footAt('R', TRAIN.pause.tStart).x) / 2 + G.footL / 2 - 0.05 : bx) + 0.22;
  pauseGrip.position.copy(V(gripX, PB.rails_y[1], 0.85));
  pauseGrip.userData.btn.material.emissiveIntensity = paused ? 1.2 : 0;
  const hx = paused ? gripX : bx + 0.22;
  const hL = toLocal(zhou, hx, PB.rails_y[1], 0.87), hR = toLocal(zhou, bx + 0.22, PB.rails_y[0], 0.87);
  standPose(zhou, { stepL: L.x + G.footL / 2 - bx - 0.02, stepR: R.x + G.footL / 2 - bx - 0.02, liftL: L.lift, liftR: R.lift, lean: 0.06, handL: hL, handR: hR });
  // 治疗师：老周右侧杠外
  standPose(therapist, { handL: [0.25, 1.0, -0.15], handR: [0.1, 0.85, 0.2] }); placeG(therapist, bx - 0.45, PB.rails_y[0] - 0.5, 0, Math.PI / 2);
  placeG(wc2, BAR.goal.x, BAR.goal.y, 0, BAR.goal.th); wc2.userData.footrest.visible = false;
  // 反馈屏
  const done = TRAIN.steps.filter((s) => s.t <= ts), Ls = done.filter((s) => s.foot === 'L'), Rs = done.filter((s) => s.foot === 'R');
  const mean = (a) => a.reduce((s, q) => s + q.lenMeas, 0) / (a.length || 1);
  const st = paused ? (ts < TRAIN.pause.tAck ? 'wait' : 'ack') : ts < 2 ? 'ready' : 'walk';
  drawScreen(st, mean(Ls), mean(Rs), Ls.length, Rs.length, done.at(-1));
  shot4.state = { ts, st, mL: mean(Ls), mR: mean(Rs), nL: Ls.length, nR: Rs.length, last: done.at(-1), gripX, bx };
}
function ov4(g, t) {
  const s = shot4.state, a = fade(t, 0.35, 0.7, 3.8, 4.2);
  title(g, '步态反馈', '压力步道足印 → 后跟位置 → 相邻异侧后跟间距 = 步长（模拟演示数据，非患者实测）', a);
  clockTag(g, `t = ${s.ts.toFixed(1)} s · 2.2 倍速`, a);
  callout(g, [(MAT.x0 + MAT.x1) / 2 + 0.6, MAT.y0 + 0.05, 0.02], '杠内压力步道', 30, 80, fade(t, 0.4, 0.8, 3.8, 4.2), { size: 24 });
  callout(g, [s.gripX, PB.rails_y[1], 0.9], '左杠握持位暂停开关', -30, -90, fade(t, 0.6, 1.0, 3.8, 4.2), { size: 24, line: '#6c63a8', color: '#4f478a' });
  callout(g, [PB.x[1] + 0.36, YC, 1.58], '杠端反馈屏', 50, -60, fade(t, 0.8, 1.2, 3.8, 4.2), { size: 24 });
  callout(g, [BAR.goal.x, BAR.goal.y, 0.95], '轮椅西端停靠', -60, -80, fade(t, 0.5, 0.9, 3.8, 4.2), { size: 24, line: '#3f66a8', color: '#2b4f8a' });
  // 最近一步的步长测量（相邻异侧后跟）
  const last = s.last; if (last) {
    const prevOther = TRAIN.steps.filter((q) => q.foot !== last.foot && q.t < last.t).at(-1);
    const x0 = prevOther ? prevOther.heelMeas : PB.x[0] + GAIT_DEMO.startGap, yy = (last.y + (prevOther ? prevOther.y : YC)) / 2;
    dimLine(g, [x0, yy, 0.02], [last.heelMeas, yy, 0.02], `${last.foot === 'L' ? '左' : '右'}步长 ${(last.lenMeas * 100).toFixed(1)} cm`, fade(t, 0.5, 0.8, 3.8, 4.2), last.foot === 'L' ? '#3f5f92' : '#a0673a', false, 92);
  }
  // 右下：实时反馈
  g.save(); g.globalAlpha *= a;
  g.fillStyle = 'rgba(255,255,255,0.92)'; g.beginPath(); g.roundRect(W - 470, H - 300, 410, 210, 12); g.fill();
  g.fillStyle = '#17212b'; g.font = `bold 30px ${FONT}`; g.textBaseline = 'middle';
  g.fillText(`左步长均值 ${s.nL ? (s.mL * 100).toFixed(1) : '—'} cm`, W - 445, H - 258);
  g.fillText(`右步长均值 ${s.nR ? (s.mR * 100).toFixed(1) : '—'} cm`, W - 445, H - 212);
  g.font = `26px ${FONT}`; g.fillStyle = '#4b5763'; g.fillText(`左右差 ${s.nL && s.nR ? ((s.mL - s.mR) * 100).toFixed(1) : '—'} cm`, W - 445, H - 168);
  const stTxt = { ready: '准备', walk: '训练中', wait: '已暂停 · 治疗师手环提示', ack: '治疗师已确认 · 等待恢复' }[s.st];
  g.fillStyle = s.st === 'walk' ? '#2f6e52' : s.st === 'ready' ? '#4b5763' : '#8a5410'; g.font = `bold 24px ${FONT}`; g.fillText(stTxt, W - 445, H - 124);
  g.restore();
}

// 镜头五：夜间起身（runNight 主剧本 + 本方案控制器）
const NF5 = NIGHT.frames;
function nightAt(ts) { const i = clamp(Math.floor(ts / 0.5), 0, NF5.length - 2), r = clamp((ts - NF5[i].t) / 0.5); const a = NF5[i], b = NF5[i + 1];
  const P = (k) => ({ ...a.gt[k], x: lerp(a.gt[k].x, b.gt[k].x, r), y: lerp(a.gt[k].y, b.gt[k].y, r) });
  const lights = {}; for (const k of Object.keys(a.lights)) lights[k] = a.lights[k];
  return { zhou: P('zhou'), carer: P('carer'), lights, fr: a }; }
const TS5 = (t) => (t < 1.85 ? 148.5 + 2.5 * t : 270 + 9 * (t - 1.85));
const lampLevel = {};
function shot5(t) {
  resetActors();
  setWalls((w) => (w.cls === 'bath' ? 1.1 : CEIL));
  const dk = 1 - fade(t, 0.15, 0.85); setDay(dk);
  const f = ease(t / 4.2);
  setCam(lerp3([4.95, 0.35, 2.45], [4.85, 0.55, 2.35], f), lerp3([2.5, 3.4, 0.45], [2.45, 3.3, 0.45], f), 60);
  NIGHT_GROUP.visible = true; blanket1.visible = true;
  bedPatient();
  const ts = TS5(t), N = nightAt(ts); shot5.state = { ts, N };
  // 光：数据给出的输出比例，显示时 0.25 s 缓变
  for (const [id, L] of Object.entries(LAMPS)) {
    let lv = N.lights[id] ?? 0;
    const prevT = TS5(Math.max(0, t - 0.25)), lp = nightAt(prevT).lights[id] ?? 0; lv = (lv + lp) / 2;
    lampLevel[id] = lv;
    const vis = (1 - dk);
    L.poolMesh.material.opacity = Math.min(1, lv * 1.2) * vis * (id === 'L_bath' ? 0.75 : 1);
    if (L.fixMesh) L.fixMesh.material.emissiveIntensity = lv * 1.6 * vis;
    L.light.intensity = lv * vis * (id === 'L_bath' ? 1.6 : 1.1);
  }
  // 老周
  const z = N.zhou;
  if (z.posture === 'lying') { liePose(zhou, 0); placeG(zhou, 1.56, 4.7, bt + 0.02, Math.PI / 2); }
  else if (z.posture === 'edge') { sitPose(zhou, bt); placeG(zhou, z.x - 0.02, z.y, 0, 0); blanket1.visible = true; }
  else {
    const nx = nightAt(ts + 0.5).zhou, h = Math.atan2(nx.y - z.y, nx.x - z.x) || -Math.PI / 2;
    placeG(zhou, z.x, z.y, 0, h); const c = N.carer;
    const c0 = N.carer, dd = Math.hypot(c0.x - z.x, c0.y - z.y) || 1, cx = z.x + (c0.x - z.x) / dd * 0.48, cy = z.y + (c0.y - z.y) / dd * 0.48;
    const hr = toLocal(zhou, cx - (cx - z.x) * 0.45, cy - (cy - z.y) * 0.45, 0.95);
    if (z.posture === 'walking') walkPose(zhou, ts * 2.2, { stride: 0.14, handR: hr, lean: 0.06 }); else standPose(zhou, { handR: hr });
  }
  // 陪护（显示偏移：剧本中两人中心距仅约 0.25 m，人体模型会穿插；显示时沿两人连线外推至 0.48 m，不参与任何计算）
  const c = { ...N.carer }; { const dx = c.x - z.x, dy = c.y - z.y, d = Math.hypot(dx, dy); if (z.posture !== 'lying' && z.posture !== 'edge' && d < 0.48 && d > 1e-3) { c.x = z.x + dx / d * 0.48; c.y = z.y + dy / d * 0.48; } }
  if (c.posture === 'chair') { sitPose(carer, 0.42); placeG(carer, c.x + 0.05, c.y, 0, Math.PI); }
  else {
    const nx = nightAt(ts + 0.5).carer; let h = Math.atan2(nx.y - c.y, nx.x - c.x); if (c.posture !== 'walking' || !isFinite(h) || Math.hypot(nx.y - c.y, nx.x - c.x) < 0.01) h = Math.atan2(z.y - c.y, z.x - c.x);
    placeG(carer, c.x, c.y, 0, h);
    const hl = z.posture === 'walking' || z.posture === 'standing' ? toLocal(carer, z.x + (c.x - z.x) * 0.45, z.y + (c.y - z.y) * 0.45, 0.95) : undefined;
    if (c.posture === 'walking') walkPose(carer, ts * 2.2 + 1.2, { stride: 0.14, handL: hl }); else standPose(carer, { handL: hl });
  }
  carer.traverse((o) => { if (o.material) { o.material.transparent = false; o.material.opacity = 1; } });
}
function ov5(g, t) {
  const s = shot5.state, a = fade(t, 0.35, 0.7, 3.9, 4.2), N = s.N, lv = lampLevel;
  title(g, '夜间路径照明', '灯具状态 = 夜间规则与有限状态机输出（模拟传感数据）', a);
  const stage = s.ts < 150 ? '1床称重：卧床' : s.ts < 270 ? '1床称重：床边坐（重心移至床沿）' : '1床称重：离床；雷达：轨迹来自 1 床';
  clockTag(g, `模拟时刻 t = ${s.ts.toFixed(0)} s · ${stage}`, a);
  const pct = (k) => `${Math.round((NIGHT_FRAME_LEVEL(N, k)) * 100)}%`;
  callout(g, [F.bed1.x1 + 0.02, 4.25, 0.12], `床下地脚灯 ${pct('L_underbed1')}`, 60, -150, fade(t, 0.7, 1.0, 3.9, 4.2) * (lv.L_underbed1 > 0.05 ? 1 : 0.0), { size: 24, line: '#b9741c', color: '#8a5410' });
  callout(g, [2.47, 2.05, 0.3], `路径灯 ${pct('L_path2')}`, 70, 40, fade(t, 2.0, 2.3, 3.9, 4.2) * (lv.L_path2 > 0.05 ? 1 : 0), { size: 24, line: '#b9741c', color: '#8a5410' });
  callout(g, [1.4, 1.6, 1.0], N.lights.L_bath > 0 ? `卫生间灯预亮 ${pct('L_bath')}` : '卫生间灯：接近门口 1 m 内预亮', -40, -110, fade(t, 2.2, 2.5, 3.9, 4.2), { size: 24, line: '#b9741c', color: '#8a5410' });
  callout(g, [(F.bed2.x0 + F.bed2.x1) / 2, 5.2, 0.9], `2床：隔帘遮挡，床头间接光估算 ${DATA.night.indirect75} lx（< 0.1 lx）`, -10, -170, fade(t, 1.0, 1.4, 3.9, 4.2), { size: 24 });
  footnote(g, `可视化亮度经过调整，不等同于真实照度；照度为模型估算（75% 档路径最低 ${DATA.night.pathMin75} lx），非现场实测`, fade(t, 0.5, 0.9, 3.9, 4.2));
}
const NIGHT_FRAME_LEVEL = (N, k) => N.lights[k] ?? 0;

// ---------------- 合成 ----------------
function drawShot(S, tg, ctx) {
  const t = tg - S.t0; S.setup(t);
  renderer.render(scene, cam);
  ctx.globalAlpha = 1; ctx.drawImage(renderer.domElement, 0, 0);
  S.overlay(ctx, t);
}
function frameAt(tg) {
  const g = comp.getContext('2d');
  const act = SHOTS.filter((S) => tg >= S.t0 && tg < S.t1 + 1e-6);
  if (!act.length) act.push(SHOTS.at(-1));
  drawShot(act[0], tg, g);
  if (act.length > 1) {
    const B = act[1], w = ease((tg - B.t0) / X), tg2 = tmp.getContext('2d');
    drawShot(B, tg, tg2); g.globalAlpha = w; g.drawImage(tmp, 0, 0); g.globalAlpha = 1;
  }
}
async function save(name) {
  const blob = await new Promise((res) => comp.toBlob(res, 'image/png'));
  await fetch(`/api/save?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
}
const pad = (n) => String(n).padStart(5, '0');
window.__frameAt = frameAt;

function cover() {
  const g = comp.getContext('2d'); shot1(2.4); renderer.render(scene, cam); g.globalAlpha = 1; g.drawImage(renderer.domElement, 0, 0);
  callout(g, [3.0, 3.0, CEIL + 0.1], '双人病房', 0, -70, 1, { size: 34 });
  callout(g, [8.4, 3.2, CEIL + 0.1], '护士站', 0, -70, 1, { size: 34 });
  callout(g, [14.4, 3.2, CEIL + 0.1], '康复训练区', 0, -70, 1, { size: 34 });
  g.fillStyle = 'rgba(255,255,255,0.92)'; g.beginPath(); g.roundRect(60, H - 300, 1010, 230, 12); g.fill(); g.fillStyle = '#2b4f8a'; g.fillRect(60, H - 300, 9, 230);
  g.fillStyle = '#17212b'; g.font = `bold 64px ${FONT}`; g.textBaseline = 'middle'; g.fillText('康复护理单元的智能化改造', 100, H - 228);
  g.fillStyle = '#2b4f8a'; g.font = `bold 34px ${FONT}`; g.fillText('整体三维演示', 100, H - 160);
  g.fillStyle = '#4b5763'; g.font = `28px ${FONT}`; g.fillText('床旁转移 · 机器人让行 · 步态反馈 · 夜间路径照明', 100, H - 110);
  footnote(g, '几何取自任务书平面；动作位置取自工程仿真与搜索结果；人物为示意');
}
if (Q.has('cover')) {
  cover(); await save('anim/cover.png'); await fetch('/api/save?name=anim/pv_done.json', { method: 'POST', body: '{}' });
} else if (Q.has('frames')) {
  for (const n of Q.get('frames').split(',').map(Number)) { frameAt(n / FPS); await save(`anim/pv_${pad(n)}.png`); }
  await fetch('/api/save?name=anim/data.json', { method: 'POST', body: JSON.stringify(DATA, null, 1) });
  await fetch('/api/save?name=anim/pv_done.json', { method: 'POST', body: '{}' });
} else if (Q.has('from')) {
  const a = +Q.get('from'), b = Math.min(NF - 1, +Q.get('to'));
  const t0 = performance.now();
  for (let n = a; n <= b; n++) { frameAt(n / FPS); await save(`anim/af_${pad(n)}.png`); }
  await fetch(`/api/save?name=anim/done_${pad(a)}.json`, { method: 'POST', body: JSON.stringify({ a, b, ms: performance.now() - t0 }) });
} else {
  const start = performance.now();
  const loop = () => { const tg = ((performance.now() - start) / 1000) % DUR; frameAt(tg); requestAnimationFrame(loop); };
  loop();
}
document.title = 'DONE';
