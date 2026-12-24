// 自动测试：与演示共用 src/core 代码。打开 /tests/tests.html 即运行，结果同时保存到 exports/test_results.json。
// 第四轮：新增 有效照度口径、间接光估算、统一初始条件、签收前置条件与人工确认、敏感性、轮椅可达性、训练区。
import { buildModel, A } from '../src/core/model.js';
import { overlap, polyDist, box, obb } from '../src/core/geom.js';
import { runNight, nightMetrics } from '../src/core/night.js';
import { illuminance, standardReceivers, baselineNightLight, indirectUpperBound, pathLightingTradeoff } from '../src/core/lighting.js';
import { runMorning, handoverTimeline, CASES } from '../src/core/corridor.js';
import { barModel, barEndCheck, bedsideCheck, dockReview, DOCK_OPTIONS } from '../src/core/space.js';
import { trainingSession, trainingRecord, GAIT_DEMO } from '../src/core/training.js';

const out = document.getElementById('out');
const results = [];
const tables = {};
function check(group, name, ok, detail = '') { results.push({ group, name, ok: !!ok, detail: String(detail) }); }
const tick = () => new Promise((r) => setTimeout(r, 0));
const progress = (t) => { out.innerHTML = `<p>运行中：${t}…</p>`; };

const baseline = await (await fetch('../model/baseline.json')).json();
const m0 = buildModel(baseline, []);
const mB = buildModel(baseline, ['W0', 'T0']);
const m1 = buildModel(baseline, ['W1', 'T1']);

// ---- 1. 底模 ----
const near = (a, b, e = 0.011) => Math.abs(a - b) <= e;
check('底模', '比例 24.75 pt/m', near(baseline.meta.scale_pt_per_m, 24.75, 1e-3));
check('底模', '病房门 1.60 / 护士站门 1.40 / 训练区门 1.80 / 卫生间门 1.20', near(baseline.openings.ward_door.width, 1.6) && near(baseline.openings.nurse_door.width, 1.4) && near(baseline.openings.training_door.width, 1.8) && near(baseline.openings.bath_door.width, 1.2));
check('底模', '1床东侧至2床床头柜 1.16，床身段 1.83', near(m0.furniture.cabinet2.x0 - m0.furniture.bed1.x1, 1.16) && near(m0.furniture.bed2.x0 - m0.furniture.bed1.x1, 1.83));
check('底模', '平行杠 4.85 m，中心距 0.98 m', near(baseline.furniture.parallel_bars.length, 4.85) && near(baseline.furniture.parallel_bars.rail_spacing_cc, 0.98));
check('底模', '方案差异不改动底模对象', baseline.furniture.cabinet2.x0 === 3.28 && m1.furniture.cabinet2.x0 !== 3.28 && baseline.furniture.parallel_bars.x[0] === 12.0);

// ---- 2. 几何 ----
check('几何', '相交判断', overlap(box(0, 1, 0, 1), box(0.5, 2, 0.5, 2)) && !overlap(box(0, 1, 0, 1), box(1.1, 2, 0, 1)));
check('几何', '距离 0.10', near(polyDist(box(0, 1, 0, 1), box(1.1, 2, 0, 1)), 0.1, 1e-6));
check('几何', '有向矩形外接圆直径 1.00（0.8×0.6）', near(Math.hypot(...obb(0, 0, 0.8, 0.6, 0.3)[0]) * 2, 1.0, 1e-6));

