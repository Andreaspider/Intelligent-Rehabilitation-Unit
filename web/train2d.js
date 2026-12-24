// 康复训练区与空间核查的二维图（SVG）：平行杠、压力步道、足印与步长、暂停状态、扶杠力、杠端反馈屏；
// 以及轮椅可达性（床旁转移 / 杠端停靠）的搜索路径、终止位姿与陪护站位。与核心模块共用数据。
import { wcPoly } from '../src/core/space.js';
import { overlap } from '../src/core/geom.js';

const FONT = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
const C = { L: '#2f6fd6', R: '#e07b2a', wall: '#1f2b35', rail: '#5b6b78', mat: '#dfe8f0', ok: '#1a8a55', bad: '#c0392b', carer: '#2e9d6a', ink: '#18232c', ink2: '#5a6873' };

function frame(view, S, pad = 40, top = 64, right = 0) {
  const W = (view.x1 - view.x0) * S + 2 * pad + right, H = (view.y1 - view.y0) * S + top + pad;
  const X = (x) => pad + (x - view.x0) * S, Y = (y) => top + (view.y1 - y) * S;
  return { W, H, X, Y };
}
const polyStr = (P, X, Y) => P.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ');

function walls(m, X, Y, view) {
  let s = '';
  for (const [[ax, ay], [bx, by]] of m.walls_raw) {
    if (Math.max(ax, bx) < view.x0 - 0.2 || Math.min(ax, bx) > view.x1 + 0.2) continue;
    s += `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="${C.wall}" stroke-width="5" stroke-linecap="square"/>`;
  }
  return s;
}

function bars(m, X, Y, S, { mat = false } = {}) {
  const pb = m.furniture.parallel_bars;
  let s = '';
  if (mat) s += `<rect x="${X(pb.x[0] + 0.05)}" y="${Y(pb.rails_y[1] - 0.06)}" width="${(pb.x[1] - pb.x[0] - 0.1) * S}" height="${(pb.rails_y[1] - pb.rails_y[0] - 0.12) * S}" fill="${C.mat}" stroke="#9fb4c6" stroke-dasharray="4 3" rx="3"/>`;
  for (const y of pb.rails_y) {
    s += `<line x1="${X(pb.x[0])}" y1="${Y(y)}" x2="${X(pb.x[1])}" y2="${Y(y)}" stroke="${C.rail}" stroke-width="5" stroke-linecap="round"/>`;
    for (const x of pb.posts_x) s += `<circle cx="${X(x)}" cy="${Y(y)}" r="${Math.max(4, (pb.post_r ?? 0.085) * S)}" fill="#fff" stroke="${C.rail}" stroke-width="2"/>`;
  }
  return s;
}

function dimH(X, Y, x0, x1, y, txt, col = '#a24b25') {
  return `<g stroke="${col}" fill="${col}"><line x1="${X(x0)}" y1="${Y(y)}" x2="${X(x1)}" y2="${Y(y)}"/><line x1="${X(x0)}" y1="${Y(y) - 5}" x2="${X(x0)}" y2="${Y(y) + 5}"/><line x1="${X(x1)}" y1="${Y(y) - 5}" x2="${X(x1)}" y2="${Y(y) + 5}"/></g><text x="${(X(x0) + X(x1)) / 2}" y="${Y(y) - 6}" text-anchor="middle" font-size="12" fill="${col}" font-weight="600">${txt}</text>`;
}

export function wheelchairShape(p, X, Y, { col = '#3b4a56', fill = '#cfd8df', op = 1, L } = {}) {
  const P = wcPoly(p.x, p.y, p.th, L ? { L } : {});
  const hx = p.x + Math.cos(p.th) * 0.55, hy = p.y + Math.sin(p.th) * 0.55;
  return `<polygon points="${polyStr(P, X, Y)}" fill="${fill}" fill-opacity="${op}" stroke="${col}" stroke-width="1.6"/><line x1="${X(p.x)}" y1="${Y(p.y)}" x2="${X(hx)}" y2="${Y(hy)}" stroke="${col}" stroke-width="2" marker-end="url(#arr)"/>`;
}
const defs = `<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#3b4a56"/></marker></defs>`;

