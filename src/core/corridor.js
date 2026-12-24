// 早 8 点场景：轮椅组合单元（老周+陪护）、护士、送药机器人在 2.4 m 走廊中的二维运动与协同。
// 模型性质：确定性运动学情景仿真（几何足迹 + 规则），不是行人动力学模型；速度、安全距离均为可调假设。
import { A, ZONES, obstacles } from './model.js';
import { arc, makePath, obb, circlePoly, overlap, polyDist, inBox } from './geom.js';

export const DT = 0.1;

// ---------- 路径 ----------
export function paths(m, dest) {
  const wc = makePath([[4.3, 1.6], [4.3, -0.6], ...arc(5.3, -0.6, 1.0, 180, 270, 10).slice(1), [11.5, -1.6],
    ...arc(11.5, -0.6, 1.0, 270, 360, 10).slice(1), [12.5, 1.6]]);
  const nurse = makePath([[8.22, 1.21], [9.75, 1.0], [9.75, -0.5], [4.65, -0.5], [4.65, 1.5], [4.65, 3.25]]);
  const dock = m.devices.find((d) => d.id === 'dock');
  // 机器人路径统一从电梯厅口 ROBOT_ENTRY 起算；情景只规定 t=0 时机器人所在位置 x0（改造前后相同）
  const robot = dest === 'ward'
    ? makePath([[ROBOT_ENTRY, -0.7], [4.3, -0.7]])                                   // 原状：开到病房门口等待交药
    : makePath([[ROBOT_ENTRY, -0.7], [(dock.x0 + dock.x1) / 2, -0.7], [(dock.x0 + dock.x1) / 2, (dock.y0 + dock.y1) / 2]]);  // 直行入门，不斜插
  return { wc, nurse, robot, robotS0: (x0) => ROBOT_ENTRY - x0 };
}
export const ROBOT_ENTRY = 18.6;

// ---------- 情景定义 ----------
// 第四轮修正：改造前后使用同一初始位置 x0（第三轮情景 A 曾分别取 9.5 / 11.0，口径不一致）
export const CASES = {
  A: { x0: 11.5, label: '机器人在护士站门东侧（题干：出门即与机器人相遇）' },
  B: { x0: 13.0, label: '机器人在训练区门前' },
  C: { x0: 18.0, label: '机器人刚出电梯厅' },
};
// 护士站门洞 + 机器人入站车道：机器人进站期间护士在此范围外稍候（门内指示灯提示）
const GATE = { x0: 9.15, x1: 10.85, y0: -0.65, y1: 2.5 };

function agentFootprint(ag, pose, inflate = 0) {
  if (ag.kind === 'nurse') return circlePoly(pose.x, pose.y, 0.25 + inflate, 12);
  return obb(pose.x, pose.y, ag.L + 2 * inflate, ag.W + 2 * inflate, pose.h);
}

function robotField(ag, pose) {
  // 运动中：前向 robotFront、侧向 robotSide 的安全区（矩形，向前偏置）
  const f = A('robotFront'), s = A('robotSide');
  const L = ag.L + f, W = ag.W + 2 * s;
  const cx = pose.x + Math.cos(pose.h) * f / 2, cy = pose.y + Math.sin(pose.h) * f / 2;
  return obb(cx, cy, L, W, pose.h);
}

function poseAt(ag, s, off) {
  const p = ag.path.at(s);
  return { x: p.x - Math.sin(p.h) * off, y: p.y + Math.cos(p.h) * off, h: p.h };
}

/**
 * policy: 'none' 原状（无建筑事件、机器人只靠自身避障）| 'proposed' 本方案（转运/呼叫事件 + 区段占用规则 + 护士站内停靠）
 * dest:   'ward' 机器人到病房门口交药 | 'dock' 到护士站内停靠位 D1
 */
