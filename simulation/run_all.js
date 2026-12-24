// 完整复现：在浏览器中调用 src/core 的现有模块，重新执行全部设计工况，并把原始输出写入 exports/repro/。
// 本文件只"调用"现有算法，不修改任何算法与参数；所有工况参数都从模块导出的常量读取，并原样写入 scenarios.json。
// 打开方式：python tools/serve.py 后访问 http://127.0.0.1:8765/simulation/run_all.html
// 或运行 tools/run_all.ps1（Windows，无头 Edge 自动执行，结束后再运行 tests/tests.html）。
import { buildModel, ASSUMPTIONS, VARIANTS, ZONES } from '../src/core/model.js';
import { runMorning, sweepMorning, handoverTimeline, CASES, ROBOT_ENTRY, DT as DT_MORNING } from '../src/core/corridor.js';
import { bedsideCheck, barEndCheck, barModel, dockReview, BAR_OPTIONS, DOCK_OPTIONS, WC } from '../src/core/space.js';
import { trainingSession, GAIT_DEMO } from '../src/core/training.js';
import { runNight, nightMetrics, NIGHT_VARIANTS, DT as DT_NIGHT } from '../src/core/night.js';
import { pathLightingTradeoff, indirectUpperBound, illuminance, standardReceivers, baselineNightLight } from '../src/core/lighting.js';

const $log = document.getElementById('log');
const say = (s) => { $log.textContent += s + '\n'; };
const tick = () => new Promise((r) => setTimeout(r, 0));
const save = async (name, text) => {
  const r = await fetch(`/api/save?name=repro/${name}`, { method: 'POST', body: text });
  if (!r.ok) throw new Error(`保存失败 ${name}: ${r.status}`);
};
const csv = (rows) => {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]);
  const q = (v) => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [keys.join(','), ...rows.map((r) => keys.map((k) => q(r[k])).join(','))].join('\n');
};
const timed = async (label, fn) => { const t0 = performance.now(); const v = await fn(); const ms = Math.round(performance.now() - t0); say(`${label}：${ms} ms`); timing[label] = ms; return v; };
const timing = {};
const out = { when: new Date().toISOString(), userAgent: navigator.userAgent, note: '本文件由 simulation/run_all.js 在本次运行中现场计算生成；不读取任何历史结果。' };

