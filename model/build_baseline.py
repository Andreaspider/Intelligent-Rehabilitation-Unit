#!/usr/bin/env python3
"""从教师任务书 PDF 的矢量绘图指令中提取教学平面图，生成带来源标注的原始建筑底模。

用法:  python3 model/build_baseline.py <任务书.pdf>
输出:  model/baseline.json   参数化底模（唯一数据源）
       model/baseline_plan.svg  核对用平面图
       model/baseline.dxf     AutoCAD R12 DXF（可直接用 CAD 打开）

来源标注 (provenance):
  pdf_vector   —— 直接由 PDF 矢量坐标换算（比例由图中 6.0 m 尺寸线标定）
  pdf_label    —— 图中文字标注的尺寸
  task_text    —— 任务书正文给出的数值
  interpretation —— 对图元含义的人工判读（如"这个矩形是床头柜"），需在汇报中说明
本脚本不做任何设计改动；所有改造方案在其他文件中以"相对底模的差异"表达。
"""
import base64, json, math, re, sys, zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent

# ---------- 1. 读取 PDF 中的平面图内容流 ----------
def plan_stream(pdf_path):
    data = Path(pdf_path).read_bytes()
    for m in re.finditer(rb"stream\r?\n", data):
        st = m.end(); en = data.find(b"endstream", st)
        raw = data[st:en].strip()
        if raw.endswith(b"~>"):
            raw = raw[:-2]
        try:
            txt = zlib.decompress(base64.a85decode(raw)).decode("latin1")
        except Exception:
            continue
        if " re" in txt and "[1.6 1.5] 0 d" in txt:   # 含虚线门洞的那个流就是平面图
            return txt
    sys.exit("未找到平面图内容流")

# ---------- 2. 解析绘图指令 ----------
def parse(txt):
    width, dash = None, "[]"
    segs, rects, circles = [], [], []
    lines = txt.split("\n")
    i = 0
    while i < len(lines):
        l = lines[i].strip()
        if re.fullmatch(r"[\d.]+ w", l):
            width = float(l.split()[0])
        elif l.endswith(" d"):
            dash = l[: l.rfind("]") + 1]
        m = re.fullmatch(r"n ([-\d.]+) ([-\d.]+) m ([-\d.]+) ([-\d.]+) l S", l)
        if m:
            segs.append(dict(p=[float(v) for v in m.groups()], w=width, dashed=dash != "[]"))
        m = re.fullmatch(r"n ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) re (\S+)", l)
        if m:
            rects.append([float(v) for v in m.groups()[:4]])
        m = re.fullmatch(r"([-\d.]+) ([-\d.]+) m", l)
        if m and i + 1 < len(lines) and lines[i + 1].strip().endswith(" c"):
            pts = []
            for k in range(1, 5):
                pts += [float(v) for v in lines[i + k].split()[:6]]
            xs, ys = pts[0::2], pts[1::2]
            circles.append(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, (max(xs) - min(xs)) / 2))
            i += 4
        i += 1
    return segs, rects, circles

# ---------- 3. 标定比例与原点 ----------
def calibrate(segs):
    walls = [s for s in segs if s["w"] == 1.55]
    xs = sorted({round(v, 4) for s in walls for v in (s["p"][0], s["p"][2])})
    ys = sorted({round(v, 4) for s in walls for v in (s["p"][1], s["p"][3])})
    x0 = xs[0]
    # 病房宽 6.0 m 的标注：第一道内墙
    top = max(ys)
    inner = sorted({round(s["p"][0], 4) for s in walls
                    if s["p"][0] == s["p"][2] and x0 < s["p"][0] < xs[-1] and max(s["p"][1], s["p"][3]) == top})
    k = (inner[0] - x0) / 6.0                       # pt / m
    corridor_wall = sorted(ys)[1]                   # 走廊北墙（房间南墙）
    return x0, corridor_wall, k

def to_m(x, y, x0, y0, k):
    return round((x - x0) / k, 3), round((y - y0) / k, 3)

