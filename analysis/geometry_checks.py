#!/usr/bin/env python3
"""第二轮初步几何核算（静态位姿检查，不是运动包络仿真）。

全部读取 model/baseline.json；所有"假设"在 ASSUME 中集中列出，便于审查与改参。
输出：exports/geometry_checks.md
"""
import json, math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
B = json.loads((ROOT / "model/baseline.json").read_text(encoding="utf-8"))
F = B["furniture"]

ASSUME = {
    "chair_gap_to_bed": 0.05,      # 轮椅与床沿最小间隙 (m)
    "hip_half_width": 0.25,        # 坐于床沿时髋部半宽 + 余量 (m)，轮椅从此处开始
    "carer_zone": (0.60, 0.60),    # 陪护在患者正前方的站立/操作区 (东西深 × 南北宽, m) —— 人体尺寸假设，待查 GB/T 10000 / GB/T 13547
    "gb51039_bed_gap": 0.80,       # GB 51039 5.5.5 平行两床净距（二手来源佐证，待原文核对）
    "gb51039_bed_wall": 0.60,      # 同条：靠墙床沿与墙净距
    "v_wheelchair": 0.8,           # 陪护推行轮椅速度 m/s（假设）
    "v_nurse": 1.4,                # 护士快步 m/s（假设）
    "v_robot": 0.6,                # 机器人走廊限速 m/s（假设，取决于产品设置）
    "nurse_shoulder": 0.50,        # 护士肩宽 + 摆臂 (m)（假设）
    "robot_side_field": [0.0, 0.2, 0.3, 0.5],  # 机器人两侧安全距离候选 (m)
}
WC = B["task_text"]["wheelchair"]; RB = B["task_text"]["robot"]

# ---------------- 简单多边形工具 ----------------
def rect_poly(cx, cy, L, W, theta_deg):
    """长 L 沿局部 y 轴，宽 W 沿局部 x 轴；theta 为长轴相对 +y(床长方向) 的转角。"""
    t = math.radians(theta_deg)
    ux, uy = math.sin(t), math.cos(t)        # 长轴方向
    vx, vy = uy, -ux                         # 宽轴方向
    pts = []
    for a, b in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
        pts.append((cx + a * W / 2 * vx + b * L / 2 * ux, cy + a * W / 2 * vy + b * L / 2 * uy))
    return pts

def box(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

def overlap(P, Q):
    for poly in (P, Q):
        for i in range(len(poly)):
            x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % len(poly)]
            nx, ny = y2 - y1, x1 - x2
            a = [nx * x + ny * y for x, y in P]; b = [nx * x + ny * y for x, y in Q]
            if max(a) <= min(b) + 1e-9 or max(b) <= min(a) + 1e-9:
                return False
    return True

def bounds(P):
    xs = [p[0] for p in P]; ys = [p[1] for p in P]
    return min(xs), max(xs), min(ys), max(ys)

def place_chair(theta, hip_y, side, bed_east):
    """把轮椅放在坐于床东沿的患者 左侧(北, side=+1) 或 右侧(南, side=-1)。"""
    P = rect_poly(0, 0, WC["L"], WC["W"], theta * side)
    x0, x1, y0, y1 = bounds(P)
    dx = bed_east + ASSUME["chair_gap_to_bed"] - x0
    if side > 0:
        dy = hip_y + ASSUME["hip_half_width"] - y0
    else:
        dy = hip_y - ASSUME["hip_half_width"] - y1
    return [(x + dx, y + dy) for x, y in P]

