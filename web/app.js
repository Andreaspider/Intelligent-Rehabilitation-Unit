// 交互原型主程序：模型 → 情景运行（与测试共用 src/core）→ 三维/轴测 + 证据面板 + 看板 + 时序图。
// 有 WebGL 时用 Three.js 交互三维；无 WebGL 时自动退回程序化 SVG 轴测（同一数据，仍可交互回放）。
import { buildModel, A } from '../src/core/model.js';
import { runNight, NIGHT_VARIANTS, nightMetrics, feetPoint } from '../src/core/night.js';
import { barEndCheck, bedsideCheck } from '../src/core/space.js';
import { trainingSession } from '../src/core/training.js';
import { trainingSVG, stepChart, spaceSVG } from './train2d.js';
import { runMorning, handoverTimeline, CASES, paths } from '../src/core/corridor.js';
import { illuminance, standardReceivers, baselineNightLight, directE, occluders, indirectUpperBound } from '../src/core/lighting.js';
import { obb } from '../src/core/geom.js';
import { xtChart, nightStrip, svgToPngBlob } from './charts.js';
import { planSVG } from './plan2d.js';
import { axoSVG } from './axo2d.js';
import { saveExport as save } from './export.js';

const $ = (id) => document.getElementById(id);
const baseline = await (await fetch('../model/baseline.json')).json();
// 第四轮：平行杠由 T2（缩短居中）改为 T1（整体东移 0.40 m，长度不变）——见可达性核查
const models = { baseline: buildModel(baseline, ['W0', 'T0']), proposed: buildModel(baseline, ['W1', 'T1']) };
let view = null;
try {
  const { Scene3D } = await import('./scene3d.js');
  view = new Scene3D($('three'));
} catch (e) {
  console.warn('WebGL 不可用，使用 SVG 轴测视图：', e.message);
  $('three').innerHTML = '';
  $('three').classList.add('svgstage');
}
const st = { scene: 'night', policy: 'proposed', variant: 'main', cam: 'axo', t: 0, playing: false, speed: 4, run: null, T: 100, vis: {}, tCall: 3, confirmAt: null };
const spaceCache = new Map();
function spaceResult(key, fn) { if (!spaceCache.has(key)) spaceCache.set(key, fn()); return spaceCache.get(key); }
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const lvl = (l) => `<span class="lv ${l}">${l}</span>`;
const P = { lying: '卧床', edge: '坐在床边', standing: '站立', walking: '行走', bath: '在卫生间', chair: '在陪护椅' };

function variantOptions() {
  if (st.scene === 'night') return Object.entries(NIGHT_VARIANTS);
  if (st.scene === 'space') return [['head-30', '床头侧（老周左手侧）· 斜置 30°'], ['head-45', '床头侧（老周左手侧）· 斜置 45°'], ['foot-30', '床尾侧（右手侧）· 斜置 30°'], ['foot-45', '床尾侧（右手侧）· 斜置 45°'], ['bars-west', '训练区 · 轮椅正对杠端（西端）停靠'], ['bars-east', '训练区 · 轮椅正对杠端（东端）停靠']];
  if (st.scene === 'training') return [['main', '单程训练（含一次暂停与治疗师确认）'], ['noAck', '对照：暂停后无需确认即恢复']];
  const o = Object.entries(CASES).map(([k, c]) => [k, `情景 ${k}：${c.label}`]);
  if (st.policy === 'proposed') o.push(...Object.keys(CASES).map((k) => [`${k}-ward`, `情景 ${k}（对照：坚持床旁交药）`]));
  return o;
}