def build(pdf):
    txt = plan_stream(pdf)
    segs, rects, circles = parse(txt)
    x0, y0, k = calibrate(segs)
    M = lambda x, y: to_m(x, y, x0, y0, k)

    walls, openings = [], []
    for s in segs:
        a = M(*s["p"][:2]); b = M(*s["p"][2:])
        if s["w"] == 1.55:
            walls.append([a, b])
        elif s["dashed"]:
            openings.append([a, b])

    rm = []
    for x, y, w, h in rects:
        (ax, ay), (bx, by) = M(x, y), M(x + w, y + h)
        rm.append(dict(x0=min(ax, bx), x1=max(ax, bx), y0=min(ay, by), y1=max(ay, by)))
    cm = [dict(cx=M(cx, cy)[0], cy=M(cx, cy)[1], r=round(r / k, 3)) for cx, cy, r in circles]

    def find(pred):
        hit = [r for r in rm if pred(r)]
        assert hit, "图元匹配失败"
        return hit

    beds = find(lambda r: abs((r["x1"] - r["x0"]) - 1.12) < 0.02 and abs((r["y1"] - r["y0"]) - 2.17) < 0.02)
    cabinets = find(lambda r: abs((r["x1"] - r["x0"]) - 0.55) < 0.02 and r["y0"] > 5)
    pillows = find(lambda r: abs((r["x1"] - r["x0"]) - 0.88) < 0.02)
    workbench = find(lambda r: r["y0"] < 0.1 and 6 < r["x0"] < 6.1)[0]
    storage = find(lambda r: r["y0"] > 5 and (r["x1"] - r["x0"]) > 4)[0]
    beds.sort(key=lambda r: r["x0"]); cabinets.sort(key=lambda r: r["x0"])
    chairs = sorted([c for c in cm if c["r"] > 0.15], key=lambda c: c["cx"])
    posts = sorted([c for c in cm if c["r"] < 0.15], key=lambda c: (c["cy"], c["cx"]))
    bar_y = sorted({p["cy"] for p in posts})
    bar_x = sorted({p["cx"] for p in posts})

    def opening_on(y=None, x=None):
        out = []
        for (a, b) in openings:
            if y is not None and abs(a[1] - y) < 0.01 and abs(b[1] - y) < 0.01:
                out.append(sorted([a[0], b[0]]))
            if x is not None and abs(a[0] - x) < 0.01 and abs(b[0] - x) < 0.01:
                out.append(sorted([a[1], b[1]]))
        return sorted(out)

    corr = opening_on(y=0.0)
    bath_wall_y = max(p[1] for w in walls for p in w if 0 < p[1] < 3)
    bath_door = opening_on(x=2.4)

    P = "pdf_vector"
    model = {
        "meta": {
            "source": Path(pdf).name,
            "scale_pt_per_m": round(k, 4),
            "origin_pt": [round(x0, 4), round(y0, 4)],   # PDF 用户坐标（原点在页面左下角）
            "origin": "病房西南角 = 病房南墙(走廊北墙)线与病房西墙线交点",
            "axes": "x 向东(电梯厅方向), y 向北(进入房间); 走廊 y ∈ [-2.4, 0]",
            "precision_m": 0.02,
            "warning": "教学平面图为单线示意：墙厚为 0，门洞为图示开口，非实测净宽。所有尺寸为墙线/图元边线尺寸。",
        },
        "task_text": {
            "wheelchair": {"L": 1.20, "W": 0.70, "prov": "task_text"},
            "robot": {"L": 0.80, "W": 0.60, "prov": "task_text"},
            "patient_bed1": "右手活动不便，说话费力，平时坐轮椅，治疗师协助下练习走路",
            "patient_bed2": "睡眠较浅",
            "existing_systems": ["床旁呼叫系统", "送药机器人 1 台"],
        },
        "rooms": {
            "ward":     {"x": [0.0, 6.0],  "y": [0.0, 6.0], "label": "双人病房", "prov": P},
            "nurse":    {"x": [6.0, 10.8], "y": [0.0, 6.0], "label": "护士站", "prov": P},
            "training": {"x": [10.8, 18.0], "y": [0.0, 6.0], "label": "康复训练区", "prov": P},
            "corridor": {"x": [0.0, 18.0], "y": [-2.4, 0.0], "label": "共用走廊", "east_end": "开向电梯厅", "west_end": "封闭(尽端)", "prov": P},
            "bathroom": {"x": [0.0, 2.4], "y": [0.0, round(bath_wall_y, 3)], "label": "卫生间", "prov": P},
        },
        "openings": {
            "ward_door":     {"x": corr[0], "y": 0.0, "width": round(corr[0][1] - corr[0][0], 3), "prov": P, "note": "图示开口"},
            "nurse_door":    {"x": corr[1], "y": 0.0, "width": round(corr[1][1] - corr[1][0], 3), "prov": P, "note": "图示开口"},
            "training_door": {"x": corr[2], "y": 0.0, "width": round(corr[2][1] - corr[2][0], 3), "prov": P, "note": "图示开口"},
            "bath_door":     {"x": 2.4, "y": bath_door[0], "width": round(bath_door[0][1] - bath_door[0][0], 3), "faces": "east(朝病房)", "prov": P},
        },
        "furniture": {
            "bed1": {**beds[0], "head": "north", "prov": P, "id_prov": "interpretation(图中标注'1床')"},
            "bed2": {**beds[1], "head": "north", "prov": P, "id_prov": "interpretation(图中标注'2床')"},
            "pillow1": {**pillows[0], "prov": P}, "pillow2": {**pillows[1], "prov": P},
            "cabinet1": {**cabinets[0], "prov": P, "id_prov": "interpretation(床头小方块判读为床头柜)"},
            "cabinet2": {**cabinets[1], "prov": P, "id_prov": "interpretation"},
            "nurse_storage": {**storage, "modules": 5, "prov": P, "id_prov": "interpretation(北墙柜)"},
            "nurse_workbench": {**workbench, "prov": P, "id_prov": "pdf_label('工作台')", "note": "背靠走廊实墙"},
            "nurse_chairs": [{**c, "prov": P} for c in chairs],
            "parallel_bars": {
                "x": [bar_x[0], bar_x[-1]], "rails_y": bar_y,
                "length": round(bar_x[-1] - bar_x[0], 3),
                "rail_spacing_cc": round(bar_y[1] - bar_y[0], 3),
                "posts_x": bar_x, "post_r": posts[0]["r"], "prov": P, "id_prov": "pdf_label('平行杠')",
            },
        },
        "walls_raw": walls,
        "openings_raw": openings,
    }
    return model

