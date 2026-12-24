// 夜间场景：脚本化"真实活动" → 模拟传感器 → 控制器（原状 PIR 对照 / 本方案）→ 灯光、提醒、回执、证据。
// 重要：这里的传感器数据全部为模拟，只用于检验控制逻辑；不能据此宣称真实识别准确率。
import { A, ZONES } from './model.js';
import { inBox } from './geom.js';
import { directE, occluders, illuminance, standardReceivers, baselineNightLight } from './lighting.js';

export const DT = 0.5;
const W_ZHOU = 62, W_CARER = 60, W_BED2 = 70;   // kg，模拟参数

// ---------- 1. 剧本 ----------
// 关键帧：[t, x, y, posture]；posture: lying | edge | standing | walking | chair | bath
// 语义：t 时刻位于 (x,y)；相邻两帧任一为 walking 时其间线性移动，否则保持前一帧。
// edge = 坐于床沿。时间轴为压缩后的演示时间（秒）。
const BED1_EDGE = [2.0, 4.25];
const CHAIR = [5.55, 1.9];

function script(variant) {
  const zhou = [
    [0, 1.56, 4.7, 'lying'], [150, ...BED1_EDGE, 'edge'], [270, 2.45, 4.25, 'standing'],
    [272, 2.55, 4.0, 'walking'], [282, 2.7, 3.0, 'walking'], [292, 2.75, 1.4, 'walking'], [296, 1.4, 1.2, 'bath'],
    [396, 1.4, 1.2, 'bath'], [400, 2.75, 1.4, 'walking'], [410, 2.7, 3.0, 'walking'], [420, 2.5, 4.1, 'walking'],
    [425, ...BED1_EDGE, 'edge'], [430, 1.56, 4.7, 'lying'],
  ];
  const stand1 = variant === 'carerOnBed' ? [[46, 2.05, 4.0, 'edge'], [58, 2.05, 4.0, 'edge']]   // 陪护坐到1床床沿（已知混淆情形）
                                          : [[46, 2.6, 4.0, 'standing'], [58, 2.6, 4.0, 'standing']];
  const carer = [
    [0, ...CHAIR, 'chair'], [28, ...CHAIR, 'chair'], [30, 5.3, 2.4, 'walking'], [36, 4.6, 3.3, 'walking'], [42, 3.2, 3.35, 'walking'],
    ...stand1, [60, 3.2, 3.35, 'walking'], [68, 5.0, 3.0, 'walking'], [75, ...CHAIR, 'chair'],
    [248, ...CHAIR, 'chair'], [250, 5.3, 2.4, 'walking'], [262, 2.6, 4.5, 'standing'], [270, 2.6, 4.5, 'standing'],
    [272, 2.75, 4.0, 'walking'], [282, 2.95, 3.0, 'walking'], [292, 2.95, 1.5, 'walking'], [296, 2.95, 1.2, 'standing'],
    [396, 2.95, 1.2, 'standing'], [400, 2.95, 1.6, 'walking'], [420, 2.7, 4.6, 'standing'], [430, 2.7, 4.6, 'standing'],
    [434, 3.4, 3.3, 'walking'], [442, 5.0, 2.8, 'walking'], [448, ...CHAIR, 'chair'],
  ];
  const bed2 = [[0, 4.51, 4.7, 'lying']];
  const acks = [{ t: 250, who: 'carer', what: 'ack' }];
  const faults = {
    radarOff: variant === 'radarOff' ? [[278, 330]] : [],
    bedStale: variant === 'bedStale' ? [[100, 130]] : [],
  };
  return { zhou, carer, bed2, acks, faults, T: 520 };
}

function sample(keys, t) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1][0] <= t) i++;
  const k = keys[i], n = keys[i + 1];
  if (!n || (k[3] !== 'walking' && n[3] !== 'walking')) return { x: k[1], y: k[2], posture: k[3] };
  const f = (t - k[0]) / (n[0] - k[0]);
  return { x: k[1] + f * (n[1] - k[1]), y: k[2] + f * (n[2] - k[2]), posture: 'walking' };
}