# ---------------- A. 病房床旁方案 ----------------
def ward_options():
    b1, b2, c1, c2 = F["bed1"], F["bed2"], F["cabinet1"], F["cabinet2"]
    def mv(r, dx): return {**r, "x0": round(r["x0"] + dx, 3), "x1": round(r["x1"] + dx, 3)}
    gap = 0.10
    opts = {}
    opts["W0 原布局"] = dict(b1=b1, b2=b2, c1=c1, c2=c2)
    c2e = {**c2, "x0": round(b2["x1"] + gap, 3), "x1": round(b2["x1"] + gap + 0.55, 3)}
    opts["W1 仅2床床头柜移至2床东侧"] = dict(b1=b1, b2=b2, c1=c1, c2=c2e)
    b2s = mv(b2, 0.30)
    c2s = {**c2, "x0": round(b2s["x1"] + gap, 3), "x1": round(b2s["x1"] + gap + 0.55, 3)}
    opts["W2 W1+2床东移0.30 m"] = dict(b1=b1, b2=b2s, c1=c1, c2=c2s)
    b1w = mv(b1, -0.30)
    c1e = {**c1, "x0": round(b1w["x1"] + gap, 3), "x1": round(b1w["x1"] + gap + 0.55, 3)}
    opts["W3 1床西移0.30 m+两床床头柜均移到各自东侧"] = dict(b1=b1w, b2=b2, c1=c1e, c2=c2e)
    rows = []
    for name, o in opts.items():
        b1, b2, c1, c2 = o["b1"], o["b2"], o["c1"], o["c2"]
        obstacles = [box(c2["x0"], c2["x1"], c2["y0"], c2["y1"]), box(b2["x0"], b2["x1"], b2["y0"], b2["y1"]),
                     box(c1["x0"], c1["x1"], c1["y0"], c1["y1"]) if c1["x0"] > b1["x1"] else None,
                     box(b1["x0"], 6.0, 6.0, 6.5)]  # 北墙
        obstacles = [p for p in obstacles if p]
        gap_head = round((min(c2["x0"], b2["x0"]) if c2["x0"] > b1["x1"] and c2["x0"] < b2["x0"] else b2["x0"]) - (c1["x1"] if c1["x0"] > b1["x1"] else b1["x1"]), 3)
        gap_body = round(b2["x0"] - b1["x1"], 3)
        b2_east = round(6.0 - b2["x1"], 3)
        b2_east_after_cab = round(6.0 - c2["x1"], 3) if c2["x0"] > b2["x1"] else b2_east
        b1_west = round(b1["x0"], 3)
        ok_gb = gap_body >= ASSUME["gb51039_bed_gap"] and b1_west >= ASSUME["gb51039_bed_wall"] and b2_east >= ASSUME["gb51039_bed_wall"]
        reach = "左手侧(东)" if c1["x0"] > b1["x1"] else "右手侧(西)"
        feas = {}
        for side, sname in [(+1, "向北(床头侧)"), (-1, "向南(床尾侧)")]:
            for theta in (0, 30, 45, 60, 90):
                good = []
                for k in range(0, 15):
                    hip = round(b1["y0"] + 0.45 + 0.1 * k, 2)   # 髋部位置：距床尾 0.45 m 起
                    if hip > b1["y1"] - 0.45: break
                    ch = place_chair(theta, hip, side, b1["x1"])
                    # 陪护区：患者正前方、略偏向轮椅的另一侧（保护侧），与轮椅不重叠
                    czc = hip - side * 0.15
                    cz = box(b1["x1"] + 0.05, b1["x1"] + 0.05 + ASSUME["carer_zone"][0],
                             czc - ASSUME["carer_zone"][1] / 2, czc + ASSUME["carer_zone"][1] / 2)
                    if side < 0:
                        hit_bath = overlap(ch, box(0, 2.4, 0, 2.27))
                    else:
                        hit_bath = False
                    if hit_bath or any(overlap(ch, ob) for ob in obstacles) or overlap(ch, cz) \
                            or any(overlap(cz, ob) for ob in obstacles):
                        continue
                    good.append(hip)
                feas[(sname, theta)] = good
        rows.append(dict(name=name, gap_head=gap_head, gap_body=gap_body, b1_west=b1_west, b2_east=b2_east,
                         b2_east_after_cab=b2_east_after_cab, gb=ok_gb, reach=reach, feas=feas))
    return rows

