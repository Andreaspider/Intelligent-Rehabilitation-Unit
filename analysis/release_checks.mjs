import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildModel, A } from '../src/core/model.js';
import { box, obb, overlap, polyDist, angDiff } from '../src/core/geom.js';
import { planWheelchair, wcPoly, WC, bedsideCheck, barEndCheck, barModel } from '../src/core/space.js';
import { gaitSummary, trainingSession } from '../src/core/training.js';
import { proposedController, runNight, nightMetrics } from '../src/core/night.js';
import { directE, routeSamples, occluders, standardReceivers, illuminance } from '../src/core/lighting.js';
import { runMorning, handoverTimeline, sweepMorning, summarizeMorning, MORNING_X0S, MORNING_TCALLS } from '../src/core/corridor.js';

const baseline = JSON.parse(await readFile(new URL('../model/baseline.json', import.meta.url)));
const before = buildModel(baseline, ['W0', 'T0']);
const after = buildModel(baseline, ['W1', 'T1']);

const unit = box(0, 1, 0, 1);
assert(!overlap(unit, box(1, 2, 0, 1)));
assert(overlap(unit, box(1 - 1e-6, 2, 0, 1)));
assert.equal(polyDist(unit, box(2, 3, 0, 1)), 1);
assert(overlap(obb(0.5, 0.5, 0.8, 0.2, Math.PI / 4), unit));

const gap = { res: 0.05, nT: 48 };
const region = { x0: 0, x1: 4, y0: 0, y1: 4 };
const start = { x: 2, y: 2, th: 0 };
assert.match(planWheelchair([], region, start, () => false, { maxExpand: 1 }).reason, /上限/);
// A thin obstacle can intersect a rotating corner between two free angular nodes.
const end = { ...start, th: Math.PI / 24 };
const midway = wcPoly(start.x, start.y, end.th / 2, { inflate: WC.gap });
const corner = midway[2];
const between = box(corner[0] - 0.001, corner[0] + 0.001, corner[1] - 0.001, corner[1] + 0.001);
assert(!overlap(wcPoly(start.x, start.y, 0, { inflate: WC.gap }), between));
assert(!overlap(wcPoly(end.x, end.y, end.th, { inflate: WC.gap }), between));
assert(overlap(midway, between));
const cornerPath = planWheelchair([{ poly: between }], region, start,
  (p) => p.x === end.x && p.y === end.y && Math.abs(p.th - end.th) < 1e-9, gap).path;

function substepAudit(result) {
  if (!result.path) return null;
  let hits = 0;
  for (let i = 1; i < result.path.length; i++) {
    const from = result.path[i - 1], to = result.path[i], angle = angDiff(to.th, from.th);
    for (let j = 1; j < 10; j++) {
      const f = j / 10;
      const footprint = wcPoly(from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f, from.th + angle * f, { inflate: WC.gap });
      if (result.obs.some((obstacle) => overlap(footprint, obstacle.poly))) { hits++; break; }
    }
  }
  return hits;
}
const bedside = [];
for (const [layout, model] of [['W0', before], ['W1', after]]) {
  for (const seatY of [4.25, 4.6]) for (const carerOffset of [0.15, 0.2, 0.25, 0.3, 0.35]) {
    const result = bedsideCheck(model, { seatY, carerOffset });
    bedside.push({ layout, seatY, carerOffset, found: result.found, sampledCollidingEdges: substepAudit(result) });
  }
}
const bars = ['T0', 'T1', 'T2'].flatMap((id) => ['west', 'east'].map(end => {
  const result = barEndCheck(barModel(before, id), { end });
  return { id, end, found: result.found, sampledCollidingEdges: substepAudit(result) };
}));

const stepRun = trainingSession(after);
assert.deepEqual(stepRun, trainingSession(after));
assert.notDeepEqual(stepRun.steps, trainingSession(after, { seed: 12 }).steps);
assert.equal(gaitSummary([], null, 0).SI, null);
assert.equal(gaitSummary([], null, 0).maxAbsErr, null);
assert.equal(gaitSummary(stepRun.steps.slice(0, 1), null, 0).diffLR, null);

