// SVG 时序图：早 8 点 x–t 时空图；夜间状态条带。均可导出为独立 SVG/PNG（用于 PPT）。
import { ZONES } from '../src/core/model.js';

const FONT = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
const C = { wc: '#2f6fd6', nurse: '#d2453a', robot: '#1a8a55', hold: '#e09a2b', grid: '#d9e0e6', ink: '#18232c', ink2: '#5a6873' };

export function xtChart(run, { t = 0, width = 1100, title = '' } = {}) {
  const fr = run.frames, Tend = Math.max(10, Math.ceil((fr[fr.length - 1]?.t ?? 30) / 5) * 5);
  const L = 70, R = 260, Tp = 62, B = 34, H = 330;
  const W = width, iw = W - L - R, ih = H - Tp - B;
  const X = (x) => L + (x / 18) * iw, Y = (tt) => Tp + (tt / Tend) * ih;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}' font-size="12">`;
  s += `<rect width="${W}" height="${H}" fill="#fff"/>`;
  s += `<text x="${L}" y="20" font-size="14" font-weight="600" fill="${C.ink}">${title || '早 8 点走廊时空图（x–t）'}</text>`;
  s += `<text x="${L}" y="36" fill="${C.ink2}">横轴：沿走廊位置 x（m，0 = 病房西墙，18 = 电梯厅）；纵轴：时间（s，向下）。色块 = 门前区段预约时间窗。</text>`;
  // 门前区段
  for (const [k, Z] of Object.entries(ZONES)) {
    if (!(k.endsWith('Door') || k === 'nurseThroat')) continue;
    s += `<rect x="${X(Z.x0)}" y="${Tp}" width="${X(Z.x1) - X(Z.x0)}" height="${ih}" fill="${k === 'nurseThroat' ? '#eef1f4' : '#f3f5f7'}" stroke="#e3e8ec"/>`;
    s += `<text x="${(X(Z.x0) + X(Z.x1)) / 2}" y="${k === 'nurseThroat' ? Tp - 14 : Tp - 3}" text-anchor="middle" fill="${C.ink2}" font-size="10.5">${Z.name.replace('门前区', '门前').replace('（进出共用）', '')}</text>`;
  }
  // 预约时间窗（按帧切片）
  const dt = fr.length > 1 ? fr[1].t - fr[0].t : 0.2;
  for (const f of fr) for (const c of f.claims || []) {
    if (!(f.t >= c.w[0] && f.t <= c.w[1])) continue;
    const Z = ZONES[c.zid];
    s += `<rect x="${X(Z.x0)}" y="${Y(f.t)}" width="${X(Z.x1) - X(Z.x0)}" height="${Math.max(0.6, Y(f.t + dt) - Y(f.t))}" fill="${c.by === 'wc' ? C.wc : C.nurse}" fill-opacity="0.13"/>`;
  }
  // 网格
  for (let x = 0; x <= 18; x += 2) s += `<line x1="${X(x)}" y1="${Tp}" x2="${X(x)}" y2="${Tp + ih}" stroke="${C.grid}" stroke-width="0.6"/><text x="${X(x)}" y="${Tp + ih + 12}" text-anchor="middle" fill="${C.ink2}" font-size="10">${x}</text>`;
  for (let tt = 0; tt <= Tend; tt += 5) s += `<line x1="${L}" y1="${Y(tt)}" x2="${L + iw}" y2="${Y(tt)}" stroke="${C.grid}" stroke-width="0.6"/><text x="${L - 6}" y="${Y(tt) + 4}" text-anchor="end" fill="${C.ink2}" font-size="10">${tt}</text>`;
  // 轨迹
  const names = { wc: '轮椅+陪护', nurse: '护士', robot: '送药机器人' };
  for (const id of ['wc', 'nurse', 'robot']) {
    let d = '', holdD = '';
    let prevHold = false;
    for (const f of fr) {
      const a = f.agents.find((q) => q.id === id);
      if (!a.active) continue;
      d += `${d ? 'L' : 'M'}${X(a.x).toFixed(1)},${Y(f.t).toFixed(1)}`;
      const hold = id === 'robot' && !a.moving && a.wait > 0;
      if (hold) holdD += `${prevHold ? 'L' : 'M'}${X(a.x).toFixed(1)},${Y(f.t).toFixed(1)}`;
      prevHold = hold;
    }
    s += `<path d="${d}" fill="none" stroke="${C[id]}" stroke-width="2.4"/>`;
    if (holdD) s += `<path d="${holdD}" fill="none" stroke="${C.hold}" stroke-width="6" stroke-opacity="0.55"/>`;
  }
  if (run.metrics.deadlock) s += `<text x="${L + 6}" y="${Y(run.metrics.deadlock.t) - 4}" fill="#c03a2b" font-weight="600">僵持 t=${run.metrics.deadlock.t}s：${run.metrics.deadlock.who.join('、')}</text><line x1="${L}" x2="${L + iw}" y1="${Y(run.metrics.deadlock.t)}" y2="${Y(run.metrics.deadlock.t)}" stroke="#c03a2b" stroke-dasharray="4 3"/>`;
  // 当前时刻
  if (t <= Tend) s += `<line x1="${L}" x2="${L + iw}" y1="${Y(t)}" y2="${Y(t)}" stroke="#111" stroke-width="1"/><text x="${L + iw + 4}" y="${Y(t) + 4}" font-size="11">t=${t.toFixed(1)}</text>`;
  // 图例与指标
  let ly = Tp + 4;
  const leg = (color, text, w = 2.4, op = 1) => { s += `<line x1="${W - R + 30}" x2="${W - R + 58}" y1="${ly}" y2="${ly}" stroke="${color}" stroke-width="${w}" stroke-opacity="${op}"/><text x="${W - R + 64}" y="${ly + 4}">${text}</text>`; ly += 18; };
  leg(C.wc, names.wc); leg(C.nurse, names.nurse); leg(C.robot, names.robot); leg(C.hold, '机器人停车（让行/受阻）', 6, 0.55);
  s += `<rect x="${W - R + 30}" y="${ly - 6}" width="28" height="10" fill="${C.wc}" fill-opacity="0.2"/><text x="${W - R + 64}" y="${ly + 4}">转运预约</text>`; ly += 18;
  s += `<rect x="${W - R + 30}" y="${ly - 6}" width="28" height="10" fill="${C.nurse}" fill-opacity="0.2"/><text x="${W - R + 64}" y="${ly + 4}">护士预约</text>`; ly += 26;
  const g = run.metrics;
  const lines = [
    `轮椅等待 ${g.agents.wc.waitTotal} s`, `护士等待 ${g.agents.nurse.waitTotal} s`, `机器人等待 ${g.agents.robot.waitTotal} s（让行 ${g.agents.robot.holdTotal} s）`,
    `护士到 2 床 ${g.agents.nurse.arrive ?? '未到达'}${g.agents.nurse.arrive ? ' s' : ''}`, `机器人行驶中最近距离 ${isFinite(g.minDist['robotMoving-human']) ? g.minDist['robotMoving-human'] + ' m' : '—'}`,
  ];
  for (const l of lines) { s += `<text x="${W - R + 30}" y="${ly}" fill="${C.ink}">${l}</text>`; ly += 16; }
  s += `<text x="${L}" y="${H - 4}" fill="${C.ink2}" font-size="10">确定性运动学情景仿真；速度、安全距离为可调假设（见 model.js ASSUMPTIONS）。非实测。</text>`;
  return s + '</svg>';
}

