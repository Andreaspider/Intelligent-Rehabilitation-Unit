// 早 8 点参数敏感性：读取预计算结果（exports/sensitivity.json），或在浏览器中重新计算（约 1–2 分钟）。
import { buildModel } from '../src/core/model.js';
import { sweepMorning } from '../src/core/corridor.js';

const $ = (id) => document.getElementById(id);
const baseline = await (await fetch('../model/baseline.json')).json();
const MB = buildModel(baseline, ['W0', 'T0']), MP = buildModel(baseline, ['W1', 'T1']);
export const X0S = [9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17, 18];
export const TCALLS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 15];

export function summarize(rows) {
  const S = (pol) => {
    const R = rows.filter((r) => r.policy === pol);
    return { n: R.length, deadlock: R.filter((r) => r.deadlock).length, blocked: R.filter((r) => r.blocked > 0.5).length, maxBlocked: Math.max(...R.map((r) => r.blocked)),
      gateAny: R.filter((r) => r.gate > 0).length, maxGate: Math.max(...R.map((r) => r.gate)), minMoving: Math.min(...R.map((r) => r.minMoving)), minWcRobot: Math.min(...R.map((r) => r.minWcRobot)),
      maxHold: Math.max(...R.map((r) => r.robotHold)), reverseAny: R.filter((r) => r.reverse > 0).length, maxReverse: Math.max(...R.map((r) => r.reverse)), noArrive: R.filter((r) => r.robotArrive === null).length };
  };
  return { none: S('none'), proposed: S('proposed') };
}

function heat(rows, pol) {
  let h = '<table class="hm"><tr><th>x0 \\ t</th>' + TCALLS.map((t) => `<th>${t}</th>`).join('') + '</tr>';
  for (const x0 of X0S) {
    h += `<tr><th>${x0}</th>`;
    for (const tc of TCALLS) {
      const r = rows.find((q) => q.policy === pol && q.x0 === x0 && q.tCall === tc);
      if (!r) { h += '<td style="background:#eee"></td>'; continue; }
      const col = r.deadlock ? '#c0392b' : r.blocked > 0.5 ? '#e67e22' : r.gate > 0 ? '#f6d38b' : '#58b97f';
      h += `<td style="background:${col}" title="受阻 ${r.blocked} s · 门灯稍候 ${r.gate} s · 机器人让行 ${r.robotHold} s · 倒车 ${r.reverse} m · 行驶中最近 ${r.minMoving} m"></td>`;
    }
    h += '</tr>';
  }
  return h + '</table>';
}

function render(data) {
  $('hmA').innerHTML = heat(data.rows, 'none'); $('hmB').innerHTML = heat(data.rows, 'proposed');
  const s = data.summary, row = (k, a, b) => `<tr><td>${k}</td><td>${a}</td><td>${b}</td></tr>`;
  $('sum').innerHTML = `<table class="sum"><tr><td></td><td><b>改造前</b></td><td><b>改造后</b></td></tr>${row('工况数', s.none.n, s.proposed.n)}${row('僵持', s.none.deadlock, s.proposed.deadlock)}${row('人员受阻 >0.5 s', s.none.blocked, s.proposed.blocked)}${row('最长受阻', s.none.maxBlocked + ' s', s.proposed.maxBlocked + ' s')}${row('门灯引导稍候（工况数 / 最长）', '—', `${s.proposed.gateAny} / ${s.proposed.maxGate} s`)}${row('机器人行驶中与人员最近', s.none.minMoving + ' m', s.proposed.minMoving + ' m')}${row('轮椅与机器人最近', s.none.minWcRobot + ' m', s.proposed.minWcRobot + ' m')}${row('机器人倒车让行（工况数 / 最长）', '—', `${s.proposed.reverseAny} / ${s.proposed.maxReverse} m`)}${row('机器人最长让行等待', '—', s.proposed.maxHold + ' s')}</table><div style="font-size:12px;color:#5a6873;margin-top:6px">计算时间：${data.when ?? '—'}</div>`;
}

async function compute() {
  const rows = [];
  $('run').disabled = true;
  for (let i = 0; i < X0S.length; i++) {
    for (const tc of TCALLS) { rows.push(...sweepMorning(MB, MP, { x0s: [X0S[i]], tCalls: [tc] })); await new Promise((r) => setTimeout(r, 0)); }
    $('prog').textContent = `计算中 ${Math.round(((i + 1) / X0S.length) * 100)}%`;
    render({ rows, summary: summarize(rows) });
  }
  const data = { when: new Date().toISOString(), x0s: X0S, tCalls: TCALLS, rows, summary: summarize(rows) };
  render(data);
  $('prog').textContent = '完成';
  try { await fetch('/api/save?name=sensitivity.json', { method: 'POST', body: JSON.stringify(data) }); $('prog').textContent = '完成（已保存 exports/sensitivity.json）'; } catch { /* 无服务器 */ }
  $('run').disabled = false;
  window.__sensDone = data;
  return data;
}
$('run').onclick = compute;
window.__sens = { compute };
let pre = null;
try { const r = await fetch('../exports/sensitivity.json'); if (r.ok) pre = await r.json(); } catch { /* 无预计算 */ }
if (pre) { render(pre); $('prog').textContent = '已载入预计算结果'; } else { $('prog').textContent = '无预计算结果，开始计算…'; compute(); }