/** 训练区平面（某一时刻） */
export function trainingSVG(m, sess, t, { policy = 'proposed', dock = null, title = '', width = null, compact = false } = {}) {
  const view = { x0: 10.6, x1: 18.2, y0: -0.2, y1: 6.2 };
  const S = width ? (width - 80) / (view.x1 - view.x0) : 100;
  const { W, H, X, Y } = frame(view, S, 40, compact ? 30 : 64);
  const pb = m.furniture.parallel_bars, yc = (pb.rails_y[0] + pb.rails_y[1]) / 2;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}'>${defs}<rect width="${W}" height="${H}" fill="#f7f9fa"/>`;
  if (!compact) s += `<text x="40" y="30" font-size="18" font-weight="650" fill="${C.ink}">${title}</text><text x="40" y="50" font-size="12" fill="${C.ink2}">${policy === 'proposed' ? '步态数据为脚本生成的演示数据，只检验测量—计算—交互链条，不推断真实步态与康复效果' : '原状：无步道与反馈，治疗师目测、手记'}</text>`;
  s += `<rect x="${X(10.8)}" y="${Y(6)}" width="${7.2 * S}" height="${6 * S}" fill="#e9f2ea"/>`;
  s += walls(m, X, Y, view);
  s += bars(m, X, Y, S, { mat: policy === 'proposed' });
  // 端部净距
  s += dimH(X, Y, 10.8, pb.x[0], yc + 0.85, `${(pb.x[0] - 10.8).toFixed(2)}`) + dimH(X, Y, pb.x[1], 18.0, yc + 0.85, `${(18 - pb.x[1]).toFixed(2)}`) + dimH(X, Y, pb.x[0], pb.x[1], pb.rails_y[1] + 0.35, `平行杠 ${(pb.x[1] - pb.x[0]).toFixed(2)} m`, '#4f6070');
  // 杠端轮椅
  if (dock) {
    if (dock.found) s += wheelchairShape(dock.goal, X, Y, { col: C.ok, fill: '#d5efe1' }) + `<text x="${X(dock.goal.x) - 4}" y="${Y(dock.goal.y - 0.62)}" text-anchor="middle" font-size="12" fill="${C.ok}" font-weight="650">轮椅可正对杠端停靠</text>`;
    else s += `<g><rect x="${X(10.85)}" y="${Y(yc + 0.36)}" width="${(pb.x[0] - 10.9) * S}" height="${0.72 * S}" fill="none" stroke="${C.bad}" stroke-width="2" stroke-dasharray="5 4"/><text x="${X((10.85 + pb.x[0]) / 2)}" y="${Y(yc - 0.62)}" text-anchor="middle" font-size="12" fill="${C.bad}" font-weight="650">轮椅无法正对杠端停靠</text></g>`;
  }
  if (sess && policy === 'proposed') {
    const f = sess.frames[Math.min(sess.frames.length - 1, Math.max(0, Math.round(t / 0.1)))];
    // 足印与步长
    const done = sess.steps.filter((x) => x.t <= t);
    done.forEach((st, k) => {
      const col = C[st.foot];
      s += `<rect x="${X(st.heelTrue)}" y="${Y(st.y + 0.045)}" width="${0.25 * S}" height="${0.09 * S}" rx="${0.04 * S}" fill="${col}" fill-opacity="${k === done.length - 1 ? 0.95 : 0.55}"/>`;
      const prev = [...sess.steps].slice(0, st.i).reverse().find((q) => q.foot !== st.foot);
      const x0 = prev ? prev.heelMeas : pb.x[0] + 0.35;
      const yy = st.foot === 'L' ? st.y + 0.13 : st.y - 0.13;
      if (!compact || k === done.length - 1) s += `<g stroke="${col}" stroke-width="1"><line x1="${X(x0)}" y1="${Y(yy)}" x2="${X(st.heelMeas)}" y2="${Y(yy)}"/><line x1="${X(st.heelMeas)}" y1="${Y(yy) - 4}" x2="${X(st.heelMeas)}" y2="${Y(yy) + 4}"/></g><text x="${(X(x0) + X(st.heelMeas)) / 2}" y="${Y(yy) + (st.foot === 'L' ? -4 : 12)}" text-anchor="middle" font-size="10.5" fill="${col}">${(st.lenMeas * 100).toFixed(1)}</text>`;
    });
    // 人与治疗师
    const paused = f.state.startsWith('paused');
    s += `<circle cx="${X(f.x)}" cy="${Y(yc)}" r="${0.2 * S}" fill="#2f6fd6" fill-opacity="0.85" stroke="#fff" stroke-width="2"/><text x="${X(f.x)}" y="${Y(yc) + 4}" text-anchor="middle" font-size="11" fill="#fff" font-weight="700">老周</text>`;
    s += `<circle cx="${X(f.x + 0.2)}" cy="${Y(pb.rails_y[0] - 0.45)}" r="${0.18 * S}" fill="${C.carer}" stroke="#fff" stroke-width="2"/><text x="${X(f.x + 0.2)}" y="${Y(pb.rails_y[0] - 0.45) + 4}" text-anchor="middle" font-size="10" fill="#fff" font-weight="700">治疗师</text>`;
    // 扶杠力
    for (const [y, v, nm] of [[pb.rails_y[1], f.loadL, '左'], [pb.rails_y[0], f.loadR, '右']]) {
      const gy = Y(y) + (nm === '左' ? -16 : 10), gx = X(f.x) - 0.6 * S;
      s += `<rect x="${gx}" y="${gy}" width="${0.5 * S}" height="7" fill="#e7e1f6" rx="3"/><rect x="${gx}" y="${gy}" width="${Math.min(1, v / 0.4) * 0.5 * S}" height="7" fill="#7a5cc7" rx="3"/><text x="${gx + 0.55 * S}" y="${gy + 7}" font-size="10.5" fill="#5c45a0">${nm}手扶杠 ${(v * 100).toFixed(0)}%BW</text>`;
    }
    // 暂停开关位置（左杠，人旁）
    s += `<circle cx="${X(f.x + 0.15)}" cy="${Y(pb.rails_y[1])}" r="6" fill="${paused ? '#e09a2b' : '#ffffff'}" stroke="#a46a12" stroke-width="2"/>`;
    // 杠端反馈屏
    s += `<rect x="${X(pb.x[1] + 0.08)}" y="${Y(yc + 0.3)}" width="${0.12 * S}" height="${0.6 * S}" fill="#16222c" rx="2"/>`;
    const sw = 1.9 * S, sh = 1.25 * S, sx = X(18.0) - sw - 6, sy = Y(5.85);
    s += `<line x1="${X(pb.x[1] + 0.14)}" y1="${Y(yc + 0.3)}" x2="${sx + sw / 2}" y2="${sy + sh}" stroke="#16222c" stroke-dasharray="3 3"/>`;
    const last = { L: [...done].reverse().find((q) => q.foot === 'L'), R: [...done].reverse().find((q) => q.foot === 'R') };
    s += `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="6" fill="#16222c"/><text x="${sx + sw / 2}" y="${sy + 16}" text-anchor="middle" font-size="10.5" fill="#cfe0ec">杠端反馈屏</text>`;
    const st2 = { ready: ['准备', '#9fb0bd'], walking: ['记录中', '#4cd08a'], pausedWaitAck: ['已暂停·待确认', '#f0b34a'], paused: ['已暂停', '#f0b34a'], done: ['完成', '#9fd2ff'] }[f.state];
    s += `<text x="${sx + sw / 2}" y="${sy + 36}" text-anchor="middle" font-size="15" fill="${st2[1]}" font-weight="700">${st2[0]}</text>`;
    ['L', 'R'].forEach((k, i) => { const v = last[k]?.lenMeas; const inT = v !== undefined && v >= sess.target.min && v <= sess.target.max; s += `<text x="${sx + 12}" y="${sy + 60 + i * 22}" font-size="13" fill="${k === 'L' ? '#7fb0ff' : '#ffb27a'}">${k === 'L' ? '左步长' : '右步长'} ${v !== undefined ? (v * 100).toFixed(0) + ' cm' : '—'}</text><circle cx="${sx + sw - 16}" cy="${sy + 55 + i * 22}" r="6" fill="${v === undefined ? '#3a4a56' : inT ? '#4cd08a' : '#f0b34a'}"/>`; });
    s += `<text x="${sx + sw / 2}" y="${sy + sh - 8}" text-anchor="middle" font-size="9.5" fill="#8fa3b2">绿=在目标带内（治疗师设定）</text>`;
    if (paused) s += `<rect x="${X(pb.x[0])}" y="${Y(pb.rails_y[0] - 1.25)}" width="${(pb.x[1] - pb.x[0]) * S}" height="30" rx="6" fill="#fff4e0" stroke="#e09a2b"/><text x="${X((pb.x[0] + pb.x[1]) / 2)}" y="${Y(pb.rails_y[0] - 1.25) + 20}" text-anchor="middle" font-size="13" fill="#8a5a10" font-weight="650">${f.state === 'pausedWaitAck' ? '已暂停 · 治疗师手环已提示，等待确认 · 步道继续记录（片段打标）' : '已暂停 · 治疗师已确认在旁 · 再按一次继续'}</text>`;
  }
  if (sess && policy !== 'proposed') {
    const f = sess.frames[Math.min(sess.frames.length - 1, Math.max(0, Math.round(t / 0.1)))];
    s += `<circle cx="${X(f.x)}" cy="${Y(yc)}" r="${0.2 * S}" fill="#2f6fd6" fill-opacity="0.85" stroke="#fff" stroke-width="2"/><text x="${X(f.x)}" y="${Y(yc) + 4}" text-anchor="middle" font-size="11" fill="#fff" font-weight="700">老周</text>`;
    s += `<circle cx="${X(f.x + 0.2)}" cy="${Y(pb.rails_y[0] - 0.45)}" r="${0.18 * S}" fill="${C.carer}" stroke="#fff" stroke-width="2"/><text x="${X(f.x + 0.2)}" y="${Y(pb.rails_y[0] - 0.45) + 4}" text-anchor="middle" font-size="10" fill="#fff" font-weight="700">治疗师</text>`;
    s += `<rect x="${X(13.0)}" y="${Y(1.6)}" width="${2.8 * S}" height="${0.55 * S}" rx="6" fill="#fff" stroke="#c9d3db"/><text x="${X(14.4)}" y="${Y(1.6) + 0.33 * S}" text-anchor="middle" font-size="12.5" fill="#5a6873">无步道数据 · 治疗师目测手记 · 暂停靠口头</text>`;
  }
  if (policy !== 'proposed' && !compact && !sess) s += `<text x="${X(14.4)}" y="${Y(1.2)}" text-anchor="middle" font-size="13" fill="${C.ink2}">原状：治疗师目测步态并手记；暂停靠口头沟通（老周说话费力）</text>`;
  s += `<text x="${X(12.5)}" y="${Y(-0.12)}" text-anchor="middle" font-size="11" fill="${C.ink2}">训练区门</text>`;
  return s + '</svg>';
}