const SCRIPTS = {};
export function groundTruth(variant, t) {
  const s = (SCRIPTS[variant] ??= script(variant));
  return { zhou: sample(s.zhou, t), carer: sample(s.carer, t), bed2pt: sample(s.bed2, t) };
}
export const NIGHT_VARIANTS = {
  main: '主剧本：陪护走过床尾 → 老周床边坐等人扶 → 陪护扶去卫生间 → 返回',
  carerOnBed: '混淆：陪护坐到1床床沿',
  radarOff: '故障：病房雷达中断（278–330 s）',
  bedStale: '故障：1床称重数据中断 30 s',
};

// ---------- 2. 传感器模型 ----------
function within(t, ranges) { return ranges.some(([a, b]) => t >= a && t < b); }

function bedOf(p, m) {
  for (const k of ['bed1', 'bed2']) {
    const r = m.furniture[k];
    if (p.x >= r.x0 - 0.15 && p.x <= r.x1 + 0.15 && p.y >= r.y0 && p.y <= r.y1 && (p.posture === 'lying' || p.posture === 'edge')) return k;
  }
  return null;
}

export function sensors(m, s, t, gt) {
  const people = [['zhou', W_ZHOU, gt.zhou], ['carer', W_CARER, gt.carer], ['bed2pt', W_BED2, gt.bed2pt]];
  const bed = { bed1: { load: 0, mx: 0 }, bed2: { load: 0, mx: 0 } };
  for (const [, w, p] of people) {
    const b = bedOf(p, m);
    if (!b) continue;
    const r = m.furniture[b];
    const frac = p.posture === 'edge' ? 0.72 : 1.0;                       // 床沿坐：部分体重经足部转移到地面
    const cop = p.posture === 'edge' ? (b === 'bed1' ? 0.93 : 0.07) : (p.x - r.x0) / (r.x1 - r.x0);
    bed[b].load += w * frac; bed[b].mx += w * frac * cop;
  }
  const bedFrame = {};
  for (const k of ['bed1', 'bed2']) {
    const stale = k === 'bed1' && within(t, s.faults.bedStale);
    bedFrame[k] = stale ? null : { load: +bed[k].load.toFixed(1), cop: bed[k].load ? +(bed[k].mx / bed[k].load).toFixed(3) : null, t };
  }
  // 雷达：报告不在床上的人体目标（匿名、带内部轨迹号）；卫生间雷达只报告有无人
  const radarOff = within(t, s.faults.radarOff);
  const targets = [];
  let bathPresence = false;
  people.forEach(([id, , p], i) => {
    if (bedOf(p, m)) return;
    if (inBox(p.x, p.y, ZONES.bath)) { bathPresence = true; return; }
    if (p.x < 0 || p.x > 6 || p.y < 0 || p.y > 6) return;
    targets.push({ tid: `T${i + 1}`, x: +p.x.toFixed(2), y: +p.y.toFixed(2), moving: p.posture === 'walking', _truth: id });
  });
  return {
    t, bed: bedFrame,
    radar: radarOff ? null : { t, targets },
    bathRadar: { t, presence: bathPresence },
    acks: s.acks.filter((a) => a.t >= t - DT / 2 && a.t < t + DT / 2),
  };
}

// ---------- 3a. 原状对照控制器：PIR + 定时 ----------
export function pirController() {
  let onUntil = -1;
  const PIRZONE = { x0: 0.0, x1: 6.0, y0: 2.27, y1: 6.0 };
  return function step(frame, gt) {
    // PIR 只"看见"运动：行走的人；坐起/躺下的动作只在姿态切换的瞬间被看见
    const movers = ['zhou', 'carer'].filter((k) => {
      const p = gt[k];
      return inBox(p.x, p.y, PIRZONE) && p.posture === 'walking';
    });
    const transition = gt._transition;   // 姿态切换（由回放器提供）
    if (movers.length || transition) onUntil = frame.t + A('pirHold');
    const on = frame.t < onUntil;
    return { lights: { L_pir_ceiling: on ? 1 : 0 }, alerts: [], receipt: 'none', evidence: [{ key: 'PIR', level: 'M', text: movers.length || transition ? '检测到运动' : '无运动' }] };
  };
}

