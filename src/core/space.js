// 空间可达性核查（第四轮新增）：轮椅在离散位姿空间 (x, y, θ) 上的运动搜索。
// 目的：回答"轮椅能不能从门口开到目标位姿"——静态位姿放得下不等于能开进去（GPT 第二轮意见）。
// 模型：手动轮椅矩形足迹 1.20×0.70 m，参考点为后轮轴中心（距后缘 0.35 m，假设）；
//       动作 = 沿航向前进/后退 0.10 m + 绕后轮轴原地转向 ±7.5°（陪护推行时的"原地掉头"近似）；
//       足迹外扩 0.05 m 作为最小间隙。可选"组合单元"模式：身后加 0.65 m 陪护站位。
// 性质：几何可达性的必要条件，不代表真实转移安全；转移方式与角度需治疗师确认。
import { A, obstacles, VARIANTS } from './model.js';
import { obb, overlap, circlePoly, bounds } from './geom.js';

export const WC = { L: 1.20, W: 0.70, axle: 0.35, unitExtra: 0.65, gap: 0.05, Ltransfer: 0.95 };   // Ltransfer：转移前移开脚踏后的长度（假设）

export function wcPoly(x, y, th, { rearExtra = 0, inflate = 0, L = WC.L } = {}) {
  const back = WC.axle + rearExtra, front = L - WC.axle;
  const cx = x + (Math.cos(th) * (front - back)) / 2, cy = y + (Math.sin(th) * (front - back)) / 2;
  return obb(cx, cy, front + back + 2 * inflate, WC.W + 2 * inflate, th);
}
export const wcFront = (p) => ({ x: p.x + Math.cos(p.th) * (WC.L - WC.axle), y: p.y + Math.sin(p.th) * (WC.L - WC.axle) });
export const wcSeat = (p) => ({ x: p.x + Math.cos(p.th) * 0.2, y: p.y + Math.sin(p.th) * 0.2 });

function withBB(polys) { return polys.map((p) => ({ ...p, bb: bounds(p.poly) })); }
function bbHit(a, b) { return !(a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0); }

/** 广度优先搜索：返回是否可达、路径（位姿序列）与展开数。 */
export function planWheelchair(obs, region, start, isGoal, { res = 0.05, nT = 48, rearExtra = 0, maxExpand = 2e6 } = {}) {
  const O = withBB(obs);
  const nx = Math.floor((region.x1 - region.x0) / res) + 1, ny = Math.floor((region.y1 - region.y0) / res) + 1;
  const N = nx * ny * nT, dth = (2 * Math.PI) / nT;
  const st = new Int8Array(N), par = new Int32Array(N).fill(-1);
  const idx = (i, j, k) => (k * ny + j) * nx + i;
  const pose = (i, j, k) => ({ x: region.x0 + i * res, y: region.y0 + j * res, th: k * dth });
  function free(i, j, k) {
    const id = idx(i, j, k);
    if (st[id]) return st[id] === 1;
    const p = pose(i, j, k), P = wcPoly(p.x, p.y, p.th, { rearExtra, inflate: WC.gap }), bb = bounds(P);
    let ok = bb.x0 >= region.x0 - 0.6 && bb.x1 <= region.x1 + 0.6 && bb.y0 >= region.y0 - 0.6 && bb.y1 <= region.y1 + 0.6;
    if (ok) for (const o of O) if (bbHit(bb, o.bb) && overlap(P, o.poly)) { ok = false; break; }
    st[id] = ok ? 1 : 2;
    return ok;
  }
  const snap = (p) => [Math.round((p.x - region.x0) / res), Math.round((p.y - region.y0) / res), ((Math.round(p.th / dth) % nT) + nT) % nT];
  const [si, sj, sk] = snap(start);
  if (si < 0 || sj < 0 || si >= nx || sj >= ny || !free(si, sj, sk)) return { found: false, reason: '起点位姿不可行', expanded: 0 };
  const q = new Int32Array(N); let qh = 0, qt = 0;
  const seen = new Uint8Array(N);
  const s0 = idx(si, sj, sk); q[qt++] = s0; seen[s0] = 1;
  const STEP = 2;   // 0.10 m
  while (qh < qt && qh < maxExpand) {
    const id = q[qh++];
    const k = Math.floor(id / (nx * ny)), rem = id - k * nx * ny, j = Math.floor(rem / nx), i = rem - j * nx;
    const p = pose(i, j, k);
    if (isGoal(p)) {
      const path = []; let c = id;
      while (c !== -1) { const kk = Math.floor(c / (nx * ny)), rr = c - kk * nx * ny, jj = Math.floor(rr / nx); path.push(pose(rr - jj * nx, jj, kk)); c = par[c]; }
      return { found: true, goal: p, path: path.reverse(), expanded: qh };
    }
    const c = Math.cos(k * dth), s = Math.sin(k * dth);
    const nb = [];
    for (const d of [STEP, -STEP]) nb.push([i + Math.round(c * d), j + Math.round(s * d), k]);
    nb.push([i, j, (k + 1) % nT], [i, j, (k + nT - 1) % nT]);
    for (const [a, b, kk] of nb) {
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const n = idx(a, b, kk);
      if (seen[n]) continue;
      seen[n] = 1;
      if (!free(a, b, kk)) continue;
      par[n] = id; q[qt++] = n;
    }
  }
  return { found: false, reason: '搜索空间内无可达目标位姿', expanded: qh };
}