# ---------- 4. 输出 SVG ----------
def svg(model, path):
    S = 50; pad = 1.0
    W = (18 + 2 * pad) * S; H = (8.4 + 2 * pad) * S
    X = lambda x: (x + pad) * S
    Y = lambda y: (6.0 + pad - y) * S
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" font-family="sans-serif">',
           '<rect width="100%" height="100%" fill="#fff"/>']
    c = model["rooms"]["corridor"]
    out.append(f'<rect x="{X(0)}" y="{Y(0)}" width="{18*S}" height="{2.4*S}" fill="#eef3f6"/>')
    for (a, b) in model["walls_raw"]:
        out.append(f'<line x1="{X(a[0])}" y1="{Y(a[1])}" x2="{X(b[0])}" y2="{Y(b[1])}" stroke="#233" stroke-width="4"/>')
    for (a, b) in model["openings_raw"]:
        out.append(f'<line x1="{X(a[0])}" y1="{Y(a[1])}" x2="{X(b[0])}" y2="{Y(b[1])}" stroke="#9ab" stroke-width="2" stroke-dasharray="5 4"/>')
    f = model["furniture"]
    for key in ["bed1", "bed2", "pillow1", "pillow2", "cabinet1", "cabinet2", "nurse_storage", "nurse_workbench"]:
        r = f[key]
        out.append(f'<rect x="{X(r["x0"])}" y="{Y(r["y1"])}" width="{(r["x1"]-r["x0"])*S}" height="{(r["y1"]-r["y0"])*S}" fill="#f4f6f7" stroke="#567" stroke-width="1.5"/>')
    for ch in f["nurse_chairs"]:
        out.append(f'<circle cx="{X(ch["cx"])}" cy="{Y(ch["cy"])}" r="{ch["r"]*S}" fill="#fff" stroke="#567"/>')
    pb = f["parallel_bars"]
    for y in pb["rails_y"]:
        out.append(f'<line x1="{X(pb["x"][0])}" y1="{Y(y)}" x2="{X(pb["x"][1])}" y2="{Y(y)}" stroke="#456" stroke-width="5"/>')
        for x in pb["posts_x"]:
            out.append(f'<circle cx="{X(x)}" cy="{Y(y)}" r="5" fill="#fff" stroke="#345" stroke-width="2"/>')
    labels = [("双人病房", 3.0, 3.0), ("卫生间", 1.2, 1.1), ("护士站", 8.4, 3.2), ("康复训练区", 14.4, 5.0),
              ("共用走廊", 9.0, -1.2), ("电梯厅 →", 17.0, -1.2), ("1床", 1.56, 4.4), ("2床", 4.51, 4.4)]
    for t, x, y in labels:
        out.append(f'<text x="{X(x)}" y="{Y(y)}" font-size="18" text-anchor="middle" fill="#234">{t}</text>')
    out.append(f'<text x="{X(0)}" y="{H-12}" font-size="14" fill="#678">原始底模（由任务书 PDF 矢量坐标自动生成；比例 {model["meta"]["scale_pt_per_m"]} pt/m；单线示意，墙厚为 0）</text>')
    out.append("</svg>")
    Path(path).write_text("\n".join(out), encoding="utf-8")