try {
  const baseline = await (await fetch('../model/baseline.json')).json();
  const m0 = buildModel(baseline, []);
  const mB = buildModel(baseline, ['W0', 'T0']);
  const m1 = buildModel(baseline, ['W1', 'T1']);

  // ---- 0. 工况定义（从模块常量导出，供 simulation/ 与参数表追溯）----
  const X0S = [9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17, 18];
  const TCALLS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 15];   // 与 corridor.js sweepMorning 默认值、web/sensitivity.js 一致
  const scenarios = {
    assumptions: ASSUMPTIONS,
    variants: Object.fromEntries(Object.entries(VARIANTS).map(([k, v]) => [k, { group: v.group, name: v.name }])),
    zones: ZONES,
    morning: { cases: CASES, robotEntryX: ROBOT_ENTRY, dt: DT_MORNING, sweep: { x0s: X0S, tCalls: TCALLS, policies: [['none', 'ward', 'W0+T0 原布局'], ['proposed', 'dock', 'W1+T1 主方案']] } },
    bedside: { wheelchair: WC, grid: { res: 0.05, nTheta: 48, stepCells: 2, step_m: 0.10, dTheta_deg: 7.5 }, side: 'head', phi: 45, seatYs: [4.25, 4.6], carerOffsets: [0.15, 0.2, 0.25, 0.3, 0.35], layouts: ['W0', 'W1'] },
    bars: Object.fromEntries(Object.entries(BAR_OPTIONS).map(([k, v]) => [k, v.name])),
    dock: DOCK_OPTIONS,
    night: { variants: NIGHT_VARIANTS, dt: DT_NIGHT, weights_kg: { zhou: 62, carer: 60, bed2: 70 }, edgeLoadFraction: 0.72, edgeCoP: { bed1: 0.93, bed2: 0.07 } },
    gait: { demo: GAIT_DEMO, seed: 11, pauseAfter: 5, ackDelay: 3, pauseLen: 9, target: { min: 0.30, max: 0.40 } },
  };
  await save('scenarios.json', JSON.stringify(scenarios, null, 1));

  // ---- 1. 模型读取 ----
  const f = m0.furniture;
  out.model = {
    scale_pt_per_m: baseline.meta.scale_pt_per_m,
    doors_m: Object.fromEntries(Object.entries(baseline.openings).map(([k, v]) => [k, v.width])),
    bed1East_to_cabinet2_m: +(f.cabinet2.x0 - f.bed1.x1).toFixed(3),
    bed1East_to_bed2West_m: +(f.bed2.x0 - f.bed1.x1).toFixed(3),
    W1_cabinet2_after: m1.furniture.cabinet2,
    W1_bed1East_to_bed2West_m: +(m1.furniture.bed2.x0 - m1.furniture.bed1.x1).toFixed(3),
    bars: { x: baseline.furniture.parallel_bars.x, length: baseline.furniture.parallel_bars.length, rail_spacing_cc: baseline.furniture.parallel_bars.rail_spacing_cc, T1_x: m1.furniture.parallel_bars.x },
    baselineUnchanged: baseline.furniture.cabinet2.x0 === 3.28 && baseline.furniture.parallel_bars.x[0] === 12.0,
  };
  say(`模型：比例 ${out.model.scale_pt_per_m} pt/m；1床东沿—2床床头柜 ${out.model.bed1East_to_cabinet2_m} m；—2床 ${out.model.bed1East_to_bed2West_m} m`);

  // ---- 2. 床旁轮椅可达性（20 次完整搜索）----
  const bedRows = [];
  await timed('床旁 20 次搜索', async () => {
    for (const [lay, mm] of [['W0', mB], ['W1', m1]]) for (const seatY of [4.25, 4.6]) for (const off of [0.15, 0.2, 0.25, 0.3, 0.35]) {
      const t0 = performance.now();
      const r = bedsideCheck(mm, { side: 'head', phi: 45, seatY, carerOffset: off });
      bedRows.push({ layout: lay, seatY, side: 'head(左手侧)', phi_deg: 45, carerOffset_m: off, found: r.found, poses_in_path: r.found ? r.path.length : null, moves: r.found ? r.path.length - 1 : null,
        expanded: r.expanded, goal_x: r.goal?.x ?? null, goal_y: r.goal?.y ?? null, goal_th_deg: r.goal ? +((r.goal.th * 180) / Math.PI).toFixed(1) : null,
        carer_cx: +r.carer.cx.toFixed(3), carer_cy: +r.carer.cy.toFixed(3), carerZoneFree: r.carer.free, reason: r.reason ?? '', ms: Math.round(performance.now() - t0) });
      await tick();
    }
  });
  const footR = bedsideCheck(mB, { side: 'foot', phi: 45 });
  out.bedside = {
    rows: bedRows,
    count: { W0: bedRows.filter((r) => r.layout === 'W0' && r.found).length, W1: bedRows.filter((r) => r.layout === 'W1' && r.found).length, each: 10 },
    footSideW0: { found: footR.found, expanded: footR.expanded, poses: footR.path?.length ?? null },
    showcase: bedRows.find((r) => r.layout === 'W1' && r.seatY === 4.6 && r.carerOffset_m === 0.3),
  };
  const showPath = bedsideCheck(m1, { side: 'head', phi: 45, seatY: 4.6, carerOffset: 0.3 }).path.map((p) => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(3), th_deg: +((p.th * 180) / Math.PI).toFixed(1) }));
  await save('bedside_20.csv', csv(bedRows));
  await save('bedside_W1_y460_off030_path.csv', csv(showPath));
  say(`床旁：W0 ${out.bedside.count.W0}/10，W1 ${out.bedside.count.W1}/10；展示工况位姿 ${out.bedside.showcase.poses_in_path}，展开 ${out.bedside.showcase.expanded}`);

  // ---- 3. 平行杠杠端停靠 ----
  const barRows = [];
  await timed('平行杠 6 次搜索', async () => {
    for (const id of ['T0', 'T1', 'T2']) for (const end of ['west', 'east']) {
      const r = barEndCheck(barModel(mB, id), { end });
      barRows.push({ option: id, name: BAR_OPTIONS[id].name, end, length_m: r.length, gapWest_m: r.gapWest, gapEast_m: r.gapEast, found: r.found, poses_in_path: r.found ? r.path.length : null, expanded: r.expanded,
        goal_x: r.goal?.x ?? null, goal_y: r.goal?.y ?? null, goal_th_deg: r.goal ? +((r.goal.th * 180) / Math.PI).toFixed(1) : null });
      await tick();
    }
  });
  out.bars = barRows;
  await save('bars_6.csv', csv(barRows));
  out.dock = dockReview(m1);

  // ---- 4. 早 8 点：140 组初始条件 × 改造前后 = 280 次 ----
  let sweep;
  await timed('早8点 280 次仿真', async () => { sweep = sweepMorning(mB, m1, { x0s: X0S, tCalls: TCALLS }); });
  const S = (pol) => {
    const R = sweep.filter((r) => r.policy === pol);
    return { n: R.length, deadlock: R.filter((r) => r.deadlock).length, blocked: R.filter((r) => r.blocked > 0.5).length, maxBlocked: Math.max(...R.map((r) => r.blocked)),
      gateAny: R.filter((r) => r.gate > 0).length, maxGate: Math.max(...R.map((r) => r.gate)), minMoving: Math.min(...R.map((r) => r.minMoving)), minWcRobot: Math.min(...R.map((r) => r.minWcRobot)),
      holdAny: R.filter((r) => r.robotHold > 0).length, maxHold: Math.max(...R.map((r) => r.robotHold)), reverseAny: R.filter((r) => r.reverse > 0).length, maxReverse: Math.max(...R.map((r) => r.reverse)), noArrive: R.filter((r) => r.robotArrive === null).length };
  };
  const sens = { when: out.when, x0s: X0S, tCalls: TCALLS, rows: sweep, summary: { none: S('none'), proposed: S('proposed') }, source: 'simulation/run_all.js（本次重新计算）' };
  // 与历史结果逐行比对（历史文件由 tools/run_all.ps1 在运行前复制到 exports/repro/historical_sensitivity.json）
  let diff = null;
  try {
    const h = await (await fetch('../exports/repro/historical_sensitivity.json')).json();
    const key = (r) => `${r.x0}|${r.tCall}|${r.policy}`;
    const H = new Map(h.rows.map((r) => [key(r), r]));
    const fields = ['deadlock', 'blocked', 'gate', 'robotHold', 'reverse', 'minMoving', 'minWcRobot', 'robotArrive'];
    const bad = [];
    for (const r of sweep) { const o = H.get(key(r)); if (!o) { bad.push({ key: key(r), field: 'missing' }); continue; } for (const k of fields) if (JSON.stringify(o[k]) !== JSON.stringify(r[k])) bad.push({ key: key(r), field: k, old: o[k], now: r[k] }); }
    diff = { historicalWhen: h.when, rowsCompared: sweep.length, mismatches: bad.length, details: bad.slice(0, 50) };
  } catch { diff = { note: '未找到历史 sensitivity.json，未比对' }; }
  sens.compareWithHistorical = diff;
  out.morningSweep = { summary: sens.summary, compareWithHistorical: diff };
  await save('sensitivity_rerun.json', JSON.stringify(sens, null, 1));
  // 同时覆盖 exports/sensitivity.json，使 tests/tests.html 使用本次结果
  await fetch('/api/save?name=sensitivity.json', { method: 'POST', body: JSON.stringify(sens) });
  await save('morning_280.csv', csv(sweep.map((r) => ({ ...r, layout: r.policy === 'none' ? 'W0+T0 原状（机器人到病房门口）' : 'W1+T1 本方案（区段预约 + D1）' }))));
  say(`早8点：改造前僵持 ${sens.summary.none.deadlock}/140、受阻 ${sens.summary.none.blocked}/140；改造后僵持 ${sens.summary.proposed.deadlock}/140、受阻 ${sens.summary.proposed.blocked}/140；与历史逐行不一致 ${diff.mismatches ?? '—'} 项`);

  // 三个代表情景（呼叫 t=3 s）的完整事件日志
  const morningCases = [];
  for (const c of Object.keys(CASES)) for (const [policy, dest, mm] of [['none', 'ward', mB], ['proposed', 'dock', m1]]) {
    const r = runMorning(mm, { policy, dest, caseId: c, tCall: 3 });
    const h = handoverTimeline(r);
    morningCases.push({ case: c, policy, x0: r.x0, metrics: r.metrics, events: r.events, handover: { signed: h.signed, nurseAtRobot: h.nurseAtRobot, pre: h.pre } });
  }
  out.morningCases = morningCases;

  // ---- 5. 夜间状态机（主剧本 + 3 个异常/混淆工况）----
  const night = {};
  await timed('夜间 5 次回放', async () => {
    const pir = runNight(mB, { controller: 'pir' });
    night.pir = { metrics: (({ series, ...x }) => x)(nightMetrics(pir, mB)) };
    for (const v of Object.keys(NIGHT_VARIANTS)) {
      const r = runNight(m1, { variant: v, controller: 'proposed' });
      const met = nightMetrics(r, m1);
      const at = (t) => r.frames.find((q) => Math.abs(q.t - t) < 1e-6);
      const firstT = (pred) => r.frames.find(pred)?.t ?? null;
      night[v] = {
        name: NIGHT_VARIANTS[v], metrics: (({ series, ...x }) => x)(met), log: r.log,
        keyTimes: {
          bed1EdgeFirst: firstT((q) => q.bed1 === 'edge'), carerAlert: firstT((q) => q.receipt === 'sent'), nurseAlert: firstT((q) => q.receipt === 'nurse'), ack: firstT((q) => q.receipt === 'ack'),
          underbedOn: firstT((q) => (q.lights.L_underbed1 ?? 0) > 0), pathOn: firstT((q) => (q.lights.L_path1 ?? 0) > 0), bathOn: firstT((q) => (q.lights.L_bath ?? 0) > 0),
        },
        samples: [50, 110, 152, 182, 242, 252, 271, 290, 291, 300, 435, 462].map((t) => { const q = at(t); return q && { t, zhou: q.gt.zhou.posture, bed1: q.bed1, bedLoad: q.sensors.bed.bed1, receipt: q.receipt, lights: q.lights, alerts: q.alerts.map((a) => `${a.to}:${a.text}`), evidence: q.evidence.map((e) => `${e.key}[${e.level}]${e.text}`) }; }),
      };
      await tick();
    }
  });
  out.night = night;
  const ev = [];
  for (const v of Object.keys(NIGHT_VARIANTS)) for (const l of night[v].log) ev.push({ variant: v, t: l.t, msg: l.msg });
  await save('night_events.csv', csv(ev));
  say(`夜间：主剧本需要光时最低足前照度 ${night.main.metrics.minEWhileNeeded} lx；原状不足时长 ${night.pir.metrics.darkWhileNeeded_s} s`);

  // ---- 6. 照度取舍 ----
  const tr = pathLightingTradeoff(m1);
  const devs = Object.fromEntries(m1.devices.filter((d) => d.kind === 'light').map((d) => [d.id, d]));
  const ND = ASSUMPTIONS.nightDim.v;
  const allOn = ['L_underbed1', 'L_path1', 'L_path2'].map((k) => ({ ...devs[k], dim: ND }));
  const rec = standardReceivers(m1);
  const Ep = illuminance(m1, allOn, rec, { curtain: true });
  const Eb = illuminance(m0, [baselineNightLight()], rec, { curtain: false });
  const fluxOn = allOn.reduce((s, L) => s + L.flux * L.dim, 0);
  out.lighting = {
    tradeoff: tr.rows, totalPathFlux_lm: tr.flux, limitHead_lx: tr.limit, Emin_lx: tr.Emin,
    receivers: rec.map((r) => ({ id: r.id, label: r.label, proposed_direct_plus_floorBounce: +Ep[r.id].total.toFixed(4), baselinePIR: +Eb[r.id].total.toFixed(3) })),
    indirect: { proposed_rf015: +indirectUpperBound(fluxOn, { rf: ASSUMPTIONS.pathFloorRefl.v }).E.toFixed(4), proposed_rf030: +indirectUpperBound(fluxOn).E.toFixed(4), baseline: +indirectUpperBound(baselineNightLight().flux).E.toFixed(3), fluxOn_lm: fluxOn, ravg_rf015: +indirectUpperBound(fluxOn, { rf: 0.15 }).ravg.toFixed(4), At_m2: indirectUpperBound(fluxOn).At },
    lights: Object.values(devs).map((d) => ({ id: d.id, name: d.name, x: d.x, y: d.y, h: d.h, flux_lm: d.flux, cutoff_deg: d.cutoff, aim: d.aim })),
  };
  await save('lighting_tradeoff.csv', csv(tr.rows));

  // ---- 7. 步态测量与暂停 ----
  const sess = trainingSession(m1);
  const late = trainingSession(m1, { ackDelay: 12, pauseLen: 9 });
  const noAck = trainingSession(m1, { ackDelay: 12, pauseLen: 9, requireAck: false });
  const Ls = sess.steps.filter((s) => s.foot === 'L').map((s) => s.lenMeas), Rs = sess.steps.filter((s) => s.foot === 'R').map((s) => s.lenMeas);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  out.gait = {
    seed: 11, params: GAIT_DEMO, steps: sess.steps, summary: sess.summary, pause: sess.pause, events: sess.events,
    recompute: { L: Ls, R: Rs, meanL_unrounded: mean(Ls), meanR_unrounded: mean(Rs), diff_cm: +((mean(Ls) - mean(Rs)) * 100).toFixed(2), SI_pct: +((Math.abs(mean(Ls) - mean(Rs)) / ((mean(Ls) + mean(Rs)) / 2)) * 100).toFixed(2),
      ratio_L_over_R: +(mean(Ls) / mean(Rs)).toFixed(3), PSR_R_over_LplusR: +(mean(Rs) / (mean(Ls) + mean(Rs))).toFixed(3) },
    pauseTests: { lateAck: late.pause, noAckRequired: noAck.pause },
  };
  await save('gait_steps_11.csv', csv(sess.steps.map((s) => ({ i: s.i, foot: s.foot, t_s: s.t, heel_true_m: s.heelTrue, step_true_m: s.lenTrue, heel_measured_m: s.heelMeas, step_measured_m: s.lenMeas, error_m: s.err, inTarget: s.inTarget }))));
  say(`步态：${sess.summary.nSteps} 步，左 ${(mean(Ls) * 100).toFixed(2)} cm，右 ${(mean(Rs) * 100).toFixed(2)} cm，差 ${out.gait.recompute.diff_cm} cm，SI ${sess.summary.SI}%`);

  out.timing_ms = timing;
  await save('run_all.json', JSON.stringify(out, null, 1));
  await save('run_all_done.json', JSON.stringify({ ok: true, when: new Date().toISOString(), timing_ms: timing }));
  say('全部完成。');
  document.title = 'run_all 完成';
} catch (e) {
  say('出错：' + (e.stack || e));
  await fetch('/api/save?name=repro/run_all_done.json', { method: 'POST', body: JSON.stringify({ ok: false, error: String(e.stack || e) }) }).catch(() => {});
  document.title = 'run_all 出错';
}
