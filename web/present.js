// 汇报演示模式：改造前 / 改造后同视角、同时间、同初始条件同步对照；关键事件跳转、一键播放；少编码、少文字。
// 与分析模式共用 src/core（同一份仿真与几何代码），只是换了更明亮、可读的表现方式。
import { buildModel, A } from '../src/core/model.js';
import { runNight, nightMetrics } from '../src/core/night.js';
import { runMorning, handoverTimeline, CASES } from '../src/core/corridor.js';
import { baselineNightLight, illuminance, standardReceivers, indirectUpperBound } from '../src/core/lighting.js';
import { bedsideCheck, barEndCheck } from '../src/core/space.js';
import { trainingSession } from '../src/core/training.js';
import { obb } from '../src/core/geom.js';
import { axoSVG } from './axo2d.js';
import { trainingSVG, spaceSVG } from './train2d.js';
import { svgToPngBlob } from './charts.js';

const $ = (id) => document.getElementById(id);
const baseline = await (await fetch('../model/baseline.json')).json();
let SENS = null;
try { const r = await fetch('../exports/sensitivity.json'); if (r.ok) SENS = await r.json(); } catch { /* 可选 */ }
const MB = buildModel(baseline, ['W0', 'T0']), MP = buildModel(baseline, ['W1', 'T1']);
const P = { lying: '卧床', edge: '坐在床沿', standing: '站立', walking: '行走', bath: '在卫生间', chair: '在陪护椅' };
const W = 1000;
const ROUTE = [[2.45, 4.25], [2.55, 4.0], [2.7, 3.0], [2.75, 1.4], [2.45, 1.2]];
const fmt = (v, d = 1) => (v === null || v === undefined ? '—' : (+v).toFixed(d));

