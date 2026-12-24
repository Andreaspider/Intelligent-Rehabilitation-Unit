// 康复训练区（第四轮新增）：平行杠内压力步道 → 足印与步长计算 → 双手扶杠时的暂停 → 治疗师确认 → 训练记录与反馈。
// 重要：步态数据全部为脚本生成的演示数据，只用于检验"测量—计算—交互"链条；
//       不推断老周的真实步态，也不能据此评价康复效果。目标值由治疗师设定，系统不自动设定。

/** 演示参数（全部为假设，可调） */
export const GAIT_DEMO = {
  stepR: 0.30, stepL: 0.38, sd: 0.02,       // 右/左步长均值与波动（m）——演示值，非推断
  width: 0.18, stepTime: 0.95,              // 步宽（m）、单步时间（s）
  footL: 0.25, footW: 0.09,                 // 足印尺寸（m）
  sensor: 0.0127,                           // 压力步道传感单元间距（m）——常见商用步道量级，作为假设
  startGap: 0.35, endGap: 0.40,             // 起步/止步处距杠端的距离（m）
  loadL: 0.18, loadR: 0.08,                 // 左/右扶杠竖向力占体重比例（演示值）
};

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/**
 * 生成一次单程训练（自西向东），含一次暂停。
 * pauseAfter：第几步之后按下左手暂停开关；ackDelay：治疗师确认延迟；pauseLen：暂停总时长（患者再次按键恢复）
 * requireAck：恢复前是否必须有治疗师确认（本方案 = true）
 */
export function trainingSession(m, { pauseAfter = 5, ackDelay = 3, pauseLen = 9, requireAck = true, seed = 11, target = { min: 0.30, max: 0.40 } } = {}) {
  const G = GAIT_DEMO, pb = m.furniture.parallel_bars, yc = (pb.rails_y[0] + pb.rails_y[1]) / 2;
  const R = rng(seed), nz = () => (R() * 2 - 1) * G.sd;
  const yOf = (foot) => yc + (foot === 'L' ? G.width / 2 : -G.width / 2);
  const xEnd = pb.x[1] - G.endGap - G.footL;
  // 起始：双足并立于起步线
  const steps = [];
  let heel = { L: pb.x[0] + G.startGap, R: pb.x[0] + G.startGap }, foot = 'R', t = 2.0, i = 0;
  const events = [{ t: 0, who: '治疗师', msg: '在杠端屏选择"开始训练"，设定步长目标带（治疗师设定）', level: 'C' }, { t: 1.0, who: '系统', msg: '步道开始连续记录（100 Hz，演示中以 10 Hz 回放）', level: 'info' }];
  let pause = null;
  while (true) {
    const other = foot === 'L' ? 'R' : 'L';
    const len = (foot === 'L' ? G.stepL : G.stepR) + nz();
    const nx = heel[other] + len;
    if (nx > xEnd) break;
    steps.push({ i: i++, foot, t, heelTrue: +nx.toFixed(4), lenTrue: +(nx - heel[other]).toFixed(4), y: yOf(foot) });
    heel[foot] = nx; foot = other; t += G.stepTime;
    if (i === pauseAfter && !pause) {
      const tp = t - G.stepTime / 2;
      const tAck = tp + ackDelay, tPress2 = tp + pauseLen;
      const tResume = requireAck ? Math.max(tPress2, tAck) : tPress2;
      pause = { tStart: +tp.toFixed(2), tAck: +tAck.toFixed(2), tPress2: +tPress2.toFixed(2), tResume: +tResume.toFixed(2), by: '左手握持位暂停开关', ackBy: '治疗师手环' };
      events.push({ t: pause.tStart, who: '老周', msg: '双手扶杠，左手拇指按下握持位暂停开关 → 屏幕显示"已暂停"（步道继续记录，片段打标）', level: 'M' });
      events.push({ t: pause.tStart, who: '系统', msg: '治疗师手环振动："1号步道暂停"', level: 'info' });
      events.push({ t: pause.tAck, who: '治疗师', msg: '手环确认"我在旁边"（C）', level: 'C' });
      events.push({ t: pause.tPress2, who: '老周', msg: '再次按键请求继续', level: 'M' });
      events.push({ t: pause.tResume, who: '系统', msg: requireAck ? '治疗师已确认 → 恢复计步' : '恢复计步（无确认）', level: 'info' });
      t = tResume + 0.3;
    }
  }
  const tEnd = t + 1.5;
  events.push({ t: +(t).toFixed(2), who: '老周', msg: '到达杠端，止步', level: 'M' });
  events.push({ t: +(tEnd).toFixed(2), who: '治疗师', msg: '查看本次记录并确认保存（C）；系统不给出康复效果判断', level: 'C' });

  // ---- 测量模型：足印 → 后跟位置（量化 + 半格随机误差）→ 步长 ----
  const q = (x) => Math.round(x / G.sensor) * G.sensor + (R() - 0.5) * G.sensor;
  let prev = { L: q(pb.x[0] + G.startGap), R: q(pb.x[0] + G.startGap) };
  for (const s of steps) {
    s.heelMeas = +q(s.heelTrue).toFixed(4);
    const other = s.foot === 'L' ? 'R' : 'L';
    s.lenMeas = +(s.heelMeas - prev[other]).toFixed(4);
    s.err = +(s.lenMeas - s.lenTrue).toFixed(4);
    prev[s.foot] = s.heelMeas;
    s.inTarget = s.lenMeas >= target.min && s.lenMeas <= target.max;
  }
  const summary = gaitSummary(steps, pause, tEnd);

  // ---- 回放帧（10 Hz）：人体位置、足印、状态、扶杠力 ----
  const frames = [];
  for (let k = 0; k * 0.1 <= tEnd + 0.01; k++) {
    const tt = +(k * 0.1).toFixed(1);
    const done = steps.filter((s) => s.t <= tt);
    const lastL = [...done].reverse().find((s) => s.foot === 'L'), lastR = [...done].reverse().find((s) => s.foot === 'R');
    const xL = lastL ? lastL.heelTrue : pb.x[0] + G.startGap, xR = lastR ? lastR.heelTrue : pb.x[0] + G.startGap;
    const paused = pause && tt >= pause.tStart && tt < pause.tResume;
    const state = tt < 2 ? 'ready' : paused ? (tt < pause.tAck ? 'pausedWaitAck' : 'paused') : tt >= t ? 'done' : 'walking';
    const sway = Math.sin(tt * 2.2) * 0.02;
    frames.push({
      t: tt, state, x: (Math.max(xL, xR) + Math.min(xL, xR)) / 2 + G.footL / 2, y: yc,
      prints: done.map((s) => ({ foot: s.foot, x: s.heelTrue, y: s.y, inPause: false })),
      loadL: +(G.loadL + (paused ? 0.07 : 0) + sway).toFixed(3), loadR: +(G.loadR + (paused ? 0.03 : 0) - sway / 2).toFixed(3),
      lastStep: done.at(-1) ?? null, recording: tt >= 1.0,
    });
  }
  return { steps, pause, events: events.sort((a, b) => a.t - b.t), summary, frames, tEnd: +tEnd.toFixed(1), target, demo: true, layoutBars: { x: pb.x, length: +(pb.x[1] - pb.x[0]).toFixed(2) } };
}

