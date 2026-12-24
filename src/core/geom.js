// 二维几何工具（单位 m；x 向东，y 向北）。浏览器与测试共用，无依赖。

export const box = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const boxOf = (r) => box(r.x0, r.x1, r.y0, r.y1);

/** 有向矩形：中心 (cx,cy)，长 L 沿航向 h（弧度，自 +x 起逆时针），宽 W。 */
export function obb(cx, cy, L, W, h) {
  const ux = Math.cos(h), uy = Math.sin(h), vx = -uy, vy = ux;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
    [cx + (b * L) / 2 * ux + (a * W) / 2 * vx, cy + (b * L) / 2 * uy + (a * W) / 2 * vy]);
}

export function circlePoly(cx, cy, r, n = 16) {
  return Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)]);
}

function axes(P) {
  const out = [];
  for (let i = 0; i < P.length; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length];
    const nx = y2 - y1, ny = x1 - x2, l = Math.hypot(nx, ny) || 1;
    out.push([nx / l, ny / l]);
  }
  return out;
}

/** 凸多边形是否相交（分离轴定理，接触不算相交）。 */
export function overlap(P, Q) {
  for (const [nx, ny] of [...axes(P), ...axes(Q)]) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of P) { const d = nx * x + ny * y; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const [x, y] of Q) { const d = nx * x + ny * y; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 <= b0 + 1e-9 || b1 <= a0 + 1e-9) return false;
  }
  return true;
}

function segPointDist(ax, ay, bx, by, px, py) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}

/** 两个凸多边形的最小距离（相交时为 0）。 */
export function polyDist(P, Q) {
  if (overlap(P, Q)) return 0;
  let d = Infinity;
  for (const [A, B] of [[P, Q], [Q, P]]) {
    for (let i = 0; i < A.length; i++) {
      const [ax, ay] = A[i], [bx, by] = A[(i + 1) % A.length];
      for (const [px, py] of B) d = Math.min(d, segPointDist(ax, ay, bx, by, px, py));
    }
  }
  return d;
}

export function bounds(P) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1 };
}

export const inBox = (x, y, r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

/** 圆弧采样点（角度为度）。 */
export function arc(cx, cy, r, a0, a1, n = 12) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

/** 折线路径：按弧长取位姿。航向在折点处按相邻两段的平均方向平滑过渡。 */
export function makePath(pts) {
  const P = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-6);
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const length = cum[cum.length - 1];
  const segH = (i) => Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]);
  function at(s) {
    s = Math.max(0, Math.min(length, s));
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const seg = cum[i] - cum[i - 1] || 1, t = (s - cum[i - 1]) / seg;
    const x = P[i - 1][0] + t * (P[i][0] - P[i - 1][0]);
    const y = P[i - 1][1] + t * (P[i][1] - P[i - 1][1]);
    let h = segH(i - 1);
    // 折点附近 0.15 m 内平滑航向
    const blend = 0.15;
    if (i < P.length - 1 && cum[i] - s < blend) {
      const h2 = segH(i), w = 0.5 * (1 - (cum[i] - s) / blend);
      h = h + w * angDiff(h2, h);
    }
    return { x, y, h };
  }
  return { pts: P, length, at };
}

export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
