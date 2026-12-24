#!/usr/bin/env python3
"""独立复算（第二轮复核）：用 Python 标准库重新实现关键算法，不调用 src/core 的 JavaScript 代码，
与 results/ 中的程序输出逐项对照。

    python analysis/independent_recheck.py            → 打印结果并写 results/independent_recheck.json

复算内容：
  1. SAT 与轮椅 BFS：W1/y=4.60/偏离 0.30（展示工况）与 W0/y=4.60/偏离 0.35；再对返回路径逐边插值检查中间位姿
  2. 路径照度：75% 档、10 / 100 / 1000 等分采样的最低直射照度；积分球法间接光
  3. 演示步态：种子 11 的线性同余发生器 → 11 步 → 左右均值、差值、SI
  4. 床沿荷载：62 kg × 72%
"""
import json, math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
B = json.loads((ROOT / "model" / "baseline.json").read_text(encoding="utf-8"))
jsround = lambda v: math.floor(v + 0.5)          # 与 JavaScript Math.round 一致（.5 向 +∞）


# ---------------- 1. SAT ----------------
def obb(cx, cy, L, W, h):
    ux, uy = math.cos(h), math.sin(h); vx, vy = -uy, ux
    return [(cx + b * L / 2 * ux + a * W / 2 * vx, cy + b * L / 2 * uy + a * W / 2 * vy) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

def rect(x0, x1, y0, y1): return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

def axes(P):
    out = []
    for i in range(len(P)):
        (x1, y1), (x2, y2) = P[i], P[(i + 1) % len(P)]
        nx, ny = y2 - y1, x1 - x2; l = math.hypot(nx, ny) or 1
        out.append((nx / l, ny / l))
    return out

def overlap(P, Q):
    for nx, ny in axes(P) + axes(Q):
        a = [nx * x + ny * y for x, y in P]; b = [nx * x + ny * y for x, y in Q]
        if max(a) <= min(b) + 1e-9 or max(b) <= min(a) + 1e-9: return False
    return True

def bounds(P):
    xs = [p[0] for p in P]; ys = [p[1] for p in P]
    return min(xs), max(xs), min(ys), max(ys)

WC = dict(L=1.20, W=0.70, axle=0.35, gap=0.05, Lt=0.95)
def wc_poly(x, y, th, inflate=0.0, L=WC["L"]):
    back, front = WC["axle"], L - WC["axle"]
    cx = x + math.cos(th) * (front - back) / 2; cy = y + math.sin(th) * (front - back) / 2
    return obb(cx, cy, front + back + 2 * inflate, WC["W"] + 2 * inflate, th)

def model(variant):
    f = json.loads(json.dumps(B["furniture"]))
    if variant == "W1":
        b2, c2 = f["bed2"], f["cabinet2"]; w = c2["x1"] - c2["x0"]
        c2["x0"] = round(b2["x1"] + 0.10, 3); c2["x1"] = round(b2["x1"] + 0.10 + w, 3)
    return f

def obstacles(f):
    t, out = 0.05, []
    for (ax, ay), (bx, by) in B["walls_raw"]:
        out.append(rect(min(ax, bx) - t, max(ax, bx) + t, min(ay, by) - t, max(ay, by) + t))
    for k in ("bed1", "bed2", "cabinet1", "cabinet2", "nurse_storage", "nurse_workbench"):
        r = f[k]; out.append(rect(r["x0"], r["x1"], r["y0"], r["y1"]))
    return out

def bedside(variant, seatY, off, phi=45):
    f = model(variant); b1 = f["bed1"]
    obs = [o for o in obstacles(f) if bounds(o)[0] < 6.2 and bounds(o)[2] > -0.3]
    obs.append(rect(5.25, 5.9, 1.0, 2.9))                                   # 陪护椅（假设位置）
    O = [(o, bounds(o)) for o in obs]
    X0, X1, Y0, Y1, res, nT = 0.05, 5.95, 0.05, 5.95, 0.05, 48
    nx, ny = math.floor((X1 - X0) / res) + 1, math.floor((Y1 - Y0) / res) + 1
    dth = 2 * math.pi / nT
    S = (b1["x1"], seatY); thG = -math.pi / 2 + math.radians(phi)
    carer = rect(S[0] + 0.6 - 0.25, S[0] + 0.6 + 0.25, S[1] - off - 0.3, S[1] - off + 0.3)
    cache = {}
    def pose(i, j, k): return (X0 + i * res, Y0 + j * res, k * dth)
    def free(i, j, k):
        key = (i, j, k)
        if key in cache: return cache[key]
        x, y, th = pose(i, j, k); P = wc_poly(x, y, th, WC["gap"]); bb = bounds(P)
        ok = bb[0] >= X0 - 0.6 and bb[1] <= X1 + 0.6 and bb[2] >= Y0 - 0.6 and bb[3] <= Y1 + 0.6
        if ok:
            for o, ob in O:
                if not (bb[1] < ob[0] or ob[1] < bb[0] or bb[3] < ob[2] or ob[3] < bb[2]) and overlap(P, o): ok = False; break
        cache[key] = ok; return ok
    def goal(x, y, th):
        if abs(math.atan2(math.sin(th - thG), math.cos(th - thG))) > 0.07: return False
        cx, cy = x + math.cos(th) * 0.2, y + math.sin(th) * 0.2
        d = math.hypot(cx - S[0], cy - S[1])
        if d < 0.55 or d > 0.95 or cy < S[1] + 0.3: return False
        P = wc_poly(x, y, th, 0, WC["Lt"])
        if min(p[0] for p in P) > b1["x1"] + 0.25: return False
        return not overlap(P, carer)
    si, sj = jsround((4.3 - X0) / res), jsround((0.75 - Y0) / res); sk = jsround((math.pi / 2) / dth) % nT
    from collections import deque
    q = deque([(si, sj, sk)]); seen = {(si, sj, sk)}; par = {(si, sj, sk): None}; expanded = 0
    while q:
        cur = q.popleft(); expanded += 1
        i, j, k = cur; x, y, th = pose(i, j, k)
        if goal(x, y, th):
            path = []; c = cur
            while c is not None: path.append(pose(*c)); c = par[c]
            return dict(found=True, poses=len(path), expanded=expanded, goal=(round(x, 3), round(y, 3), round(math.degrees(th), 1)), path=path[::-1], obs=O)
        c, s = math.cos(k * dth), math.sin(k * dth)
        for a, b, kk in ((i + jsround(c * 2), j + jsround(s * 2), k), (i + jsround(c * -2), j + jsround(s * -2), k), (i, j, (k + 1) % nT), (i, j, (k + nT - 1) % nT)):
            if a < 0 or b < 0 or a >= nx or b >= ny: continue
            n = (a, b, kk)
            if n in seen: continue
            seen.add(n)
            if not free(a, b, kk): continue
            par[n] = cur; q.append(n)
    return dict(found=False, expanded=expanded)

def sweep_check(r, steps=9):
    """对相邻位姿逐边插值（平移按线性、转向绕后轮轴按角度线性），检查中间位姿是否碰撞。"""
    bad = 0
    for (x0, y0, t0), (x1, y1, t1) in zip(r["path"], r["path"][1:]):
        dt = math.atan2(math.sin(t1 - t0), math.cos(t1 - t0))
        for s in range(1, steps + 1):
            f = s / (steps + 1)
            P = wc_poly(x0 + f * (x1 - x0), y0 + f * (y1 - y0), t0 + f * dt, WC["gap"]); bb = bounds(P)
            if any(not (bb[1] < ob[0] or ob[1] < bb[0] or bb[3] < ob[2] or ob[3] < bb[2]) and overlap(P, o) for o, ob in r["obs"]): bad += 1; break
    return bad


def bar_end(option, end="west"):
    """平行杠杠端停靠（与 space.js barEndCheck 相同的几何与目标条件，独立实现）。"""
    pb = json.loads(json.dumps(B["furniture"]["parallel_bars"]))
    if option == "T1":
        pb["x"] = [round(v + 0.4, 3) for v in pb["x"]]; pb["posts_x"] = [round(v + 0.4, 3) for v in pb["posts_x"]]
    elif option == "T2":
        L = 4.0; x0 = 10.8 + (7.2 - L) / 2; pb["x"] = [x0, x0 + L]; pb["posts_x"] = [round(v, 3) for v in (x0, x0 + L / 3, x0 + 2 * L / 3, x0 + L)]
    Rx = B["rooms"]["training"]["x"]; Ry = B["rooms"]["training"]["y"]
    yc = (pb["rails_y"][0] + pb["rails_y"][1]) / 2
    t, obs = 0.05, []
    for (ax, ay), (bx, by) in B["walls_raw"]:
        o = rect(min(ax, bx) - t, max(ax, bx) + t, min(ay, by) - t, max(ay, by) + t); b = bounds(o)
        if b[1] > Rx[0] - 0.2 and b[2] > -0.3: obs.append(o)
    obs.append(rect(pb["x"][0] + 0.35, pb["x"][1] - 0.35, pb["rails_y"][0] + 0.05, pb["rails_y"][1] - 0.05))
    r = pb.get("post_r", 0.085)
    for y in pb["rails_y"]:
        for x in pb["posts_x"]:
            obs.append([(x + r * math.cos(2 * math.pi * i / 10), y + r * math.sin(2 * math.pi * i / 10)) for i in range(10)])
    O = [(o, bounds(o)) for o in obs]
    X0, X1, Y0, Y1, res, nT = Rx[0], Rx[1], 0.05, Ry[1], 0.05, 48
    nx, ny = math.floor((X1 - X0) / res) + 1, math.floor((Y1 - Y0) / res) + 1
    dth = 2 * math.pi / nT; thG = 0 if end == "west" else math.pi; xEnd = pb["x"][0] if end == "west" else pb["x"][1]
    cache = {}
    def pose(i, j, k): return (X0 + i * res, Y0 + j * res, k * dth)
    def free(i, j, k):
        if (i, j, k) in cache: return cache[(i, j, k)]
        x, y, th = pose(i, j, k); P = wc_poly(x, y, th, WC["gap"]); bb = bounds(P)
        ok = bb[0] >= X0 - 0.6 and bb[1] <= X1 + 0.6 and bb[2] >= Y0 - 0.6 and bb[3] <= Y1 + 0.6
        if ok:
            for o, ob in O:
                if not (bb[1] < ob[0] or ob[1] < bb[0] or bb[3] < ob[2] or ob[3] < bb[2]) and overlap(P, o): ok = False; break
        cache[(i, j, k)] = ok; return ok
    def goal(x, y, th):
        if abs(math.atan2(math.sin(th - thG), math.cos(th - thG))) > 0.14 or abs(y - yc) > 0.15: return False
        f = x + math.cos(th) * (WC["L"] - WC["axle"])
        return (xEnd - 0.25 <= f <= xEnd + 0.30) if end == "west" else (xEnd - 0.30 <= f <= xEnd + 0.25)
    from collections import deque
    st = (jsround((12.5 - X0) / res), jsround((0.75 - Y0) / res), jsround((math.pi / 2) / dth) % nT)
    q = deque([st]); seen = {st}; par = {st: None}; expanded = 0
    while q:
        cur = q.popleft(); expanded += 1; i, j, k = cur; x, y, th = pose(i, j, k)
        if goal(x, y, th):
            path = []; c = cur
            while c is not None: path.append(pose(*c)); c = par[c]
            return dict(found=True, poses=len(path), expanded=expanded, path=path[::-1], obs=O)
        c, s = math.cos(k * dth), math.sin(k * dth)
        for a, b, kk in ((i + jsround(c * 2), j + jsround(s * 2), k), (i + jsround(c * -2), j + jsround(s * -2), k), (i, j, (k + 1) % nT), (i, j, (k + nT - 1) % nT)):
            if a < 0 or b < 0 or a >= nx or b >= ny or (a, b, kk) in seen: continue
            seen.add((a, b, kk))
            if not free(a, b, kk): continue
            par[(a, b, kk)] = cur; q.append((a, b, kk))
    return dict(found=False, expanded=expanded)


# ---------------- 2. 照度 ----------------
NEXP = 1.5
def I0(flux, cut): c = math.radians(cut); return flux * (NEXP + 1) / (2 * math.pi * (1 - math.cos(c) ** (NEXP + 1)))
def seg_hits_box(p, q, b):
    t0, t1 = 1e-4, 1 - 1e-4; d = [q[i] - p[i] for i in range(3)]
    lo, hi = (b[0], b[2], b[4]), (b[1], b[3], b[5])
    for i in range(3):
        if abs(d[i]) < 1e-12:
            if p[i] < lo[i] or p[i] > hi[i]: return False
            continue
        a, c = (lo[i] - p[i]) / d[i], (hi[i] - p[i]) / d[i]
        if a > c: a, c = c, a
        t0, t1 = max(t0, a), min(t1, c)
        if t0 > t1: return False
    return True
def path_min(n):
    f = model("W1"); b1 = f["bed1"]; b2 = f["bed2"]; H = 2.8
    occ = [(b1["x0"], b1["x1"], b1["y0"], b1["y1"], 0.05, 0.55), (b2["x0"], b2["x1"], b2["y0"], b2["y1"], 0.05, 0.55),
           (2.99, 3.01, 3.4, 6.0, 0.15, 2.1), (0, 2.4, 2.25, 2.29, 0, H), (2.38, 2.42, 1.75, 2.27, 0, H), (2.38, 2.42, 0, 0.55, 0, H)]
    lights = [((b1["x1"] + 0.02, 4.25, 0.15), (0.5, 0, -1), 65, 10), ((b1["x1"] - 0.02, b1["y0"] - 0.03, 0.30), (0.6, -1, -1.2), 70, 8), ((2.42, 2.05, 0.30), (1, 0, -1), 70, 12)]
    route = [(2.45, 4.25), (2.55, 4.0), (2.7, 3.0), (2.75, 1.4)]
    pts = [(route[i][0] + k / n * (route[i + 1][0] - route[i][0]), route[i][1] + k / n * (route[i + 1][1] - route[i][1]), 0.0) for i in range(3) for k in range(n + 1)]
    def E(P):
        tot = 0.0
        for s, aim, cut, flux in lights:
            v = [P[i] - s[i] for i in range(3)]; d = math.sqrt(sum(c * c for c in v)); u = [c / d for c in v]
            la = math.sqrt(sum(c * c for c in aim)); a = [c / la for c in aim]
            cg = sum(u[i] * a[i] for i in range(3))
            if cg <= math.cos(math.radians(cut)): continue
            cr = -u[2]
            if cr <= 0 or any(seg_hits_box(s, P, b) for b in occ): continue
            tot += I0(flux, cut) * cg ** NEXP * cr / (d * d)
        return tot
    return 0.75 * min(E(P) for P in pts)
def indirect(flux=22.5, rf=0.15, rw=0.7, rc=0.8, W=6, D=6, H=2.8):
    Af = Ac = W * D; Aw = 2 * (W + D) * H; At = Af + Ac + Aw; ravg = (rf * Af + rc * Ac + rw * Aw) / At
    return rf * flux / (At * (1 - ravg)), ravg, At


# ---------------- 3. 步态 ----------------
def gait(seed=11):
    s = seed & 0xFFFFFFFF
    def R():
        nonlocal s; s = (s * 1664525 + 1013904223) & 0xFFFFFFFF; return s / 4294967296
    x0, x1 = 12.4, 17.25; start = x0 + 0.35; xend = x1 - 0.40 - 0.25; sens = 0.0127
    heel = {"L": start, "R": start}; foot = "R"; steps = []
    while True:
        other = "L" if foot == "R" else "R"
        ln = (0.38 if foot == "L" else 0.30) + (R() * 2 - 1) * 0.02
        nx = heel[other] + ln
        if nx > xend: break
        steps.append([foot, round(nx, 4)]); heel[foot] = nx; foot = other
    q = lambda x: jsround(x / sens) * sens + (R() - 0.5) * sens
    prev = {"L": q(start)}; prev["R"] = q(start)
    L, Rr = [], []
    for ft, ht in steps:
        hm = round(q(ht), 4); other = "L" if ft == "R" else "R"
        (L if ft == "L" else Rr).append(round(hm - prev[other], 4)); prev[ft] = hm
    mL, mR = sum(L) / len(L), sum(Rr) / len(Rr)
    return dict(n=len(steps), nL=len(L), nR=len(Rr), meanL_cm=round(mL * 100, 3), meanR_cm=round(mR * 100, 3), diff_cm=round((mL - mR) * 100, 3), SI=round(abs(mL - mR) / ((mL + mR) / 2) * 100, 2))


if __name__ == "__main__":
    out = {}
    sat = dict(separate=overlap(rect(0, 1, 0, 1), rect(1.1, 2, 0, 1)), touching=overlap(rect(0, 1, 0, 1), rect(1, 2, 0, 1)), overlapping=overlap(rect(0, 1, 0, 1), rect(0.5, 2, 0.5, 2)))
    out["sat"] = sat; print("SAT", sat)
    for v, y, o in (("W1", 4.6, 0.3), ("W0", 4.6, 0.35), ("W0", 4.6, 0.3)):
        r = bedside(v, y, o)
        rec = {k: r[k] for k in ("found", "expanded")}
        if r["found"]: rec.update(poses=r["poses"], goal=r["goal"], sweep_bad_edges=sweep_check(r))
        out[f"bedside_{v}_{y}_{o}"] = rec; print("bedside", v, y, o, rec)
    for opt, end in (("T0", "west"), ("T1", "west"), ("T1", "east"), ("T2", "west"), ("T2", "east")):
        r = bar_end(opt, end); rec = {k: r[k] for k in ("found", "expanded")}
        if r["found"]: rec.update(poses=r["poses"], sweep_bad_edges=sweep_check(r))
        out[f"bar_{opt}_{end}"] = rec; print("bar", opt, end, rec)
    bed = []
    for v in ("W0", "W1"):
        for y in (4.25, 4.6):
            for o in (0.15, 0.2, 0.25, 0.3, 0.35):
                r = bedside(v, y, o); bed.append(dict(layout=v, seatY=y, carerOffset=o, found=r["found"], expanded=r["expanded"], poses=r.get("poses"), sweep_bad_edges=sweep_check(r) if r["found"] else None))
    out["bedside_20"] = bed
    out["bedside_summary"] = {v: dict(found=sum(1 for b in bed if b["layout"] == v and b["found"]), sweep_clean=sum(1 for b in bed if b["layout"] == v and b["found"] and b["sweep_bad_edges"] == 0)) for v in ("W0", "W1")}
    print("bedside summary", out["bedside_summary"])
    pm = {n: round(path_min(n), 5) for n in (10, 100, 1000)}
    out["path_min_lx"] = pm; print("path min (75%)", pm)
    e, ravg, At = indirect(); out["indirect"] = dict(E=round(e, 4), ravg=round(ravg, 4), At=At); print("indirect", out["indirect"])
    out["gait"] = gait(); print("gait", out["gait"])
    out["edge_load_kg"] = round(62 * 0.72, 2); print("edge load", out["edge_load_kg"])
    (ROOT / "results" / "independent_recheck.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
