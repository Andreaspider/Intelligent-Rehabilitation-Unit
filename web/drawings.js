// 任务四：关键尺寸详图（三张）+ 设备信息流图。全部由同一模型与核查结果生成（不手工描数），SVG 矢量可直接用于 PPT/图纸。
import { buildModel, A, ZONES } from '../src/core/model.js';
import { bedsideCheck, barEndCheck, wcPoly } from '../src/core/space.js';
import { trainingSession } from '../src/core/training.js';

const FONT = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
let CLIPN = 0;
const INK = '#18232c', DIM = '#a24b25', DEV = { sensor: '#16a3b8', light: '#e08a00', ui: '#7a5cc7' };

function sheet(view, S, title, sub) {
  const pad = 50, top = 80, right = 360;
  const W = (view.x1 - view.x0) * S + 2 * pad + right, H = (view.y1 - view.y0) * S + top + pad + 30;
  const X = (x) => pad + (x - view.x0) * S, Y = (y) => top + (view.y1 - y) * S;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}'><rect width="${W}" height="${H}" fill="#fff"/>`;
  s += `<text x="${pad}" y="34" font-size="20" font-weight="700" fill="${INK}">${title}</text><text x="${pad}" y="58" font-size="12.5" fill="#5a6873">${sub}</text>`;
  s += `<rect x="${W - right + 10}" y="${top}" width="${right - 40}" height="${H - top - 40}" fill="#f7f9fa" stroke="#dde3e8" rx="6"/>`;
  // 图面裁切：只显示视图范围内的墙体与家具
  const cid = `plan${++CLIPN}`;
  s += `<defs><clipPath id="${cid}"><rect x="${pad - 30}" y="${top - 4}" width="${(view.x1 - view.x0) * S + 60}" height="${(view.y1 - view.y0) * S + 34}"/></clipPath></defs><g clip-path="url(#${cid})">`;
  return { W, H, X, Y, s, lx: W - right + 24, ly: top + 24 };
}
const P = (pts, X, Y) => pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ');
const rect = (X, Y, S, r, fill, stroke = '#56677a', extra = '') => `<rect x="${X(r.x0)}" y="${Y(r.y1)}" width="${(r.x1 - r.x0) * S}" height="${(r.y1 - r.y0) * S}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" ${extra}/>`;
function dimH(X, Y, x0, x1, y, t, off = 0) { const yy = Y(y); return `<g stroke="${DIM}" stroke-width="1"><line x1="${X(x0)}" y1="${yy}" x2="${X(x1)}" y2="${yy}"/><line x1="${X(x0)}" y1="${yy - 6}" x2="${X(x0)}" y2="${yy + 6}"/><line x1="${X(x1)}" y1="${yy - 6}" x2="${X(x1)}" y2="${yy + 6}"/></g><text x="${(X(x0) + X(x1)) / 2 + off}" y="${yy - 5}" text-anchor="middle" font-size="12" font-weight="650" fill="${DIM}">${t}</text>`; }
function dimV(X, Y, y0, y1, x, t, left = false) { const xx = X(x); return `<g stroke="${DIM}" stroke-width="1"><line x1="${xx}" y1="${Y(y0)}" x2="${xx}" y2="${Y(y1)}"/><line x1="${xx - 6}" y1="${Y(y0)}" x2="${xx + 6}" y2="${Y(y0)}"/><line x1="${xx - 6}" y1="${Y(y1)}" x2="${xx + 6}" y2="${Y(y1)}"/></g><text x="${left ? xx - 6 : xx + 6}" y="${(Y(y0) + Y(y1)) / 2 + 4}" text-anchor="${left ? 'end' : 'start'}" font-size="12" font-weight="650" fill="${DIM}">${t}</text>`; }
const walls = (m, X, Y, f = () => true) => m.walls_raw.filter(([a, b]) => f(a, b)).map(([[ax, ay], [bx, by]]) => `<line x1="${X(ax)}" y1="${Y(ay)}" x2="${X(bx)}" y2="${Y(by)}" stroke="${INK}" stroke-width="5" stroke-linecap="square"/>`).join('');
const wc = (p, X, Y, col, fill, L) => `<polygon points="${P(wcPoly(p.x, p.y, p.th, L ? { L } : {}), X, Y)}" fill="${fill}" stroke="${col}" stroke-width="1.6"/>`;
function legend(o, items) { let s = '</g>'; o.closed = true; for (const [c, t] of items) { s += `<circle cx="${o.lx + 8}" cy="${o.ly - 4}" r="7" fill="${c}"/><text x="${o.lx + 22}" y="${o.ly}" font-size="11" fill="${INK}">${t}</text>`; o.ly += 19; } return s; }
function noteBlock(o, title, lines) { let s = o.closed ? '' : '</g>'; o.closed = true; s += `<text x="${o.lx}" y="${o.ly + 6}" font-size="12.5" font-weight="700" fill="${INK}">${title}</text>`; o.ly += 24; for (const l of lines) { s += `<text x="${o.lx}" y="${o.ly}" font-size="11" fill="#3d4b56">${l}</text>`; o.ly += 16; } o.ly += 8; return s; }
function devDot(X, Y, d, i) { return `<circle cx="${X(d.x)}" cy="${Y(d.y)}" r="9" fill="${DEV[d.kind]}" stroke="#fff" stroke-width="1.5"/><text x="${X(d.x)}" y="${Y(d.y) + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">${i}</text>`; }

