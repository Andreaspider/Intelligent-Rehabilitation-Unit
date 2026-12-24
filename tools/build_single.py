#!/usr/bin/env python3
"""把交互原型与汇报演示各打包成一个独立 HTML 文件（双击即可打开，不需要服务器，也不需要联网）。

    python3 tools/build_single.py
      → web/standalone/康复护理单元_交互原型.html   （分析模式：四个场景 + 证据面板 + 看板 + 时序图）
      → web/standalone/康复护理单元_汇报演示.html   （汇报模式：改造前后同步对照）

做法：每个 ES 模块原样保留（不改逻辑），只把相对导入改写成裸名称，
再用 import map 把这些名称映射到 data: URL；Three.js 从 vendor/ 内联。
底模 baseline.json 与敏感性结果 sensitivity.json 内联为 JSON；导出按钮改为浏览器下载。
"""
import base64, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB, CORE, VENDOR = ROOT / "web", ROOT / "src" / "core", ROOT / "vendor" / "three@0.160.0"
DIST = ROOT / "web" / "standalone"
OUT_APP = "康复护理单元_交互原型.html"
OUT_PRES = "康复护理单元_汇报演示.html"

MODULES = {f"@core/{p.name}": p for p in sorted(CORE.glob("*.js"))}
for n in ["charts.js", "plan2d.js", "axo2d.js", "scene3d.js", "train2d.js"]:
    MODULES[f"@web/{n}"] = WEB / n
BY_PATH = {p.resolve(): name for name, p in MODULES.items()}
IMPORT_RE = re.compile(r"""(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}/[^'"]+)\2""")


def rewrite(src: str, base: Path) -> str:
    def sub(m):
        target = (base.parent / m.group(3)).resolve()
        if target not in BY_PATH:
            raise SystemExit(f"未登记的模块：{m.group(3)}（来自 {base.name}）")
        return f"{m.group(1)}{m.group(2)}{BY_PATH[target]}{m.group(2)}"
    return IMPORT_RE.sub(sub, src)


def data_url(js: str) -> str:
    return "data:text/javascript;base64," + base64.b64encode(js.encode("utf-8")).decode("ascii")


def must_replace(s: str, old: str, new: str, what: str) -> str:
    if old not in s:
        raise SystemExit(f"{what} 中找不到需要替换的片段：{old[:70]}")
    return s.replace(old, new)


SAVE_DOWNLOAD = "async function save(name, blob) { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); await new Promise((r) => setTimeout(r, 250)); return name; }"


def import_map(include_three: bool) -> str:
    imports = {}
    if include_three:
        imports["three"] = data_url((VENDOR / "three.module.min.js").read_text(encoding="utf-8"))
        imports["three/addons/controls/OrbitControls.js"] = data_url((VENDOR / "OrbitControls.js").read_text(encoding="utf-8"))
    for name, p in MODULES.items():
        imports[name] = data_url(rewrite(p.read_text(encoding="utf-8"), p))
    return '<script type="importmap">\n' + json.dumps({"imports": imports}) + "\n</script>"


def data_blocks(sens: str | None) -> str:
    baseline = (ROOT / "model" / "baseline.json").read_text(encoding="utf-8")
    json.loads(baseline)
    s = '<script type="application/json" id="baseline-data">' + baseline.replace("</", "<\\/") + "</script>\n"
    if sens is not None:
        s += '<script type="application/json" id="sens-data">' + sens.replace("</", "<\\/") + "</script>\n"
    return s


def build_app(sens):
    app = rewrite((WEB / "app.js").read_text(encoding="utf-8"), WEB / "app.js")
    app = must_replace(app, "const baseline = await (await fetch('../model/baseline.json')).json();",
                       "const baseline = JSON.parse(document.getElementById('baseline-data').textContent);", "app.js")
    app = must_replace(app,
        "async function save(name, blob) { const r = await fetch(`/api/save?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob }); if (!r.ok) throw new Error(`保存失败 ${name}`); return name; }",
        SAVE_DOWNLOAD, "app.js")
    app = app.replace("await svgToPngBlob(", "await pngOrSkip(")
    app = "const pngOrSkip = async (...a) => { try { return await svgToPngBlob(...a); } catch (e) { console.warn('PNG 转换失败，仅保留 SVG', e); return new Blob([a[0]], { type: 'image/svg+xml' }); } };\n" + app
    html = (WEB / "index.html").read_text(encoding="utf-8")
    css = (WEB / "style.css").read_text(encoding="utf-8")
    html = must_replace(html, '<link rel="stylesheet" href="style.css">', f"<style>\n{css}\n</style>", "index.html")
    html = re.sub(r'<script type="importmap">.*?</script>', lambda _: import_map(True), html, flags=re.S)
    html = must_replace(html, 'href="present.html"', f'href="{OUT_PRES}"', "index.html")
    html = re.sub(r'\s*<a class="linkbtn" href="sensitivity.html"[^>]*>[^<]*</a>', "", html)
    html = must_replace(html, '<script type="module" src="app.js"></script>',
        data_blocks(None) + '<script type="module">\n' + app.replace("</script", "<\\/script") + "\n</script>", "index.html")
    html = html.replace("<title>康复护理单元原型</title>", "<title>康复护理单元原型</title>\n<!-- 单文件版：由 tools/build_single.py 生成，内含 Three.js r160（MIT 许可，见 vendor/three@0.160.0/LICENSE） -->")
    return html


def build_present(sens):
    js = rewrite((WEB / "present.js").read_text(encoding="utf-8"), WEB / "present.js")
    js = must_replace(js, "const baseline = await (await fetch('../model/baseline.json')).json();",
                      "const baseline = JSON.parse(document.getElementById('baseline-data').textContent);", "present.js")
    js = must_replace(js, "try { const r = await fetch('../exports/sensitivity.json'); if (r.ok) SENS = await r.json(); } catch { /* 可选 */ }",
                      "try { const el = document.getElementById('sens-data'); if (el) SENS = JSON.parse(el.textContent); } catch { /* 可选 */ }", "present.js")
    html = (WEB / "present.html").read_text(encoding="utf-8")
    html = must_replace(html, '<a href="index.html">分析模式</a>', f'<a href="{OUT_APP}">分析模式</a>', "present.html")
    html = must_replace(html, '<script type="module" src="present.js"></script>',
        import_map(False) + "\n" + data_blocks(sens) + '<script type="module">\n' + js.replace("</script", "<\\/script") + "\n</script>", "present.html")
    return html


def main():
    sp = ROOT / "exports" / "sensitivity.json"
    sens = None
    if sp.exists():
        d = json.loads(sp.read_text(encoding="utf-8"))
        sens = json.dumps({"when": d.get("when"), "summary": d["summary"]}, ensure_ascii=False)   # 汇报只需汇总
    DIST.mkdir(exist_ok=True)
    for name, html in [(OUT_APP, build_app(sens)), (OUT_PRES, build_present(sens))]:
        (DIST / name).write_text(html, encoding="utf-8")
        print(f"web/standalone/{name}  {(DIST / name).stat().st_size / 1e6:.2f} MB")
    if sens is None:
        print("注意：未找到 exports/sensitivity.json，汇报页的敏感性汇总将显示为 —")


if __name__ == "__main__":
    main()