// ---- 3. 夜间（模拟传感器数据；有效照度口径）----
progress('夜间');
const pir = runNight(mB, { controller: 'pir' });
const pro = runNight(m1, { controller: 'proposed' });
const mp = nightMetrics(pir, mB), mq = nightMetrics(pro, m1);
check('夜间', `原状：需要光时足前地面照度 < ${A('E_path_min')} lx 的时段存在（复现题干）`, mp.darkWhileNeeded_s > 0, `${mp.darkWhileNeeded_s} s`);
check('夜间', '原状：仅陪护活动时开灯（复现题干）', mp.litForCarerOnly_s > 0, `${mp.litForCarerOnly_s} s`);
check('夜间', `本方案：需要光时足前地面照度均 ≥ ${A('E_path_min')} lx（有效照度口径）`, mq.darkWhileNeeded_s === 0, `${mq.darkWhileNeeded_s} s；最低 ${mq.minEWhileNeeded} lx；0.5/1/2 lx 阈值下不足时长 ${mq.darkByEmin[0.5]} / ${mq.darkByEmin[1]} / ${mq.darkByEmin[2]} s`);
check('夜间', '本方案：陪护单独活动时不点亮与老周相关的灯', mq.litForCarerOnly_s === 0, `${mq.litForCarerOnly_s} s`);
// 口径自检：灯亮但照不到人，必须记为"照明不足"
const fake = { controller: 'proposed', frames: [{ t: 0, gt: { zhou: { x: 5.5, y: 1.5, posture: 'standing' }, carer: { posture: 'chair' } }, lights: { L_underbed2: 1 } }] };
check('夜间', '口径自检：只有远处灯具点亮时不算有效照明', nightMetrics(fake, m1).darkWhileNeeded_s > 0);
const at = (run, t) => run.frames.find((f) => Math.abs(f.t - t) < 1e-6);
check('夜间', `床边坐 ${A('T_wait')} s 后静默呼叫陪护`, at(pro, 150 + A('T_wait') + 1).receipt === 'sent' && at(pro, 150 + A('T_wait') - 1).receipt === 'none');
check('夜间', `陪护 ${A('T_carer')} s 未回应 → 升级护士站`, at(pro, 150 + A('T_wait') + A('T_carer') + 1).receipt === 'nurse');
check('夜间', '陪护确认后回执变为"已回应"', at(pro, 252).receipt === 'ack');
check('夜间', `回到卧位 ${A('T_off')} s 后灯熄灭`, at(pro, 430 + A('T_off') + 2).lights.L_underbed1 === 0 && at(pro, 430 + 5).lights.L_underbed1 > 0);
check('夜间', '接近卫生间门即预亮卫生间灯', at(pro, 291).lights.L_bath > 0, `t=291 s 卫生间灯 ${at(pro, 291).lights.L_bath}`);
const cob = runNight(m1, { variant: 'carerOnBed' });
check('夜间·混淆', '陪护坐1床床沿：保守开床下灯、不呼叫、标注身份未定', at(cob, 50).lights.L_underbed1 > 0 && at(cob, 50).receipt === 'none' && at(cob, 50).evidence.some((e) => e.text.includes('身份未定')));
const rof = runNight(m1, { variant: 'radarOff' });
check('夜间·故障', '雷达中断：显示"数据过期"并保持路径灯', at(rof, 290).evidence.some((e) => e.level === 'S') && at(rof, 290).lights.L_path1 > 0);
const bst = runNight(m1, { variant: 'bedStale' });
check('夜间·故障', '称重中断：进入保守照明并通知维护', at(bst, 110).lights.L_underbed1 > 0 && at(bst, 110).alerts.some((a) => a.to === '维护'));

