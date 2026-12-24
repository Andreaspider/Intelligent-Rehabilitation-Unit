#!/usr/bin/env python3
"""底模一致性核对：PDF 矢量 ↔ baseline.json ↔ baseline.dxf。

    python3 analysis/consistency_check.py [任务书.pdf，默认 source/task.pdf]

1) 重新从 PDF 提取，与 baseline.json 逐项比较（确认 JSON 未被手工改动）；
2) 解析 DXF 中的 LINE / CIRCLE，与 JSON 中的墙线、门洞、家具、平行杠逐一匹配（容差 1 mm）；
3) 输出 exports/consistency_report.md。
视觉叠合核对见 web/overlay.html（pdf.js 渲染原图 + 叠加 JSON 底模）。
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "model"))
import build_baseline as bb  # noqa: E402

TOL = 1e-3


def dxf_entities(path):
    toks = Path(path).read_text(encoding="ascii").split("\n")
    pairs = list(zip(toks[0::2], toks[1::2]))
    ents, cur = [], None
    for code, val in pairs:
        code = code.strip(); val = val.strip()
        if code == "0":
            if cur: ents.append(cur)
            cur = {"type": val}
        elif cur is not None:
            cur[code] = val
    if cur: ents.append(cur)
    return [e for e in ents if e["type"] in ("LINE", "CIRCLE", "TEXT")]


def seg_key(a, b):
    p = sorted([(round(a[0], 3), round(a[1], 3)), (round(b[0], 3), round(b[1], 3))])
    return tuple(p)


def main():
    pdf = sys.argv[1] if len(sys.argv) > 1 else str(ROOT / "source/task.pdf")
    stored = json.loads((ROOT / "model/baseline.json").read_text(encoding="utf-8"))
    fresh = json.loads(json.dumps(bb.build(pdf), ensure_ascii=False))
    rows = []

    # 1) PDF → JSON 复现（meta.source 只记录 PDF 文件名，文件改名不代表几何不同，比较时不计入）
    renamed = fresh.get("meta", {}).get("source") != stored.get("meta", {}).get("source")
    fresh.setdefault("meta", {})["source"] = stored.get("meta", {}).get("source")
    same = fresh == stored
    note = "" if same else "存在差异，请重新运行 build_baseline.py"
    if same and renamed: note = "PDF 文件名与 baseline.json 记录不同，几何与其余字段完全一致"
    rows.append(("PDF 重新提取结果与 baseline.json 完全一致", same, note))

    # 2) DXF ↔ JSON
    ents = dxf_entities(ROOT / "model/baseline.dxf")
    lines = {}
    for e in ents:
        if e["type"] == "LINE":
            k = seg_key((float(e["10"]), float(e["20"])), (float(e["11"]), float(e["21"])))
            lines.setdefault(e["8"], set()).add(k)
    circles = [(float(e["10"]), float(e["20"]), float(e["40"]), e["8"]) for e in ents if e["type"] == "CIRCLE"]

    walls = {seg_key(a, b) for a, b in stored["walls_raw"]}
    rows.append((f"墙线 {len(walls)} 段与 DXF 图层 A-WALL 一致", walls == lines.get("A-WALL", set()), ""))
    ops = {seg_key(a, b) for a, b in stored["openings_raw"]}
    rows.append((f"门洞 {len(ops)} 处与 DXF 图层 A-DOOR-OPENING 一致", ops == lines.get("A-DOOR-OPENING", set()), ""))
    f = stored["furniture"]
    furn = set()
    for k in ["bed1", "bed2", "pillow1", "pillow2", "cabinet1", "cabinet2", "nurse_storage", "nurse_workbench"]:
        r = f[k]
        p = [(r["x0"], r["y0"]), (r["x1"], r["y0"]), (r["x1"], r["y1"]), (r["x0"], r["y1"])]
        for i in range(4):
            furn.add(seg_key(p[i], p[(i + 1) % 4]))
    rows.append((f"家具 {len(furn)} 条边与 DXF 图层 A-FURN 一致", furn == lines.get("A-FURN", set()), ""))
    pb = f["parallel_bars"]
    ok_posts = all(any(abs(cx - x) < TOL and abs(cy - y) < TOL for cx, cy, _, L in circles if L == "E-REHAB")
                   for x in pb["posts_x"] for y in pb["rails_y"])
    rows.append((f"平行杠立柱 {len(pb['posts_x']) * len(pb['rails_y'])} 个与 DXF 一致", ok_posts, ""))

    # 3) 关键尺寸（与 GPT 独立复核值对照）
    o = stored["openings"]
    checks = {
        "比例 pt/m": (stored["meta"]["scale_pt_per_m"], 24.75),
        "病房门": (o["ward_door"]["width"], 1.60), "护士站门": (o["nurse_door"]["width"], 1.40),
        "训练区门": (o["training_door"]["width"], 1.80), "卫生间门": (o["bath_door"]["width"], 1.20),
        "1床东侧至2床床头柜": (round(f["cabinet2"]["x0"] - f["bed1"]["x1"], 3), 1.16),
        "1床床尾至卫生间北墙": (round(f["bed1"]["y0"] - stored["rooms"]["bathroom"]["y"][1], 3), 1.34),
        "平行杠长": (pb["length"], 4.85), "两杠中心距": (pb["rail_spacing_cc"], 0.98),
    }
    for k, (v, ref) in checks.items():
        rows.append((f"{k} = {v}（GPT 独立复核 {ref}）", abs(v - ref) < 0.006, ""))

    md = ["# 底模一致性核对报告", "", "PDF：本地任务书", "", "| 检查项 | 结果 | 说明 |", "|---|---|---|"]
    md += [f"| {a} | {'✅ 通过' if b else '❌ 失败'} | {c} |" for a, b, c in rows]
    md += ["", "视觉叠合：打开 `web/overlay.html`（需运行 `python3 tools/serve.py`），原图与底模叠加显示；截图见 `exports/overlay_check.png`。"]
    (Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "exports/consistency_report.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md))
    sys.exit(0 if all(r[1] for r in rows) else 1)


if __name__ == "__main__":
    main()