const rectPoly = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const angNear = (a, b, tol) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) <= tol;

// ---------- 康复训练区：轮椅能否正对杠端停靠（坐—站转移进入平行杠） ----------
export const BAR_OPTIONS = {
  T0: { name: 'T0 原位（4.85 m，两端净距 1.20 / 1.15 m）', apply: () => {} },
  T1: { name: 'T1 整体东移 0.40 m（长度不变 4.85 m）', apply: (m) => { const pb = m.furniture.parallel_bars; pb.x = pb.x.map((v) => +(v + 0.4).toFixed(3)); pb.posts_x = pb.posts_x.map((v) => +(v + 0.4).toFixed(3)); } },
  T2: { name: 'T2 缩短至 4.0 m 并居中（第三轮方案）', apply: (m) => VARIANTS.T2.apply(m) },
};
export function barModel(m, id) { const mm = JSON.parse(JSON.stringify(m)); BAR_OPTIONS[id].apply(mm); return mm; }

export function barEndCheck(m, { end = 'west', mode = 'wc' } = {}) {
  const pb = m.furniture.parallel_bars, R = m.rooms.training;
  const yc = (pb.rails_y[0] + pb.rails_y[1]) / 2;
  const obs = obstacles(m, { furniture: false }).filter((o) => { const b = bounds(o.poly); return b.x1 > R.x[0] - 0.2 && b.y0 > -0.3; });
  // 扶手高 0.85 m，轮椅脚踏、扶手（约 0.7 m）可从扶手下方伸入杠端，故只把立柱视为障碍；
  // 但轮椅不得深入步道：距杠端 0.35 m 以内允许脚踏伸入，更深处视为障碍
  obs.push({ id: 'walkway', poly: rectPoly(pb.x[0] + 0.35, pb.x[1] - 0.35, pb.rails_y[0] + 0.05, pb.rails_y[1] - 0.05) });
  for (const y of pb.rails_y) for (const x of pb.posts_x) obs.push({ id: 'post', poly: circlePoly(x, y, pb.post_r ?? 0.085, 10) });
  const region = { x0: R.x[0], x1: R.x[1], y0: 0.05, y1: R.y[1] };
  const start = { x: 12.5, y: 0.75, th: Math.PI / 2 };
  const thG = end === 'west' ? 0 : Math.PI, xEnd = end === 'west' ? pb.x[0] : pb.x[1];
  // 停靠容差：横向偏离杠轴 ≤ 0.15 m、航向偏差 ≤ 7.5°（杠内净宽约 0.94 m，患者站起后仍可双手握杠）
  const goal = (p) => {
    if (!angNear(p.th, thG, 0.14) || Math.abs(p.y - yc) > 0.15) return false;
    const f = wcFront(p).x;
    return end === 'west' ? f <= xEnd + 0.30 && f >= xEnd - 0.25 : f >= xEnd - 0.30 && f <= xEnd + 0.25;
  };
  const gapWest = +(pb.x[0] - R.x[0]).toFixed(2), gapEast = +(R.x[1] - pb.x[1]).toFixed(2);
  const r = planWheelchair(obs, region, start, goal, { rearExtra: mode === 'unit' ? WC.unitExtra : 0 });
  return { end, mode, gapWest, gapEast, length: +(pb.x[1] - pb.x[0]).toFixed(2), ...r, obs };
}

// ---------- 病房：轮椅能否开到 1 床东侧转移位姿，并留出陪护站位 ----------
/**
 * side: 'head' 轮椅位于老周坐位的床头侧（他的左手侧）| 'foot' 床尾侧（右手侧）
 * phi : 轮椅与床沿的夹角（度），常见 30–45°；坐位点取 1 床东沿中部 y = 4.25
 * 陪护站位：老周正前方 0.5（进深）×0.6 m，略偏向轮椅对侧（面对面扶持、挡膝、随转），须与家具、轮椅不冲突
 * 行驶阶段轮椅带脚踏（1.20 m）；到位后移开脚踏（0.95 m）再核查与陪护站位的关系
 */