// ---------- 3b. 本方案控制器 ----------
export function proposedController(m) {
  const st = {
    lastBed: { bed1: null, bed2: null }, bed1State: 'lying', bed1Since: 0, lyingSince: 0,
    edgeSince: null, carerAlertAt: null, nurseAlertAt: null, ackAt: null,
    tracks: {}, lastRadar: null, lastBath: null, conflictSince: null, bathOn: 0, light: {}, log: [],
  };
  const near = (x, y, X, Y, r) => Math.hypot(x - X, y - Y) <= r;
  const W1 = W_ZHOU;   // 1 床基准体重：实际系统由入院称重/卧床稳定值标定

  function classify(f, W) {
    if (!f) return 'unknown';
    if (f.load < 0.15 * W) return 'empty';
    if (f.load > 1.25 * W) return 'extra';
    if (f.cop !== null && (f.cop > 0.82 || f.cop < 0.18)) return 'edge';
    return 'lying';
  }

  const fresh = (sample, t, maxAge) =>
    Number.isFinite(sample?.t) && sample.t <= t && t - sample.t <= maxAge;
  const validBed = (sample, t) => fresh(sample, t, A('T_stale_bed')) &&
    Number.isFinite(sample.load) && sample.load >= 0 &&
    (sample.load === 0 ? sample.cop === null : Number.isFinite(sample.cop) && sample.cop >= 0 && sample.cop <= 1);
  const validRadar = (sample, t) => fresh(sample, t, A('T_stale_radar')) &&
    Array.isArray(sample.targets) &&
    sample.targets.every((target) => typeof target?.tid === 'string' &&
      Number.isFinite(target.x) && Number.isFinite(target.y) && typeof target.moving === 'boolean');

  const step = function (fr) {
    const t = fr.t, ev = [], alerts = [];
    const log = (msg) => st.log.push({ t, msg });
    // --- 证据：床体称重 ---
    for (const k of ['bed1', 'bed2']) {
      const sample = fr.bed?.[k];
      if (validBed(sample, t) && (st.lastBed[k] === null || sample.t >= st.lastBed[k].t)) st.lastBed[k] = sample;
    }
    const age1 = st.lastBed.bed1 ? t - st.lastBed.bed1.t : Infinity;
    const bedStale = age1 > A('T_stale_bed');
    const b1 = bedStale ? 'unknown' : classify(st.lastBed.bed1, W1);
    const b2 = fresh(st.lastBed.bed2, t, A('T_stale_bed')) ? classify(st.lastBed.bed2, W_BED2) : 'unknown';
    if (b1 !== st.bed1State) { log(`1床状态 ${st.bed1State} → ${b1}`); st.bed1State = b1; st.bed1Since = t; }
    if (b1 === 'lying' && st.lyingSince === null) {
      st.lyingSince = t;
      // 1 床重新卧床 → 离床者已回到床上，清除轨迹上的"来自1床"标注
      for (const tr of Object.values(st.tracks)) if (tr.origin === 'bed1?') { tr.origin = 'unknown'; log(`轨迹 ${tr.tid} 的"来自1床"标注清除（1床已卧床）`); }
    }
    if (b1 !== 'lying') st.lyingSince = null;
    ev.push({ key: '1床荷载', level: bedStale ? 'S' : 'M', text: bedStale ? `数据过期 ${age1.toFixed(0)} s` : `${st.lastBed.bed1.load} kg，重心 ${st.lastBed.bed1.cop ?? '-'}` });
    const b1Text = { lying: '卧床', edge: '床边坐（可能）', empty: '已离床', extra: '床沿有额外荷载（身份未定）', unknown: '未知' }[b1];
    ev.push({ key: '1床推断', level: b1 === 'unknown' ? 'S' : 'I', text: b1Text });

    // --- 证据：雷达轨迹与来源标注 ---
    const radar = validRadar(fr.radar, t) && (st.lastRadar === null || fr.radar.t >= st.lastRadar) ? fr.radar : null;
    if (radar) st.lastRadar = radar.t;
    const radarStale = st.lastRadar === null || t - st.lastRadar > A('T_stale_radar');
    const seen = new Set();
    if (radar) {
      for (const g of radar.targets) {
        const tr = st.tracks[g.tid] ?? (st.tracks[g.tid] = { tid: g.tid, origin: 'unknown', first: t });
        Object.assign(tr, { x: g.x, y: g.y, moving: g.moving, last: t });
        seen.add(g.tid);
        // 新出现在 1 床东侧、且 1 床恰好离床 → 来源标为 1 床（推断）
        if (tr.origin === 'unknown' && near(g.x, g.y, 2.3, 4.25, 0.6) && (b1 === 'empty' || b1 === 'edge') && t - tr.first < 3) tr.origin = 'bed1?';
        // 规则：离床者的轨迹必然在离床时刻"新出现"；离床前已存在的轨迹（如床旁陪护）不可能是离床者
        if (tr.origin === 'unknown' && b1 === 'empty' && st.bed1Since >= t - 2 && t - tr.first < 3 && near(g.x, g.y, 2.4, 4.2, 0.8)) tr.origin = 'bed1?';
        // 1床离床期间，从卫生间门口新出现的目标 → 推断为离床者返回
        if (tr.origin === 'unknown' && b1 === 'empty' && t - tr.first < 3 && near(g.x, g.y, 2.7, 1.2, 0.8) && st.bathSeenWhileEmpty) tr.origin = 'bed1?';
      }
      for (const id of Object.keys(st.tracks)) if (!seen.has(id) && t - st.tracks[id].last > 2) delete st.tracks[id];
    }
    // 两条轨迹并行时来源可能混淆：标为候选
    const trs = Object.values(st.tracks);
    const fromBed1 = trs.filter((r) => r.origin === 'bed1?');
    const ambiguous = fromBed1.length === 1 && trs.some((r) => r !== fromBed1[0] && Math.hypot(r.x - fromBed1[0].x, r.y - fromBed1[0].y) < 0.6);
    ev.push({ key: '病房雷达', level: radarStale ? 'S' : 'M', text: radarStale ? '数据中断' : `${trs.length} 个目标` });
    if (fromBed1.length) ev.push({ key: '离床者位置', level: 'I', text: ambiguous ? '与另一人并行，身份候选 2 个' : `来自1床（推断）(${fromBed1[0].x},${fromBed1[0].y})` });
    const others = trs.filter((r) => r.origin !== 'bed1?');
    if (others.length) ev.push({ key: '其他人员', level: 'I', text: `${others.length} 人，身份未定（非1床离床者）` });

    // --- 冲突：1 床已离床但哪里都找不到人 ---
    if (fresh(fr.bathRadar, t, A('T_stale_radar')) && typeof fr.bathRadar.presence === 'boolean' &&
      (st.lastBath === null || fr.bathRadar.t >= st.lastBath.t)) st.lastBath = fr.bathRadar;
    const bathPresence = fresh(st.lastBath, t, A('T_stale_radar')) && st.lastBath.presence;
    if (b1 === 'empty' && bathPresence) st.bathSeenWhileEmpty = true;
    if (b1 === 'lying') st.bathSeenWhileEmpty = false;
    if (b1 === 'empty' && !radarStale && !fromBed1.length && !bathPresence && !others.length) {
      st.conflictSince ??= t;
    } else st.conflictSince = null;
    const conflict = st.conflictSince !== null && t - st.conflictSince >= 5;
    if (conflict) ev.push({ key: '证据冲突', level: 'X', text: '1床显示离床，但未检测到人员位置' });

    // --- 动作规则（与报告 §4.2 规则表一一对应） ---
    const needUnderbed = ['edge', 'empty', 'extra', 'unknown'].includes(b1) || fromBed1.length > 0;
    const lyingLong = b1 === 'lying' && st.lyingSince !== null && t - st.lyingSince >= A('T_off');
    const L = st.light;
    const ND = A('nightDim');   // 路径灯夜间档（第四轮按路径照度 ↔ 2 床间接光取舍确定）
    L.L_underbed1 = needUnderbed ? (b1 === 'unknown' || b1 === 'extra' ? 0.4 : ND) : lyingLong ? 0 : (L.L_underbed1 ?? 0);
    const pathNeed = b1 === 'empty' || fromBed1.length > 0 || (radarStale && b1 !== 'lying') || conflict;
    L.L_path1 = pathNeed ? ND : lyingLong ? 0 : (L.L_path1 ?? 0);
    L.L_path2 = L.L_path1;
    // 第四轮：离床者轨迹接近卫生间门（1.0 m 内）即预亮卫生间灯（30% 起缓升），避免"走进暗卫生间"
    const bathPre = fromBed1.some((r) => near(r.x, r.y, 2.7, 1.2, 1.0));
    if (bathPre && st.bathOn < 0.3) st.bathOn = 0.3;
    st.bathOn = bathPresence || bathPre ? Math.min(1, st.bathOn + DT / 5) : Math.max(0, st.bathOn - DT / 10);
    L.L_bath = +st.bathOn.toFixed(2);
    L.L_underbed2 = b2 === 'edge' || b2 === 'empty' ? ND : 0;

    // --- 协助请求闭环：床边坐 → 静默呼叫陪护 → 升级护士 → 回执 ---
    if (b1 === 'edge') st.edgeSince ??= t; else if (b1 === 'lying') { st.edgeSince = null; st.carerAlertAt = st.nurseAlertAt = st.ackAt = null; }
    if (st.edgeSince !== null && st.carerAlertAt === null && t - st.edgeSince >= A('T_wait')) { st.carerAlertAt = t; log('静默呼叫陪护（手环振动）'); }
    for (const a of Array.isArray(fr.acks) ? fr.acks : []) if (a?.who === 'carer' && a.what === 'ack' && st.carerAlertAt !== null && st.ackAt === null) { st.ackAt = t; log('陪护回应（人工确认 C）'); }
    if (st.carerAlertAt !== null && st.ackAt === null && st.nurseAlertAt === null && t - st.carerAlertAt >= A('T_carer')) { st.nurseAlertAt = t; log('升级：护士站中级提示'); }
    if (st.carerAlertAt !== null && st.ackAt === null) alerts.push({ to: '陪护手环', level: '静默', text: '1床床边坐起，可能需要协助' });
    if (st.nurseAlertAt !== null && st.ackAt === null) alerts.push({ to: '护士站', level: '中', text: '1床床边坐起待协助（陪护未回应）' });
    if (conflict) alerts.push({ to: '护士站', level: '低', text: '1床离床位置未知，请核查' });
    if (bedStale) alerts.push({ to: '维护', level: '低', text: '1床称重数据中断（已进入保守照明）' });
    if (st.ackAt !== null) ev.push({ key: '陪护回应', level: 'C', text: `t=${st.ackAt}s 已确认` });
    const receipt = st.ackAt !== null ? 'ack' : st.nurseAlertAt !== null ? 'nurse' : st.carerAlertAt !== null ? 'sent' : 'none';

    return { lights: { ...L }, alerts, receipt, evidence: ev, bed1: b1 };
  };
  step.state = st;
  return step;
}