# ---------------- B. 机器人 ----------------
def robot_checks():
    L, W = RB["L"], RB["W"]
    d_rot = math.hypot(L, W)
    nd = B["openings"]["nurse_door"]
    out = {"rotate_in_place_diameter": round(d_rot, 3), "nurse_door_width": nd["width"],
           "door_minus_robot_width": round(nd["width"] - W, 3)}
    wb = F["nurse_workbench"]; st = F["nurse_storage"]
    # 护士站门以北、工作台以东的自由区
    free = dict(x=[wb["x1"], 10.8], y=[0.0, st["y0"]])
    out["nurse_free_zone"] = free
    docks = {"D1 东墙近门": box(10.8 - 0.1 - W, 10.8 - 0.1, 1.6, 1.6 + L),
             "D2 东墙深处": box(10.8 - 0.1 - W, 10.8 - 0.1, st["y0"] - 0.1 - L, st["y0"] - 0.1)}
    # 护士从座位到门的直线路径（离散点）与机器人停靠位的最小距离
    chair = F["nurse_chairs"][1]; door_c = ((nd["x"][0] + nd["x"][1]) / 2, 0.0)
    res = {}
    for k, P in docks.items():
        x0, x1, y0, y1 = bounds(P)
        dmin = 9
        for i in range(101):
            t = i / 100; px = chair["cx"] + t * (door_c[0] - chair["cx"]); py = chair["cy"] + t * (door_c[1] - chair["cy"])
            dx = max(x0 - px, 0, px - x1); dy = max(y0 - py, 0, py - y1)
            dmin = min(dmin, math.hypot(dx, dy))
        aisle = round(x0 - wb["x1"], 3)
        res[k] = dict(box=[round(x0, 2), round(x1, 2), round(y0, 2), round(y1, 2)],
                      min_dist_to_nurse_path=round(dmin, 2), aisle_to_workbench_end=aisle,
                      inside_travel=round(y0 + L / 2, 2))
    out["docks"] = res
    return out

# ---------------- C. 走廊截面与时空 ----------------
def corridor_checks():
    Wc = 2.4
    unit = WC["W"]                   # 轮椅+身后陪护：横向取轮椅宽
    rows = []
    for f in ASSUME["robot_side_field"]:
        need3 = unit + RB["W"] + ASSUME["nurse_shoulder"] + 2 * f + 0.1 * 2   # 0.1：人与墙/人与人的最小余量
        need2 = unit + RB["W"] + 2 * f + 0.1
        rows.append(dict(field=f, three_abreast=round(need3, 2), wc_robot=round(need2, 2),
                         ok3=need3 <= Wc, ok2=need2 <= Wc))
    # 时空：各方到达护士站门区 [9.2,10.6] 的时刻（t=0 轮椅前缘出病房门）
    wd = B["openings"]["ward_door"]; nd = B["openings"]["nurse_door"]
    x_wc0 = (wd["x"][0] + wd["x"][1]) / 2
    t_turn = 5.0                      # 出门转向耗时假设
    unit_len = WC["L"] + 0.65         # 轮椅+陪护纵向长度（假设）
    wc_in = t_turn + (nd["x"][0] - x_wc0) / ASSUME["v_wheelchair"]
    wc_out = t_turn + (nd["x"][1] + unit_len - x_wc0) / ASSUME["v_wheelchair"]
    tl = []
    for x_robot0 in (13.0, 15.0, 18.0):
        r_in = (x_robot0 - nd["x"][1]) / ASSUME["v_robot"]
        tl.append(dict(robot_start_x=x_robot0, robot_at_nurse_door=round(r_in, 1)))
    chair = F["nurse_chairs"][1]
    n_exit = math.hypot((nd["x"][0] + nd["x"][1]) / 2 - chair["cx"], chair["cy"]) / ASSUME["v_nurse"]
    return dict(rows=rows, wc_in=round(wc_in, 1), wc_out=round(wc_out, 1), robot=tl,
                nurse_exit_after_call=round(n_exit + 2.0, 1))

# ---------------- D. 训练区 ----------------
def training_checks():
    pb = F["parallel_bars"]; room = B["rooms"]["training"]
    out = []
    for name, L, shift in [("T0 原位", pb["length"], 0.0), ("T1 东移0.30 m", pb["length"], 0.30),
                           ("T2 缩短至4.0 m居中", 4.0, None), ("T3 缩短至3.6 m居中", 3.6, None)]:
        if shift is None:
            x0 = room["x"][0] + (7.2 - L) / 2
        else:
            x0 = pb["x"][0] + shift
        west = round(x0 - room["x"][0], 2); east = round(room["x"][1] - (x0 + L), 2)
        out.append(dict(name=name, length=L, west=west, east=east,
                        west_ge_wc=west >= WC["L"] + 0.3, west_ge_1p5=west >= 1.5, east_ge_1p5=east >= 1.5))
    return out