// ---- 4. 照度（简化逐点法 + 间接光估算）----
progress('照度');
const devs = Object.fromEntries(m1.devices.filter((d) => d.kind === 'light').map((d) => [d.id, d]));
const rec = standardReceivers(m1);
const ND = A('nightDim');
const allOn = ['L_underbed1', 'L_path1', 'L_path2'].map((k) => ({ ...devs[k], dim: ND }));
const Ep = illuminance(m1, allOn, rec, { curtain: true });
const Ep_noCurtain = illuminance(m1, allOn, rec, { curtain: false });
const Eb = illuminance(m0, [baselineNightLight()], rec, { curtain: false });
const fluxOn = allOn.reduce((s, L) => s + L.flux * L.dim, 0);
const indP = indirectUpperBound(fluxOn, { rf: A('pathFloorRefl') }).E, indP03 = indirectUpperBound(fluxOn).E, indB = indirectUpperBound(baselineNightLight().flux).E;
tables.lighting = rec.map((r) => ({ 评价点: r.label, '本方案_含隔帘（逐点）': +Ep[r.id].total.toFixed(4), '本方案_无隔帘（逐点）': +Ep_noCurtain[r.id].total.toFixed(4), '原状顶灯假设（逐点）': +Eb[r.id].total.toFixed(3) }));
tables.lighting.push({ 评价点: '2床床头·间接光估算（积分球法，地面反射比：本方案路径带 0.15 / 原状 0.30）', '本方案_含隔帘（逐点）': +indP.toFixed(3), '本方案_无隔帘（逐点）': '（同左，未计隔帘）', '原状顶灯假设（逐点）': +indB.toFixed(2) });
const tr = pathLightingTradeoff(m1);
tables.lighting_tradeoff = tr.rows.map((r) => ({ 路径灯输出比例: r.k, 地面反射比: r.rf, 路径灯总光通量lm: r.flux, '路径最低直射照度lx': r.pathMin, '2床床头间接估算lx': r.indirect, '路径≥1lx': r.pathMin >= tr.Emin ? '是' : '否', '间接<0.1lx': r.indirect < tr.limit ? '是' : '否' }));
check('照度', `本方案（逐点模型）2床床头水平照度 ≤ ${A('nightLimitHead')} lx`, Ep.bed2_head_h.total <= A('nightLimitHead'), `${Ep.bed2_head_h.total.toFixed(4)}（逐点模型只含直射与地面一次反射，朝上水平面收不到地面反射，不能作为工程保证）`);
check('照度', `本方案运行点（输出 ${ND}、路径带地面反射比 ${A('pathFloorRefl')}）间接光估算 < ${A('nightLimitHead')} lx`, indP < A('nightLimitHead'), `${indP.toFixed(3)} lx（若地面反射比 0.30 则 ${indP03.toFixed(3)} lx）；估算值，须 DIALux 与实测`);
check('照度', `本方案运行点：路径最低直射照度 ≥ ${A('E_path_min')} lx`, tr.rows.find((r) => r.k === ND && r.rf === A('pathFloorRefl')).pathMin >= A('E_path_min'), `${tr.rows.find((r) => r.k === ND).pathMin} lx`);
check('照度', '原状假设（顶灯）2床床头照度 > 0.1 lx', Eb.bed2_head_h.total > A('nightLimitHead'), `逐点 ${Eb.bed2_head_h.total.toFixed(2)} + 间接估算 ${indB.toFixed(2)} lx`);