export function runMorning(m, { policy = 'proposed', dest = 'dock', caseId = 'C', tCall = 3, T = 90, x0 = null } = {}) {
  const P = paths(m, dest);
  const robotX0 = x0 ?? CASES[caseId].x0;
  const walls = obstacles(m, { furniture: true }).filter((o) => o.id === 'wall' || o.id === 'nurse_workbench' || o.id === 'nurse_storage');
  const agents = [
    { id: 'wc', kind: 'wc', name: '轮椅+陪护', L: A('wcUnitL'), W: 0.70, path: P.wc, s: 0, off: 0, t0: 0, human: true },
    { id: 'nurse', kind: 'nurse', name: '护士', path: P.nurse, s: 0, off: 0, t0: tCall + 2, human: true },
    { id: 'robot', kind: 'robot', name: '送药机器人', L: 0.8, W: 0.6, path: P.robot, s: P.robotS0(robotX0), off: 0, t0: 0, human: false },
  ];
  for (const a of agents) Object.assign(a, { wait: 0, waitTotal: 0, gateWait: 0, reverseDist: 0, done: false, arrive: null, blockedBy: null, moving: false, reversing: false });
  const speedOf = (a) => a.kind === 'nurse' ? A('v_nurse') : a.kind === 'robot' ? A('v_robot')
    : (a.s < 2.2 + 1.6 || (a.s > a.path.length - 3.2) ? A('v_wc_turn') : A('v_wc'));

  const events = [], frames = [];
  const minD = { 'wc-robot': Infinity, 'nurse-robot': Infinity, 'wc-nurse': Infinity, 'robotMoving-human': Infinity };
  let wcWallMin = Infinity, zoneViolations = 0, deadlock = null;
  const log = (t, who, msg) => events.push({ t: +t.toFixed(1), who, msg });
  if (policy === 'proposed') {
    log(-3, '陪护', '按门内面板"出发训练" → 发布"转运中"事件（C）');
  }
  log(tCall, '2床', '按铃 → 护士站高优先级（声音+门灯+手环）');

  // 门前区段的时间窗预约（仅 proposed）：人员事件发布后，按其剩余路径与名义速度预约
  // 每个门前区段的 [进入-裕量, 离开+裕量]；机器人只在自身通过时间窗与所有人员时间窗都不重叠时才进入，
  // 否则停在任何门前区段之外（合法让行位置）等待。门前区段内禁止机器人停留等候。
  const MARGIN = 2.0;
  // 预约对象：三个门前区段 + 护士站门洞（门洞只有护士与进站机器人经过，用于"护士出、机器人进"的错车）
  const DOORS = Object.entries(ZONES).filter(([k]) => k.endsWith('Door') || k === 'nurseThroat');
  const grow = (Z, r) => ({ x0: Z.x0 - r, x1: Z.x1 + r, y0: Z.y0 - r, y1: Z.y1 + r });
  const pad = (a, k) => a.kind === 'wc' ? A('wcUnitL') / 2 : a.kind === 'robot' ? (k === 'nurseThroat' ? 0.4 : 0.4 + A('robotFront')) : 0.3;
  function sRange(a, Z, k) {
    const G = grow(Z, pad(a, k));
    let sin = null, sout = null;
    for (let s = 0; s <= a.path.length + 1e-9; s += 0.1) {
      const p = a.path.at(s);
      if (inBox(p.x, p.y, G)) { sin ??= s; sout = s; }
    }
    return sin === null ? null : [sin, sout];
  }
  for (const a of agents) a.zr = Object.fromEntries(DOORS.map(([k, Z]) => [k, sRange(a, Z, k)]));
  const zonesAt = (a, s) => DOORS.filter(([k]) => a.zr[k] && s >= a.zr[k][0] && s <= a.zr[k][1]).map(([k]) => k);
  function windows(a, t) {
    const v = speedOf(a), delay = Math.max(0, a.t0 - t), out = {};
    for (const [k] of DOORS) {
      const r = a.zr[k];
      if (!r || r[1] < a.s) continue;
      out[k] = [t + delay + Math.max(0, r[0] - a.s) / v, t + delay + (r[1] - a.s) / v];
    }
    return out;
  }
  function claims(t) {
    if (policy !== 'proposed') return [];
    const out = [];
    for (const a of agents) {
      if (!a.human || a.done) continue;
      if (!(a.id === 'wc' ? t >= -3 : t >= tCall)) continue;    // 事件发布后即生效（早于身体移动）
      for (const [k, w] of Object.entries(windows(a, t))) out.push({ zid: k, by: a.id, w: [w[0] - MARGIN, w[1] + MARGIN] });
    }
    return out;
  }
  const robotAg = agents[2];
  const sCommit = robotAg.zr.nurseDoor ? robotAg.zr.nurseDoor[0] : Infinity;
  // "已承诺进站"：机器人已进入护士站门前区段并驶向 D1。此后护士由门灯引导在站内稍候（有界等待），
  // 机器人不因护士预约而停在门口；但仍须为轮椅转运让行（必要时倒车退出）。
  const committed = () => policy === 'proposed' && dest === 'dock' && !robotAg.done && robotAg.s >= sCommit;
  function robotConflict(rb, t, cl) {
    const mine = windows(rb, t);
    for (const c of cl) {
      if (c.by === 'nurse' && committed()) continue;
      const w = mine[c.zid];
      if (w && w[0] < c.w[1] && c.w[0] < w[1]) return c;
    }
    return null;
  }

  for (let i = 0; i * DT <= T; i++) {
    const t = i * DT;
    const cl = claims(t);
    for (const a of agents) {
      if (a.done || t < a.t0) { a.moving = false; continue; }
      const v = speedOf(a);
      const tryPose = (s, off) => {
        const pose = poseAt(a, s, off);
        const body = agentFootprint(a, pose);
        // 墙体与固定家具
        if (walls.some((o) => overlap(body, o.poly))) return { ok: false, why: '墙/家具' };
        for (const b of agents) {
          if (b === a || t < b.t0 || b.done && b.kind !== 'robot') continue;
          const bp = poseAt(b, b.s, b.off);
          const bBody = agentFootprint(b, bp);
          if (a.kind === 'robot') {
            if (overlap(robotField(a, pose), bBody)) return { ok: false, why: b.name };
          } else {
            const gap = A('humanGap');
            if (overlap(agentFootprint(a, pose, gap / 2), agentFootprint(b, bp, gap / 2))) return { ok: false, why: b.name };
          }
        }
        if (a.kind === 'nurse' && committed()) {
          const cur = poseAt(a, a.s, a.off);
          if (inBox(pose.x, pose.y, GATE) && !inBox(cur.x, cur.y, GATE)) return { ok: false, gate: true, why: '门灯提示"机器人进站中"，站内稍候' };
        }
        if (a.kind === 'robot' && policy === 'proposed') {
          // 让行规则：剩余路径上任一门前区段与人员预约冲突时，不得"进入新的"门前区段；
          // 已在区段内则继续驶离（区段内禁止停留），避免停在门口。
          const c = robotConflict(a, t, cl);
          const now = zonesAt(a, a.s), nxt = zonesAt(a, s);
          if (c && nxt.some((k) => !now.includes(k))) {
            return { ok: false, hold: true, why: `让行：${ZONES[c.zid].name}预约给${c.by === 'wc' ? '转运' : '护士'}（${Math.max(0, c.w[0]).toFixed(0)}–${c.w[1].toFixed(0)} s）` };
          }
        }
        return { ok: true, pose };
      };
      // 倒车一旦开始即保持（锁存），直到完全退出所有门前区段，避免"进—退"来回抖动
      let r = a.reversing && zonesAt(a, a.s).length ? { ok: false, hold: true, why: '倒车让行' } : tryPose(a.s + v * DT, a.off);
      // 侧向让步：人员受阻 1.5 s 后尝试侧移；原状机器人受阻 4 s 后尝试绕行
      const sideAfter = a.human ? 1.5 : policy === 'none' ? 4 : Infinity;
      if (!r.ok && a.wait >= sideAfter) {
        for (const d of [0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
          const rr = tryPose(a.s + v * DT, a.off + d * DT * 3);
          if (rr.ok) { r = rr; a.off += d * DT * 3; break; }
        }
      }
      // 倒车退出：本方案中，机器人若停在门前区段内（区段内禁止停留）且该区段已被人员预约，
      // 则沿原路倒车至区段之外的合法等待位（只在走廊内，y < 0）。
      if (!r.ok && a.kind === 'robot' && policy === 'proposed' && (a.wait >= 0.5 || a.reversing)) {
        const here = poseAt(a, a.s, a.off);
        const inZone = zonesAt(a, a.s);
        const claimed = a.reversing || cl.some((c) => inZone.includes(c.zid) && c.w[0] < t + 15);
        if (here.y < 0 && inZone.length && claimed) {
          const sb = a.s - 0.6 * v * DT, back = poseAt(a, sb, a.off);
          const bodyB = agentFootprint(a, back);
          const rear = robotField(a, { ...back, h: back.h + Math.PI });
          const clear = !walls.some((o) => overlap(bodyB, o.poly)) && agents.every((b) => b === a || t < b.t0 || b.done || !overlap(rear, agentFootprint(b, poseAt(b, b.s, b.off))));
          if (clear) {
            if (!a.reversing) log(t, a.name, `倒车退出${inZone.map((k) => ZONES[k].name).join('、')}，到区段外等候`);
            a.s = sb; a.reversing = true; a.reverseDist += 0.6 * v * DT; a.moving = true; a.wait += DT; a.waitTotal += DT;
            a.holdTotal = (a.holdTotal ?? 0) + DT; a.blockWait = 0; a.hold = true; a.blockedBy = '倒车让行';
            continue;
          }
        }
      }
      if (a.reversing && !zonesAt(a, a.s).length) { a.reversing = false; log(t, a.name, '已退至门前区段外的合法等待位'); }
      if (r.ok) {
        a.reversing = false;
        // 偏移回正
        if (a.off !== 0) { const back = a.off - Math.sign(a.off) * Math.min(Math.abs(a.off), 0.3 * DT); if (tryPose(a.s + v * DT, back).ok) a.off = back; }
        a.s += v * DT; a.moving = true;
        if (a.wait > 0.5) log(t, a.name, `恢复通行（累计等待 ${a.wait.toFixed(1)} s）`);
        a.wait = 0; a.blockedBy = null; a.hold = false; a.blockWait = 0;
        if (a.s >= a.path.length) { a.s = a.path.length; a.done = true; a.arrive = +t.toFixed(1); log(t, a.name, '到达目的地'); }
      } else {
        if (a.wait === 0 || a.blockedBy !== r.why) log(t, a.name, `${r.hold ? '' : '停止等待：'}${r.why}`);
        a.wait += DT; a.waitTotal += DT; a.moving = false; a.blockedBy = r.why; a.hold = !!r.hold;
        if (r.gate) { a.gateWait += DT; a.blockWait = 0; a.hold = true; }
        if (r.hold) { a.holdTotal = (a.holdTotal ?? 0) + DT; a.blockWait = 0; } else if (!r.gate) a.blockWait = (a.blockWait ?? 0) + DT;
      }
    }
    // 统计
    const poses = Object.fromEntries(agents.map((a) => [a.id, { a, p: poseAt(a, a.s, a.off) }]));
    const body = (id) => agentFootprint(poses[id].a, poses[id].p);
    const act = (id) => t >= poses[id].a.t0;
    if (act('robot') && act('wc')) minD['wc-robot'] = Math.min(minD['wc-robot'], polyDist(body('wc'), body('robot')));
    if (act('robot') && act('nurse')) minD['nurse-robot'] = Math.min(minD['nurse-robot'], polyDist(body('nurse'), body('robot')));
    if (act('wc') && act('nurse')) minD['wc-nurse'] = Math.min(minD['wc-nurse'], polyDist(body('wc'), body('nurse')));
    if (poses.robot.a.moving) for (const id of ['wc', 'nurse']) if (act(id) && !poses[id].a.done) minD['robotMoving-human'] = Math.min(minD['robotMoving-human'], polyDist(body(id), body('robot')));
    const wb = body('wc');
    for (const o of walls) wcWallMin = Math.min(wcWallMin, polyDist(wb, o.poly));
    // 门前区共占：机器人与人员同时位于同一门前区段（两种方案统一口径）
    for (const [, Z] of DOORS) {
      const zp = [[Z.x0, Z.y0], [Z.x1, Z.y0], [Z.x1, Z.y1], [Z.x0, Z.y1]];
      if (!overlap(body('robot'), zp)) continue;
      if (['wc', 'nurse'].some((id) => act(id) && !poses[id].a.done && overlap(body(id), zp))) { zoneViolations++; break; }
    }
    const stuck = agents.filter((a) => !a.done && (a.blockWait ?? 0) > 10);
    if (stuck.length && !deadlock) { deadlock = { t: +t.toFixed(1), who: stuck.map((a) => a.name) }; log(t, '系统', `僵持：${deadlock.who.join('、')} 等待超过 10 s，需要人工介入`); }
    if (i % 2 === 0) frames.push({ t: +t.toFixed(1), agents: agents.map((a) => ({ id: a.id, ...poseAt(a, a.s, a.off), moving: a.moving, wait: +a.wait.toFixed(1), active: t >= a.t0, done: a.done, reversing: a.reversing, gate: a.blockedBy && a.blockedBy.startsWith('门灯') })), committed: committed(), claims: cl.map((c) => ({ zid: c.zid, by: c.by, w: c.w })) });
    if (agents.every((a) => a.done) && t > 5) break;
  }
  const res = Object.fromEntries(agents.map((a) => [a.id, { arrive: a.arrive, waitTotal: +a.waitTotal.toFixed(1), gateWait: +a.gateWait.toFixed(1), holdTotal: +(a.holdTotal ?? 0).toFixed(1), reverseDist: +a.reverseDist.toFixed(2), done: a.done }]));
  return {
    policy, dest, caseId, tCall, x0: robotX0, frames, events, nursePathLen: P.nurse.length,
    metrics: {
      minDist: Object.fromEntries(Object.entries(minD).map(([k, v]) => [k, +v.toFixed(2)])),
      wcWallClearanceMin: +wcWallMin.toFixed(2), zoneViolations, deadlock, agents: res,
    },
  };
}

/**
 * 护理任务闭环（事件层）：送药提醒、签收、药房回执。与空间仿真共享时间轴。
 * 第四轮修正：签收必须满足前置条件，并由护士人工确认；任何前置条件不满足时不生成签收事件。
 *   前置条件 ① 机器人已到达交接位（本方案 D1 / 原状病房门口）
 *            ② 护士已到达 2 床并完成处置（careDuration）
 *            ③ 护士已走到机器人旁（步行时间按路径长度 / 护士速度估算）
 *   人工确认 ④ 刷工牌开锁 + 逐件扫码（confirmed=true 时才生成；交互界面中由使用者点击完成）
 */
export function handoverTimeline(run, { careDuration = 90, confirmed = true, confirmDuration = 15, confirmAt = null, horizon = null } = {}) {
  const r = run.metrics.agents.robot, n = run.metrics.agents.nurse;
  const H = horizon ?? Infinity;
  const ev = [], pre = [];
  const robotAt = r.done ? r.arrive : null;
  const nurseAtBed = n.done ? n.arrive : null;
  pre.push({ key: 'robot', ok: robotAt !== null, text: robotAt !== null ? `机器人已到达${run.dest === 'ward' ? '病房门口' : 'D1'}（t=${robotAt} s）` : '机器人未到达交接位' });
  pre.push({ key: 'nurseCare', ok: nurseAtBed !== null, text: nurseAtBed !== null ? `护士 t=${nurseAtBed} s 到达 2 床，处置 ${careDuration} s` : '护士未能到达 2 床（受阻）' });
  const nurseFree = nurseAtBed !== null ? +(nurseAtBed + careDuration).toFixed(1) : null;
  // 护士从 2 床走到交接位：本方案 D1 约为来时路径长度；原状病房门口约 3 m
  const walk = run.dest === 'ward' ? 3.0 / A('v_nurse') : (run.nursePathLen ?? 12) / A('v_nurse');
  const nurseAtRobot = nurseFree !== null && robotAt !== null ? +(Math.max(nurseFree + walk, robotAt)).toFixed(1) : null;
  pre.push({ key: 'nurseAtRobot', ok: nurseAtRobot !== null, text: nurseAtRobot !== null ? `护士 t≈${nurseAtRobot} s 到达机器人旁` : '护士尚未到达机器人旁' });
  const allPre = pre.every((p) => p.ok);
  pre.push({ key: 'confirm', ok: allPre && confirmed, manual: true, text: allPre ? (confirmed ? '护士刷工牌 + 逐件扫码（人工确认 C）' : '等待护士刷工牌确认') : '前置条件未满足，签收按钮不可用' });

  if (run.policy === 'none') {
    if (robotAt !== null) ev.push({ t: robotAt, who: '机器人', msg: '到达病房门口，蜂鸣提示"请取药"（与呼叫同时出现在护士站，无分级）', level: 'mixed' });
    if (nurseAtBed === null) ev.push({ t: null, who: '护士', msg: '被堵在门外，未能到达 2 床；呼叫与送药都处于未处理状态', level: 'gap' });
    if (nurseFree !== null) ev.push({ t: nurseFree, who: '护士', msg: '处理完 2 床后才注意到机器人；药房此前只知道"已送达"', level: 'gap' });
    if (allPre && confirmed) ev.push({ t: +(nurseAtRobot + confirmDuration).toFixed(1), who: '护士', msg: '在门口取药（原状无身份认证，记录缺失）', level: 'gap' });
  } else {
    if (robotAt !== null) {
      ev.push({ t: robotAt, who: '机器人', msg: (run.dest === 'ward' ? '停在病房门口' : '停入护士站内 D1') + '，状态“到达待签收”（信息级）', level: 'info' });
      if (robotAt >= run.tCall && (nurseFree === null || robotAt < nurseFree)) ev.push({ t: robotAt, who: '系统', msg: '呼叫处理中，送药提醒延后推送', level: 'info' });
    } else ev.push({ t: null, who: '系统', msg: '机器人未到达交接位，药房看板显示"配送中"，不允许签收', level: 'gap' });
    if (nurseAtBed === null) ev.push({ t: null, who: '系统', msg: '护士未到达 2 床：呼叫保持高优先级，送药提醒挂起', level: 'gap' });
    if (nurseFree !== null) ev.push({ t: nurseFree, who: '护士', msg: '完成 2 床处置并复位', level: 'info' });
    if (robotAt !== null && (robotAt < run.tCall || nurseFree !== null)) {
      const notifyAt = robotAt < run.tCall ? robotAt : Math.max(robotAt, nurseFree);
      ev.push({ t: notifyAt, who: '系统', msg: '推送药品待签收提醒', level: 'info' });
    }
    if (allPre && confirmed) {
      const tc = +(confirmAt !== null ? Math.max(nurseAtRobot, confirmAt) : nurseAtRobot + confirmDuration).toFixed(1);
      ev.push({ t: tc, who: '护士', msg: '刷工牌 → 药柜开锁 → 逐件扫码（人工确认 C）', level: 'C' });
      ev.push({ t: +(tc + 5).toFixed(1), who: '药房', msg: '收到签收事件：订单、条码、数量、签收人、时间、地点（签收 ≠ 给药）', level: 'C' });
    } else if (allPre) ev.push({ t: nurseAtRobot, who: '系统', msg: '签收前置条件已满足，等待护士人工确认', level: 'info' });
  }
  const signed = ev.find((e) => e.level === 'C' && e.who === '护士') ?? (run.policy === 'none' && allPre && confirmed ? ev.at(-1) : null);
  const readyAt = [robotAt, nurseFree, nurseAtRobot, signed?.t ?? null];
  const status = pre.map((p, i) => ({ ...p, ok: p.ok && readyAt[i] !== null && readyAt[i] <= H }));
  return {
    events: ev.filter((e) => e.t === null || e.t <= H).sort((a, b) => (a.t ?? Infinity) - (b.t ?? Infinity)),
    pre: status, signed: signed && signed.t <= H ? signed.t : null, nurseAtRobot, nurseFree,
  };
}

export const MORNING_X0S = Object.freeze([9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17, 18]);
export const MORNING_TCALLS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 8, 10, 15]);