def main():
    md = ["# 第二轮初步几何核算（静态位姿，非运动包络）", "",
          "数据源：`model/baseline.json`（由任务书 PDF 矢量坐标自动生成）。假设集中列于下表，全部可改。", "",
          "| 假设 | 取值 |", "|---|---|"]
    md += [f"| {k} | {v} |" for k, v in ASSUME.items()]
    md += ["", "## A. 病房床旁方案（1床东侧）", "",
           "| 方案 | 1床东侧·床头段净宽 | 1床东侧·床身段净宽 | 1床西侧至墙 | 2床东侧至墙 | 2床东侧(扣床头柜后,仅床头段) | 5.5.5 床距/靠墙 | 1床床头柜位于 |",
           "|---|---|---|---|---|---|---|---|"]
    rows = ward_options()
    for r in rows:
        md.append(f"| {r['name']} | {r['gap_head']} | {r['gap_body']} | {r['b1_west']} | {r['b2_east']} | {r['b2_east_after_cab']} | {'满足' if r['gb'] else '不满足'} | {r['reach']} |")
    md += ["", "**静态位姿可行性**：患者坐于1床东沿（面向东），轮椅置于其左侧（向北）或右侧（向南），陪护区 0.6×0.6 m 在患者正前方。表中为可行的髋部 y 坐标（m，1床床尾 y=3.61）。", "",
           "| 方案 | 方向 | 0° | 30° | 45° | 60° | 90° |", "|---|---|---|---|---|---|---|"]
    for r in rows:
        for sname in ("向北(床头侧)", "向南(床尾侧)"):
            cells = []
            for th in (0, 30, 45, 60, 90):
                g = r["feas"][(sname, th)]
                cells.append(f"{g[0]}–{g[-1]}" if g else "✗")
            md.append(f"| {r['name']} | {sname} | " + " | ".join(cells) + " |")
    rc = robot_checks()
    md += ["", "## B. 送药机器人", "",
           f"- 原地旋转包络直径 = √(0.8²+0.6²) = **{rc['rotate_in_place_diameter']} m**（差速底盘假设）；护士站门图示开口 {rc['nurse_door_width']} m，比机器人宽 {rc['door_minus_robot_width']} m。",
           f"- 护士站内工作台以东、北墙柜以南的自由区：x {rc['nurse_free_zone']['x']}，y {rc['nurse_free_zone']['y']}。", "",
           "| 停靠位 | 占位 [x0,x1,y0,y1] | 距护士座位→门路径最小距离 | 与工作台端部通道 | 进站后行驶距离≈ |", "|---|---|---|---|---|"]
    for k, v in rc["docks"].items():
        md.append(f"| {k} | {v['box']} | {v['min_dist_to_nurse_path']} m | {v['aisle_to_workbench_end']} m | {v['inside_travel']} m |")
    cc = corridor_checks()
    md += ["", "## C. 走廊截面（2.4 m）", "",
           "| 机器人单侧安全距离 | 轮椅+机器人+护士并排所需 | 结论 | 轮椅+机器人并排所需 | 结论 |", "|---|---|---|---|---|"]
    for r in cc["rows"]:
        md.append(f"| {r['field']} | {r['three_abreast']} | {'可' if r['ok3'] else '不可'} | {r['wc_robot']} | {'可' if r['ok2'] else '不可'} |")
    md += ["", f"**时空粗算（t=0：轮椅出病房门）**：轮椅组合单元约 t={cc['wc_in']}–{cc['wc_out']} s 占用护士站门前区段（x 9.2–10.6）；",
           f"护士接铃后约 {cc['nurse_exit_after_call']} s 从护士站门出来；机器人到达护士站门的时刻（取决于 t=0 时它在哪里）："]
    for r in cc["robot"]:
        md.append(f"- 机器人 t=0 位于 x={r['robot_start_x']} → 约 t={r['robot_at_nurse_door']} s 到达护士站门")
    md += ["", "## D. 训练区平行杠两端空间", "", "| 方案 | 杠长 | 西端 | 东端 | 西端≥轮椅长+0.3 | 西端≥1.5 | 东端≥1.5 |", "|---|---|---|---|---|---|---|"]
    for r in training_checks():
        md.append(f"| {r['name']} | {r['length']} | {r['west']} | {r['east']} | {'是' if r['west_ge_wc'] else '否'} | {'是' if r['west_ge_1p5'] else '否'} | {'是' if r['east_ge_1p5'] else '否'} |")
    (Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "exports/geometry_checks.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md))

if __name__ == "__main__":
    main()
