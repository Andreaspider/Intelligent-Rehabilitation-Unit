// 程序化轴测图（SVG，矢量，无需 WebGL）：与三维场景共用模型与情景数据，可直接用于 PPT。
// 画家算法：地面 → 照度光斑 → 棱柱体（按到相机的深度排序，只画朝向相机的面）→ 标注。
import { A, ZONES } from '../src/core/model.js';
import { directE, occluders } from '../src/core/lighting.js';
import { obb } from '../src/core/geom.js';

const FONT = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
const POOLS = new Map();   // 光斑缓存（同一灯光状态与视角只计算一次）

function camera(az = -62, el = 38) {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  const d = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];   // 指向相机
  const f = d.map((v) => -v);
  let r = [f[1] * 1 - 0, 0 - f[0] * 1, 0];                                           // f × up
  const rl = Math.hypot(...r); r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { d, proj: ([x, y, z]) => [x * r[0] + y * r[1] + z * r[2], -(x * u[0] + y * u[1] + z * u[2])], depth: ([x, y, z]) => x * d[0] + y * d[1] + z * d[2] };
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `rgb(${c.join(',')})`;
}

export function axoSVG(m, opts = {}) {
  const { night = false, lights = [], curtain = false, people = null, agents = null, zones = [], trail = [], devices = true, title = '', subtitle = '', focus = 'all', hud = [], present = false, route = null, notes = [], footer = null } = opts;
  // present：汇报渲染——夜间也保持明亮可读，只用暖色光斑与路径表达照明；dark：分析模式的"真实暗场"配色
  const dark = night && !present;
  const cam = camera(opts.az ?? -62, opts.el ?? 38);
  const prisms = [];
  const box = (x0, x1, y0, y1, z0, z1, color, tag = '') => prisms.push({ base: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, color, tag });
  const cyl = (cx, cy, r, z0, z1, color, n = 10) => prisms.push({ base: Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]), z0, z1, color });
  const poly = (base, z0, z1, color) => prisms.push({ base, z0, z1, color });

  // ---- 建筑 ----
  const wallH = opts.wallH ?? 1.15, t = A('wallVisualT');
  for (const [[ax, ay], [bx, by]] of m.walls_raw) {
    const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 0.8));
    for (let i = 0; i < n; i++) {
      const sx = ax + ((bx - ax) * i) / n, sy = ay + ((by - ay) * i) / n, ex = ax + ((bx - ax) * (i + 1)) / n, ey = ay + ((by - ay) * (i + 1)) / n;
      // 剖切：面向相机一侧的墙（房间南墙 y=0、走廊南墙 y=-2.4、走廊西端）降为矮墙，露出室内与走廊
      const cut = Math.max(sy, ey) <= 0.001;
      box(Math.min(sx, ex) - t / 2, Math.max(sx, ex) + t / 2, Math.min(sy, ey) - t / 2, Math.max(sy, ey) + t / 2, 0, cut ? 0.3 : wallH, dark ? '#3a4652' : '#f5f7f9', 'wall');
    }
  }
  const f = m.furniture, bt = A('bedTopH');
  for (const k of ['bed1', 'bed2']) {
    const r = f[k];
    box(r.x0, r.x1, r.y0, r.y1, 0.03, bt - 0.15, dark ? '#2c3640' : '#b9c3ca');
    box(r.x0 + 0.02, r.x1 - 0.02, r.y0 + 0.02, r.y1 - 0.02, bt - 0.15, bt, dark ? '#4a5561' : '#fbfcfd');
    box(r.x0, r.x1, r.y1 - 0.05, r.y1, bt - 0.15, bt + 0.35, dark ? '#34404b' : '#8fa2ae');
    const p = f[k === 'bed1' ? 'pillow1' : 'pillow2']; box(p.x0, p.x1, p.y0, p.y1, bt, bt + 0.1, dark ? '#56616c' : '#ffffff');
  }
  for (const k of ['cabinet1', 'cabinet2']) { const r = f[k]; box(r.x0, r.x1, r.y0, r.y1, 0, 0.75, dark ? '#4a4238' : '#d6c3a5'); }
  { const r = f.nurse_storage; box(r.x0, r.x1, r.y0, r.y1, 0, 0.9, '#c8d3dc'); }
  { const r = f.nurse_workbench; box(r.x0, r.x1, r.y0, r.y1, 0, 0.75, '#a9bccb'); }
  for (const ch of f.nurse_chairs) cyl(ch.cx, ch.cy, ch.r, 0, 0.45, '#7f95a5');
  const cc = A('carerChair'); box(cc.x0, cc.x1, cc.y0, cc.y1, 0, 0.42, dark ? '#463e33' : '#c9b9a0');
  const pb = f.parallel_bars;
  for (const y of pb.rails_y) { for (const x of pb.posts_x) cyl(x, y, 0.035, 0, 0.85, '#8c99a3', 6); box(pb.x[0], pb.x[1], y - 0.02, y + 0.02, 0.83, 0.87, '#8c99a3'); }
  if (curtain) box(2.985, 3.015, 3.4, 6.0, 0.15, present ? 1.6 : 2.1, dark ? '#2e4556' : '#8fb3c9', 'curtain');
  const dock = m.devices.find((d) => d.id === 'dock');

  // ---- 人物 / 主体 ----
  const personAt = (x, y, posture, color) => {
    if (posture === 'lying') { box(x - 0.18, x + 0.18, y - 0.75, y + 0.55, bt, bt + 0.26, color); return; }
    if (posture === 'edge') { box(x - 0.18, x + 0.18, y - 0.2, y + 0.2, bt - 0.05, bt + 0.55, color); cyl(x, y, 0.11, bt + 0.55, bt + 0.78, color, 8); return; }
    if (posture === 'chair') { box(x - 0.2, x + 0.2, y - 0.2, y + 0.2, 0.42, 0.95, color); cyl(x, y, 0.11, 0.95, 1.18, color, 8); return; }
    cyl(x, y, 0.19, 0, 1.38, color, 10); cyl(x, y, 0.12, 1.38, 1.64, color, 8);
  };
  if (people) {
    personAt(people.zhou.x, people.zhou.y, people.zhou.posture, '#2f6fd6');
    personAt(people.carer.x, people.carer.y, people.carer.posture, '#2e9d6a');
    personAt(people.bed2pt.x, people.bed2pt.y, people.bed2pt.posture, '#8b98a3');
  }
  if (agents) for (const a of agents) {
    if (a.id === 'wc') {
      const L = A('wcUnitL'), ux = Math.cos(a.h), uy = Math.sin(a.h);
      const cx = a.x + ux * (L / 2 - 0.6), cy = a.y + uy * (L / 2 - 0.6);
      poly(obb(cx, cy, 1.2, 0.7, a.h), 0.05, 0.5, '#3b4a56');
      poly(obb(cx - ux * 0.1, cy - uy * 0.1, 0.45, 0.4, a.h), 0.5, 1.15, '#2f6fd6');
      const px = a.x - ux * (L / 2 - 0.3), py = a.y - uy * (L / 2 - 0.3);
      cyl(px, py, 0.19, 0, 1.38, '#2e9d6a', 10); cyl(px, py, 0.12, 1.38, 1.64, '#2e9d6a', 8);
    } else if (a.id === 'nurse') { cyl(a.x, a.y, 0.2, 0, 1.4, '#f1f3f5', 10); cyl(a.x, a.y, 0.12, 1.4, 1.66, '#d2453a', 8); }
    else { poly(obb(a.x, a.y, 0.8, 0.6, a.h), 0.05, 0.95, '#eef2f5'); cyl(a.x, a.y, 0.15, 0.95, 1.03, a.moving ? '#1a8a55' : a.wait > 0 ? '#e09a2b' : '#7d8b96', 12); }
  }

  // ---- 投影与排序 ----
  const items = [];
  const P = (x, y, z) => cam.proj([x, y, z]);
  for (const pr of prisms) {
    const n = pr.base.length;
    const cxy = pr.base.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    const depth = cam.depth([cxy[0], cxy[1], (pr.z0 + pr.z1) / 2]);
    const faces = [];
    for (let i = 0; i < n; i++) {
      const [x1, y1] = pr.base[i], [x2, y2] = pr.base[(i + 1) % n];
      let nx = y2 - y1, ny = -(x2 - x1); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      // 法线朝外：检查与质心方向
      if ((x1 - cxy[0]) * nx + (y1 - cxy[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const vis = nx * cam.d[0] + ny * cam.d[1];
      if (vis <= 0) continue;
      const lightK = 0.78 + 0.2 * (nx * 0.5 - ny * 0.6);
      faces.push({ pts: [P(x1, y1, pr.z0), P(x2, y2, pr.z0), P(x2, y2, pr.z1), P(x1, y1, pr.z1)], fill: shade(pr.color, lightK) });
    }
    faces.push({ pts: pr.base.map(([x, y]) => P(x, y, pr.z1)), fill: shade(pr.color, 1.04) });
    items.push({ depth, faces, tag: pr.tag });
  }
  items.sort((a, b) => a.depth - b.depth);

  // ---- 画布范围 ----
  const extent = focus === 'ward' ? [[-0.4, 6.4], [-1.0, 6.4]] : focus === 'corridor' ? [[2.6, 14.6], [-2.8, 4.2]] : [[-0.4, 18.4], [-2.8, 6.4]];
  const corners = [];
  for (const x of extent[0]) for (const y of extent[1]) for (const z of [0, present ? 1.15 : 1.8]) corners.push(P(x, y, z));
  const minX = Math.min(...corners.map((p) => p[0])), maxX = Math.max(...corners.map((p) => p[0]));
  const minY = Math.min(...corners.map((p) => p[1])), maxY = Math.max(...corners.map((p) => p[1]));
  const W = opts.width ?? 1600, pad = 40, top = (title || subtitle) ? 70 : 16;
  const sc = (W - 2 * pad) / (maxX - minX), H = Math.round((maxY - minY) * sc + top + pad + 20);
  const T = ([x, y]) => `${((x - minX) * sc + pad).toFixed(1)},${((y - minY) * sc + top).toFixed(1)}`;
  const bg = dark ? '#0a1018' : '#f4f6f8', ink = dark ? '#e8eef3' : '#18232c', ink2 = dark ? '#9fb0bd' : '#5a6873';
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}'>`;
  s += `<rect width="${W}" height="${H}" fill="${bg}"/>`;
  if (title || subtitle) s += `<text x="${pad}" y="32" font-size="22" font-weight="650" fill="${ink}">${title}</text><text x="${pad}" y="56" font-size="14" fill="${ink2}">${subtitle}</text>`;
  // 地面
  const floors = dark ? { ward: '#1b2430', nurse: '#161e27', training: '#161e27', corridor: '#131a22' } : present && night ? { ward: '#e4ded3', nurse: '#dbe2e8', training: '#d9e4da', corridor: '#d6dbdf' } : { ward: '#efe8dc', nurse: '#e3ebf1', training: '#e1ede3', corridor: '#dde2e6' };
  for (const [k, c] of Object.entries(floors)) { const r = m.rooms[k]; s += `<polygon points="${[[r.x[0], r.y[0]], [r.x[1], r.y[0]], [r.x[1], r.y[1]], [r.x[0], r.y[1]]].map(([x, y]) => T(P(x, y, 0))).join(' ')}" fill="${c}"/>`; }
  { const r = m.rooms.bathroom; s += `<polygon points="${[[0, 0], [2.4, 0], [2.4, r.y[1]], [0, r.y[1]]].map(([x, y]) => T(P(x, y, 0))).join(' ')}" fill="${dark ? '#1a2530' : '#dce6ea'}"/>`; }
  for (const Z of zones) { const c = Z.by === 'wc' ? '#2f6fd6' : '#d2453a'; const R = ZONES[Z.zid]; s += `<polygon points="${[[R.x0, R.y0], [R.x1, R.y0], [R.x1, R.y1], [R.x0, R.y1]].map(([x, y]) => T(P(x, y, 0))).join(' ')}" fill="${c}" fill-opacity="0.18" stroke="${c}" stroke-opacity="0.8" stroke-dasharray="6 4"/>`; }
  if (devices && dock) s += `<polygon points="${[[dock.x0, dock.y0], [dock.x1, dock.y0], [dock.x1, dock.y1], [dock.x0, dock.y1]].map(([x, y]) => T(P(x, y, 0))).join(' ')}" fill="#1a8a55" fill-opacity="0.35" stroke="#1a8a55"/>`;
  for (const tp of trail) s += `<polygon points="${tp.map(([x, y]) => T(P(x, y, 0.01))).join(' ')}" fill="#2f6fd6" fill-opacity="0.05" stroke="#2f6fd6" stroke-opacity="0.35" stroke-width="0.8"/>`;
  // 照度光斑（逐点计算的地面直射照度）
  if (night && lights.length) {
    const ckey = `${lights.map((L) => `${L.id}:${(L.dim ?? 1).toFixed(2)}`).join('|')}|${curtain}|${opts.az}|${opts.el}|${focus}|${W}|${present}|${m.variants}`;
    if (POOLS.has(ckey)) s += POOLS.get(ckey); else {
    let pool = '';
    const occ = occluders(m, { curtain });
    const N = 0.1;
    for (let x = N / 2; x < 6; x += N) for (let y = N / 2; y < 6; y += N) {
      let E = 0; for (const L of lights) E += (L.dim ?? 1) * directE(L, [x, y, 0.01], [0, 0, 1], occ);
      if (E < (present ? 0.1 : 0.03)) continue;
      const a = present ? Math.min(0.9, 0.18 + (Math.log10(E) + 1) / 2.5) : Math.min(0.9, (Math.log10(E) + 1.5) / 2.6);
      const col = lights.some((L) => L.id === 'L_pir_ceiling') ? (present ? '#ffd27a' : '#ffe9c4') : (present ? '#ff9a2e' : '#ffae4d');
      pool += `<polygon points="${[[x - N / 2, y - N / 2], [x + N / 2, y - N / 2], [x + N / 2, y + N / 2], [x - N / 2, y + N / 2]].map(([px, py]) => T(P(px, py, 0.005))).join(' ')}" fill="${col}" fill-opacity="${(present ? Math.min(0.85, a * 1.1) : a).toFixed(2)}"/>`;
    }
    if (POOLS.size > 200) POOLS.clear();
    POOLS.set(ckey, pool); s += pool; }
  }
  if (route) s += `<polyline points="${route.map(([x, y]) => T(P(x, y, 0.01))).join(' ')}" fill="none" stroke="#d97a00" stroke-width="3" stroke-dasharray="8 6" stroke-linecap="round" opacity="0.85"/>`;
  for (const it of items) for (const fc of it.faces) s += `<polygon points="${fc.pts.map(T).join(' ')}" fill="${fc.fill}"${it.tag === 'curtain' && present ? ' fill-opacity="0.28"' : ''} stroke="${dark ? '#0a1018' : '#5d6b77'}" stroke-width="${it.tag === 'wall' ? 0.25 : 0.5}" stroke-linejoin="round"/>`;
  // 灯具与设备点
  for (const L of lights) { const [x, y] = P(L.x, L.y, L.h).map((v) => v); s += `<circle cx="${((x - minX) * sc + pad).toFixed(1)}" cy="${((y - minY) * sc + top).toFixed(1)}" r="5" fill="#ffd28a" stroke="#fff3dc"/>`; }
  if (devices) {
    const col = { sensor: '#16a3b8', light: '#f0a429', ui: '#9b7be0' };
    for (const d of m.devices) {
      if (d.x === undefined || d.kind === 'space') continue;
      if (focus === 'ward' && d.room !== 'ward' && d.room !== 'bath') continue;
      const p = P(d.x, d.y, d.h ?? 0.1); s += `<circle cx="${((p[0] - minX) * sc + pad).toFixed(1)}" cy="${((p[1] - minY) * sc + top).toFixed(1)}" r="4.5" fill="${col[d.kind]}" stroke="#fff" stroke-width="1"/>`;
    }
  }
  // 标注
  const label = (txt, x, y, z, o = {}) => { const p = P(x, y, z); s += `<text x="${((p[0] - minX) * sc + pad).toFixed(1)}" y="${((p[1] - minY) * sc + top).toFixed(1)}" font-size="${o.fs ?? 14}" text-anchor="middle" fill="${o.c ?? ink}" font-weight="${o.w ?? 600}" paint-order="stroke" stroke="${bg}" stroke-width="3">${txt}</text>`; };
  if (!present || focus === 'ward') for (const [tx, x, y, z] of (focus === 'ward' ? [['卫生间', 1.2, 1.1, 1.3], ['1床', 1.3, 3.75, 0.75], ...(people ? [] : [['2床', 4.51, 3.8, 0.9]]), ['病房门', 4.3, -0.4, 0.1]] : [['双人病房', 3.0, 2.9, 1.4], ['卫生间', 1.2, 1.1, 1.3], ['护士站', 8.0, 3.4, 1.4], ['康复训练区', 14.4, 5.0, 1.4], ['共用走廊 2.4 m', 7.2, -1.6, 0.05], ['电梯厅 →', 17.4, -1.2, 0.05], ['D1', 10.15, 2.0, 0.1]])) label(tx, x, y, z);
  const topZ = (p) => ({ lying: bt + 0.5, edge: bt + 1.05, chair: 1.45, bath: 1.9 }[p.posture] ?? 1.9);
  if (people) { const pc = dark ? ['#7fb0ff', '#7fd6a8', '#b8c2c9'] : ['#1f5fc4', '#1d7f52', '#6b7882']; label('老周', people.zhou.x, people.zhou.y, topZ(people.zhou), { c: pc[0], fs: present ? 16 : 14 }); const near = Math.hypot(people.carer.x - people.zhou.x, people.carer.y - people.zhou.y) < 0.8; label('陪护', people.carer.x + (near ? 0.45 : 0), people.carer.y - (near ? 0.35 : 0), topZ(people.carer), { c: pc[1], fs: present ? 16 : 14 }); label('2床患者（浅眠）', people.bed2pt.x, people.bed2pt.y - 0.4, topZ(people.bed2pt), { c: pc[2] }); }
  if (agents && present) { const nm = { wc: ['轮椅+陪护', '#1f5fc4'], nurse: ['护士', '#b8322a'], robot: ['送药机器人', '#1a7a4c'] }; for (const a of agents) if (a.active !== false) label(nm[a.id][0], a.x, a.y, a.id === 'robot' ? 1.35 : 1.95, { c: nm[a.id][1], fs: 15 }); }
  for (const n of notes) label(n.text, n.x, n.y, n.z ?? 1.2, { c: n.c ?? ink, fs: n.fs ?? 14 });
  let hy = top + 6;
  for (const h of hud) { s += `<rect x="${pad}" y="${hy}" width="${h.length * 15 + 20}" height="26" rx="6" fill="${dark ? 'rgba(12,20,32,.85)' : 'rgba(255,255,255,.92)'}" stroke="${dark ? '#33414e' : '#d5dde3'}"/><text x="${pad + 10}" y="${hy + 18}" font-size="14" fill="${dark ? '#f2d7a6' : '#18232c'}">${h}</text>`; hy += 32; }
  const foot = footer ?? (present && night ? '汇报渲染：为便于观看提高了环境亮度；暖色区域 = 逐点法计算的地面直射照度范围（简化模型），不代表真实观感' : '几何：任务书 PDF 矢量自动提取 · 光斑 = 逐点法计算的地面直射照度 · 人员与设备状态 = 模拟情景，非实测');
  if (foot) s += `<text x="${W - pad}" y="${H - 14}" text-anchor="end" font-size="12" fill="${ink2}">${foot}</text>`;
  return s + '</svg>';
}