// ---------- 4. 回放器 ----------
export function runNight(m, { variant = 'main', controller = 'proposed' } = {}) {
  const s = (SCRIPTS[variant] ??= script(variant));
  const ctl = controller === 'pir' ? pirController() : proposedController(m);
  const frames = [];
  const PIRZONE = { x0: 0, x1: 6, y0: 2.27, y1: 6 };
  let prev = null;
  const n = Math.round(s.T / DT);
  for (let i = 0; i <= n; i++) {
    const t = +(i * DT).toFixed(2);
    const gt = groundTruth(variant, t);
    gt._transition = !!prev && ['zhou', 'carer'].some((k) => prev[k].posture !== gt[k].posture && inBox(gt[k].x, gt[k].y, PIRZONE));
    const fr = sensors(m, s, t, gt);
    frames.push({ t, gt, sensors: fr, ...ctl(fr, gt) });
    prev = gt;
  }
  return { frames, log: ctl.state ? ctl.state.log : [], variant, controller, T: s.T };
}

/**
 * 评价指标（模拟数据）。第四轮修正：不再以"任一灯具点亮"作为有效照明，
 * 而是计算老周所在位置（坐床沿时为足前地面）的地面直射照度 E，E ≥ Emin 才算"有效照明"。
 * 2 床床头照度按各灯具贡献线性叠加（直射 + 地面一次反射，简化模型）。
 * 注意：简化模型的计算值不是工程保证，正式数值以 DIALux 与现场照度计实测为准。
 */