export function bedsideCheck(m, { side = 'head', phi = 45, mode = 'wc', seatY = 4.25, carerOffset = 0.3 } = {}) {
  const f = m.furniture, b1 = f.bed1;
  const obs = obstacles(m, { furniture: true }).filter((o) => { const b = bounds(o.poly); return b.x0 < 6.2 && b.y0 > -0.3; });
  const cc = A('carerChair'); obs.push({ id: 'carerChair', poly: rectPoly(cc.x0, cc.x1, cc.y0, cc.y1) });
  const region = { x0: 0.05, x1: 5.95, y0: 0.05, y1: 5.95 };
  const start = { x: 4.3, y: 0.75, th: Math.PI / 2 };
  const S = { x: b1.x1, y: seatY };
  const thG = side === 'head' ? -Math.PI / 2 + (phi * Math.PI) / 180 : Math.PI / 2 - (phi * Math.PI) / 180;
  const sg = side === 'head' ? 1 : -1;
  const carer = { cx: S.x + 0.6, cy: S.y - carerOffset * sg };   // 陪护面对老周，略偏离轮椅一侧，便于随转
  const carerPoly = rectPoly(carer.cx - 0.25, carer.cx + 0.25, carer.cy - 0.3, carer.cy + 0.3);
  const carerFree = !obs.some((o) => overlap(carerPoly, o.poly));
  const goal = (p) => {
    if (!angNear(p.th, thG, 0.07)) return false;
    const c = wcSeat(p), d = Math.hypot(c.x - S.x, c.y - S.y);
    if (d < 0.55 || d > 0.95) return false;
    if (side === 'head' ? c.y < S.y + 0.3 : c.y > S.y - 0.3) return false;
    const P = wcPoly(p.x, p.y, p.th, { L: WC.Ltransfer });
    const minX = Math.min(...P.map((q) => q[0]));
    if (minX > b1.x1 + 0.25) return false;                     // 轮椅需贴近床沿
    return !overlap(P, carerPoly);
  };
  const r = planWheelchair(obs, region, start, goal, { rearExtra: mode === 'unit' ? WC.unitExtra : 0 });
  return { side, phi, mode, seat: S, carer: { ...carer, w: 0.5, d: 0.6, free: carerFree }, ...r, obs,
    clearHead: +(f.cabinet2.x0 - b1.x1 > 0 && f.cabinet2.y0 < 5.8 ? Math.min(f.cabinet2.x0, f.bed2.x0) - b1.x1 : f.bed2.x0 - b1.x1).toFixed(2) };
}

// ---------- 护士站：D1 对站内通行的影响（第四轮复核） ----------
export const DOCK_OPTIONS = {
  D1: { name: 'D1 门内正对（x 9.85–10.45，y 1.6–2.4）', x0: 9.85, x1: 10.45, y0: 1.6, y1: 2.4 },
  D1s: { name: 'D1s 门内浅停（y 0.9–1.7）', x0: 9.85, x1: 10.45, y0: 0.9, y1: 1.7 },
  D1d: { name: 'D1d 门内深停（y 2.6–3.4）', x0: 9.85, x1: 10.45, y0: 2.6, y1: 3.4 },
};
export function dockReview(m) {
  const wb = m.furniture.nurse_workbench, st = m.furniture.nurse_storage;
  const door = m.openings.nurse_door, side = A('robotSide');
  const out = {};
  for (const [k, D] of Object.entries(DOCK_OPTIONS)) {
    const lane = { x0: D.x0 - side, x1: D.x1 + side, y0: -0.6, y1: (D.y0 + D.y1) / 2 };
    const inStation = +((D.y0 + D.y1) / 2).toFixed(2);                         // 门线至停靠中心的站内行驶距离
    const tGate = +((inStation + 0.6 + 0.8) / A('v_robot')).toFixed(1);        // 车道占用时间（含门外 0.6 m 与车长）
    const gapWB = +(D.x0 - wb.x1).toFixed(2);                                   // 工作台东端与车身的净距（行驶经过时）
    const parkedVsThroat = D.y0 >= 1.2;                                         // 停靠后是否完全退出门洞区段
    const storageAccess = st.y0 - D.y1;                                         // 储物柜前操作空间（需 ≥ 0.9）
    const nursePathCross = lane.x0 < 9.75 + 0.25;                               // 护士出站路径（x≈9.75）是否穿越车道
    out[k] = { ...D, inStation, tGate, gapWB, parkedVsThroat, storageAccess: +storageAccess.toFixed(2), nursePathCross,
      doorShare: +(door.width - (D.x1 - D.x0 + 2 * side)).toFixed(2) };
  }
  return out;
}