export function wardSheet(m) {
  const S = 95, o = sheet({ x0: -0.3, x1: 6.3, y0: -0.6, y1: 6.3 }, S, '详图一 · 双人病房（主方案 W1）关键尺寸与设备', '尺寸单位 m · 几何来自任务书 PDF 矢量（单线示意，门洞为图示开口）· 设备安装高度为设计值');
  const { X, Y } = o; let s = o.s;
  s += `<rect x="${X(0)}" y="${Y(6)}" width="${6 * S}" height="${6 * S}" fill="#f6f1e8"/>`;
  s += walls(m, X, Y, (a, b) => Math.max(a[0], b[0]) <= 6.05 && Math.min(a[1], b[1]) >= -0.05);
  const f = m.furniture;
  for (const k of ['bed1', 'bed2', 'pillow1', 'pillow2']) s += rect(X, Y, S, f[k], '#fbfcfd');
  for (const k of ['cabinet1', 'cabinet2']) s += rect(X, Y, S, f[k], '#ecdcc0');
  s += rect(X, Y, S, A('carerChair'), '#efe5d6', '#a08d72', 'stroke-dasharray="3 2"');
  s += `<line x1="${X(3)}" y1="${Y(3.4)}" x2="${X(3)}" y2="${Y(6)}" stroke="#6f97b3" stroke-width="2.5" stroke-dasharray="3 3"/>`;
  // 转移位姿（床头侧 45°，坐位 4.25）与陪护站位
  const bs = bedsideCheck(m, { side: 'head', phi: 45, seatY: 4.25 });
  if (bs.found) s += wc(bs.goal, X, Y, '#1a8a55', '#d5efe1', 0.95);
  const cz = bs.carer; s += `<rect x="${X(cz.cx - cz.w / 2)}" y="${Y(cz.cy + cz.d / 2)}" width="${cz.w * S}" height="${cz.d * S}" fill="#2e9d6a" fill-opacity="0.15" stroke="#2e9d6a" stroke-dasharray="4 3"/><text x="${X(cz.cx)}" y="${Y(cz.cy) + 4}" text-anchor="middle" font-size="10.5" fill="#1d7f52">陪护站位</text>`;
  s += `<circle cx="${X(bs.seat.x)}" cy="${Y(bs.seat.y)}" r="6" fill="#2f6fd6"/>`;
  // 尺寸
  const b1 = f.bed1, b2 = f.bed2, c2 = f.cabinet2;
  s += dimH(X, Y, b1.x1, b2.x0, 3.3, '床间距 1.83');
  s += dimH(X, Y, b1.x1, b2.x0, 6.15, '床头段净宽 1.83（W1 后）');
  s += dimH(X, Y, 3.5, 5.1, -0.35, '病房门 1.60');
  s += dimV(X, Y, 0.55, 1.75, 2.55, '卫生间门 1.20');
  s += dimH(X, Y, b1.x0, b1.x1, 3.3, `${(b1.x1 - b1.x0).toFixed(2)}`, 0);
  s += dimV(X, Y, b1.y0, b1.y1, 0.75, `${(b1.y1 - b1.y0).toFixed(2)}`);
  s += dimH(X, Y, b2.x1, c2.x0, 5.0, `${(c2.x0 - b2.x1).toFixed(2)}`);
  s += `<text x="${X(3.02)}" y="${Y(6.05) + 0}" font-size="10.5" fill="#4d7c9b" transform="rotate(90 ${X(3.02)} ${Y(5.9)})">遮光隔帘</text>`;
  // 设备
  const devs = m.devices.filter((d) => d.x !== undefined && d.kind !== 'space' && (d.room === 'ward' || d.room === 'bath'));
  devs.forEach((d, i) => { s += devDot(X, Y, d, i + 1); });
  s += legend(o, devs.map((d, i) => [DEV[d.kind], `${i + 1} ${d.name}${d.h !== undefined ? `（h=${d.h} m）` : ''}`]));
  o.ly += 6;
  s += noteBlock(o, '关键尺寸说明', ['· 床间距 1.83 m 为原图尺寸，未改墙、未移床', '· W1：2 床床头柜移至其东侧，床头段净宽', '  由 1.16 增至 1.83 m', '· 绿框：床头侧 45° 斜置转移位姿（移开脚踏', '  0.95 m），由门口可达（位姿搜索）', '· 陪护站位 0.5×0.6 m，位于老周正前方', '· 转移方向、角度、站位须治疗师确认并 1:1 放样', '· 路径灯低位朝下截光，夜间档 75%', `· 路径带地面反射比 ≤${A('pathFloorRefl')}（设计要求）`]);
  return s + '</svg>';
}