/**
 * 参数敏感性：机器人 t=0 初始位置 x0 × 2床呼叫时刻 tCall，改造前后使用完全相同的初始条件。
 * 每个工况输出：是否僵持、人员受阻（不含门灯引导的有界稍候）、门灯稍候、机器人行驶中与人员最近距离。
 */
export function sweepMorning(mBase, mProp, { x0s = MORNING_X0S, tCalls = MORNING_TCALLS } = {}) {
  const rows = [];
  for (const x0 of x0s) for (const tCall of tCalls) {
    for (const [policy, dest, m] of [['none', 'ward', mBase], ['proposed', 'dock', mProp]]) {
      const r = runMorning(m, { policy, dest, x0, tCall });
      const a = r.metrics.agents;
      const blocked = +((a.wc.waitTotal) + (a.nurse.waitTotal - a.nurse.gateWait)).toFixed(1);
      rows.push({ x0, tCall, policy, deadlock: !!r.metrics.deadlock, blocked, gate: a.nurse.gateWait, robotHold: a.robot.holdTotal,
        reverse: a.robot.reverseDist, minMoving: r.metrics.minDist['robotMoving-human'], minWcRobot: r.metrics.minDist['wc-robot'], robotArrive: a.robot.arrive });
    }
  }
  return rows;
}

export function summarizeMorning(rows) {
  const S = (pol) => {
    const R = rows.filter((r) => r.policy === pol);
    return { n: R.length, deadlock: R.filter((r) => r.deadlock).length, blocked: R.filter((r) => r.blocked > 0.5).length, maxBlocked: Math.max(...R.map((r) => r.blocked)),
      gateAny: R.filter((r) => r.gate > 0).length, maxGate: Math.max(...R.map((r) => r.gate)), minMoving: Math.min(...R.map((r) => r.minMoving)), minWcRobot: Math.min(...R.map((r) => r.minWcRobot)),
      holdAny: R.filter((r) => r.robotHold > 0).length, maxHold: Math.max(...R.map((r) => r.robotHold)), reverseAny: R.filter((r) => r.reverse > 0).length, maxReverse: Math.max(...R.map((r) => r.reverse)), noArrive: R.filter((r) => r.robotArrive === null).length };
  };
  return { none: S('none'), proposed: S('proposed') };
}
