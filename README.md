# Intelligent Rehabilitation Unit

华中科技大学《建筑环境智能》课程设计。工程包含康复护理单元建筑底模、轮椅可达性分析、夜间感知与照度计算、早 8 点协同调度、训练和药品交接的浏览器原型。

底模来自课程图纸矢量提取和人工判读。床体荷载、雷达目标、步态、走廊交通和签收事件由程序模拟。可达性、照度和调度指标是给定假设下的计算结果。项目没有现场测量、临床数据或设备接入。参数见 [来源表](docs/parameter_provenance.csv)。

## 运行

Windows 可双击 [start_windows.bat](start_windows.bat)，或在项目根目录启动 Python 3 服务：

```powershell
python tools/serve.py
```

打开 <http://localhost:8765/>。导航含分析、汇报、敏感性、详图、实时三维和自动检查。分析页在 WebGL 不可用时使用 SVG。离线可打开 [分析单文件版](web/standalone/康复护理单元_交互原型.html) 或 [汇报单文件版](web/standalone/康复护理单元_汇报演示.html)。主页面使用仓库内的 Three.js。任务书叠合页另需本地原件和 PDF.js CDN。

静态站点可用浏览器下载导出文件。完整复现、动画逐帧保存和图表数据导出使用本地 Python 保存接口。见 [部署说明](docs/GitHub上传与Pages部署说明.md)。

## 复现

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/run_all.ps1
node analysis/release_checks.mjs
```

一键脚本需 Windows、Edge 和 Python 3，运行全部工况和历史 60 项浏览器检查。输出写入带时间的 `results/rerun_*`，测试读取本次敏感性输出。可用 `-port` 指定端口，`-taskPdf` 指定本机任务书。没有原件时只跳过 PDF ↔ JSON ↔ DXF 一致性核对。其他系统可启动本地服务，依次打开 `/scenarios/run_all.html` 和 `/tests/tests.html?fresh=1`。独立边界检查使用 Node.js 24，输出 JSON。

- 生成参数表需 openpyxl。执行 `python tools/build_param_table.py <复现目录>`。
- 重绘图表前用本地服务打开 `/web/datadump.html`，再运行 `python tools/make_charts.py <复现目录>/sensitivity_rerun.json`，需要 NumPy 和 Matplotlib。
- 用 `python tools/build_single.py` 重建单文件版。动画渲染见 [复现说明](docs/三维动画制作与复现说明.md)。

## 结果范围

| 计算 | 复核值及解释 |
|---|---|
| 床头侧可达性 | 原离散模型 W0 4/10、W1 6/10。加密检查发现部分路径在节点间碰撞，结论限于离散位姿。 |
| 合成步态 | 11 步，左 37.798 cm、右 29.450 cm（未按展示精度取整），差 8.3 cm，对称指数 24.8%。 |
| 早 8 点复合方案 | 14 个初始位置 × 10 个呼叫时刻，按原判据的长时阻塞为 95/140→0/140。门灯等待另计，最长 4.4 s。 |
| 夜间照度 | 75% 档原采样最低 1.04 lx，加密采样约 0.96 lx。反射比 0.15 时的间接估算为 0.0582 lx。雷达中断剧本有 1.5 s 低于 1 lx。 |

问题、测试记录与汇报影响见 [发布前代码审查](docs/CODE_REVIEW.md)。算法依据见 [算法说明](docs/算法说明.md) 和 [参考文献](references/参考文献.md)。第三方版本与许可见 [开源软件说明](references/开源软件说明.md)，开发过程见 [AI 辅助开发说明](docs/AI辅助开发说明.md)。课程任务书和最终 PPT 独立保存在本机。
