# web/ · 交互演示系统

| 页面 | 用途 |
|---|---|
| `index.html` + `app.js` | 分析模式：夜间 / 早 8 点 / 床旁转移 / 康复训练；原状与本方案切换；证据面板、看板、时序图；导出 PNG / SVG |
| `present.html` | 汇报模式：改造前后同步对照，空格键播放，关键事件跳转 |
| `sensitivity.html` | 早 8 点 140 工况热图，可在浏览器中现场重算 |
| `drawings.html` | 关键尺寸详图与信息流图 |
| `overlay.html` | 任务书原图与底模叠合（需要 `source/task.pdf`，并联网加载 pdf.js） |
| `render3d.html` | 高清三维渲染图导出 |
| `anim3d.html` | 整体三维动画（实时预览 / 逐帧导出） |
| `datadump.html` | 导出 `exports/chartdata.json` 供 `tools/make_charts.py` 绘图 |
| `standalone/` | 两个单文件版（交互原型、汇报演示），双击离线打开；由 `tools/build_single.py` 生成 |

开发版页面需要先运行 `python tools/serve.py`，再访问 `http://localhost:8765/web/`。Three.js 从 `vendor/` 本地加载，不需要联网。