export function corridorSheet(m) {
  const S = 62, o = sheet({ x0: 2.6, x1: 18.3, y0: -2.7, y1: 3.4 }, S, '详图二 · 共用走廊与护士站（D1 交接位、门前区段、让行点）', '尺寸单位 m · 机器人为通用运动学参数（0.80×0.60 m，前向/侧向安全距离 0.5/0.3 m，假设）');
  const { X, Y } = o; let s = o.s;
  s += `<rect x="${X(2.6)}" y="${Y(0)}" width="${(18 - 2.6) * S}" height="${2.4 * S}" fill="#eceff1"/><rect x="${X(6)}" y="${Y(3.4)}" width="${4.8 * S}" height="${3.4 * S}" fill="#eef3f7"/>`;
  for (const [k, Z] of Object.entries(ZONES)) if (k.endsWith('Door') || k === 'nurseThroat') s += rect(X, Y, S, Z, k === 'nurseThroat' ? '#d9e2ea' : '#e3e9ee', '#9fb0bd', 'stroke-dasharray="4 3" fill-opacity="0.8"');
  s += walls(m, X, Y, (a, b) => Math.max(a[0], b[0]) >= 2.5 && Math.min(a[1], b[1]) <= 3.5);
  const f = m.furniture;
  s += rect(X, Y, S, f.nurse_workbench, '#cfdbe5');
  for (const ch of f.nurse_chairs) s += `<circle cx="${X(ch.cx)}" cy="${Y(ch.cy)}" r="${ch.r * S}" fill="#fff" stroke="#56677a"/>`;
  const dock = m.devices.find((d) => d.id === 'dock');
  s += rect(X, Y, S, dock, '#cfe9db', '#1a8a55') + `<text x="${X((dock.x0 + dock.x1) / 2)}" y="${Y((dock.y0 + dock.y1) / 2) + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#1a8a55">D1</text>`;
  s += `<rect x="${X(dock.x0 - 0.3)}" y="${Y(dock.y1)}" width="${(dock.x1 - dock.x0 + 0.6) * S}" height="${(dock.y1 + 0.6) * S}" fill="none" stroke="#1a8a55" stroke-dasharray="5 3"/><text x="${X(dock.x1 + 0.35)}" y="${Y(1.0)}" font-size="10.5" fill="#1a8a55">入站车道（含侧向安全距离）</text>`;
  // 轮椅组合单元示意与让行点
  s += `<polygon points="${P(wcPoly(7.5, -1.6, 0, { rearExtra: 0.65 }), X, Y)}" fill="#d9e6fa" stroke="#2f6fd6" stroke-width="1.4"/><text x="${X(7.6)}" y="${Y(-2.15)}" text-anchor="middle" font-size="10.5" fill="#1f5fc4">轮椅+陪护 1.85×0.70</text>`;
  s += `<rect x="${X(14.6)}" y="${Y(-0.4)}" width="${0.8 * S}" height="${0.6 * S}" fill="#eef2f5" stroke="#1a8a55"/><text x="${X(15.0)}" y="${Y(-1.25)}" text-anchor="middle" font-size="10.5" fill="#1a8a55">合法等待位 x≥14.6</text>`;
  // 尺寸
  s += dimV(X, Y, -2.4, 0, 2.9, '走廊 2.40');
  s += dimH(X, Y, 3.5, 5.1, 0.35, '病房门 1.60') + dimH(X, Y, 9.2, 10.6, 0.35, '护士站门 1.40') + dimH(X, Y, 11.6, 13.4, 0.35, '训练区门 1.80');
  s += dimH(X, Y, f.nurse_workbench.x1, dock.x0, 0.9, `${(dock.x0 - f.nurse_workbench.x1).toFixed(2)}`);
  s += dimH(X, Y, dock.x0, dock.x1, 2.65, '0.60') + dimV(X, Y, dock.y0, dock.y1, dock.x1 + 0.6, '0.80');
  s += noteBlock(o, '规则与尺寸', ['· 虚线框：门前区段（机器人禁止停留）', '· 深色框：护士站门洞，机器人进站时为单车道', '· D1 停靠后完全退出门洞区段', '· 机器人进站期间护士在门内稍候（门灯提示），', `  140 种初始条件下最长稍候见敏感性表`, '· 轮椅出门转向扫掠包络距墙最小 0.08 m（紧）', '· 机器人只在门前区段外等待；在区段内受阻时', '  倒车退出至合法等待位', '· 1.40 m 门洞不足以让护士与入站机器人（含', '  0.3 m 侧向安全距离）同时通过 → 时间分隔']);
  return s + '</svg>';
}