export function gaitSummary(steps, pause, tEnd) {
  const side = (f) => steps.filter((s) => s.foot === f).map((s) => s.lenMeas);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  const L = side('L'), Rr = side('R');
  const mL = mean(L), mR = mean(Rr);
  const comparable = L.length > 0 && Rr.length > 0 && mL + mR > 0;
  const pauseDur = pause ? pause.tResume - pause.tStart : 0;
  const walkTime = (steps.at(-1)?.t ?? 0) - (steps[0]?.t ?? 0) - pauseDur;
  const dist = steps.length ? steps.at(-1).heelMeas - (steps[0].heelMeas - steps[0].lenMeas) : 0;
  return {
    nSteps: steps.length, nL: L.length, nR: Rr.length,
    meanL: L.length ? +mL.toFixed(3) : null, meanR: Rr.length ? +mR.toFixed(3) : null, sdL: L.length > 1 ? +sd(L).toFixed(3) : null, sdR: Rr.length > 1 ? +sd(Rr).toFixed(3) : null,
    diffLR: comparable ? +(mL - mR).toFixed(3) : null,
    SI: comparable ? +((Math.abs(mL - mR) / ((mL + mR) / 2)) * 100).toFixed(1) : null,          // 对称指数 %
    cadence: walkTime > 0 ? +(((steps.length - 1) / walkTime) * 60).toFixed(1) : null,
    speed: walkTime > 0 ? +(dist / walkTime).toFixed(2) : null,
    maxAbsErr: steps.length ? +Math.max(...steps.map((s) => Math.abs(s.err))).toFixed(4) : null,
    pauseDur: +pauseDur.toFixed(1), tEnd,
  };
}

/** 训练记录（与治疗师确认后的存档结构一致） */
export function trainingRecord(sess, { confirmed = true } = {}) {
  return {
    type: 'parallel_bar_session', dataNature: '模拟演示数据（非患者实测，不用于康复效果判断）',
    bars: sess.layoutBars, target: sess.target,
    steps: sess.steps.map((s) => ({ i: s.i, foot: s.foot, t: s.t, stepLength_m: s.lenMeas })),
    pauses: sess.pause ? [{ start: sess.pause.tStart, therapistAck: sess.pause.tAck, resume: sess.pause.tResume, trigger: sess.pause.by, note: '暂停期间步道持续记录，片段打标，不计入步长统计' }] : [],
    summary: sess.summary, therapistConfirmed: confirmed,
  };
}