// ---- 5. 早 8 点 ----
progress('早 8 点');
tables.morning = [];
const runs = {};
for (const tCall of [0, 3, 5]) for (const [policy, dest, m] of [['none', 'ward', mB], ['proposed', 'dock', m1], ['proposed', 'ward', m1]]) for (const caseId of Object.keys(CASES)) {
  const r = runMorning(m, { policy, dest, caseId, tCall });
  runs[`${policy}-${dest}-${caseId}-${tCall}`] = r;
  const g = r.metrics, h = handoverTimeline(r);
  tables.morning.push({
    方案: policy === 'none' ? '原状' : dest === 'dock' ? '本方案·D1' : '对照·坚持床旁交药', 情景: caseId, 机器人初始x0: r.x0, 呼叫s: tCall,
    轮椅等待s: g.agents.wc.waitTotal, 护士受阻s: +(g.agents.nurse.waitTotal - g.agents.nurse.gateWait).toFixed(1), 护士门灯稍候s: g.agents.nurse.gateWait,
    机器人让行s: g.agents.robot.holdTotal, 机器人倒车m: g.agents.robot.reverseDist, '行驶中-人员最近m': g.minDist['robotMoving-human'],
    护士到2床s: g.agents.nurse.arrive, 机器人到达s: g.agents.robot.arrive, 僵持: g.deadlock ? `t=${g.deadlock.t}s` : '无', 签收s: h.signed ?? '无法签收',
  });
  await tick();
}
for (const caseId of Object.keys(CASES)) check('早8点', `情景${caseId}：改造前后机器人初始位置相同`, runs[`none-ward-${caseId}-3`].x0 === runs[`proposed-dock-${caseId}-3`].x0, `x0 = ${runs[`none-ward-${caseId}-3`].x0} m`);
for (const tCall of [0, 3, 5]) for (const caseId of Object.keys(CASES)) {
  const r = runs[`proposed-dock-${caseId}-${tCall}`].metrics, a = r.agents;
  const blocked = a.wc.waitTotal + a.nurse.waitTotal - a.nurse.gateWait;
  check('早8点', `本方案·情景${caseId}·呼叫 t=${tCall} s：无僵持、人员不受阻（门灯稍候 ≤ 6 s 除外）、行驶中距离 ≥ ${A('robotSide')} m`,
    !r.deadlock && a.robot.done && a.nurse.done && blocked <= 0.5 && a.nurse.gateWait <= 6 && r.minDist['robotMoving-human'] >= A('robotSide'),
    `受阻 ${blocked.toFixed(1)} s，门灯稍候 ${a.nurse.gateWait} s，最近 ${r.minDist['robotMoving-human']} m`);
}
const bA = runs['none-ward-A-3'].metrics;
check('早8点', '原状·情景A（题干）：出现僵持', !!bA.deadlock, JSON.stringify({ nurse: bA.agents.nurse.waitTotal, deadlock: bA.deadlock }));
// 第四轮修正：在新的让行规则下，"坚持床旁交药"不再僵持；其代价转为机器人在病房门前区段长时间停留等待签收
const parked = Object.keys(CASES).map((c) => { const r = runs[`proposed-ward-${c}-3`], h = handoverTimeline(r); return r.metrics.agents.robot.arrive !== null && h.signed !== null ? h.signed - r.metrics.agents.robot.arrive : null; });
check('早8点', '对照（坚持床旁交药）：机器人须在病房门前区段停留 ≥ 60 s 等待签收（与"门前区段禁止停留"冲突）', parked.every((v) => v !== null && v >= 60), `停留 ${parked.map((v) => v?.toFixed(0)).join(' / ')} s；D1 方案停靠位在门洞区段之外`);
tables.bedsideDelivery = Object.keys(CASES).map((c, i) => { const r = runs[`proposed-ward-${c}-3`].metrics, d = runs[`proposed-dock-${c}-3`].metrics; return { 情景: c, '床旁交药·机器人到达s': r.agents.robot.arrive, '床旁交药·门前区段停留s': parked[i] === null ? '—' : +parked[i].toFixed(0), '床旁交药·机器人让行s': r.agents.robot.holdTotal, 'D1·机器人到达s': d.agents.robot.arrive, 'D1·门前区段停留s': 0 }; });
// 签收前置条件与人工确认
const hNone = handoverTimeline(runs['none-ward-A-3']);
check('签收', '护士未到达 2 床时不生成签收事件', hNone.signed === null && hNone.pre.find((p) => p.key === 'nurseCare').ok === false);
const rP = runs['proposed-dock-A-3'];
check('签收', '前置条件满足但未人工确认时不生成签收事件', handoverTimeline(rP, { confirmed: false }).signed === null);
const hEarly = handoverTimeline(rP, { confirmed: true, confirmAt: 0 });
check('签收', '人工确认早于护士到达机器人旁时，签收时刻不早于护士到达', hEarly.signed !== null && hEarly.signed >= hEarly.nurseAtRobot, `签收 ${hEarly.signed} s，护士到达 ${hEarly.nurseAtRobot} s`);
// 敏感性（预计算结果）
let sens = null;
const freshSweep = new URLSearchParams(location.search).has('fresh');
const sweepFile = freshSweep ? '../exports/repro/sensitivity_rerun.json' : '../exports/sensitivity.json';
try { const r = await fetch(sweepFile); if (r.ok) sens = await r.json(); } catch { /* */ }
check('敏感性', '已完成 x0 × 呼叫时刻 全组合计算', !!sens && sens.rows.length === 280, sens ? `${sens.rows.length} 行，${sens.when}` : '缺少 exports/sensitivity.json');
if (sens) {
  check('敏感性', '本方案：140 种初始条件下无僵持', sens.summary.proposed.deadlock === 0, `改造前僵持 ${sens.summary.none.deadlock}/140`);
  check('敏感性', '本方案：140 种初始条件下人员均不受阻（门灯稍候除外）', sens.summary.proposed.blocked === 0, `门灯稍候最长 ${sens.summary.proposed.maxGate} s，倒车最长 ${sens.summary.proposed.maxReverse} m`);
  tables.sensitivity = [{ 指标: '僵持工况', 改造前: sens.summary.none.deadlock, 改造后: sens.summary.proposed.deadlock }, { 指标: '人员受阻>0.5s 工况', 改造前: sens.summary.none.blocked, 改造后: sens.summary.proposed.blocked }, { 指标: '最长受阻 s', 改造前: sens.summary.none.maxBlocked, 改造后: sens.summary.proposed.maxBlocked }, { 指标: '门灯稍候工况 / 最长 s', 改造前: '—', 改造后: `${sens.summary.proposed.gateAny} / ${sens.summary.proposed.maxGate}` }, { 指标: '行驶中与人员最近 m', 改造前: sens.summary.none.minMoving, 改造后: sens.summary.proposed.minMoving }, { 指标: '轮椅与机器人最近 m', 改造前: sens.summary.none.minWcRobot, 改造后: sens.summary.proposed.minWcRobot }];
}