// 足前地面点：坐床沿时为床沿外 0.45 m；行走中若剧本插值点落在床体轮廓内（正在坐回床沿），足部实际在床沿外，取床沿外 0.35 m
export function feetPoint(p, m = null) {
  if (p.posture === 'edge') return [p.x + 0.45, p.y, 0];
  if (m) { const b = m.furniture.bed1; if (p.x < b.x1 + 0.3 && p.x > b.x0 && p.y > b.y0 && p.y < b.y1) return [b.x1 + 0.35, p.y, 0]; }
  return [p.x, p.y, 0];
}
export function nightMetrics(run, m, { Emin = A('E_path_min'), sens = [0.5, 1, 2], curtain = true } = {}) {
  const pir = run.controller === 'pir';
  const devs = pir ? [baselineNightLight()] : m.devices.filter((d) => d.kind === 'light');
  const occ = occluders(m, { curtain: !pir && curtain, bathDoorOpen: true });
  const recv = standardReceivers(m).find((r) => r.id === 'bed2_head_h');
  const per = Object.fromEntries(devs.map((L) => [L.id, illuminance(m, [L], [recv], { curtain: !pir && curtain })[recv.id].total]));
  const darkBy = Object.fromEntries(sens.map((e) => [e, 0]));
  let darkNeed = 0, carerOnlyLit = 0, lastUp = -Infinity, bed2Max = 0, bed2Over = 0, minNeedE = Infinity;
  const series = [];
  for (const f of run.frames) {
    const z = f.gt.zhou, need = ['edge', 'standing', 'walking'].includes(z.posture);
    const lit = devs.filter((L) => (f.lights[L.id] ?? 0) > 0);
    let E = 0;
    if (need) { const P = feetPoint(z, m); for (const L of lit) E += f.lights[L.id] * directE(L, P, [0, 0, 1], occ); minNeedE = Math.min(minNeedE, E); }
    const eb2 = lit.reduce((s, L) => s + f.lights[L.id] * per[L.id], 0);
    bed2Max = Math.max(bed2Max, eb2);
    if (eb2 > A('nightLimitHead')) bed2Over += DT;
    if (z.posture !== 'lying') lastUp = f.t;
    if (need && E < Emin) darkNeed += DT;
    if (need) for (const e of sens) if (E < e) darkBy[e] += DT;
    const carerActive = f.gt.carer.posture === 'walking' || f.gt.carer.posture === 'standing';
    if (z.posture === 'lying' && f.t - lastUp > A('T_off') + 1 && carerActive && lit.length) carerOnlyLit += DT;
    series.push({ t: f.t, E: need ? +E.toFixed(3) : null, bed2: +eb2.toFixed(4) });
  }
  return { Emin, darkWhileNeeded_s: darkNeed, darkByEmin: darkBy, minEWhileNeeded: minNeedE === Infinity ? null : +minNeedE.toFixed(3),
    litForCarerOnly_s: carerOnlyLit, bed2HeadMax: +bed2Max.toFixed(4), bed2OverLimit_s: bed2Over, series };
}