function rebuild() {
  stopPlayback();
  const m = models[st.policy];
  const opts = variantOptions();
  if (!opts.some(([k]) => k === st.variant)) st.variant = st.scene === 'night' || st.scene === 'training' ? 'main' : st.scene === 'space' ? 'head-45' : 'C';
  $('callSel').hidden = st.scene !== 'morning';
  const svgScene = st.scene === 'space' || st.scene === 'training';
  $('svgStage').hidden = !svgScene; $('three').style.visibility = svgScene ? 'hidden' : '';
  $('variantSel').innerHTML = opts.map(([k, v]) => `<option value="${k}" ${k === st.variant ? 'selected' : ''}>${esc(v)}</option>`).join('');
  if (view) {
    view.build(m);
    view.groups.devices.visible = st.policy === 'proposed';
    view.setCurtain(st.scene === 'night' && st.policy === 'proposed');
    view.setMode(st.scene === 'night' ? 'night' : 'day');
    for (const k of ['people', 'agents', 'zones', 'paths', 'trail']) view.clear(k);
  }
  if (st.scene === 'night') {
    st.run = runNight(m, { variant: st.variant, controller: st.policy === 'baseline' ? 'pir' : 'proposed' });
    st.run.metrics = nightMetrics(st.run, m);
    st.T = st.run.T; st.focus = [3.0, 3.2, 0.55];
  } else if (st.scene === 'space') {
    const [a, b] = st.variant.split('-');
    st.run = a === 'bars'
      ? spaceResult(`bars-${b}-${st.policy}`, () => barEndCheck(m, { end: b }))
      : spaceResult(`bed-${a}-${b}-${st.policy}`, () => bedsideCheck(m, { side: a, phi: +b }));
    st.run.kind = a === 'bars' ? 'bars' : 'bedside';
    st.T = 1;
  } else if (st.scene === 'training') {
    st.run = trainingSession(m, { requireAck: st.variant !== 'noAck' });
    st.run.dock = spaceResult(`bars-west-${st.policy}`, () => barEndCheck(m, { end: 'west' }));
    st.T = Math.ceil(st.run.tEnd + 1);
  } else {
    const [caseId, ward] = st.variant.split('-');
    const dest = st.policy === 'baseline' || ward ? 'ward' : 'dock';
    st.run = runMorning(m, { policy: st.policy === 'baseline' ? 'none' : 'proposed', dest, caseId, tCall: st.tCall });
    st.confirmAt = null;
    const h0 = handoverTimeline(st.run, { confirmed: true });
    st.T = Math.ceil(Math.max(st.run.frames.at(-1).t, ...h0.events.map((e) => e.t ?? 0)) + 15);
    if (view) { const Pp = paths(m, dest); view.setPaths({ wc: Pp.wc, nurse: Pp.nurse, robot: Pp.robot }); }
    st.focus = [9.0, 1.4, 1];
  }
  $('time').max = st.T; st.t = Math.min(st.t, st.T);
  const pov = $('camSeg').querySelector('[data-cam="pov"]');
  pov.disabled = st.scene !== 'night' || !view;
  if (pov.disabled && st.cam === 'pov') st.cam = 'axo';
  for (const b of $('camSeg').children) b.disabled = svgScene || (b === pov && (st.scene !== 'night' || !view));
  $('play').disabled = st.scene === 'space';
  $('time').disabled = st.scene === 'space';
  $('expPlan').disabled = st.scene === 'training' || st.scene === 'space';
  $('expChart').disabled = st.scene === 'space' || (st.scene === 'training' && st.policy === 'baseline');
  setCam(st.cam);
}

function setCam(c) {
  st.cam = c;
  for (const b of $('camSeg').children) b.classList.toggle('on', b.dataset.cam === c);
  if (view && st.scene !== 'training' && st.scene !== 'space') {
    if (c === 'axo') {
      const [fx, fy, d] = st.focus;
      view.camKind = 'axo'; view.camera = view.persp; view.controls.enabled = true; view.groups.labels.visible = true;
      view.persp.position.set(fx + 6.5 * d, 13.5 * d, -(fy - 13.5 * d));
      view.controls.target.set(fx, 0, -fy); view.controls.update();
      view.setWallHeight(1.15);
    } else { view.m = models[st.policy]; view.setCamera(c); }
  }
  update();
}