export function nightStrip(run, { t = 0, width = 1100, title = '' } = {}) {
  const fr = run.frames, T = run.T;
  const L = 150, R = 20, Tp = 44, rowH = 26, rows = run.controller === 'pir' ? 4 : 6, H = Tp + rows * rowH + 40;
  const W = width, iw = W - L - R, X = (tt) => L + (tt / T) * iw;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}' font-size="12">`;
  s += `<rect width="${W}" height="${H}" fill="#fff"/>`;
  s += `<text x="16" y="20" font-size="14" font-weight="600" fill="${C.ink}">${title || '夜间时序：真实活动 · 推断 · 照明 · 求助闭环'}</text>`;
  s += `<text x="16" y="36" fill="${C.ink2}">横轴：演示时间（s，压缩时间轴）。传感器数据为模拟，只用于检验控制逻辑。</text>`;
  const seg = (row, label, valueOf, colorOf) => {
    const y = Tp + row * rowH;
    s += `<text x="${L - 8}" y="${y + 16}" text-anchor="end" fill="${C.ink}">${label}</text>`;
    let start = 0, cur = valueOf(fr[0]);
    for (let i = 1; i <= fr.length; i++) {
      const v = i < fr.length ? valueOf(fr[i]) : null;
      if (i === fr.length || v !== cur) {
        const col = colorOf(cur);
        if (col) s += `<rect x="${X(fr[start].t)}" y="${y + 3}" width="${Math.max(0.5, X(fr[i - 1].t) - X(fr[start].t) + iw / fr.length)}" height="${rowH - 8}" fill="${col}" rx="3"/>`;
        if (col && X(fr[i - 1].t) - X(fr[start].t) > 46 && typeof cur === 'string') s += `<text x="${X(fr[start].t) + 4}" y="${y + 17}" fill="#fff" font-size="11">${cur}</text>`;
        start = i; cur = v;
      }
    }
  };
  const P = { lying: '卧床', edge: '床边坐', standing: '站立', walking: '行走', bath: '卫生间', chair: '陪护椅' };
  const PC = { 卧床: '#9aa7b1', 床边坐: '#e2683c', 站立: '#c4471f', 行走: '#2f6fd6', 卫生间: '#5b7fa6', 陪护椅: '#b8c2c9' };
  seg(0, '老周（真实，剧本）', (f) => P[f.gt.zhou.posture], (v) => PC[v]);
  seg(1, '陪护（真实，剧本）', (f) => P[f.gt.carer.posture], (v) => v === '陪护椅' ? null : '#2e9d6a');
  if (run.controller === 'pir') {
    seg(2, '原状 PIR 顶灯', (f) => f.lights.L_pir_ceiling > 0 ? '亮' : '', (v) => v ? '#f2c14e' : null);
    seg(3, '老周需要照明却无光', (f) => ['edge', 'standing', 'walking'].includes(f.gt.zhou.posture) && !f.lights.L_pir_ceiling ? '无光' : '', (v) => v ? '#c03a2b' : null);
  } else {
    const B = { lying: '卧床', edge: '床边坐（可能）', empty: '已离床', extra: '额外荷载·身份未定', unknown: '未知/过期' };
    const BC = { 卧床: '#9aa7b1', '床边坐（可能）': '#e09a2b', 已离床: '#2f6fd6', '额外荷载·身份未定': '#7a5cc7', '未知/过期': '#7a5cc7' };
    seg(2, '1床推断（I）', (f) => B[f.bed1], (v) => BC[v]);
    seg(3, '床下灯/路径灯', (f) => (f.lights.L_underbed1 > 0 || f.lights.L_path1 > 0) ? (f.lights.L_path1 > 0 ? '床下+路径' : '床下') : '', (v) => v ? '#f0a429' : null);
    seg(4, '求助闭环', (f) => ({ none: '', sent: '已通知陪护', nurse: '已升级护士站', ack: '陪护已回应' })[f.receipt], (v) => ({ 已通知陪护: '#e09a2b', 已升级护士站: '#e2683c', 陪护已回应: '#1a8a55' })[v] || null);
    seg(5, '证据异常（S/X）', (f) => f.evidence.some((e) => e.level === 'X') ? '冲突' : f.evidence.some((e) => e.level === 'S') ? '过期' : '', (v) => v ? (v === '冲突' ? '#c03a2b' : '#7a5cc7') : null);
  }
  for (let tt = 0; tt <= T; tt += 60) s += `<text x="${X(tt)}" y="${Tp + rows * rowH + 14}" text-anchor="middle" fill="${C.ink2}" font-size="10">${tt}</text>`;
  s += `<line x1="${X(t)}" x2="${X(t)}" y1="${Tp - 4}" y2="${Tp + rows * rowH}" stroke="#111"/>`;
  return s + '</svg>';
}

export async function svgToPngBlob(svg, scale = 2) {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
  const c = document.createElement('canvas'); c.width = img.width * scale; c.height = img.height * scale;
  const g = c.getContext('2d'); g.scale(scale, scale); g.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  return new Promise((r) => c.toBlob(r, 'image/png'));
}
