// 二维技术分析图（SVG）：设备布置、运动轨迹与包络、门前区段、关键尺寸。与三维场景共用同一模型数据。
import { ZONES, A } from '../src/core/model.js';
import { obb } from '../src/core/geom.js';

const FONT = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';

export function planSVG(m, { scene = 'morning', run = null, t = null, policy = 'proposed', title = '' } = {}) {
  const S = 62, padL = 70, padT = 70, W = 18 * S + padL + 330, H = 8.4 * S + padT + 70;
  const X = (x) => padL + x * S, Y = (y) => padT + (6 - y) * S;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}' font-size="13">`;
  s += `<rect width="${W}" height="${H}" fill="#fff"/>`;
  s += `<text x="${padL}" y="30" font-size="18" font-weight="650" fill="#18232c">${title}</text>`;
  s += `<text x="${padL}" y="50" fill="#5a6873">几何：任务书 PDF 矢量自动提取（单线示意，墙厚为 0）；${policy === 'proposed' ? '方案：W1 床头柜调整 + T2 平行杠 + D1 护士站内交接位' : '原状布置'}；单位 m</text>`;
  const rect = (r, fill, stroke = '#56677a', sw = 1.2, extra = '') => `<rect x="${X(r.x0)}" y="${Y(r.y1)}" width="${(r.x1 - r.x0) * S}" height="${(r.y1 - r.y0) * S}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${extra}/>`;
  const fills = { ward: '#f6f1e8', nurse: '#eef3f7', training: '#eef6ef', corridor: '#eceff1' };
  for (const [k, c] of Object.entries(fills)) { const r = m.rooms[k]; s += rect({ x0: r.x[0], x1: r.x[1], y0: r.y[0], y1: r.y[1] }, c, 'none', 0); }
  // 门前区段
  if (scene === 'morning') for (const [k, Z] of Object.entries(ZONES)) if (k.endsWith('Door') || k === 'nurseThroat') s += rect(Z, k === 'nurseThroat' ? '#d9e2ea' : '#e3e9ee', '#9fb0bd', 0.8, 'stroke-dasharray="4 3" fill-opacity="0.7"');
  for (const [[ax, ay], [bx, by]] of m.walls_raw) s += `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="#1f2b35" stroke-width="4" stroke-linecap="square"/>`;
  for (const [[ax, ay], [bx, by]] of m.openings_raw) s += `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="#8fa1ae" stroke-width="1.4" stroke-dasharray="5 4"/>`;
  const f = m.furniture;
  for (const k of ['bed1', 'bed2', 'pillow1', 'pillow2', 'cabinet1', 'cabinet2', 'nurse_storage', 'nurse_workbench']) s += rect(f[k], k.startsWith('cabinet') ? '#ecdcc0' : '#fbfcfd');
  for (const ch of f.nurse_chairs) s += `<circle cx="${X(ch.cx)}" cy="${Y(ch.cy)}" r="${ch.r * S}" fill="#fff" stroke="#56677a"/>`;
  s += rect(A('carerChair'), '#efe5d6', '#a08d72', 1, 'stroke-dasharray="3 2"');
  const pb = f.parallel_bars;
  for (const y of pb.rails_y) { s += `<line x1="${X(pb.x[0])}" y1="${Y(y)}" x2="${X(pb.x[1])}" y2="${Y(y)}" stroke="#4f6070" stroke-width="3"/>`; for (const x of pb.posts_x) s += `<circle cx="${X(x)}" cy="${Y(y)}" r="4" fill="#fff" stroke="#4f6070" stroke-width="1.5"/>`; }
  const lab = (t, x, y, o = {}) => `<text x="${X(x)}" y="${Y(y)}" text-anchor="${o.a || 'middle'}" font-size="${o.fs || 13}" fill="${o.c || '#2b3a46'}" font-weight="${o.w || 500}">${t}</text>`;
  s += lab('双人病房', 4.3, 2.2, { fs: 15, w: 650 }) + lab('卫生间', 1.2, 0.55) + lab('护士站', 8.0, 3.4, { fs: 15, w: 650 }) + lab('康复训练区', 14.4, 5.2, { fs: 15, w: 650 }) + lab('共用走廊 2.40', 7.2, -2.1) + lab('电梯厅 →', 17.2, -1.25) + lab('1床', 1.56, 3.85) + lab('2床', 4.51, 3.85) + lab('陪护椅(假设)', 5.57, 0.75, { fs: 10, c: '#8a7458' });

  // 设备（编号 + 图例）
  const devs = policy === 'proposed' ? m.devices.filter((d) => d.x !== undefined) : [];
  const sym = { sensor: '#16a3b8', light: '#f0a429', ui: '#7a5cc7' };
  devs.forEach((d, i) => {
    if (d.kind === 'space') return;
    s += `<circle cx="${X(d.x)}" cy="${Y(d.y)}" r="9" fill="${sym[d.kind]}" stroke="#fff" stroke-width="1.5"/><text x="${X(d.x)}" y="${Y(d.y) + 4}" text-anchor="middle" font-size="10" fill="#fff" font-weight="700">${i + 1}</text>`;
  });
  if (policy === 'proposed') {
    const dock = m.devices.find((d) => d.id === 'dock');
    s += rect(dock, '#cfe9db', '#1a8a55', 1.6) + lab('D1', (dock.x0 + dock.x1) / 2, (dock.y0 + dock.y1) / 2 - 0.05, { fs: 11, c: '#1a8a55', w: 700 });
    s += `<line x1="${X(3.0)}" y1="${Y(3.4)}" x2="${X(3.0)}" y2="${Y(6.0)}" stroke="#6f97b3" stroke-width="2" stroke-dasharray="2 3"/>`;
  }
  // 运动轨迹与包络
  if (scene === 'morning' && run) {
    const col = { wc: '#2f6fd6', nurse: '#d2453a', robot: '#1a8a55' };
    const upto = t ?? Infinity;
    for (const id of ['wc', 'nurse', 'robot']) {
      const pts = run.frames.filter((fr) => fr.t <= upto).map((fr) => fr.agents.find((a) => a.id === id)).filter((a) => a.active);
      if (pts.length) s += `<polyline points="${pts.map((a) => `${X(a.x).toFixed(1)},${Y(a.y).toFixed(1)}`).join(' ')}" fill="none" stroke="${col[id]}" stroke-width="2.6" stroke-linejoin="round"/>`;
      if (id === 'wc') for (const fr of run.frames.filter((q, i) => i % 5 === 0 && q.t <= upto)) {
        const a = fr.agents.find((q) => q.id === 'wc'); const P = obb(a.x, a.y, A('wcUnitL'), 0.7, a.h);
        s += `<polygon points="${P.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}" fill="#2f6fd6" fill-opacity="0.05" stroke="#2f6fd6" stroke-opacity="0.35" stroke-width="0.8"/>`;
      }
      const last = run.frames.filter((fr) => fr.t <= upto).at(-1)?.agents.find((a) => a.id === id);
      if (last) { const L = id === 'wc' ? A('wcUnitL') : id === 'robot' ? 0.8 : 0.5, Wd = id === 'wc' ? 0.7 : id === 'robot' ? 0.6 : 0.5; const P = obb(last.x, last.y, L, Wd, last.h); s += `<polygon points="${P.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}" fill="${col[id]}" fill-opacity="0.75" stroke="#fff"/>`; }
    }
    s += `<text x="${X(0)}" y="${Y(-2.4) + 22}" fill="#5a6873" font-size="11">浅蓝矩形 = 轮椅+陪护组合单元（1.85×0.70 m）每 1 s 的足迹，即出门转向的扫掠包络；轮椅包络距墙最小 ${run.metrics.wcWallClearanceMin} m</text>`;
  }
  if (scene === 'night' && policy === 'proposed') {
    s += `<polyline points="${[[2.45, 4.25], [2.55, 4.0], [2.7, 3.0], [2.75, 1.4], [1.4, 1.2]].map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="none" stroke="#e08a00" stroke-width="2.4" stroke-dasharray="6 4"/>`;
    s += `<circle cx="${X(2.0)}" cy="${Y(4.25)}" r="6" fill="#e2683c"/>` + lab('坐位点 y≈4.1–4.4', 2.25, 4.55, { a: 'start', fs: 11, c: '#a24b25' });
    s += dim(X, Y, 2.12, 3.95, 4.95, '1.83（W1 后床头段亦为 1.83）');
  }
  // 比例尺与图例
  s += `<line x1="${X(0)}" y1="${H - 22}" x2="${X(2)}" y2="${H - 22}" stroke="#18232c" stroke-width="2"/><text x="${X(1)}" y="${H - 28}" text-anchor="middle" font-size="11">2 m</text>`;
  let ly = padT + 4; const lx = 18 * S + padL + 26;
  s += `<text x="${lx}" y="${ly}" font-weight="650">${policy === 'proposed' ? '设备与界面' : '图例'}</text>`; ly += 20;
  devs.forEach((d, i) => { if (d.kind === 'space') return; s += `<circle cx="${lx + 8}" cy="${ly - 4}" r="8" fill="${sym[d.kind]}"/><text x="${lx + 8}" y="${ly}" text-anchor="middle" font-size="9" fill="#fff" font-weight="700">${i + 1}</text><text x="${lx + 22}" y="${ly}" font-size="11.5">${d.name}</text>`; ly += 18; });
  if (scene === 'morning') { ly += 8; for (const [c, tx] of [['#2f6fd6', '轮椅+陪护'], ['#d2453a', '护士'], ['#1a8a55', '送药机器人']]) { s += `<line x1="${lx}" x2="${lx + 18}" y1="${ly - 4}" y2="${ly - 4}" stroke="${c}" stroke-width="3"/><text x="${lx + 24}" y="${ly}" font-size="11.5">${tx}</text>`; ly += 18; } }
  return s + '</svg>';
}

function dim(X, Y, x0, x1, y, text) {
  return `<g stroke="#a24b25" fill="#a24b25"><line x1="${X(x0)}" y1="${Y(y)}" x2="${X(x1)}" y2="${Y(y)}" stroke-width="1"/><line x1="${X(x0)}" y1="${Y(y) - 5}" x2="${X(x0)}" y2="${Y(y) + 5}"/><line x1="${X(x1)}" y1="${Y(y) - 5}" x2="${X(x1)}" y2="${Y(y) + 5}"/></g><text x="${(X(x0) + X(x1)) / 2}" y="${Y(y) - 6}" text-anchor="middle" font-size="11" fill="#a24b25">${text}</text>`;
}
