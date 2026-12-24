// 简化逐点照度计算（工程估算，非替代 DIALux）：
//  · 光源：点光源，相对光轴 I(γ) = I0·cos^n γ，γ 超过截光角时为 0；I0 由光通量反推。
//  · 直射：E = I(γ)·cosθr / d²，含遮挡（床体、隔帘、卫生间墙）。
//  · 一次反射：只计地面（光源均朝下，顶棚贡献忽略——这是方案的设计前提，不是计算捷径）。
// 结果用于比较方案、验证"量级"，正式数值以 DIALux 复核为准。
import { A } from './model.js';

const N_EXP = 1.5;

function norm(v) { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }

function I0fromFlux(flux, cutoffDeg) {
  // ∫ I0 cos^n γ dΩ over 0..cutoff = 2π I0 (1 - cos^{n+1} c)/(n+1)
  const c = (cutoffDeg * Math.PI) / 180;
  return (flux * (N_EXP + 1)) / (2 * Math.PI * (1 - Math.cos(c) ** (N_EXP + 1)));
}

/** 场景中的遮挡体（轴对齐盒，z 为高度）。 */
export function occluders(m, { curtain = true, bathDoorOpen = false } = {}) {
  const H = A('ceilingH'), bt = A('bedTopH');
  const f = m.furniture, out = [];
  for (const k of ['bed1', 'bed2']) out.push({ id: k, x0: f[k].x0, x1: f[k].x1, y0: f[k].y0, y1: f[k].y1, z0: 0.05, z1: bt });
  if (curtain) out.push({ id: 'curtain', x0: 2.99, x1: 3.01, y0: 3.4, y1: 6.0, z0: 0.15, z1: 2.1 });
  // 卫生间北墙、东墙（门洞视开闭）
  out.push({ id: 'bathN', x0: 0, x1: 2.4, y0: 2.25, y1: 2.29, z0: 0, z1: H });
  out.push({ id: 'bathE1', x0: 2.38, x1: 2.42, y0: 1.75, y1: 2.27, z0: 0, z1: H });
  out.push({ id: 'bathE0', x0: 2.38, x1: 2.42, y0: 0, y1: 0.55, z0: 0, z1: H });
  if (!bathDoorOpen) out.push({ id: 'bathDoor', x0: 2.38, x1: 2.42, y0: 0.55, y1: 1.75, z0: 0, z1: 2.1 });
  return out;
}

function segHitsBox(p, q, b) {
  // slab 法
  let t0 = 1e-4, t1 = 1 - 1e-4;
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) { if (p[i] < lo[i] || p[i] > hi[i]) return false; continue; }
    let a = (lo[i] - p[i]) / d[i], c = (hi[i] - p[i]) / d[i];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return false;
  }
  return true;
}

function visible(p, q, occ, skip) {
  for (const b of occ) { if (b.id === skip) continue; if (segHitsBox(p, q, b)) return false; }
  return true;
}

/** 单个光源对点 P（法线 nrm）的直射照度。 */
export function directE(L, P, nrm, occ) {
  const s = [L.x, L.y, L.h];
  const v = [P[0] - s[0], P[1] - s[1], P[2] - s[2]];
  const d = Math.hypot(...v);
  if (d < 1e-3) return 0;
  const u = v.map((c) => c / d);
  const aim = norm(L.aim);
  const cg = u[0] * aim[0] + u[1] * aim[1] + u[2] * aim[2];
  if (cg <= Math.cos((L.cutoff * Math.PI) / 180)) return 0;
  const cr = -(u[0] * nrm[0] + u[1] * nrm[1] + u[2] * nrm[2]);
  if (cr <= 0) return 0;
  if (!visible(s, P, occ)) return 0;
  return (I0fromFlux(L.flux, L.cutoff) * cg ** N_EXP * cr) / (d * d);
}

/** 照度计算：lights 为开启的光源（含 dim 系数），receivers 为评价点。 */
export function illuminance(m, lights, receivers, opts = {}) {
  const occ = occluders(m, opts);
  const rho = A('floorRefl');
  const cell = opts.cell ?? 0.1;
  // 地面一次反射：网格划分病房地面（不含卫生间、床下）
  const patches = [];
  for (let x = cell / 2; x < 6; x += cell) {
    for (let y = cell / 2; y < 6; y += cell) {
      if (x < 2.4 && y < 2.27) continue;
      const under = ['bed1', 'bed2'].some((k) => { const r = m.furniture[k]; return x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1; });
      if (under) continue;
      let E = 0;
      for (const L of lights) E += (L.dim ?? 1) * directE(L, [x, y, 0], [0, 0, 1], occ);
      if (E > 1e-6) patches.push({ x, y, Lum: (rho * E) / Math.PI });
    }
  }
  const out = {};
  for (const r of receivers) {
    let Ed = 0;
    for (const L of lights) Ed += (L.dim ?? 1) * directE(L, r.p, r.n, occ);
    let Eb = 0;
    for (const pa of patches) {
      const v = [r.p[0] - pa.x, r.p[1] - pa.y, r.p[2]];
      const d = Math.hypot(...v);
      const cs = v[2] / d;                                       // 地面法线向上
      const cr = -(v[0] * r.n[0] + v[1] * r.n[1] + v[2] * r.n[2]) / d;
      if (cs <= 0 || cr <= 0) continue;
      if (!visible([pa.x, pa.y, 0.001], r.p, occ)) continue;
      Eb += (pa.Lum * cell * cell * cs * cr) / (d * d);
    }
    out[r.id] = { direct: Ed, bounce: Eb, total: Ed + Eb, label: r.label };
  }
  return out;
}

