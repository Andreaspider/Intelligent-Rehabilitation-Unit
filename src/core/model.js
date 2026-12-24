// 参数化模型：原始底模（baseline.json，来自 PDF 矢量）+ 设计假设 + 方案差异。
// 规则：底模数值只读；所有改动以"方案差异"表达；所有非底模数值都登记在 ASSUMPTIONS 中并注明来源类型。

/** 来源类型：pdf | task | std(规范限值) | lit(文献) | assume(设计假设，可调) | design(本组设计决定) */
export const ASSUMPTIONS = {
  ceilingH:        { v: 2.8,  unit: 'm',   src: 'assume', note: '层高未给出；影响雷达与顶灯，可调' },
  wallVisualT:     { v: 0.12, unit: 'm',   src: 'assume', note: '原图为单线，仅用于三维显示的墙厚，不参与净宽计算' },
  bedTopH:         { v: 0.55, unit: 'm',   src: 'assume', note: '病床床面高度（可调床常见范围内取值）' },
  pillowH:         { v: 0.65, unit: 'm',   src: 'assume', note: '床头部位评价面高度 = 床面 + 枕高' },
  eyeH_lying:      { v: 0.70, unit: 'm',   src: 'assume', note: '卧位眼高' },
  carerChair:      { v: { x0: 5.25, x1: 5.9, y0: 1.0, y1: 2.9 }, unit: 'm', src: 'assume', note: '陪护椅位置任务书未给出；放在东墙近门处，使"陪护走过床尾"成立' },
  wcUnitL:         { v: 1.85, unit: 'm',   src: 'assume', note: '轮椅 1.20 + 身后陪护约 0.65 组成的组合活动单元' },
  v_wc:            { v: 0.8,  unit: 'm/s', src: 'assume', note: '陪护推行轮椅直行速度' },
  v_wc_turn:       { v: 0.45, unit: 'm/s', src: 'assume', note: '出门转向段速度' },
  v_nurse:         { v: 1.4,  unit: 'm/s', src: 'assume', note: '护士快步' },
  v_robot:         { v: 0.6,  unit: 'm/s', src: 'assume', note: '机器人走廊限速（通用运动学模型，非特定产品）' },
  robotFront:      { v: 0.5,  unit: 'm',   src: 'assume', note: '机器人前向安全距离' },
  robotSide:       { v: 0.3,  unit: 'm',   src: 'assume', note: '机器人侧向安全距离' },
  humanGap:        { v: 0.10, unit: 'm',   src: 'assume', note: '人与人/人与物最小间隙' },
  T_wait:          { v: 30,   unit: 's',   src: 'design', note: '床边坐多久后静默呼叫陪护；个体参数，须由治疗师/护士确认' },
  T_carer:         { v: 60,   unit: 's',   src: 'design', note: '陪护未回应多久后升级到护士站' },
  T_off:           { v: 30,   unit: 's',   src: 'design', note: '回到卧位多久后路径灯渐灭' },
  T_stale_radar:   { v: 5,    unit: 's',   src: 'design', note: '雷达数据过期阈值' },
  T_stale_bed:     { v: 3,    unit: 's',   src: 'design', note: '床体称重数据过期阈值' },
  pirHold:         { v: 30,   unit: 's',   src: 'assume', note: '原状对照：PIR 触发后定时熄灭时长（解释题干现象的一种假设）' },
  nightLimitHead:  { v: 0.1,  unit: 'lx',  src: 'std',    note: 'GB 51039-2014(2024年版) 8.6.6 病房夜间照明床头部位照度上限（二手来源一致，原文待核）' },
  E_path_min:      { v: 1.0,  unit: 'lx',  src: 'assume', note: '夜间离床路径地面"有效照明"下限：尚未找到权威条文，取 1 lx，并做 0.5 / 2 lx 敏感性' },
  wallRefl:        { v: 0.7,  unit: '-',   src: 'assume', note: '墙面反射比（间接光估算用）' },
  ceilRefl:        { v: 0.8,  unit: '-',   src: 'assume', note: '顶棚反射比（间接光估算用）' },
  nightDim:        { v: 0.75, unit: '-',   src: 'design', note: '第四轮：路径灯夜间档输出比例（取舍表：路径最低 ≈1.04 lx，间接光估算 ≈0.06 lx）' },
  pathFloorRefl:   { v: 0.15, unit: '-',   src: 'design', note: '第四轮：1床—卫生间路径带采用深色哑光地面（反射比 ≤0.15），以压低间接光；需选材与实测确认' },
  floorRefl:       { v: 0.3,  unit: '-',   src: 'assume', note: '地面反射比' },
};
export const A = (k) => ASSUMPTIONS[k].v;