// ---- 6. 空间可达性（轮椅位姿搜索）----
progress('空间可达性');
tables.bars = [];
const barRes = {};
for (const id of ['T0', 'T1', 'T2']) for (const end of ['west', 'east']) {
  const mm = barModel(mB, id); const r = barEndCheck(mm, { end }); barRes[`${id}-${end}`] = r;
  tables.bars.push({ 方案: id, 杠长m: r.length, 西端净距m: r.gapWest, 东端净距m: r.gapEast, 停靠端: end === 'west' ? '西端（近门）' : '东端', 轮椅可正对停靠: r.found ? '可以' : '不可以', 搜索位姿数: r.expanded });
  await tick();
}
check('可达性', 'T0 原位：轮椅无法正对任一杠端停靠', !barRes['T0-west'].found && !barRes['T0-east'].found);
check('可达性', 'T1 东移 0.40 m（长度不变）：西端可正对停靠', barRes['T1-west'].found && near(barRes['T1-west'].length, 4.85));
check('可达性', 'T2 缩短居中：两端均可停靠（对照）', barRes['T2-west'].found && barRes['T2-east'].found);
tables.bedside = [];
const bed = {};
for (const [lay, mm] of [['W0', mB], ['W1', m1]]) for (const seatY of [4.25, 4.6]) for (const off of [0.15, 0.2, 0.25, 0.3, 0.35]) {
  const r = bedsideCheck(mm, { side: 'head', phi: 45, seatY, carerOffset: off }); bed[`${lay}-${seatY}-${off}`] = r;
  tables.bedside.push({ 布局: lay, 坐位y: seatY, 转移侧: '床头侧（左手侧）45°', 陪护偏离轴线m: off, 可达: r.found ? '是' : '否' });
  await tick();
}
const foot = bedsideCheck(mB, { side: 'foot', phi: 45 });
check('可达性', '原布局：床尾侧（右手侧）45° 斜置可达', foot.found);
check('可达性', '床头侧 45°、坐位 y=4.25：原布局即可达', bed['W0-4.25-0.3'].found);
check('可达性', '床头侧 45°、坐位 y=4.60：原布局不可达、W1 可达', !bed['W0-4.6-0.3'].found && bed['W1-4.6-0.3'].found);
const cnt = (lay) => Object.entries(bed).filter(([k, r]) => k.startsWith(lay) && r.found).length;
check('可达性', 'W1 的可行组合数 ≥ 原布局（不降低可行性）', cnt('W1') >= cnt('W0'), `原布局 ${cnt('W0')}/10，W1 ${cnt('W1')}/10；结果对陪护站位假设敏感`);
const dr = dockReview(m1);
tables.dock = Object.entries(dr).map(([k, d]) => ({ 方案: DOCK_OPTIONS[k].name, 站内行驶m: d.inStation, 车道占用s: d.tGate, 与工作台端净距m: d.gapWB, 停靠后退出门洞: d.parkedVsThroat ? '是' : '否', 储物柜前操作空间m: d.storageAccess, 护士出站路径穿越车道: d.nursePathCross ? '是' : '否' }));
check('可达性', 'D1：停靠后完全退出门洞区段，且不侵占储物柜前 0.9 m 操作空间', dr.D1.parkedVsThroat && dr.D1.storageAccess >= 0.9, `储物柜前 ${dr.D1.storageAccess} m`);