const frameAt = (t) => { const f = st.run.frames, dt = f[1].t - f[0].t; let i = Math.min(f.length - 1, Math.max(0, Math.round(t / dt))); while (i > 0 && f[i].t > t) i--; return f[i]; };
const illumCache = new Map();
function nightIllum(lights, curtain) {
  const key = lights.map((L) => `${L.id}:${(L.dim ?? 1).toFixed(2)}`).join('|') + curtain + st.policy;
  if (!illumCache.has(key)) illumCache.set(key, lights.length ? illuminance(models[st.policy], lights, standardReceivers(models[st.policy]), { curtain, cell: 0.15 }) : null);
  return illumCache.get(key);
}

function stageSVG(width) {
  const m = models[st.policy], v = st.vis;
  if (st.cam === 'plan') return planSVG(m, { scene: st.scene, run: st.scene === 'morning' ? st.run : null, t: st.t, policy: st.policy, title: v.title });
  return st.scene === 'night'
    ? axoSVG(m, { night: true, lights: v.lights, curtain: st.policy === 'proposed', people: v.people, devices: st.policy === 'proposed', focus: 'ward', title: v.title, subtitle: v.subtitle, hud: v.hud, width, az: -58, el: 42, wallH: 1.0 })
    : axoSVG(m, { agents: v.agents, zones: v.zones, trail: v.trail, devices: st.policy === 'proposed', title: v.title, subtitle: v.subtitle, hud: v.hud, width });
}