const controller = proposedController(after);
const first = { t: 0, bed: { bed1: { t: 0, load: 62, cop: 0.5 }, bed2: { t: 0, load: 0, cop: null } },
  radar: { t: 0, targets: [] }, bathRadar: { t: 0, presence: false } };
assert.equal(controller(first).bed1, 'lying');
const bad = controller({ t: 6, bed: { bed1: { t: 6, load: -10, cop: 7 }, bed2: first.bed.bed2 },
  radar: { t: 6, targets: [{ tid: 'x', x: NaN, y: 2, moving: true }] }, bathRadar: { t: 20, presence: true } });
assert.equal(bad.bed1, 'unknown');
assert.equal(bad.lights.L_underbed2, 0);
assert.equal(bad.lights.L_bath, 0);
assert.equal(bad.evidence.find((e) => e.key === '病房雷达').level, 'S');

const example = runMorning(after, { caseId: 'A' });
const H = handoverTimeline(example);
assert(H.signed >= H.nurseAtRobot);
assert.equal(handoverTimeline(example, { horizon: 0 }).signed, null);
assert(handoverTimeline(example, { horizon: 0 }).pre.every((p) => !p.ok));
const lateRobot = { ...example, metrics: { ...example.metrics, agents: { ...example.metrics.agents, robot: { done: true, arrive: 200 } } } };
assert.equal(handoverTimeline(lateRobot).events.find((e) => e.msg.includes('推送药品')).t, 200);
assert(!handoverTimeline({ ...example, dest: 'ward' }).events.some((e) => e.who === '机器人' && e.msg.includes('D1')));

const unitLight = { x: 0, y: 0, h: 1, aim: [0, 0, -1], cutoff: 60, flux: 30 };
const E = directE(unitLight, [0, 0, 0], [0, 0, 1], []);
assert(Math.abs(directE({ ...unitLight, h: 2 }, [0, 0, 0], [0, 0, 1], []) - E / 4) < 1e-12);
assert.equal(directE(unitLight, [0, 0, 0], [0, 0, -1], []), 0);
assert.equal(directE(unitLight, [0, 0, 0], [0, 0, 1], [{ x0: -1, x1: 1, y0: -1, y1: 1, z0: 0.4, z1: 0.6 }]), 0);

const pathLights = after.devices.filter((d) => ['L_underbed1', 'L_path1', 'L_path2'].includes(d.id))
  .map((d) => ({ ...d, dim: A('nightDim') }));
const occ = occluders(after, { bathDoorOpen: true });
const lightingSampling = [10, 100, 1000].map(n => ({ n, min: Math.min(...routeSamples(undefined, n).map(P =>
  pathLights.reduce((e, L) => e + L.dim * directE(L, P, [0, 0, 1], occ), 0))) }));
const reflectionSampling = [0.2, 0.1, 0.05].map(cell => ({ cell, receivers: illuminance(after, pathLights, standardReceivers(after), { cell }) }));
const night = {};
for (const variant of ['main', 'carerOnBed', 'radarOff', 'bedStale']) {
  const run = runNight(after, { variant }), result = nightMetrics(run, after);
  night[variant] = { ...result, series: undefined, darkTimes: result.series.filter(f => f.E !== null && f.E < result.Emin).map(f => f.t) };
}
const sweep = summarizeMorning(sweepMorning(before, after));
const cross = [];
for (const [policy, dest] of [['none', 'dock'], ['proposed', 'ward']]) {
  let deadlock = 0, blocked = 0, arrived = 0;
  for (const x0 of MORNING_X0S) for (const tCall of MORNING_TCALLS) {
    const { metrics } = runMorning(after, { policy, dest, x0, tCall });
    const { wc, nurse, robot } = metrics.agents;
    deadlock += Number(!!metrics.deadlock);
    blocked += Number(+(wc.waitTotal + nurse.waitTotal - nurse.gateWait).toFixed(1) > 0.5);
    arrived += Number(robot.done);
  }
  cross.push({ policy, dest, deadlock, blocked, arrived });
}
console.log(JSON.stringify({ assertions: 'passed', twoNodeCornerPath: cornerPath?.length === 2,
  bedside, bars, gait: stepRun.summary, lightingSampling, reflectionSampling, sweep, cross, night }, null, 2));