export function standardReceivers(m) {
  const p2 = m.furniture.pillow2, ph = A('pillowH'), eh = A('eyeH_lying');
  const cx = (p2.x0 + p2.x1) / 2, cy = (p2.y0 + p2.y1) / 2;
  return [
    { id: 'bed2_head_h', label: '2床床头部位·水平面（规范评价面，按本组解释）', p: [cx, cy, ph], n: [0, 0, 1], limit: A('nightLimitHead') },
    { id: 'bed2_eye_w', label: '2床眼位·竖直面朝西（朝向1床，设计目标）', p: [cx, cy, eh], n: [-1, 0, 0] },
    { id: 'bed2_eye_s', label: '2床眼位·竖直面朝南（朝向床尾/门）', p: [cx, cy, eh], n: [0, -1, 0] },
    { id: 'path_a', label: '路径·1床东侧坐位点地面', p: [2.55, 4.25, 0], n: [0, 0, 1] },
    { id: 'path_b', label: '路径·1床床尾地面', p: [2.6, 3.2, 0], n: [0, 0, 1] },
    { id: 'path_c', label: '路径·卫生间门前地面', p: [2.75, 1.4, 0], n: [0, 0, 1] },
  ];
}

/** 原状对照：PIR 控制的床尾区顶灯（解释题干现象的假设配置）。 */
export function baselineNightLight() {
  return { id: 'L_pir_ceiling', name: '原状·床尾区顶灯（PIR+定时，假设）', x: 3.0, y: 3.0, h: A('ceilingH') - 0.05, aim: [0, 0, -1], cutoff: 60, flux: 300 };
}

/**
 * 间接光上限估算（积分球法，第四轮新增）。逐点模型只算直射与地面一次反射，
 * 朝上的水平评价面（如 2 床床头部位）收不到来自地面的反射，墙面与顶棚的多次反射也未计入，
 * 因此逐点结果中的 "≈0 lx" 不能作为工程保证。这里用房间平均反射比给出间接照度的量级上限：
 *   E_ind ≈ ρ_floor·Φ / (A_surfaces·(1 − ρ_avg))
 * 其中 Φ 为灯具出射光通量（先落到地面），A 为房间各表面总面积，ρ_avg 为面积加权平均反射比。
 * 不考虑隔帘分区（偏保守）。正式结论以 DIALux 与现场照度计实测为准。
 */
export function indirectUpperBound(flux, { W = 6, D = 6, H = A('ceilingH'), rf = A('floorRefl'), rw = A('wallRefl'), rc = A('ceilRefl') } = {}) {
  const Af = W * D, Ac = W * D, Aw = 2 * (W + D) * H, At = Af + Ac + Aw;
  const ravg = (rf * Af + rc * Ac + rw * Aw) / At;
  return { E: (rf * flux) / (At * (1 - ravg)), ravg, At };
}

/** 夜间如厕路径（与夜间剧本一致）及其采样点 */
export const NIGHT_ROUTE = [[2.45, 4.25], [2.55, 4.0], [2.7, 3.0], [2.75, 1.4]];
export function routeSamples(route = NIGHT_ROUTE, n = 10) {
  const pts = [];
  for (let i = 0; i < route.length - 1; i++) for (let k = 0; k <= n; k++) { const f = k / n; pts.push([route[i][0] + f * (route[i + 1][0] - route[i][0]), route[i][1] + f * (route[i + 1][1] - route[i][1]), 0]); }
  return pts;
}

/**
 * 第四轮：路径照度 ↔ 2 床间接光 的取舍表。
 * 路径灯（1床床下灯、床尾灯、踢脚灯）整体调光系数 k × 地面反射比 ρf：
 *   pathMin  = 路径采样点上的最低地面直射照度（逐点模型）
 *   indirect = 间接照度估算（积分球法，见 indirectUpperBound）
 */
export function pathLightingTradeoff(m, { ks = [0.5, 0.75, 1.0], rfs = [0.3, 0.15] } = {}) {
  const ids = ['L_underbed1', 'L_path1', 'L_path2'];
  const Ls = m.devices.filter((d) => ids.includes(d.id));
  const occ = occluders(m, { curtain: true, bathDoorOpen: true });
  const pts = routeSamples();
  const base = pts.map((P) => Ls.reduce((s, L) => s + directE(L, P, [0, 0, 1], occ), 0));
  const flux = Ls.reduce((s, L) => s + L.flux, 0);
  const rows = [];
  for (const k of ks) for (const rf of rfs) rows.push({ k, rf, flux: +(k * flux).toFixed(1), pathMin: +(k * Math.min(...base)).toFixed(2), indirect: +indirectUpperBound(k * flux, { rf }).E.toFixed(3) });
  return { rows, flux, limit: A('nightLimitHead'), Emin: A('E_path_min') };
}