function update() {
  const t = st.t, m = models[st.policy];
  $('time').value = t; $('tLabel').textContent = `${t.toFixed(1)} s`;
  const hud = [];
  const pol = st.policy === 'proposed' ? '本方案' : '原状';
  if (st.scene === 'night') {
    const f = frameAt(t);
    const devs = Object.fromEntries(m.devices.filter((d) => d.kind === 'light').map((d) => [d.id, d]));
    const lights = st.policy === 'baseline'
      ? (f.lights.L_pir_ceiling ? [{ ...baselineNightLight(), dim: 1 }] : [])
      : Object.entries(f.lights).filter(([, v]) => v > 0).map(([k, v]) => ({ ...devs[k], dim: v }));
    const E = nightIllum(lights.filter((L) => L.id !== 'L_bath'), st.policy === 'proposed');
    const eh = E ? E.bed2_head_h.total : 0, ev = E ? Math.max(E.bed2_eye_w.total, E.bed2_eye_s.total) : 0;
    hud.push(`老周（剧本）：${P[f.gt.zhou.posture]} · 陪护：${P[f.gt.carer.posture]}`);
    const need = ['edge', 'standing', 'walking'].includes(f.gt.zhou.posture);
    let Ef = 0;
    if (need) { const occ = occluders(m, { curtain: st.policy === 'proposed', bathDoorOpen: true }); const P = feetPoint(f.gt.zhou, m); for (const L of lights) Ef += (L.dim ?? 1) * directE(L, P, [0, 0, 1], occ); }
    if (need) hud.push(`老周足前地面照度 ${Ef.toFixed(2)} lx ${Ef >= A('E_path_min') ? '≥' : '<'} 有效阈值 ${A('E_path_min')} lx（阈值为假设）`);
    const ind = indirectUpperBound(lights.filter((L) => L.id !== 'L_bath').reduce((a, L) => a + L.flux * (L.dim ?? 1), 0), { rf: st.policy === 'proposed' ? A('pathFloorRefl') : A('floorRefl') }).E;
    hud.push(`2床床头（简化逐点）${eh < 0.01 ? '<0.01' : eh.toFixed(3)} lx + 间接光上限估算 ${ind.toFixed(3)} lx（限值 ${A('nightLimitHead')}；需 DIALux/实测）`);
    st.vis = { lights, people: f.gt, hud, title: `夜间起身 · ${pol} · t = ${t.toFixed(0)} s`, subtitle: NIGHT_VARIANTS[st.variant] };
    if (view) { view.setNightLights(lights, { curtain: st.policy === 'proposed' }); view.setNightPeople(f.gt); }
    $('truth').innerHTML = `剧本：${esc(NIGHT_VARIANTS[st.variant])}`;
    $('evidence').innerHTML = f.evidence.map((e) => `<div class="ev">${lvl(e.level)}<span class="k">${esc(e.key)}</span><span>${esc(e.text)}</span></div>`).join('');
    $('actTitle').textContent = '环境托底 · 回执';
    const names = st.policy === 'baseline' ? { L_pir_ceiling: '床尾区顶灯（PIR+定时，假设）' } : { L_underbed1: '1床床下地脚灯', L_path1: '床尾板下照灯', L_path2: '卫生间外踢脚灯', L_bath: '卫生间灯', L_underbed2: '2床床下地脚灯' };
    let act = Object.entries(names).map(([k, n]) => `<div class="row"><span>${n}</span><span class="pill ${f.lights[k] > 0 ? 'on' : 'off'}">${f.lights[k] > 0 ? `亮 ${Math.round(f.lights[k] * 100)}%` : '灭'}</span></div>`).join('');
    if (st.policy === 'proposed') {
      const R = { none: ['', '无待处理请求'], sent: ['sent', '已通知陪护（回执灯：琥珀）'], nurse: ['nurse', '陪护未回应 → 已通知护士站'], ack: ['ack', '陪护已回应：有人在来（回执灯：绿）'] }[f.receipt];
      act += `<div class="receipt"><span class="dot ${R[0]}"></span><span>老周床旁回执：${R[1]}</span></div>`;
    }
    $('actions').innerHTML = act;
    $('boardTitle').textContent = '提醒去向（护士站 / 陪护手环 / 维护）';
    $('board').innerHTML = f.alerts.length ? f.alerts.map((a) => `<div class="alert ${a.level}"><b>${esc(a.to)}</b> · ${esc(a.level)} · ${esc(a.text)}</div>`).join('') : '<span class="muted">无</span>';
    const log = st.policy === 'baseline' ? [] : st.run.log.filter((e) => e.t <= t);
    $('log').innerHTML = log.length ? log.slice(-14).map((e) => `<div><span class="t">${e.t.toFixed(1)}</span>${esc(e.msg)}</div>`).join('') : '<span class="muted">原状系统无事件记录</span>';
    $('chart').innerHTML = nightStrip(st.run, { t, width: Math.max(760, $('chart').clientWidth - 4) });
  } else if (st.scene === 'space') {
    const r = st.run, isBars = r.kind === 'bars';
    const lay = st.policy === 'proposed' ? (isBars ? 'T1 平行杠东移 0.40 m' : 'W1 2床床头柜东移') : (isBars ? 'T0 平行杠原位' : 'W0 原布局');
    $('svgStage').innerHTML = spaceSVG(m, r, { kind: r.kind, title: isBars ? `杠端停靠可达性 · ${lay}` : `1床床旁轮椅转移可达性 · ${lay}`, subtitle: isBars ? '轮椅能否从训练区门开到正对杠端的位姿（横向偏差 ≤0.15 m，航向 ≤7.5°）' : `轮椅从病房门开到老周${r.side === 'head' ? '床头侧（左手侧）' : '床尾侧（右手侧）'}、与床沿成 ${r.phi}° 的位姿，并留出陪护站位` });
    $('truth').innerHTML = '几何可达性是必要条件，不代表转移安全；转移方向、角度与陪护站位需治疗师确认并做 1:1 放样';
    $('evidence').innerHTML = [['M', '底模', '任务书 PDF 矢量'], ['I', '结果', r.found ? '可达' : '不可达'], ['I', '搜索规模', `${r.expanded} 个位姿`], ...(isBars ? [['I', '杠端净距', `西 ${r.gapWest} m / 东 ${r.gapEast} m`]] : [['I', '陪护站位', r.carer.free ? '与家具无冲突' : '与家具冲突']])].map(([l, k, v]) => `<div class="ev">${lvl(l)}<span class="k">${esc(k)}</span><span>${esc(v)}</span></div>`).join('');
    $('actTitle').textContent = '模型假设'; $('actions').innerHTML = '<div class="muted">轮椅 1.20×0.70 m，后轮轴距后缘 0.35 m；到位后移开脚踏按 0.95 m 核查；动作：前进/后退 0.10 m、绕后轮轴转向 7.5°；外扩 0.05 m；陪护站位 0.5×0.6 m</div>';
    $('boardTitle').textContent = '结论'; $('board').innerHTML = `<div class="alert ${r.found ? 'info' : 'gap'}">${r.found ? '可达（见图中路径与终止位姿）' : esc(r.reason)}</div>`;
    $('log').innerHTML = ''; $('chart').innerHTML = '';
  } else if (st.scene === 'training') {
    const r = st.run, f = r.frames[Math.min(r.frames.length - 1, Math.round(t / 0.1))];
    $('svgStage').innerHTML = trainingSVG(m, st.policy === 'proposed' ? r : null, t, { policy: st.policy, dock: r.dock, title: `康复训练区 · ${st.policy === 'proposed' ? 'T1 平行杠东移 0.40 m + 压力步道' : 'T0 原状'} · t = ${t.toFixed(1)} s` });
    $('truth').innerHTML = '步态数据为演示数据（脚本生成），不推断老周的真实步态与康复效果';
    const ev = st.policy === 'proposed' ? [['M', '压力步道', `${r.steps.filter((q) => q.t <= t).length} 个足印 · 连续记录${f.recording ? '中' : '未开始'}`], ['M', '扶杠力', `左 ${(f.loadL * 100).toFixed(0)}% / 右 ${(f.loadR * 100).toFixed(0)}% 体重`], ['I', '步长', f.lastStep ? `${f.lastStep.foot === 'L' ? '左' : '右'} ${(f.lastStep.lenMeas * 100).toFixed(1)} cm` : '—'], ['M', '暂停开关', f.state.startsWith('paused') ? '已按下' : '未按'], ...(r.pause && t >= r.pause.tAck ? [['C', '治疗师确认', `t=${r.pause.tAck} s`]] : [])] : [['—', '原状', '无传感，治疗师目测']];
    $('evidence').innerHTML = ev.map(([l, k, v]) => `<div class="ev">${lvl(l)}<span class="k">${esc(k)}</span><span>${esc(v)}</span></div>`).join('');
    $('actTitle').textContent = '暂停与确认';
    $('actions').innerHTML = st.policy === 'proposed' ? `<div class="row"><span>状态</span><b>${{ ready: '准备', walking: '记录中', pausedWaitAck: '已暂停 · 待治疗师确认', paused: '已暂停 · 治疗师在旁', done: '完成' }[f.state]}</b></div><div class="muted">暂停期间步道持续记录，片段打标、不计入步长统计；${st.variant === 'noAck' ? '对照：无需确认即可恢复' : '恢复前须治疗师确认'}</div>` : '<div class="muted">原状：暂停靠口头沟通</div>';
    $('boardTitle').textContent = '训练记录（治疗师确认后存档）';
    $('board').innerHTML = st.policy === 'proposed' ? `<div class="alert info">步数 ${r.summary.nSteps} · 左 ${(r.summary.meanL * 100).toFixed(1)} cm / 右 ${(r.summary.meanR * 100).toFixed(1)} cm · SI ${r.summary.SI}% · 暂停 ${r.summary.pauseDur} s</div>` : '<span class="muted">纸质记录</span>';
    $('log').innerHTML = (st.policy === 'proposed' ? r.events.filter((e) => e.t <= t) : []).slice(-12).map((e) => `<div><span class="t">${e.t.toFixed(1)}</span><b>${esc(e.who)}</b> ${esc(e.msg)}</div>`).join('');
    $('chart').innerHTML = st.policy === 'proposed' ? stepChart(r, t, { width: Math.max(760, $('chart').clientWidth - 4) }) : '';
  } else {
    const f = frameAt(t), run = st.run;
    const ag = Object.fromEntries(f.agents.map((a) => [a.id, a]));
    const r = ag.robot;
    const claimsNow = st.policy === 'proposed' ? f.claims.filter((c) => t >= c.w[0] && t <= c.w[1]) : [];
    const trail = run.frames.filter((q, i) => i % 5 === 0 && q.t <= t).map((q) => { const a = q.agents.find((z) => z.id === 'wc'); return obb(a.x, a.y, A('wcUnitL'), 0.7, a.h); });
    hud.push(`机器人：${r.moving ? '行驶' : r.wait > 0 ? '停车' : '待命'}　轮椅：${ag.wc.moving ? '行进' : ag.wc.wait > 0 ? '等待' : '—'}　护士：${!ag.nurse.active ? '在护士站' : ag.nurse.moving ? '赶往2床' : ag.nurse.wait > 0 ? '受阻' : '在2床'}`);
    if (run.metrics.deadlock && t >= run.metrics.deadlock.t) hud.push(`僵持：${run.metrics.deadlock.who.join('、')}（需人工介入）`);
    st.vis = { agents: f.agents, zones: claimsNow, trail, hud, title: `早 8 点 · ${pol} · t = ${t.toFixed(1)} s`, subtitle: `${CASES[run.caseId].label} · 机器人目的地：${run.dest === 'ward' ? '病房门口' : '护士站内 D1'}` };
    if (view) { view.setAgents(f, run); view.setZones(claimsNow); view.setTrail(trail); }
    $('truth').innerHTML = `${esc(CASES[run.caseId].label)} · 机器人目的地：${run.dest === 'ward' ? '病房门口' : '护士站内 D1'} · 2床按铃 t=${run.tCall}s`;
    const ev = [];
    if (st.policy === 'proposed') ev.push(['C', '转运事件', '陪护按"出发训练"（t=−3 s）']);
    if (t >= run.tCall) ev.push(['C', '2床呼叫', '患者按铃（高优先级）']);
    const H = handoverTimeline(run, { confirmed: st.confirmAt !== null, confirmAt: st.confirmAt, horizon: t });
    const nurseFree = H.nurseFree ?? Infinity;
    if (t >= run.tCall) ev.push(['I', '护士状态', t < nurseFree ? '响应呼叫中（呼叫系统 + 位置）' : '待命']);
    ev.push(['M', '机器人', `x=${r.x.toFixed(2)} y=${r.y.toFixed(2)} ${r.moving ? '行驶' : '停'}`]);
    for (const c of (st.policy === 'proposed' ? f.claims : [])) ev.push(['I', '门前预约', `${{ wardDoor: '病房门前', nurseDoor: '护士站门前', trainDoor: '训练区门前', nurseThroat: '护士站门洞' }[c.zid]} → ${c.by === 'wc' ? '转运' : '护士'} ${Math.max(0, c.w[0]).toFixed(0)}–${c.w[1].toFixed(0)} s`]);
    $('evidence').innerHTML = ev.map(([l, k, v]) => `<div class="ev">${lvl(l)}<span class="k">${esc(k)}</span><span>${esc(v)}</span></div>`).join('');
    $('actTitle').textContent = '药品交接闭环（药房看板）';
    const ho = H.events;
    const robotArr = run.metrics.agents.robot.arrive;
    const pharm = st.policy === 'baseline'
      ? (robotArr !== null && t >= robotArr ? '已送达（是否签收：未知）' : '运送中')
      : ho.some((e) => e.who === '药房') ? '已签收（签收人/时间/条码已回传）' : ho.some((e) => e.who === '机器人') ? `到达未签收 ${Math.max(0, t - robotArr).toFixed(0)} s` : '运送中';
    const preOk = H.pre.filter((p) => !p.manual).every((p) => p.ok) && H.nurseAtRobot !== null && t >= H.nurseAtRobot;
    const preHtml = H.pre.map((p) => `<div class="pre"><span class="${p.ok && (!p.manual || st.confirmAt !== null) ? 'ok' : 'no'}">${p.ok && (!p.manual || st.confirmAt !== null) ? '✔' : '○'}</span> ${esc(p.text)}</div>`).join('');
    const btn = st.policy === 'proposed' ? `<button class="signbtn" id="signBtn" ${preOk && st.confirmAt === null ? '' : 'disabled'}>${H.signed !== null ? '已签收（人工确认）' : '护士刷工牌签收'}</button>` : '';
    $('actions').innerHTML = `<div class="row"><span>订单状态</span><b>${pharm}</b></div><div class="muted" style="margin:4px 0 2px">签收前置条件</div>${preHtml}${btn}` + ho.map((e) => `<div class="alert ${e.level}"><b>${e.t === null ? '—' : e.t.toFixed(0) + ' s'} · ${esc(e.who)}</b> ${esc(e.msg)}</div>`).join('');
    const sb = $('signBtn'); if (sb) sb.onclick = () => { st.confirmAt = st.t; update(); };
    $('boardTitle').textContent = '护士站看板（分级）';
    const board = [];
    if (t >= run.tCall && t < nurseFree) board.push(['高', '2床呼叫 · 声音 + 门灯 + 手环']);
    if (robotArr !== null && t >= robotArr && H.signed === null) board.push(st.policy === 'baseline' ? ['mixed', '机器人蜂鸣"请取药"（与呼叫同级、同通道）'] : [t < nurseFree ? 'info' : '中', t < nurseFree ? '送药待签收（信息级，延后推送）' : '药品待签收（已推送）']);
    $('board').innerHTML = board.length ? board.map(([l, x]) => `<div class="alert ${l}">${esc(x)}</div>`).join('') : '<span class="muted">无</span>';
    $('log').innerHTML = run.events.filter((e) => e.t <= t).slice(-14).map((e) => `<div><span class="t">${e.t.toFixed(1)}</span><b>${esc(e.who)}</b> ${esc(e.msg)}</div>`).join('');
    $('chart').innerHTML = xtChart(run, { t, width: Math.max(760, $('chart').clientWidth - 4) });
  }
  const svgScene = st.scene === 'space' || st.scene === 'training';
  $('hud').innerHTML = view && !svgScene ? hud.map((h) => `<div class="tag ${st.scene === 'night' ? 'night' : ''}">${esc(h)}</div>`).join('') : '';
  if (svgScene) return;
  if (view) view.render();
  else $('three').innerHTML = stageSVG(1400);
}