// ---------------- 场景定义 ----------------
const SCENES = {
  night: {
    claim: '夜里老周坐起等人扶：改造前需要光时常常是黑的，陪护走动反而开灯；改造后<b>低位暖光只照老周脚下</b>，30 s 内<b>静默通知陪护</b>，回执灯告诉他"有人在来"。',
    note: '剧本、传感器数据均为模拟；照度为简化逐点模型（直射 + 地面一次反射），2 床床头另给出间接光上限估算，正式数值以 DIALux 与现场照度计实测为准。',
    init() {
      const A_ = runNight(MB, { variant: 'main', controller: 'pir' }), B_ = runNight(MP, { variant: 'main', controller: 'proposed' });
      const mA = nightMetrics(A_, MB), mB = nightMetrics(B_, MP);
      const devs = Object.fromEntries(MP.devices.filter((d) => d.kind === 'light').map((d) => [d.id, d]));
      // 间接光估算：取剧本中路径灯同时开启的最大总光通量（不含卫生间灯），地面按路径带深色哑光
      const flux = Math.max(...B_.frames.map((f) => Object.entries(f.lights).filter(([k]) => k !== 'L_bath').reduce((s, [k, v]) => s + v * devs[k].flux, 0)));
      const ind = indirectUpperBound(flux, { rf: A('pathFloorRefl') }).E;
      const indA = indirectUpperBound(baselineNightLight().flux).E;
      const eA = illuminance(MB, [baselineNightLight()], standardReceivers(MB), { curtain: false }).bed2_head_h.total;
      this.d = { A_, B_, mA, mB, devs, ind, indA, eA, T: A_.T };
      this.events = [[30, '陪护起身走过床尾'], [150, '老周坐到床沿'], [180, '30 s：静默通知陪护'], [240, '升级护士站'], [250, '陪护回应'], [270, '起身行走'], [296, '进入卫生间'], [430, '回到床上']];
      this.T = A_.T;
    },
    render(t) {
      const { A_, B_, devs } = this.d;
      const fr = (run) => run.frames[Math.min(run.frames.length - 1, Math.round(t / 0.5))];
      const fa = fr(A_), fb = fr(B_);
      const la = fa.lights.L_pir_ceiling ? [{ ...baselineNightLight(), dim: 1 }] : [];
      const lb = Object.entries(fb.lights).filter(([, v]) => v > 0).map(([k, v]) => ({ ...devs[k], dim: v }));
      const common = { night: true, present: true, focus: 'ward', az: -58, el: 42, wallH: 1.0, width: W };
      const va = axoSVG(MB, { ...common, lights: la, curtain: false, people: fa.gt, devices: false });
      const vb = axoSVG(MP, { ...common, lights: lb, curtain: true, people: fb.gt, devices: true, route: ['edge', 'standing', 'walking'].includes(fb.gt.zhou.posture) ? ROUTE : null });
      const rc = { none: '', sent: ' · 已静默通知陪护', nurse: ' · 已升级护士站', ack: ' · 回执灯绿："有人在来"' }[fb.receipt];
      const lbn = lb.length ? ' · ' + lb.map((L) => ({ L_underbed1: '床下灯', L_path1: '床尾灯', L_path2: '踢脚灯', L_bath: '卫生间灯', L_underbed2: '2床床下灯' }[L.id])).join('、') : ' · 灯灭';
      return { va, vb, sa: `老周${P[fa.gt.zhou.posture]} · ${la.length ? '顶灯亮（PIR 定时）' : '全暗'}`, sb: `老周${P[fb.gt.zhou.posture]}${lbn}${rc}` };
    },
    kpis() {
      const { mA, mB, ind, indA, eA } = this.d;
      return {
        a: [['需要光时照度不足', `${fmt(mA.darkWhileNeeded_s, 0)} s`, 'bad', `足前地面 <${A('E_path_min')} lx（阈值为假设）`], ['仅因陪护走动而开灯', `${fmt(mA.litForCarerOnly_s, 1)} s`, 'bad', '会打扰 2 床浅眠患者'], ['2 床床头照度', `${fmt(eA + indA, 1)} lx`, 'bad', `直射 ${fmt(eA, 2)} + 间接估算 ${fmt(indA, 2)}；限值 ${A('nightLimitHead')}`], ['坐起求助', '无回应', 'bad', '老周说话费力']],
        b: [['需要光时照度不足', `${fmt(mB.darkWhileNeeded_s, 0)} s`, mB.darkWhileNeeded_s === 0 ? 'good' : 'neutral', `0.5 / 1 / 2 lx 阈值：${fmt(mB.darkByEmin[0.5], 0)} / ${fmt(mB.darkByEmin[1], 0)} / ${fmt(mB.darkByEmin[2], 0)} s`], ['仅因陪护走动而开灯', `${fmt(mB.litForCarerOnly_s, 1)} s`, 'good', '床体称重 + 轨迹来源判断'], ['2 床床头照度', `≈${fmt(ind, 2)} lx`, ind < A('nightLimitHead') ? 'good' : 'bad', `直射 <0.01 + 间接估算；估算值，须 DIALux/实测`], ['坐起求助', '30 s 通知', 'good', '60 s 未回应升级护士站']],
      };
    },
  },
  morning: {
    claim: '早 8 点三方在 2.4 m 走廊交汇：改造前机器人停在病房门口等签收，<b>护士被堵、出现僵持</b>；改造后机器人<b>进护士站 D1 交接</b>、为转运让行，签收须护士<b>人工确认</b>。',
    note: '确定性运动学情景（几何足迹 + 规则），改造前后使用同一机器人初始位置与同一呼叫时刻；速度、安全距离为可调假设。',
    caseId: 'A', tCall: 3,
    init() {
      const A_ = runMorning(MB, { policy: 'none', dest: 'ward', caseId: this.caseId, tCall: this.tCall, T: 90 });
      const B_ = runMorning(MP, { policy: 'proposed', dest: 'dock', caseId: this.caseId, tCall: this.tCall, T: 90 });
      const hA = handoverTimeline(A_), hB = handoverTimeline(B_);
      this.d = { A_, B_, hA, hB };
      const ev = [[-3 + 3, '转运出发（陪护按"出发训练"）'], [this.tCall, '2 床按铃']];
      const first = (run, re) => run.events.find((e) => re.test(e.msg));
      const rb = first(B_, /让行|倒车/); if (rb) ev.push([rb.t, '机器人让行']);
      const nb = B_.metrics.agents.nurse.arrive; if (nb !== null) ev.push([nb, '护士到达 2 床']);
      const rbA = B_.metrics.agents.robot.arrive; if (rbA !== null) ev.push([rbA, '机器人停入 D1']);
      if (A_.metrics.deadlock) ev.push([A_.metrics.deadlock.t, '改造前：僵持']);
      this.events = ev.filter(([t]) => t >= 0).sort((a, b) => a[0] - b[0]);
      this.T = Math.ceil(Math.max(A_.frames.at(-1).t, B_.frames.at(-1).t, 40));
      CLAIMSTEXT.morning = `情景：${CASES[this.caseId].label}；2 床呼叫 t=${this.tCall} s（改造前后相同）`;
    },
    render(t) {
      const { A_, B_ } = this.d;
      const fr = (run) => { const f = run.frames; let i = Math.min(f.length - 1, Math.round(t / 0.2)); while (i > 0 && f[i].t > t) i--; return f[i]; };
      const fa = fr(A_), fb = fr(B_);
      const trail = (run) => run.frames.filter((q, i) => i % 5 === 0 && q.t <= t).map((q) => { const a = q.agents.find((z) => z.id === 'wc'); return obb(a.x, a.y, A('wcUnitL'), 0.7, a.h); });
      const common = { present: true, focus: 'corridor', width: W };
      const va = axoSVG(MB, { ...common, agents: fa.agents, trail: trail(A_), devices: false });
      const vb = axoSVG(MP, { ...common, agents: fb.agents, trail: trail(B_), zones: fb.claims.filter((c) => t >= c.w[0] && t <= c.w[1]), devices: true });
      const ag = (f) => Object.fromEntries(f.agents.map((a) => [a.id, a]));
      const a = ag(fa), b = ag(fb);
      const nurse = (x, run) => !x.nurse.active ? '护士在站内' : x.nurse.done ? '护士在 2 床' : x.nurse.gate ? '护士稍候（门灯）' : x.nurse.wait > 0.5 ? '护士受阻' : '护士赶往 2 床';
      const robot = (x) => x.robot.done ? '机器人已停靠' : x.robot.reversing ? '机器人倒车让行' : x.robot.moving ? '机器人行驶' : x.robot.wait > 0.3 ? '机器人停车' : '机器人待命';
      const dl = A_.metrics.deadlock && t >= A_.metrics.deadlock.t ? ' · 僵持' : '';
      return { va, vb, sa: `${robot(a)} · ${nurse(a, A_)}${dl}`, sb: `${robot(b)} · ${nurse(b, B_)}` };
    },
    kpis() {
      const { A_, B_, hA, hB } = this.d;
      const na = A_.metrics.agents.nurse, nb = B_.metrics.agents.nurse;
      const sens = SENS ? SENS.summary : null;
      return {
        a: [['护士受阻', `${fmt(na.waitTotal - na.gateWait)} s`, na.waitTotal > 1 ? 'bad' : 'good', na.arrive === null ? '未能到达 2 床' : `到达 ${fmt(na.arrive)} s`], ['僵持', A_.metrics.deadlock ? '发生' : '无', A_.metrics.deadlock ? 'bad' : 'good', '需人工介入'], ['签收', hA.signed === null ? '无法完成' : `${fmt(hA.signed, 0)} s`, hA.signed === null ? 'bad' : 'neutral', '门口取药，无身份记录'], ['140 种初始条件', sens ? `僵持 ${sens.none.deadlock}` : '—', 'bad', '位置 × 呼叫时刻']],
        b: [['护士受阻', `${fmt(nb.waitTotal - nb.gateWait)} s`, nb.waitTotal - nb.gateWait > 1 ? 'bad' : 'good', nb.gateWait > 0 ? `门灯提示稍候 ${fmt(nb.gateWait)} s（有界）` : `到达 ${fmt(nb.arrive)} s`], ['僵持', B_.metrics.deadlock ? '发生' : '无', B_.metrics.deadlock ? 'bad' : 'good', `机器人让行 ${fmt(B_.metrics.agents.robot.holdTotal)} s`], ['签收', hB.signed === null ? '未满足条件' : `${fmt(hB.signed, 0)} s`, 'good', '前置条件 + 刷工牌人工确认'], ['140 种初始条件', sens ? `僵持 ${sens.proposed.deadlock}` : '—', sens && sens.proposed.deadlock === 0 ? 'good' : 'neutral', sens ? `门灯稍候最长 ${fmt(sens.proposed.maxGate)} s` : '运行敏感性页面生成']],
      };
    },
  },
  transfer: {
    claim: '床旁轮椅转移：在 1.83 m 床间距内，轮椅<b>能否真正开到</b>老周左手侧（床头侧）45° 斜置位姿，并给陪护留出<b>正前方扶持站位</b>。',
    note: '离散位姿搜索（前进/后退 0.10 m、绕后轮轴转向 7.5°、足迹外扩 0.05 m）。坐位靠床尾（y=4.25）时两种布局都可行；此处展示坐位 y=4.60。结果对陪护站位假设敏感，需治疗师确认并做 1:1 胶带放样。',
    init() {
      const A_ = bedsideCheck(MB, { side: 'head', phi: 45, seatY: 4.6 }), B_ = bedsideCheck(MP, { side: 'head', phi: 45, seatY: 4.6 });
      this.d = { A_, B_ };
      const n = Math.max(A_.path?.length ?? 1, B_.path?.length ?? 1);
      this.T = 14; this.nPath = n;
      this.events = [[0, '从病房门进入'], [5, '在床间通道内调整'], [11, '到位：移开脚踏'], [13, '陪护站到正前方']];
    },
    render(t) {
      const { A_, B_ } = this.d;
      const k = (r) => r.path ? Math.min(r.path.length - 1, Math.floor((t / 11) * (r.path.length - 1))) : null;
      const va = spaceSVG(MB, A_, { kind: 'bedside', width: W, upto: A_.found ? k(A_) : null, ghost: B_.found && t >= 11 ? B_.goal : null });
      const vb = spaceSVG(MP, B_, { kind: 'bedside', width: W, upto: B_.found ? k(B_) : null });
      const st = (r) => !r.found ? '轮椅无法到达目标位姿' : t < 11 ? '轮椅行进中' : '已到位 · 陪护站位无冲突';
      return { va, vb, sa: st(A_), sb: st(B_) };
    },
    kpis() {
      const { A_, B_ } = this.d;
      const c = (r) => [['轮椅到位', r.found ? '可达' : '不可达', r.found ? 'good' : 'bad', '45° 斜置，坐位 y=4.60'], ['陪护站位', r.carer.free ? '可留出' : '冲突', r.carer.free ? 'good' : 'bad', '0.5 × 0.6 m 正前方'], ['床间距', `${(MP.furniture.bed2.x0 - MP.furniture.bed1.x1).toFixed(2)} m`, 'neutral', '两种布局相同']];
      return { a: [...c(A_), ['改动', '—', 'neutral', '原布局']], b: [...c(B_), ['改动', '移床头柜', 'good', '2 床床头柜移到其东侧']] };
    },
  },
  training: {
    claim: '平行杠训练：改造前轮椅<b>无法正对杠端停靠</b>、步态靠目测；改造后杠整体东移 0.40 m（<b>长度不变</b>），压力步道<b>自动算步长</b>，双手扶杠时<b>左手拇指即可暂停</b>，恢复须治疗师确认。',
    note: '步态数据为脚本生成的演示数据，只检验"测量—计算—交互"链条，不推断老周的真实步态，也不评价康复效果；步长目标带由治疗师设定。',
    init() {
      const sA = trainingSession(MB), sB = trainingSession(MP);
      this.d = { sA, sB, dA: barEndCheck(MB, { end: 'west' }), dB: barEndCheck(MP, { end: 'west' }) };
      this.T = Math.ceil(sB.tEnd + 1);
      this.events = [[2, '开始训练'], [sB.pause.tStart, '左手按键暂停'], [sB.pause.tAck, '治疗师确认'], [sB.pause.tResume, '恢复计步'], [sB.tEnd, '记录确认存档']];
    },
    render(t) {
      const { sA, sB, dA, dB } = this.d;
      const va = trainingSVG(MB, sA, t, { policy: 'baseline', dock: dA, compact: true, width: W });
      const vb = trainingSVG(MP, sB, t, { policy: 'proposed', dock: dB, compact: true, width: W });
      const f = sB.frames[Math.min(sB.frames.length - 1, Math.round(t / 0.1))];
      const s = { ready: '准备', walking: '行走 · 步道记录中', pausedWaitAck: '已暂停 · 等治疗师确认', paused: '已暂停 · 治疗师在旁', done: '完成 · 待治疗师确认记录' }[f.state];
      return { va, vb, sa: '治疗师目测、手记', sb: s };
    },
    kpis() {
      const { sB, dA, dB } = this.d, S = sB.summary;
      return {
        a: [['轮椅正对杠端', dA.found ? '可以' : '不可以', dA.found ? 'good' : 'bad', `杠端净距 ${dA.gapWest} m`], ['步长数据', '无', 'bad', '目测'], ['暂停方式', '口头', 'bad', '老周说话费力'], ['训练记录', '纸质', 'neutral', '']],
        b: [['轮椅正对杠端', dB.found ? '可以' : '不可以', dB.found ? 'good' : 'bad', `杠端净距 ${dB.gapWest} m · 杠长不变`], ['步长（演示）', `${fmt(S.meanL * 100)} / ${fmt(S.meanR * 100)} cm`, 'neutral', `左 / 右 · SI ${S.SI}% · 误差 ≤${fmt(S.maxAbsErr * 100, 2)} cm`], ['暂停方式', '左手按键', 'good', '恢复须治疗师确认'], ['训练记录', '自动 + 确认', 'good', '暂停片段打标、不计入统计']],
      };
    },
  },
};
const CLAIMSTEXT = {};

