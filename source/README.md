# source/

本目录用于放置课程任务书 PDF（`task.pdf`）。任务书属于教师资料，**未经授权不随仓库公开**，因此仓库中不包含该文件（见 `.gitignore`）。

需要它的只有两个脚本：

| 脚本 | 作用 |
|---|---|
| `model/build_baseline.py source/task.pdf` | 从 PDF 矢量坐标重新生成 `model/baseline.json`、`baseline.dxf`、`baseline_plan.svg` |
| `analysis/consistency_check.py` | 核对 PDF ↔ JSON ↔ DXF 一致性，输出 `analysis/consistency_report.md` |
| `web/overlay.html` | 原图与底模叠加核对（浏览器中渲染 PDF） |

不放任务书时，其余全部页面、仿真与测试都能运行，因为它们只读取已经提取好的 `model/baseline.json`。