// ---- 7. 康复训练区（演示数据）----
progress('训练区');
const sess = trainingSession(m1);
check('训练', '步长测量误差 ≤ 1 个传感间距', sess.summary.maxAbsErr <= GAIT_DEMO.sensor + 1e-9, `${(sess.summary.maxAbsErr * 100).toFixed(2)} cm`);
check('训练', '暂停期间不计新步', !sess.steps.some((s) => s.t > sess.pause.tStart && s.t < sess.pause.tResume));
check('训练', '暂停期间步道持续记录', sess.frames.filter((f) => f.t >= sess.pause.tStart && f.t < sess.pause.tResume).every((f) => f.recording));
const late = trainingSession(m1, { ackDelay: 12, pauseLen: 9 });
check('训练', '恢复须治疗师确认：确认晚于按键时，等待确认后才恢复', near(late.pause.tResume, late.pause.tAck, 1e-6) && late.pause.tResume > late.pause.tPress2);
const noAck = trainingSession(m1, { ackDelay: 12, pauseLen: 9, requireAck: false });
check('训练', '对照：不要求确认时按键即恢复', near(noAck.pause.tResume, noAck.pause.tPress2, 1e-6));
const S = sess.summary;
check('训练', '对称指数计算正确（按未取整均值复算）', (() => { const L = sess.steps.filter((q) => q.foot === 'L').map((q) => q.lenMeas), R = sess.steps.filter((q) => q.foot === 'R').map((q) => q.lenMeas); const mL = L.reduce((a, v) => a + v, 0) / L.length, mR = R.reduce((a, v) => a + v, 0) / R.length; return near(S.SI, (Math.abs(mL - mR) / ((mL + mR) / 2)) * 100, 0.06); })(), `SI ${S.SI}%`);
const recd = trainingRecord(sess);
check('训练', '训练记录标注数据性质并含治疗师确认字段', recd.dataNature.includes('模拟') && 'therapistConfirmed' in recd && recd.pauses.length === 1);
tables.training = [{ 步数: S.nSteps, 左均值cm: +(S.meanL * 100).toFixed(1), 右均值cm: +(S.meanR * 100).toFixed(1), 左右差cm: +(S.diffLR * 100).toFixed(1), SI百分比: S.SI, 步频: S.cadence, 速度ms: S.speed, 暂停s: S.pauseDur, 最大测量误差cm: +(S.maxAbsErr * 100).toFixed(2), 说明: '演示数据，非患者实测' }];

// ---- 输出 ----
const pass = results.filter((r) => r.ok).length;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
let html = `<h1>自动测试：${pass}/${results.length} 通过</h1><p class="note">夜间、早 8 点、训练区均为模拟数据驱动的逻辑/几何检验，不代表真实传感器识别准确率、真实转移安全性或康复效果；照度为简化模型与估算。</p><table><tr><th>组</th><th>检查项</th><th>结果</th><th>细节</th></tr>`;
for (const r of results) html += `<tr class="${r.ok ? 'ok' : 'bad'}"><td>${r.group}</td><td>${esc(r.name)}</td><td>${r.ok ? '通过' : '失败'}</td><td>${esc(r.detail)}</td></tr>`;
html += '</table>';
for (const [k, rows] of Object.entries(tables)) {
  if (!rows.length) continue;
  html += `<h2>${k}</h2><table><tr>${Object.keys(rows[0]).map((h) => `<th>${h}</th>`).join('')}</tr>`;
  for (const row of rows) html += `<tr>${Object.values(row).map((v) => `<td>${esc(v ?? '—')}</td>`).join('')}</tr>`;
  html += '</table>';
}
out.innerHTML = html;
document.title = `测试 ${pass}/${results.length}`;
window.__tests = { pass, total: results.length, results, tables };
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  fetch('/api/save?name=test_results.json', { method: 'POST', body: JSON.stringify({ when: new Date().toISOString(), pass, total: results.length, results, tables }, null, 1) }).catch(() => {});
}