// ---------------- 播放与渲染 ----------------
const st = { scene: 'night', t: 0, playing: false, speed: 4, lastDraw: 0 };
function sc() { const s = SCENES[st.scene]; if (!s.d) s.init(); return s; }
function kpiHTML(list) { return list.map(([k, v, c, n]) => `<div class="kpi"><div class="k">${k}</div><div class="v ${c}">${v}</div><div class="n">${n ?? ''}</div></div>`).join(''); }
function draw() {
  const s = sc(), r = s.render(st.t);
  $('vA').innerHTML = r.va; $('vB').innerHTML = r.vb; $('stA').textContent = r.sa; $('stB').textContent = r.sb;
  $('time').value = st.t; $('tlab').textContent = `${st.t.toFixed(1)} s`;
  for (const c of $('chips').children) c.classList.toggle('past', +c.dataset.t <= st.t);
}
function setScene(name) {
  st.scene = name; st.t = 0; st.playing = false; $('play').textContent = '▶';
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.s === name);
  const s = sc();
  $('claim').innerHTML = s.claim + (CLAIMSTEXT[name] ? `<span style="color:#5a6873;font-size:13px;margin-left:8px">${CLAIMSTEXT[name]}</span>` : '');
  $('note').textContent = s.note;
  $('time').max = s.T;
  $('chips').innerHTML = s.events.map(([t, txt]) => `<button class="chip" data-t="${t}"><span class="t">${(+t).toFixed(0)}s</span>${txt}</button>`).join('');
  const k = s.kpis(); $('kA').innerHTML = kpiHTML(k.a); $('kB').innerHTML = kpiHTML(k.b);
  draw();
}
function loop(prev) {
  if (!st.playing) return;
  requestAnimationFrame((now) => {
    const s = sc();
    st.t = Math.min(s.T, st.t + ((now - prev) / 1000) * st.speed);
    if (now - st.lastDraw > 70 || st.t >= s.T) { draw(); st.lastDraw = now; }
    if (st.t >= s.T) { st.playing = false; $('play').textContent = '▶'; return; }
    loop(now);
  });
}
$('tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) setScene(b.dataset.s); };
$('chips').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; st.t = +b.dataset.t; draw(); };
$('time').oninput = (e) => { st.t = +e.target.value; draw(); };
$('speed').onchange = (e) => { st.speed = +e.target.value; };
$('play').onclick = () => { const s = sc(); if (st.t >= s.T) st.t = 0; st.playing = !st.playing; $('play').textContent = st.playing ? '❚❚' : '▶'; if (st.playing) loop(performance.now()); };
document.addEventListener('keydown', (e) => { if (e.key === ' ') { e.preventDefault(); $('play').click(); } if (e.key === 'ArrowRight') { st.t = Math.min(sc().T, st.t + 5); draw(); } if (e.key === 'ArrowLeft') { st.t = Math.max(0, st.t - 5); draw(); } });

async function exportFrame(prefix = `${st.scene}_t${Math.round(st.t)}`) {
  const out = [];
  for (const [side, id] of [['before', 'vA'], ['after', 'vB']]) {
    const svg = $(id).querySelector('svg').outerHTML;
    let blob; try { blob = await svgToPngBlob(svg, 1.6); } catch { blob = new Blob([svg], { type: 'image/svg+xml' }); }
    const name = `present_${prefix}_${side}.${blob.type.includes('png') ? 'png' : 'svg'}`;
    let saved = false;
    try { const r = await fetch(`/api/save?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob }); saved = r.ok; } catch { /* 无服务器时改为下载 */ }
    if (!saved) { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); await new Promise((r) => setTimeout(r, 250)); }
    out.push(name);
  }
  return out;
}
$('exp').onclick = () => exportFrame();
window.__present = { setScene, set(scene, t) { if (scene && scene !== st.scene) setScene(scene); if (t !== undefined) { st.t = t; draw(); } }, exportFrame, st };
setScene('night');