/** 步长柱状图：每步左右步长、目标带（治疗师设定）、暂停位置 */
export function stepChart(sess, t, { width = 760 } = {}) {
  const H = 210, padL = 46, padR = 270, padT = 22, padB = 34, w = width - padL - padR, h = H - padT - padB;
  const steps = sess.steps, n = steps.length, bw = w / Math.max(n, 1);
  const vmax = 0.5, Yv = (v) => padT + h - (v / vmax) * h;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${H}" width="${width}" height="${H}" font-family='${FONT}'><rect width="${width}" height="${H}" fill="#fff"/>`;
  s += `<rect x="${padL}" y="${Yv(sess.target.max)}" width="${w}" height="${Yv(sess.target.min) - Yv(sess.target.max)}" fill="#4cd08a" fill-opacity="0.12"/><text x="${padL + w - 4}" y="${Yv(sess.target.max) - 4}" text-anchor="end" font-size="10.5" fill="#1a8a55">目标带 ${sess.target.min * 100}–${sess.target.max * 100} cm（治疗师设定）</text>`;
  for (const v of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) s += `<line x1="${padL}" x2="${padL + w}" y1="${Yv(v)}" y2="${Yv(v)}" stroke="#eef1f3"/><text x="${padL - 6}" y="${Yv(v) + 4}" text-anchor="end" font-size="10" fill="#7a8791">${(v * 100).toFixed(0)}</text>`;
  s += `<text x="12" y="${padT + h / 2}" font-size="10.5" fill="#5a6873" transform="rotate(-90 12 ${padT + h / 2})" text-anchor="middle">步长 cm</text>`;
  steps.forEach((st, i) => {
    const x = padL + i * bw + bw * 0.18, on = st.t <= t;
    s += `<rect x="${x}" y="${Yv(st.lenMeas)}" width="${bw * 0.64}" height="${Yv(0) - Yv(st.lenMeas)}" fill="${st.foot === 'L' ? C.L : C.R}" fill-opacity="${on ? 0.9 : 0.15}" rx="2"/>`;
    s += `<text x="${x + bw * 0.32}" y="${Yv(0) + 13}" text-anchor="middle" font-size="10" fill="#5a6873">${st.foot === 'L' ? '左' : '右'}${i + 1}</text>`;
  });
  if (sess.pause) {
    const k = sess.steps.findIndex((q) => q.t > sess.pause.tStart);
    const x = padL + k * bw;
    s += `<line x1="${x}" x2="${x}" y1="${padT}" y2="${padT + h}" stroke="#e09a2b" stroke-width="2" stroke-dasharray="4 3"/><text x="${x + 4}" y="${padT + 10}" font-size="10.5" fill="#a46a12">暂停 ${sess.summary.pauseDur} s（不计入步长统计，数据持续记录）</text>`;
  }
  const S = sess.summary, done = t >= sess.tEnd - 1.5;
  const lines = [['步数', `${S.nSteps}（左 ${S.nL} / 右 ${S.nR}）`], ['左步长均值', `${(S.meanL * 100).toFixed(1)} ± ${(S.sdL * 100).toFixed(1)} cm`], ['右步长均值', `${(S.meanR * 100).toFixed(1)} ± ${(S.sdR * 100).toFixed(1)} cm`], ['左右差', `${(S.diffLR * 100).toFixed(1)} cm`], ['对称指数 SI', `${S.SI} %`], ['步频 / 速度', `${S.cadence} 步/min · ${S.speed} m/s`], ['测量误差上限', `${(S.maxAbsErr * 100).toFixed(2)} cm（≈1 格传感间距）`]];
  let ly = padT + 4;
  s += `<text x="${padL + w + 18}" y="${ly}" font-size="12" font-weight="650" fill="#18232c">本次记录 ${done ? '· 待治疗师确认' : '· 进行中'}</text>`; ly += 18;
  for (const [k, v] of lines) { s += `<text x="${padL + w + 18}" y="${ly}" font-size="11" fill="#5a6873">${k}</text><text x="${width - 8}" y="${ly}" text-anchor="end" font-size="11" fill="#18232c">${v}</text>`; ly += 17; }
  s += `<text x="${padL + w + 18}" y="${H - 8}" font-size="10" fill="#a24b25">模拟演示数据 · 不判断康复效果</text>`;
  return s + '</svg>';
}

