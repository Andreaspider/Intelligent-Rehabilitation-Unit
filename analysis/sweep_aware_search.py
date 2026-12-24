#!/usr/bin/env python3
"""连续扫掠复核：在 BFS 扩展每条边时同时检查 9 个中间位姿（平移线性插值、转向绕后轮轴插值），
判断"考虑运动过程中的碰撞"后目标是否仍然可达。独立 Python 实现，不调用 src/core。

    python analysis/sweep_aware_search.py   → 写 results/sweep_aware_search.json
"""
import json, math, sys
from collections import deque
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import independent_recheck as ir

def search(case):
    kind, args = case
    # 复用独立实现的几何，只替换搜索：重新构造障碍物与目标
    if kind == "bed":
        v, seatY, off = args
        f = ir.model(v); b1 = f["bed1"]
        obs = [o for o in ir.obstacles(f) if ir.bounds(o)[0] < 6.2 and ir.bounds(o)[2] > -0.3] + [ir.rect(5.25, 5.9, 1.0, 2.9)]
        X0, X1, Y0, Y1 = 0.05, 5.95, 0.05, 5.95; start = (4.3, 0.75)
        S = (b1["x1"], seatY); thG = -math.pi / 2 + math.radians(45)
        carer = ir.rect(S[0] + 0.35, S[0] + 0.85, S[1] - off - 0.3, S[1] - off + 0.3)
        def goal(x, y, th):
            if abs(math.atan2(math.sin(th - thG), math.cos(th - thG))) > 0.07: return False
            cx, cy = x + math.cos(th) * 0.2, y + math.sin(th) * 0.2; d = math.hypot(cx - S[0], cy - S[1])
            if d < 0.55 or d > 0.95 or cy < S[1] + 0.3: return False
            P = ir.wc_poly(x, y, th, 0, ir.WC["Lt"])
            return min(p[0] for p in P) <= b1["x1"] + 0.25 and not ir.overlap(P, carer)
    else:
        opt, end = args

        pb = json.loads(json.dumps(ir.B["furniture"]["parallel_bars"]))
        if opt == "T1": pb["x"] = [round(v + 0.4, 3) for v in pb["x"]]; pb["posts_x"] = [round(v + 0.4, 3) for v in pb["posts_x"]]
        if opt == "T2":
            L = 4.0; x0 = 10.8 + (7.2 - L) / 2; pb["x"] = [x0, x0 + L]; pb["posts_x"] = [round(v, 3) for v in (x0, x0 + L / 3, x0 + 2 * L / 3, x0 + L)]
        Rx = ir.B["rooms"]["training"]["x"]; yc = (pb["rails_y"][0] + pb["rails_y"][1]) / 2
        obs = []
        for (ax, ay), (bx, by) in ir.B["walls_raw"]:
            o = ir.rect(min(ax, bx) - 0.05, max(ax, bx) + 0.05, min(ay, by) - 0.05, max(ay, by) + 0.05); b = ir.bounds(o)
            if b[1] > Rx[0] - 0.2 and b[2] > -0.3: obs.append(o)
        obs.append(ir.rect(pb["x"][0] + 0.35, pb["x"][1] - 0.35, pb["rails_y"][0] + 0.05, pb["rails_y"][1] - 0.05))
        for y in pb["rails_y"]:
            for x in pb["posts_x"]: obs.append([(x + 0.085 * math.cos(2 * math.pi * i / 10), y + 0.085 * math.sin(2 * math.pi * i / 10)) for i in range(10)])
        X0, X1, Y0, Y1 = Rx[0], Rx[1], 0.05, ir.B["rooms"]["training"]["y"][1]; start = (12.5, 0.75)
        thG = 0 if end == "west" else math.pi; xEnd = pb["x"][0] if end == "west" else pb["x"][1]
        def goal(x, y, th):
            if abs(math.atan2(math.sin(th - thG), math.cos(th - thG))) > 0.14 or abs(y - yc) > 0.15: return False
            fx = x + math.cos(th) * 0.85
            return (xEnd - 0.25 <= fx <= xEnd + 0.30) if end == "west" else (xEnd - 0.30 <= fx <= xEnd + 0.25)
    O = [(o, ir.bounds(o)) for o in obs]; res, nT = 0.05, 48; dth = 2 * math.pi / nT
    nx, ny = math.floor((X1 - X0) / res) + 1, math.floor((Y1 - Y0) / res) + 1
    def hit(x, y, th):
        P = ir.wc_poly(x, y, th, ir.WC["gap"]); bb = ir.bounds(P)
        if not (bb[0] >= X0 - 0.6 and bb[1] <= X1 + 0.6 and bb[2] >= Y0 - 0.6 and bb[3] <= Y1 + 0.6): return True
        return any(not (bb[1] < ob[0] or ob[1] < bb[0] or bb[3] < ob[2] or ob[3] < bb[2]) and ir.overlap(P, o) for o, ob in O)
    pose = lambda i, j, k: (X0 + i * res, Y0 + j * res, k * dth)
    nodefree = {}
    def nfree(n):
        if n not in nodefree: nodefree[n] = not hit(*pose(*n))
        return nodefree[n]
    def edge_ok(a, b):
        (x0, y0, t0), (x1, y1, t1) = pose(*a), pose(*b); dt = math.atan2(math.sin(t1 - t0), math.cos(t1 - t0))
        return all(not hit(x0 + f * (x1 - x0), y0 + f * (y1 - y0), t0 + f * dt) for f in (s / 10 for s in range(1, 10)))
    st = (ir.jsround((start[0] - X0) / res), ir.jsround((start[1] - Y0) / res), ir.jsround((math.pi / 2) / dth) % nT)
    q = deque([st]); seen = {st}; par = {st: None}; expanded = 0
    while q:
        cur = q.popleft(); expanded += 1; i, j, k = cur
        if goal(*pose(*cur)):
            n = 0; c = cur
            while c is not None: n += 1; c = par[c]
            return dict(found=True, poses=n, expanded=expanded)
        c, s = math.cos(k * dth), math.sin(k * dth)
        for nb in ((i + ir.jsround(c * 2), j + ir.jsround(s * 2), k), (i + ir.jsround(c * -2), j + ir.jsround(s * -2), k), (i, j, (k + 1) % nT), (i, j, (k + nT - 1) % nT)):
            a, b, kk = nb
            if a < 0 or b < 0 or a >= nx or b >= ny or nb in seen: continue
            if not nfree(nb) or not edge_ok(cur, nb): continue      # 节点与边都无碰撞才扩展（边被拒时不标记 seen，可从其他方向到达）
            seen.add(nb); par[nb] = cur; q.append(nb)
    return dict(found=False, expanded=expanded)

if __name__ == "__main__":
    cases = [("bar", ("T1", "west")), ("bar", ("T2", "west")), ("bar", ("T2", "east")), ("bed", ("W0", 4.6, 0.35)), ("bed", ("W1", 4.6, 0.3)), ("bed", ("W1", 4.6, 0.25)), ("bed", ("W1", 4.6, 0.35))]
    out = {}
    for c in cases:
        r = search(c); key = f"{c[0]}_{'_'.join(map(str, c[1]))}"; out[key] = r; print(key, r, flush=True)
    (ir.ROOT / "results" / "sweep_aware_search.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