/** 方案差异：每个函数接收深拷贝的 model 并就地修改。 */
export const VARIANTS = {
  W0: { group: 'ward', name: '原布局', apply: () => {} },
  W1: {
    group: 'ward', name: '2床床头柜移至其东侧', apply: (m) => {
      const b2 = m.furniture.bed2, c2 = m.furniture.cabinet2;
      const w = c2.x1 - c2.x0;
      Object.assign(c2, { x0: +(b2.x1 + 0.10).toFixed(3), x1: +(b2.x1 + 0.10 + w).toFixed(3), prov: 'design:W1' });
    },
  },
  // 第四轮：床旁可达性核查发现，1.83 m 床间距内无法实现"床头侧（老周左手侧）30–45° 斜置 + 陪护正前方扶持"；
  // W4 将 1 床整体西移并把 1 床床头柜西移，以加大床间距。shift 为参数（默认 0.25 m）。
  W4: {
    group: 'ward', name: '1床西移0.25 m（1床床头柜同步西移）', shift: 0.25, apply: (m, d = 0.25) => {
      const f = m.furniture;
      for (const k of ['bed1', 'pillow1']) { f[k].x0 = +(f[k].x0 - d).toFixed(3); f[k].x1 = +(f[k].x1 - d).toFixed(3); f[k].prov = 'design:W4'; }
      const c1 = f.cabinet1, w = c1.x1 - c1.x0;
      c1.x1 = +Math.min(c1.x1, f.bed1.x0 - 0.10).toFixed(3); c1.x0 = +(c1.x1 - w).toFixed(3); c1.prov = 'design:W4';
      if (c1.x0 < 0.02) throw new Error('W4：1床床头柜无法放下，西移量过大');
    },
  },
  T0: { group: 'training', name: '平行杠原位', apply: () => {} },
  T1: {
    group: 'training', name: '平行杠整体东移0.40 m（长度不变）', apply: (m) => {
      const pb = m.furniture.parallel_bars;
      pb.x = pb.x.map((v) => +(v + 0.4).toFixed(3)); pb.posts_x = pb.posts_x.map((v) => +(v + 0.4).toFixed(3)); pb.prov = 'design:T1';
    },
  },
  T2: {
    group: 'training', name: '平行杠缩短至4.0 m并居中', apply: (m) => {
      const pb = m.furniture.parallel_bars, L = 4.0, x0 = 10.8 + (7.2 - L) / 2;
      pb.x = [x0, x0 + L]; pb.length = L;
      pb.posts_x = [x0, x0 + L / 3, x0 + (2 * L) / 3, x0 + L].map((v) => +v.toFixed(3));
      pb.prov = 'design:T2';
    },
  },
};