export function trainingSheet(m) {
  const S = 92, o = sheet({ x0: 10.6, x1: 18.2, y0: -0.4, y1: 6.2 }, S, '详图三 · 康复训练区（主方案 T1：平行杠整体东移 0.40 m，长度不变）', '尺寸单位 m · 杠体位置来自 PDF 矢量 + 平移量 · 步道、开关、屏为设计设备');
  const { X, Y } = o; let s = o.s;
  s += `<rect x="${X(10.8)}" y="${Y(6)}" width="${7.2 * S}" height="${6 * S}" fill="#eef6ef"/>`;
  s += walls(m, X, Y, (a, b) => Math.max(a[0], b[0]) >= 10.7);
  const pb = m.furniture.parallel_bars, yc = (pb.rails_y[0] + pb.rails_y[1]) / 2;
  s += `<rect x="${X(pb.x[0] + 0.05)}" y="${Y(pb.rails_y[1] - 0.06)}" width="${(pb.x[1] - pb.x[0] - 0.1) * S}" height="${(pb.rails_y[1] - pb.rails_y[0] - 0.12) * S}" fill="#dfe8f0" stroke="#9fb4c6" stroke-dasharray="4 3"/><text x="${X((pb.x[0] + pb.x[1]) / 2)}" y="${Y(yc) + 4}" text-anchor="middle" font-size="11" fill="#4d6a82">压力步道（传感间距 1.27 cm，假设）</text>`;
  for (const y of pb.rails_y) { s += `<line x1="${X(pb.x[0])}" y1="${Y(y)}" x2="${X(pb.x[1])}" y2="${Y(y)}" stroke="#5b6b78" stroke-width="5"/>`; for (const x of pb.posts_x) s += `<circle cx="${X(x)}" cy="${Y(y)}" r="${(pb.post_r ?? 0.085) * S}" fill="#fff" stroke="#5b6b78" stroke-width="2"/>`; }
  const dk = barEndCheck(m, { end: 'west' }); if (dk.found) s += wc(dk.goal, X, Y, '#1a8a55', '#d5efe1');
  s += `<rect x="${X(pb.x[1] + 0.08)}" y="${Y(yc + 0.3)}" width="${0.12 * S}" height="${0.6 * S}" fill="#16222c"/><text x="${X(pb.x[1] + 0.14)}" y="${Y(yc - 0.5)}" text-anchor="middle" font-size="10.5" fill="${INK}">杠端反馈屏</text>`;
  s += `<circle cx="${X(pb.x[0] + 1.2)}" cy="${Y(pb.rails_y[1])}" r="7" fill="#e09a2b" stroke="#a46a12" stroke-width="2"/><text x="${X(pb.x[0] + 1.2)}" y="${Y(pb.rails_y[1] + 0.25)}" text-anchor="middle" font-size="10.5" fill="#a46a12">左杠握持位暂停开关（可沿杠滑动定位）</text>`;
  s += `<circle cx="${X(14.5)}" cy="${Y(pb.rails_y[0] - 0.5)}" r="${0.18 * S}" fill="#2e9d6a" fill-opacity="0.8"/><text x="${X(14.5)}" y="${Y(pb.rails_y[0] - 0.5) + 4}" text-anchor="middle" font-size="10" fill="#fff">治疗师</text>`;
  s += dimH(X, Y, 10.8, pb.x[0], 4.6, `${(pb.x[0] - 10.8).toFixed(2)}`) + dimH(X, Y, pb.x[0], pb.x[1], 4.6, `平行杠 ${(pb.x[1] - pb.x[0]).toFixed(2)}`) + dimH(X, Y, pb.x[1], 18, 4.6, `${(18 - pb.x[1]).toFixed(2)}`);
  s += dimV(X, Y, pb.rails_y[0], pb.rails_y[1], pb.x[0] + 0.25, `${(pb.rails_y[1] - pb.rails_y[0]).toFixed(2)}（中心距）`);
  s += dimV(X, Y, 0, pb.rails_y[0], 17.6, `${pb.rails_y[0].toFixed(2)}`) + dimH(X, Y, 11.6, 13.4, -0.25, '训练区门 1.80');
  s += noteBlock(o, '关键尺寸说明', ['· 原位 T0 两端净距 1.20 / 1.15 m：轮椅无法正对', '  杠端停靠（位姿搜索，脚踏转向扫过立柱）', '· T1 东移 0.40 m：西端 1.60 m 可停靠；杠长保持', '  4.85 m（不缩短）；东端 0.75 m 杠内转身', '· 绿框：西端停靠位姿（脚踏可伸入杠下 ≤0.30 m）', '· 治疗师站于老周右侧杠外（右手功能受限侧）', '· 暂停开关在左杠，双手扶杠时左手拇指可按', '· 杠端屏：步长、目标带（治疗师设定）、暂停状态', '· 平移量与东端转身方式须治疗师确认']);
  return s + '</svg>';
}

