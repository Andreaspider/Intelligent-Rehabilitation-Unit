# visualization/

| 目录 | 内容 | 生成方式 |
|---|---|---|
| `drawings_2d/` | 任务四关键尺寸详图三张（病房、走廊与护士站、训练区）与信息流图，SVG 矢量 + PNG。任务书原图与底模的叠合核对图含教师原图，未随仓库公开，可在放入 `source/task.pdf` 后用 `web/overlay.html` 生成 | `web/drawings.html`、`web/overlay.html` |
| `present_mode_2d/` | 汇报模式（改造前后同步对照的二维 / 轴测回放）关键时刻截图 | `web/present.html` |
| `renders_3d/` | 三维模型渲染图；`anchors/` 为图中标注点的像素坐标 | `web/render3d.html` |
| `charts/` | 数据图表：早 8 点敏感性热图与汇总、夜间照明取舍、足前照度时序、阈值敏感性、步长柱状图 | `tools/make_charts.py` |
| `animation_3d/` | 整体三维动画 MP4（20 s，1920×1080，30 fps，H.264，无音轨）、封面、关键帧与成片抽帧 | `web/anim3d.html` + `tools/render_anim.ps1`，见 `docs/三维动画制作与复现说明.md` |

所有图像都由项目代码根据模型与计算结果生成，没有使用 AI 生成图像。

二维对照动画本身是交互页面 `web/standalone/康复护理单元_汇报演示.html`，没有另外导出为视频。