/** 本组设计的设备与界面（主方案）。坐标均为 m。 */
export function designDevices(m) {
  const b1 = m.furniture.bed1, b2 = m.furniture.bed2;
  return [
    { id: 'bedload1', kind: 'sensor', name: '1床床体称重（四脚荷载）', x: (b1.x0 + b1.x1) / 2, y: (b1.y0 + b1.y1) / 2, h: 0.1, room: 'ward' },
    { id: 'bedload2', kind: 'sensor', name: '2床床体称重', x: (b2.x0 + b2.x1) / 2, y: (b2.y0 + b2.y1) / 2, h: 0.1, room: 'ward' },
    { id: 'radar_ward', kind: 'sensor', name: '病房吸顶毫米波雷达', x: 2.7, y: 3.0, h: A('ceilingH'), room: 'ward' },
    { id: 'radar_bath', kind: 'sensor', name: '卫生间毫米波雷达', x: 1.2, y: 1.15, h: A('ceilingH'), room: 'ward' },
    // 第四轮：按"足前地面有效照度 ≥ 1 lx"重新整定（第三轮 6/4/4 lm 时行走段最低约 0 lx）
    { id: 'L_underbed1', kind: 'light', name: '1床东侧床下琥珀色地脚灯', x: b1.x1 + 0.02, y: 4.25, h: 0.15, aim: [0.5, 0, -1], cutoff: 65, flux: 10, room: 'ward' },
    { id: 'L_path1', kind: 'light', name: '1床床尾东角下照灯（朝东南）', x: b1.x1 - 0.02, y: b1.y0 - 0.03, h: 0.30, aim: [0.6, -1, -1.2], cutoff: 70, flux: 8, room: 'ward' },
    { id: 'L_path2', kind: 'light', name: '卫生间东墙外踢脚灯（朝东）', x: 2.42, y: 2.05, h: 0.30, aim: [1, 0, -1], cutoff: 70, flux: 12, room: 'ward' },
    { id: 'L_bath', kind: 'light', name: '卫生间低位灯（缓升）', x: 1.2, y: 1.15, h: 2.2, aim: [0, 0, -1], cutoff: 80, flux: 120, room: 'bath' },
    { id: 'L_underbed2', kind: 'light', name: '2床西侧床下地脚灯', x: b2.x0 - 0.02, y: 4.25, h: 0.15, aim: [-0.5, 0, -1], cutoff: 65, flux: 6, room: 'ward' },
    { id: 'callpad1', kind: 'ui', name: '1床左手侧图标呼叫面板（东侧护栏）', x: b1.x1, y: 4.9, h: 0.75, room: 'ward' },
    { id: 'receipt1', kind: 'ui', name: '1床回执指示灯（"有人在来"）', x: b1.x1, y: 5.3, h: 0.8, room: 'ward' },
    { id: 'doorpad', kind: 'ui', name: '病房门内"出发/返回"面板', x: 3.35, y: 0.15, h: 1.1, room: 'ward' },
    { id: 'curtain', kind: 'space', name: '两床间遮光隔帘', x0: 3.0, x1: 3.0, y0: 3.4, y1: 6.0, room: 'ward' },
    // D1：第二轮静态核算取 x 10.1–10.7；仿真发现差速底盘无法在门内侧移，改为与入门直线对齐的 x 9.85–10.45
    { id: 'dock', kind: 'space', name: '机器人交接停靠位 D1（护士站内）', x0: 9.85, x1: 10.45, y0: 1.6, y1: 2.4, room: 'nurse' },
    { id: 'board', kind: 'ui', name: '护士站分级看板', x: 7.5, y: 0.1, h: 1.2, room: 'nurse' },
    { id: 'gaitmat', kind: 'sensor', name: '杠内地面压力步道', room: 'training' },
    { id: 'barload', kind: 'sensor', name: '平行杠立柱三向测力', room: 'training' },
    { id: 'pausegrip', kind: 'ui', name: '左手握持位暂停开关', room: 'training' },
    { id: 'gaitscreen', kind: 'ui', name: '杠端反馈屏', room: 'training' },
  ];
}

export const ZONES = {
  wardDoor:  { x0: 3.2, x1: 5.4, y0: -2.4, y1: 0.6, name: '病房门前区' },
  nurseDoor: { x0: 8.9, x1: 10.9, y0: -2.4, y1: 0.6, name: '护士站门前区' },
  trainDoor: { x0: 11.3, x1: 13.7, y0: -2.4, y1: 0.6, name: '训练区门前区' },
  nurseThroat: { x0: 9.2, x1: 10.6, y0: -0.6, y1: 1.2, name: '护士站门洞（进出共用）' },
  bath:      { x0: 0.0, x1: 2.4, y0: 0.0, y1: 2.27, name: '卫生间' },
  bed1East:  { x0: 2.12, x1: 3.2, y0: 3.61, y1: 5.8, name: '1床东侧床旁区' },
};

export function buildModel(baseline, variantIds = []) {
  const m = JSON.parse(JSON.stringify(baseline));
  m.variants = variantIds;
  for (const id of variantIds) {
    const [k, arg] = String(id).split(':');          // 例如 'W4:0.35' 指定参数
    VARIANTS[k].apply(m, arg !== undefined ? +arg : undefined);
  }
  m.devices = designDevices(m);
  return m;
}

/** 平面障碍物（用于包络与视线判断）：墙体按线段 + 门洞，家具按矩形。 */
export function obstacles(m, { furniture = true } = {}) {
  const t = 0.05;
  const out = [];
  for (const [[ax, ay], [bx, by]] of m.walls_raw) {
    out.push({ id: 'wall', poly: [[Math.min(ax, bx) - t, Math.min(ay, by) - t], [Math.max(ax, bx) + t, Math.min(ay, by) - t], [Math.max(ax, bx) + t, Math.max(ay, by) + t], [Math.min(ax, bx) - t, Math.max(ay, by) + t]] });
  }
  if (furniture) {
    for (const k of ['bed1', 'bed2', 'cabinet1', 'cabinet2', 'nurse_storage', 'nurse_workbench']) {
      const r = m.furniture[k];
      out.push({ id: k, poly: [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]] });
    }
  }
  return out;
}