export function infoFlowSVG() {
  const W = 1500, H = 760;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}'><rect width="${W}" height="${H}" fill="#fff"/>`;
  s += `<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#5a6873"/></marker></defs>`;
  s += `<text x="40" y="38" font-size="20" font-weight="700" fill="${INK}">设备信息流 · 两个闭环（康复反馈闭环 / 护理任务闭环）与本地托底</text><text x="40" y="62" font-size="12.5" fill="#5a6873">实线 = 数据/事件；虚线 = 人工确认（C）；证据等级 M 测量 · I 推断 · C 确认 · S 过期 · X 冲突；S/X 一律进入保守托底并显示</text>`;
  const box = (x, y, w, h, t, sub, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${c}" stroke="#c9d3db"/><text x="${x + w / 2}" y="${y + 24}" text-anchor="middle" font-size="14" font-weight="700" fill="${INK}">${t}</text>${sub.map((l, i) => `<text x="${x + w / 2}" y="${y + 44 + i * 17}" text-anchor="middle" font-size="11.5" fill="#3d4b56">${l}</text>`).join('')}`;
  const ar = (x1, y1, x2, y2, t = '', dash = false) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5a6873" stroke-width="1.6" ${dash ? 'stroke-dasharray="6 4"' : ''} marker-end="url(#a)"/>${t ? `<text x="${(x1 + x2) / 2 + 4}" y="${(y1 + y2) / 2 - 5}" font-size="11" fill="#5a6873">${t}</text>` : ''}`;
  // 病房（夜间）
  s += `<rect x="30" y="90" width="460" height="300" rx="14" fill="#fbf7f0" stroke="#e5dccb"/><text x="46" y="114" font-size="13" font-weight="700" fill="#8a6f4e">病房 · 夜间起身</text>`;
  s += box(50, 130, 200, 96, '传感（M）', ['床体称重 ×2', '病房/卫生间毫米波雷达', '（不设摄像头）'], '#e8f6f9');
  s += box(270, 130, 200, 96, '床旁本地控制器', ['状态推断（I）+ 规则', '离线可运行', '证据过期 → 保守照明'], '#fff');
  s += box(50, 260, 200, 110, '环境托底（执行）', ['低位琥珀路径灯（夜间档）', '卫生间灯预亮 · 缓升', '回执指示灯（琥珀/绿）'], '#fff4e5');
  s += box(270, 260, 200, 110, '人的回应（C）', ['陪护手环：静默振动', '60 s 未回应 → 护士站', '陪护确认 → 回执变绿'], '#eef7f0');
  s += ar(250, 178, 268, 178) + ar(330, 228, 200, 258, '照明') + ar(400, 228, 380, 258, '提醒') + ar(452, 258, 452, 228, '确认', true);
  // 走廊与护士站（早 8 点）
  s += `<rect x="520" y="90" width="460" height="300" rx="14" fill="#f3f6f9" stroke="#d6dfe7"/><text x="536" y="114" font-size="13" font-weight="700" fill="#45627a">走廊与护士站 · 护理任务闭环</text>`;
  s += box(540, 130, 200, 96, '事件源', ['门内面板"出发训练"（C）', '2 床呼叫（C）', '机器人位置（M）'], '#e8f6f9');
  s += box(760, 130, 200, 96, '单元网关', ['门前区段时间窗预约', '门洞单车道令牌', '提醒分级与延后推送'], '#fff');
  s += box(540, 260, 200, 110, '执行', ['机器人：让行 / 倒车退出', '进 D1 停靠，锁柜', '门灯："机器人进站中"'], '#fff4e5');
  s += box(760, 260, 200, 110, '签收（C）', ['前置：到达 + 处置完 + 到位', '刷工牌 + 逐件扫码', '回传药房（签收 ≠ 给药）'], '#eef7f0');
  s += ar(740, 178, 758, 178) + ar(820, 228, 680, 258, '调度') + ar(880, 228, 860, 258, '推送');
  // 训练区
  s += `<rect x="1010" y="90" width="460" height="300" rx="14" fill="#f1f8f2" stroke="#d4e6d7"/><text x="1026" y="114" font-size="13" font-weight="700" fill="#3c7a4c">训练区 · 康复反馈闭环</text>`;
  s += box(1030, 130, 200, 96, '感知（M）', ['压力步道（足印）', '立柱三向测力', '左手握持暂停开关'], '#e8f6f9');
  s += box(1250, 130, 200, 96, '计算（I）', ['步长、左右差、SI', '暂停片段打标', '（不评价康复效果）'], '#fff');
  s += box(1030, 260, 200, 110, '反馈', ['杠端屏：步长 vs 目标带', '暂停状态显示', '治疗师手环提示'], '#fff4e5');
  s += box(1250, 260, 200, 110, '治疗师（C）', ['设定目标带', '确认暂停/恢复', '确认并存档记录'], '#eef7f0');
  s += ar(1230, 178, 1248, 178) + ar(1310, 228, 1170, 258, '显示') + ar(1440, 258, 1440, 228, '确认', true);
  // 底部：护士站看板 / 药房 / 维护 / 档案
  s += box(270, 440, 220, 100, '护士站分级看板', ['高：呼叫（声音+门灯+手环）', '中：升级提醒 · 待签收', '信息：已到达未签收'], '#fff');
  s += box(640, 440, 220, 100, '药房看板', ['配送中 / 已到达 / 已签收', '签收人、时间、条码', '（不代表已给药）'], '#fff');
  s += box(1010, 440, 220, 100, '维护', ['传感数据过期（S）', '证据冲突（X）', '设备自检'], '#fff');
  s += box(1250, 440, 220, 100, '训练档案', ['治疗师确认后存档', '原始数据 + 暂停标记', '数据性质标注'], '#fff');
  s += ar(370, 372, 380, 438) + ar(860, 372, 750, 438) + ar(1360, 372, 1360, 438, '存档', true);
  // 维护：床旁控制器的过期/冲突事件，沿区域之间的走线送到维护（不穿过其他方框）
  s += `<polyline points="470,200 505,200 505,415 1120,415 1120,436" fill="none" stroke="#5a6873" stroke-width="1.6" stroke-dasharray="2 3" marker-end="url(#a)"/><text x="512" y="410" font-size="11" fill="#5a6873">过期 / 冲突事件</text>`;
  s += `<rect x="30" y="580" width="1440" height="150" rx="12" fill="#f7f9fa" stroke="#dde3e8"/><text x="50" y="608" font-size="13.5" font-weight="700" fill="${INK}">托底原则（所有子系统一致）</text>`;
  ['1. 意图有回应：每一次请求（坐起、呼叫、暂停、签收）都有可见/可感的回执。', '2. 等待有托底：等待期间环境先做安全的事（照明、让行、记录不中断），不替人做决定。', '3. 证据不足就保守：数据过期（S）或冲突（X）时进入保守模式并显示，由人确认后才恢复。', '4. 决定由人来做：签收、恢复训练、升级处置都需要人工确认（C）；系统不做诊断、不评价康复效果。']
    .forEach((t, i) => { s += `<text x="50" y="${636 + i * 22}" font-size="12.5" fill="#3d4b56">${t}</text>`; });
  return s + '</svg>';
}