/** 空间核查图：病房床旁转移 或 训练区杠端停靠 */
export function spaceSVG(m, res, { kind = 'bedside', title = '', subtitle = '', width = null, upto = null, ghost = null } = {}) {
  const view = kind === 'bedside' ? { x0: -0.2, x1: 6.2, y0: -0.3, y1: 6.2 } : { x0: 10.6, x1: 18.2, y0: -0.2, y1: 6.2 };
  const S = width ? (width - 80) / (view.x1 - view.x0) : 95;
  const { W, H, X, Y } = frame(view, S, 40, 64);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}'>${defs}<rect width="${W}" height="${H}" fill="#f7f9fa"/>`;
  if (title || subtitle) s += `<text x="40" y="30" font-size="18" font-weight="650" fill="${C.ink}">${title}</text><text x="40" y="50" font-size="12" fill="${C.ink2}">${subtitle}</text>`;
  if (kind === 'bedside') s += `<rect x="${X(0)}" y="${Y(6)}" width="${6 * S}" height="${6 * S}" fill="#f6f1e8"/>`;
  else s += `<rect x="${X(10.8)}" y="${Y(6)}" width="${7.2 * S}" height="${6 * S}" fill="#e9f2ea"/>`;
  s += walls(m, X, Y, view);
  for (const o of res.obs) if (!['wall', 'walkway'].includes(o.id)) s += `<polygon points="${polyStr(o.poly, X, Y)}" fill="${o.id === 'carerChair' ? '#efe5d6' : o.id === 'post' ? '#fff' : '#fbfcfd'}" stroke="#56677a" stroke-width="1.2"/>`;
  if (kind === 'bars') {
    s += bars(m, X, Y, S, { mat: true });
    const pb = m.furniture.parallel_bars, yc = (pb.rails_y[0] + pb.rails_y[1]) / 2;
    s += dimH(X, Y, 10.8, pb.x[0], yc + 0.9, `${(pb.x[0] - 10.8).toFixed(2)}`) + dimH(X, Y, pb.x[1], 18.0, yc + 0.9, `${(18 - pb.x[1]).toFixed(2)}`);
    if (!res.found) {
      const g = { x: pb.x[0] - 0.85, y: yc, th: 0 };   // 脚踏前缘贴杠端的名义停靠位姿
      s += wheelchairShape(g, X, Y, { col: C.bad, fill: '#f8d7d3', op: 0.7 }) + `<text x="${X(10.9)}" y="${Y(yc - 0.62)}" text-anchor="start" font-size="12" fill="${C.bad}" font-weight="650">名义停靠位姿：后缘距西墙 ${Math.max(0, g.x - 0.35 - 10.8).toFixed(2)} m，且在此转向时脚踏扫过杠端立柱</text>`;
    }
  }
  const path = res.path ? (upto === null ? res.path : res.path.slice(0, Math.max(1, upto + 1))) : null;
  const atEnd = !res.path || upto === null || upto >= res.path.length - 1;
  if (path) {
    path.forEach((p, i) => { if (i % 3 === 0 || i === path.length - 1) s += `<polygon points="${polyStr(wcPoly(p.x, p.y, p.th), X, Y)}" fill="#2f6fd6" fill-opacity="0.04" stroke="#2f6fd6" stroke-opacity="0.35" stroke-width="0.8"/>`; });
    s += `<polyline points="${path.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')}" fill="none" stroke="#2f6fd6" stroke-width="2" stroke-dasharray="5 3"/>`;
    if (!atEnd) s += wheelchairShape(path.at(-1), X, Y, { col: '#1f5fc4', fill: '#d9e6fa' });
  }
  if (res.found && atEnd) s += wheelchairShape(res.goal, X, Y, { col: C.ok, fill: '#d5efe1', L: kind === 'bedside' ? 0.95 : undefined });
  if (ghost && !res.found) {
    // 用"另一布局下可行的终止位姿"作对照：标出与之冲突的家具
    const G = wcPoly(ghost.x, ghost.y, ghost.th, { inflate: 0.05 });
    const hit = res.obs.filter((o) => o.id !== 'wall' && overlap(G, o.poly));
    for (const o of hit) s += `<polygon points="${polyStr(o.poly, X, Y)}" fill="#f8d7d3" stroke="${C.bad}" stroke-width="2.5"/>`;
    const nm = { cabinet1: '1床床头柜', cabinet2: '2床床头柜', bed1: '1床', bed2: '2床', carerChair: '陪护椅' };
    const why = hit.length ? `同一位姿在此布局下与${hit.map((o) => nm[o.id] ?? o.id).join('、')}冲突` : '同一位姿可以放下，但轮椅无法开到';
    s += wheelchairShape(ghost, X, Y, { col: C.bad, fill: '#f8d7d3', op: 0.6 }) + `<text x="${X(ghost.x)}" y="${Y(ghost.y + 0.75)}" text-anchor="middle" font-size="12.5" fill="${C.bad}" font-weight="650">${why}</text>`;
  }
  if (kind === 'bedside') {
    const cz = res.carer;
    s += `<rect x="${X(cz.cx - cz.w / 2)}" y="${Y(cz.cy + cz.d / 2)}" width="${cz.w * S}" height="${cz.d * S}" fill="${C.carer}" fill-opacity="0.18" stroke="${C.carer}" stroke-dasharray="5 3"/><text x="${X(cz.cx)}" y="${Y(cz.cy) + 4}" text-anchor="middle" font-size="11" fill="${C.carer}" font-weight="650">陪护</text>`;
    s += `<circle cx="${X(res.seat.x)}" cy="${Y(res.seat.y)}" r="7" fill="#2f6fd6" stroke="#fff" stroke-width="2"/><text x="${X(res.seat.x) - 10}" y="${Y(res.seat.y) + 4}" text-anchor="end" font-size="11" fill="#2f6fd6" font-weight="650">老周坐位</text>`;
    const b1 = m.furniture.bed1, b2 = m.furniture.bed2;
    s += dimH(X, Y, b1.x1, b2.x0, 3.35, `床间距 ${(b2.x0 - b1.x1).toFixed(2)}`);
  }
  s += `<text x="${W - 40}" y="${H - 12}" text-anchor="end" font-size="11" fill="${C.ink2}">${res.found ? `可达：搜索 ${res.expanded} 个位姿，路径 ${res.path.length} 步` : `不可达：${res.reason}`} · 动作 = 前进/后退 0.10 m + 绕后轮轴转向 7.5° · 足迹外扩 0.05 m</text>`;
  return s + '</svg>';
}