# ---------- 5. 输出 DXF (R12, 纯文本) ----------
def dxf(model, path):
    ents = []
    def line(a, b, layer):
        ents.append(f"0\nLINE\n8\n{layer}\n10\n{a[0]}\n20\n{a[1]}\n30\n0\n11\n{b[0]}\n21\n{b[1]}\n31\n0")
    def rect(r, layer):
        p = [(r["x0"], r["y0"]), (r["x1"], r["y0"]), (r["x1"], r["y1"]), (r["x0"], r["y1"])]
        for i in range(4):
            line(p[i], p[(i + 1) % 4], layer)
    def circle(cx, cy, rr, layer):
        ents.append(f"0\nCIRCLE\n8\n{layer}\n10\n{cx}\n20\n{cy}\n30\n0\n40\n{rr}")
    def text(t, x, y, h, layer):
        ents.append(f"0\nTEXT\n8\n{layer}\n10\n{x}\n20\n{y}\n30\n0\n40\n{h}\n1\n{t}")
    for a, b in model["walls_raw"]:
        line(a, b, "A-WALL")
    for a, b in model["openings_raw"]:
        line(a, b, "A-DOOR-OPENING")
    f = model["furniture"]
    for k in ["bed1", "bed2", "pillow1", "pillow2", "cabinet1", "cabinet2", "nurse_storage", "nurse_workbench"]:
        rect(f[k], "A-FURN")
    for ch in f["nurse_chairs"]:
        circle(ch["cx"], ch["cy"], ch["r"], "A-FURN")
    pb = f["parallel_bars"]
    for y in pb["rails_y"]:
        line((pb["x"][0], y), (pb["x"][1], y), "E-REHAB")
        for x in pb["posts_x"]:
            circle(x, y, pb["post_r"], "E-REHAB")
    for t, x, y in [("WARD", 2.6, 3.0), ("WC", 0.9, 1.0), ("NURSE STATION", 7.4, 3.0), ("REHAB", 13.6, 5.0),
                    ("CORRIDOR 2.4m", 8.0, -1.3), ("BED1", 1.2, 4.4), ("BED2", 4.15, 4.4)]:
        text(t, x, y, 0.2, "A-TEXT")
    body = "\n".join(ents)
    Path(path).write_text(f"0\nSECTION\n2\nENTITIES\n{body}\n0\nENDSEC\n0\nEOF\n", encoding="ascii")

if __name__ == "__main__":
    pdf = sys.argv[1]
    model = build(pdf)
    (HERE / "baseline.json").write_text(json.dumps(model, ensure_ascii=False, indent=1), encoding="utf-8")
    svg(model, HERE / "baseline_plan.svg")
    dxf(model, HERE / "baseline.dxf")
    o = model["openings"]; f = model["furniture"]
    print("scale", model["meta"]["scale_pt_per_m"])
    for k, v in o.items():
        print(k, v["x"] if k != "bath_door" else v["y"], v["width"])
    print("bed1", f["bed1"]); print("bed2", f["bed2"]); print("cab", f["cabinet1"], f["cabinet2"])
    print("bars", f["parallel_bars"]); print("chairs", f["nurse_chairs"]); print("bath", model["rooms"]["bathroom"])