// ---------- 交互 ----------
$('sceneTabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.scene = b.dataset.scene; for (const x of $('sceneTabs').children) x.classList.toggle('on', x === b); st.t = 0; rebuild(); };
$('policySeg').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.policy = b.dataset.policy; for (const x of $('policySeg').children) x.classList.toggle('on', x === b); rebuild(); };
$('camSeg').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; setCam(b.dataset.cam); };
$('variantSel').onchange = (e) => { st.variant = e.target.value; rebuild(); };
$('callSel').onchange = (e) => { st.tCall = +e.target.value; rebuild(); };
$('time').oninput = (e) => { st.t = +e.target.value; update(); };
$('speed').onchange = (e) => { st.speed = +e.target.value; };
let animationId;
function stopPlayback() {
  cancelAnimationFrame(animationId);
  st.playing = false;
  $('play').textContent = '▶';
}
$('play').onclick = () => {
  if (st.playing) return stopPlayback();
  if (st.t >= st.T) st.t = 0;
  st.playing = true;
  $('play').textContent = '❚❚';
  loop(performance.now());
};
function loop(prev) {
  animationId = requestAnimationFrame((now) => {
    st.t = Math.min(st.T, st.t + ((now - prev) / 1000) * st.speed);
    update();
    if (st.t >= st.T) stopPlayback();
    else loop(now);
  });
}

