#!/usr/bin/env python3
"""本地开发服务器：静态文件 + 导出保存接口。

    python3 tools/serve.py [端口，默认 8765]

浏览器中打开 http://localhost:8765/web/ 。
POST /api/save?name=xxx.png  (body = 文件字节) → 保存到 exports/xxx.png（仅允许 png/svg/json/csv/jpg；
子目录只允许 anim/、repro/、charts/）。
"""
import http.server, os, re, sys, tempfile, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPORTS = ROOT / "exports"
ALLOWED = re.compile(r"^((anim|repro|charts)/)?[\w\-一-鿿.]+\.(png|svg|json|csv|jpg)$")


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows 注册表常把 .js 登记为 text/plain，会导致浏览器拒绝加载 ES 模块；这里固定 MIME 类型
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
                      ".svg": "image/svg+xml", ".css": "text/css", ".pdf": "application/pdf"}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path != "/api/save":
            self.send_error(404); return
        name = urllib.parse.parse_qs(u.query).get("name", [""])[0]
        if not ALLOWED.fullmatch(name):
            self.send_error(400, "bad name"); return
        try:
            n = int(self.headers["Content-Length"])
        except (TypeError, ValueError):
            self.send_error(400, "invalid content length"); return
        if n < 0:
            self.send_error(400, "invalid content length"); return
        if n > 30_000_000:
            self.send_error(413); return
        target = EXPORTS / name
        body = self.rfile.read(n)
        if len(body) != n:
            self.send_error(400, "incomplete body"); return
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as tmp:
            tmp.write(body)
        try:
            os.replace(tmp.name, target)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
        self.send_response(200); self.end_headers(); self.wfile.write(b"ok")


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    os.chdir(ROOT)
    print(f"serving {ROOT} on http://localhost:{port}/web/")
    http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