const stamp = () => `${st.scene}_${st.policy}_${st.variant}_t${Math.round(st.t)}`;
function planOf() { return planSVG(models[st.policy], { scene: st.scene, run: st.scene === 'morning' ? st.run : null, t: st.t, policy: st.policy, title: st.scene === 'night' ? `病房夜间：设备布置与如厕路径（${st.policy === 'proposed' ? '本方案' : '原状'}）` : `早 8 点：运动轨迹、组合单元扫掠包络与门前区段（${st.policy === 'proposed' ? '本方案' : '原状'}，t=${st.t.toFixed(0)} s）` }); }
async function exportSet(prefix) {
  const out = [];
  if (view && st.cam !== 'plan') out.push(await save(`${prefix}_3d.png`, await view.exportPNG('', 2)));
  const axo = st.cam === 'plan' ? null : stageSVG(1600);
  if (axo) { out.push(await save(`${prefix}_axo.svg`, new Blob([axo], { type: 'image/svg+xml' }))); out.push(await save(`${prefix}_axo.png`, await svgToPngBlob(axo, 1.5))); }
  const plan = planOf();
  out.push(await save(`${prefix}_plan.svg`, new Blob([plan], { type: 'image/svg+xml' }))); out.push(await save(`${prefix}_plan.png`, await svgToPngBlob(plan, 2)));
  const ch = st.scene === 'night' ? nightStrip(st.run, { t: st.t, width: 1200 }) : xtChart(st.run, { t: st.t, width: 1200 });
  out.push(await save(`${prefix}_chart.svg`, new Blob([ch], { type: 'image/svg+xml' }))); out.push(await save(`${prefix}_chart.png`, await svgToPngBlob(ch, 2)));
  return out;
}
async function exportSvg(name, svg, scale) {
  await save(name + '.svg', new Blob([svg], { type: 'image/svg+xml' }));
  await save(name + '.png', await svgToPngBlob(svg, scale));
}
function bindExport(id, fn) {
  $(id).onclick = () => fn().then(() => { $('exportStatus').textContent = '已导出'; })
    .catch((error) => { $('exportStatus').textContent = '导出未全部完成：' + error.message; });
}
bindExport('exp3d', async () => {
  if (st.scene === 'space' || st.scene === 'training') {
    await exportSvg('view_' + stamp(), $('svgStage').querySelector('svg').outerHTML, 1.5);
    return;
  }
  if (view) await save('view_' + stamp() + '_' + st.cam + '.png', await view.exportPNG('', 2));
  await exportSvg('axo_' + stamp(), stageSVG(1600), 1.5);
});
bindExport('expPlan', () => exportSvg('plan_' + stamp(), planOf(), 2));
bindExport('expChart', () => exportSvg('chart_' + stamp(), $('chart').querySelector('svg').outerHTML, 2));

// 供自动化导出与复核
window.__app = {
  st, models, update, rebuild, setCam, hasWebGL: !!view,
  set({ scene, policy, variant, t, cam }) {
    if (scene) { st.scene = scene; for (const x of $('sceneTabs').children) x.classList.toggle('on', x.dataset.scene === scene); }
    if (policy) { st.policy = policy; for (const x of $('policySeg').children) x.classList.toggle('on', x.dataset.policy === policy); }
    if (variant) st.variant = variant;
    if (cam) st.cam = cam;
    rebuild();
    if (t !== undefined) { st.t = t; update(); }
  },
  exportSet,
};
rebuild();
