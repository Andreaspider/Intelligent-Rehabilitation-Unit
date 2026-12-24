# Intelligent-Rehabilitation-Unit

**康复护理单元的智能化改造：参数化模型、算法、仿真与可视化**

华中科技大学《建筑环境智能》课程设计（智慧建造方向）。**本项目是课程设计阶段的数字化原型，尚未进行硬件部署与临床验证。**

> *English summary.* Human-centered spatial design, sensor integration and simulation for an intelligent rehabilitation nursing unit (a two-bed ward, a nurse station and a training area sharing a 2.4 m corridor). The repository contains a parametric building model extracted from the course drawing, six algorithms (discrete wheelchair pose search, SAT collision detection, gait measurement, rule-based multi-sensor state machine, simplified illuminance estimation, and time-window corridor reservation), all simulation scenarios with reproducible results, an offline interactive prototype and a 3D animation. All sensor, gait and traffic data are simulated; illuminance values are model estimates.

本仓库包含以下内容：
- 由任务书平面图矢量坐标提取的参数化建筑模型；
- 轮椅位姿搜索、早 8 点走廊协同、夜间状态机、照度估算和步态测量的代码；
- 全部设计工况的定义与计算结果；
- 交互演示系统、二维详图和三维动画。

所有结果都可以在本机重新计算，并与仓库中的历史记录逐项比对。

> **数据性质**：本项目没有任何现场实测或临床数据。夜间传感器数据、早 8 点人员与机器人运动、平行杠内步态全部由脚本生成；照度是简化模型的估算；床旁可达性是几何分析。详见下文"数据性质声明"。

![改造后总图（三维，模型渲染）](visualization/renders_3d/hd_overall_routes.png)

---

## 1. 项目背景与任务书四个问题

任务书给出一个由**双人病房、护士站、康复训练区**和 2.4 m 共用走廊组成的康复护理单元。相关人员：
- 1 床老周：右手活动不便、说话费力、坐轮椅，在治疗师协助下练走；
- 2 床患者：睡眠浅；
- 陪护、护士、治疗师；
- 一台从电梯厅驶来的送药机器人。

任务书要求回答四个问题。下表是本组对这四个问题的理解（概括，不是任务书原文）与设计答案。

| 任务 | 问题（概括） | 设计答案 | 主要依据 |
|---|---|---|---|
| 一 | 早 8 点轮椅、护士、机器人在走廊的路线与冲突 | 门前区段时间窗预约 + 区段内禁止机器人停留；护士站门洞单车道 + 门灯；机器人交接点设在护士站内 D1 | 140 组初始条件 × 改造前后 = 280 次运动学仿真：僵持 95 → 0，人员非计划受阻 108 → 0 |
| 二 | 传感与交互：平行杠步态测量与暂停；夜间离床识别；照明不打扰 2 床 | 杠内压力步道测步长；左手握持位暂停、治疗师确认后恢复；床体称重 + 毫米波雷达识别离床者；低位琥珀灯 75% 档 + 深色哑光路径带 | 模拟步态 11 步（测量链条检验）；夜间 4 个剧本（主剧本 + 混淆 1 + 故障 2）；路径采样最低 1.04 lx（加密采样约 0.96 lx，见第 8 节）、2 床床头间接光估算 0.058 lx |
| 三 | 早 8 点 2 床呼叫与送药签收的优先级 | 呼叫高优先级，送药提醒延后推送；签收须满足三项前置条件并由护士刷工牌、逐件扫码 | 签收事件时间线（`handoverTimeline`）与 3 项测试 |
| 四 | 设备布局、关键尺寸与信息流 | 病房、走廊与护士站、训练区三张详图 + 信息流图；2 床床头柜移到 2 床东侧（W1）；平行杠整体东移 0.40 m（T1） | 轮椅位姿搜索：床旁可达组合 4/10 → 6/10（搜索时同时检查运动过程碰撞，结果不变）；平行杠西端由不可停靠变为可停靠 |

### 人因工程设计思路

设计顺序是：先看人要完成什么动作，再检查空间是否允许，最后才加传感与控制，每一项都保留人工确认的环节。

| 人的活动 | 空间先解决什么 | 智能化补充什么 | 谁来确认 |
|---|---|---|---|
| 老周从健侧（左手侧）上下轮椅 | 2 床床头柜东移，床头段 1.16 → 1.83 m | — | 治疗师确认角度与站位 |
| 老周从轮椅进平行杠 | 平行杠整体东移 0.40 m | — | 治疗师 |
| 老周杠内练走 | — | 压力步道测步长；左手不松杠即可暂停；杠端屏反馈 | 治疗师确认恢复与存档 |
| 老周夜里起身如厕 | 深色哑光路径带、两床间隔帘 | 称重 + 雷达判断"是不是老周、去了哪里"；低位灯按需亮；静默呼叫陪护 | 陪护手环确认，护士站兜底 |
| 2 床睡眠浅 | 灯具低位、朝下截光 | 夜间档 75%，只在需要时亮 | — |
| 早 8 点走廊交汇 | 交接点移入护士站（D1） | 门前区段预约、门洞单车道、门灯 | 陪护按"出发"，护士刷卡签收 |

被推翻的结论和修正过程见 `docs/设计修订记录.md`。

## 2. 系统总体架构

```text
任务书 PDF ──(model/build_baseline.py 矢量提取)──> model/baseline.json   只读底模，带来源标签
                                                     │
                       src/core/model.js  方案差异 W0/W1、T0/T1/T2 + 假设登记 ASSUMPTIONS
                                                     │
      ┌──────────────┬──────────────┬───────────────┼──────────────┬──────────────┐
   geom.js        space.js       corridor.js       night.js      lighting.js    training.js
   SAT 碰撞      轮椅位姿 BFS    早8点运动学     称重+雷达      逐点直射 +     压力步道
   距离计算      床旁/杠端/D1    区段预约/签收    状态机         间接光估算     步长/暂停
      └──────────────┴──────────────┴───────────────┼──────────────┴──────────────┘
                                                     │  同一份代码
          ┌───────────────────────┬──────────────────┼──────────────────┬─────────────────┐
   scenarios/run_all        tests/tests.html     web/ 交互系统       web/anim3d        tools/build_*
   全部工况重算              60 项自动测试        分析 / 汇报模式      三维动画          参数表、单文件版
```

演示、测试、动画和参数表调用的是 `src/core/` 中同一份代码，不存在"演示用一套、计算用另一套"的情况。

## 3. 已完成的核心技术

| 技术 | 实现 | 位置 |
|---|---|---|
| 参数化底模 | 从 PDF 矢量坐标提取墙线、门洞、家具（比例 24.75 pt/m）；方案以"差异函数"表达，不改底模 | `model/`、`src/core/model.js` |
| 碰撞检测 | 凸多边形分离轴定理（SAT）+ 多边形最小距离 | `src/core/geom.js` |
| 轮椅位姿搜索 | 离散位姿空间 (x, y, θ) 广度优先搜索：0.05 m 网格、48 个航向（7.5°），动作为前进 / 后退 0.10 m 或原地转向 ±7.5° | `src/core/space.js` |
| 走廊协同调度 | 确定性运动学情景仿真（0.1 s 步长）；门前区段时间窗预约、门洞单车道、倒车锁存。借鉴 Silver（2005）的时空预约思想，**不是** Cooperative A\* 的实现 | `src/core/corridor.js` |
| 夜间感知与控制 | 床体称重（荷载 + 重心）与雷达轨迹来源推断的规则融合；有限状态机；证据等级 M/I/C/S/X；数据过期与证据冲突处理 | `src/core/night.js` |
| 照度估算 | 点光源逐点直射（含遮挡）+ 地面一次反射；2 床床头另用积分球法做间接光量级估算（非严格上界） | `src/core/lighting.js` |
| 步态测量 | 足印后跟位置按 1.27 cm 传感格量化 → 步长、左右差、对称指数；暂停与治疗师确认交互 | `src/core/training.js` |

每项算法的原理、流程、输入输出、参数依据与适用边界见 [`docs/算法说明.md`](docs/算法说明.md)。最终汇报 PPT 中的算法名称和数值与源码的逐项核对见 [`docs/PPT与源码核对.md`](docs/PPT与源码核对.md)。

## 4. 图纸与动画预览

| 内容 | 文件 |
|---|---|
| 病房详图（关键尺寸、设备编号） | [visualization/drawings_2d/dwg1_ward.png](visualization/drawings_2d/dwg1_ward.png)（另有 SVG 矢量） |
| 走廊与护士站详图 | [visualization/drawings_2d/dwg2_corridor.png](visualization/drawings_2d/dwg2_corridor.png) |
| 训练区详图 | [visualization/drawings_2d/dwg3_training.png](visualization/drawings_2d/dwg3_training.png) |
| 信息流图 | [visualization/drawings_2d/dwg4_infoflow.png](visualization/drawings_2d/dwg4_infoflow.png) |
| 整体三维动画（20 s，1920×1080，H.264） | [visualization/animation_3d/康复护理单元_整体三维演示.mp4](visualization/animation_3d/康复护理单元_整体三维演示.mp4) |
| 二维对照动画（改造前后同步回放，交互式） | [web/standalone/康复护理单元_汇报演示.html](web/standalone/康复护理单元_汇报演示.html)，截图见 `visualization/present_mode_2d/` |
| 数据图表 | `visualization/charts/` |

![病房详图](visualization/drawings_2d/dwg1_ward.png)

![三维动画封面](visualization/animation_3d/康复护理单元_整体三维演示_封面.jpg)

二维对照动画是浏览器中的交互回放（空格键播放，可跳转关键事件），没有另外导出为 MP4。

## 5. 数据性质声明

参数表 `docs/parameter_provenance.csv`（同内容的 Excel 版为 `docs/参数来源与工况说明.xlsx`）对每个数值标注以下六类之一：

| 标记 | 含义 | 例子 |
|---|---|---|
| TASK | 任务书文字或图中标注明确给定 | 轮椅 1.20 × 0.70 m、送药机器人 0.80 × 0.60 m；房间 6.0 / 4.8 / 7.2 m、走廊 2.4 m；人物与情境（老周右手活动不便、2 床睡眠浅等） |
| GEOMETRY | PDF 矢量坐标提取 | 门洞 1.60 / 1.40 / 1.80 / 1.20 m；1 床东沿至 2 床床头柜 1.16 m |
| LITERATURE | 文献或规范直接给出 | 2 床床头夜间照度上限 0.1 lx（GB 51039，条文待核） |
| ASSUMPTION | 人为设置的模型参数或模拟输入 | 老周体重 62 kg；演示步长 0.30 / 0.38 m；机器人限速 0.6 m/s |
| DESIGN | 比较后确定的设计参数 | 路径灯夜间档 75%；呼叫陪护 30 s、升级护士站 60 s；D1 交接点 |
| RESULT | 程序计算输出 | 僵持 95/140 → 0/140；床旁可达 4/10 → 6/10；路径采样最低 1.04 lx |

各类结果的适用范围如下：
- 床旁与杠端结果是**几何可达性**分析，不代表患者临床转移成功率；转移方式、角度与陪护站位须由治疗师确认并 1:1 放样。
- 步态数据是脚本生成的**演示数据**，不是老周的步态，不评价康复效果。文献中的步长数据只作为量级旁证，演示输入并非由文献标定（见 `references/参考文献.md`）。
- 照度是**简化模型估算**，不是照明验收结果；正式数值以 DIALux 计算与现场照度计实测为准。
- 早 8 点仿真是**确定性运动学情景**，不是行人动力学模型；速度、安全距离均为假设。

## 6. 运行

### 6.1 直接打开（不需要安装任何软件）

| 文件 | 用途 |
|---|---|
| `web/standalone/康复护理单元_交互原型.html` | 分析模式：夜间 / 早 8 点 / 床旁转移 / 康复训练四个场景，原状与本方案切换，证据面板、看板、时序图 |
| `web/standalone/康复护理单元_汇报演示.html` | 汇报模式：改造前后同步对照回放 |
| `visualization/animation_3d/康复护理单元_整体三维演示.mp4` | 整体三维动画 |

双击即可在 Chrome、Edge 或 Firefox 中离线打开，Three.js 已内置。

### 6.2 在线演示（GitHub Pages）

仓库公开并开启 Pages 后，网址为 `https://andreaspider.github.io/Intelligent-Rehabilitation-Unit/`。仓库目前为私有，该网址暂不可访问。在线版本的可用范围见 `docs/GitHub上传与Pages部署说明.md`。

### 6.3 开发版（需要 Python 3，不需要第三方库）

Windows 双击 `start_windows.bat`，或在仓库根目录运行：

```bash
python tools/serve.py
```

| 页面 | 地址 |
|---|---|
| 分析模式 | http://localhost:8765/web/ |
| 汇报模式 | http://localhost:8765/web/present.html |
| 早 8 点 140 工况热图（可现场重算） | http://localhost:8765/web/sensitivity.html |
| 关键尺寸详图与信息流（导出 SVG/PNG） | http://localhost:8765/web/drawings.html |
| 全部工况重算 | http://localhost:8765/scenarios/run_all.html |
| 自动测试 | http://localhost:8765/tests/tests.html |
| 三维动画实时预览 | http://localhost:8765/web/anim3d.html |

## 7. 重新执行仿真与生成主要结果

### 7.1 一键完整复现（Windows）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/run_all.ps1
```

脚本依次执行以下步骤：
1. 启动本地服务；
2. 用无头 Edge 打开 `scenarios/run_all.html`，重算全部工况：模型读取、床旁 20 次搜索、平行杠 6 次搜索、交接点 3 种、早 8 点 280 次、夜间 5 次回放、照度取舍、步态 11 步；
3. 打开 `tests/tests.html?fresh=1`，用本次早 8 点输出运行 60 项自动测试，任何一项失败脚本返回非零；
4. 运行 `analysis/` 下的 Python 核对脚本；
5. 把全部输出写入带时间戳的 `results/rerun_<时间>/`（该目录默认不纳入版本管理）。

常用参数：`-port` 指定端口；`-taskPdf <路径>` 提供本机任务书以运行 PDF ↔ JSON ↔ DXF 一致性核对，不提供时只跳过这一项。本机耗时约 1 分钟。其他系统可以手动启动 `tools/serve.py`，依次打开 `/scenarios/run_all.html` 和 `/tests/tests.html?fresh=1`。

### 7.2 独立复算与边界检查

```bash
python analysis/independent_recheck.py     # Python 标准库独立实现：SAT、轮椅 BFS（含逐边插值）、路径照度采样、间接光、步态
python analysis/sweep_aware_search.py      # 搜索时同时检查运动过程中的碰撞，判断停靠位是否仍可达（约 10 分钟）
node analysis/release_checks.mjs           # 发布前边界检查（需要 Node.js 22 以上；Node 20.10+ 可加 --experimental-detect-module）
```

前两个脚本不调用 `src/core` 的 JavaScript 代码，用来交叉核对程序结果。

### 7.3 由结果生成参数表与单文件版

```bash
python tools/build_param_table.py results/release_2026-12-24   # → docs/parameter_provenance.csv 与 参数来源与工况说明.xlsx（需要 openpyxl；RESULT 数值从复现输出读取）
python tools/build_single.py           # → web/standalone/ 两个单文件 HTML
python tools/make_charts.py results/release_2026-12-24/sensitivity_rerun.json   # 需要 NumPy、Matplotlib；先打开 web/datadump.html 生成 chartdata.json
```

### 7.4 三维动画

见 `docs/三维动画制作与复现说明.md`。逐帧渲染用无头 Edge（SwiftShader 软件 WebGL），合成用 FFmpeg（libx264）。

## 8. 算法测试

`tests/tests.html` 共 60 项检查，分为九组：
- 底模 5 项、几何 3 项；
- 夜间 13 项（含混淆 1 项、故障 2 项）；
- 照度 4 项；
- 早 8 点 14 项、签收 3 项、敏感性 3 项；
- 可达性 8 项；
- 训练 7 项。

| 记录 | 时间 | 结果 | 文件 |
|---|---|---|---|
| 历史记录（第四轮） | 2026-12-18 | 60/60 通过 | `results/historical_round4/test_results.json` |
| 整理后首次重跑 | 2026-12-24 | 60/60 通过；280 行与历史逐行一致 | `results/rerun_2026-12-24/` |
| Codex 独立审查后重跑 | 2026-12-24 | 60/60 通过；修复签收时间线后，"坚持床旁交药"对照的门前停留由 86 s 变为 80 s | `docs/CODE_REVIEW.md` |
| **发布候选版本最终运行** | 2026-12-24 | **60/60 通过** | `results/release_2026-12-24/` |

**结果的适用范围**（详见 `docs/FINAL_REVIEW.md`）：

| 计算 | 结果与解释 |
|---|---|
| 床头侧可达性 | 离散位姿搜索 W0 4/10、W1 6/10。原算法只检查离散位姿：对返回路径逐边插值，W0 有 1 条路径在两节点之间碰撞，W1 的 6 条均无碰撞。改用"搜索时同时检查运动过程"的算法后，该 W0 工况换一条路径仍可达，结果仍为 4/10 → 6/10。结论限于给定尺寸与站位假设下的几何可达性 |
| 平行杠杠端停靠 | 离散搜索 T1 西端可停靠，返回路径有 1 条边在转向中碰撞；改用"搜索时同时检查运动过程"的算法后，西端仍可达（42 个位姿）。须 1:1 放样确认 |
| 夜间路径照度 | 75% 档在原 33 个采样点上最低 1.04 lx；每段加密到 100 / 1000 等分时最低 0.99 / 0.96 lx。"路径 ≥ 1 lx"在加密采样下不严格成立，须实测 |
| 2 床间接光 | 积分球法量级估算 0.058 lx（路径带反射比 0.15），不是严格上界 |
| 早 8 点 | 14 × 10 组配对工况，长时阻塞 95/140 → 0/140、非计划受阻 108/140 → 0/140。改造同时改变了规则与交接点：只换规则（仍到病房门口）或只换交接点（沿用原规则）分别仍有 42 / 21 组阻塞，说明两者需同时采用 |
| 合成步态 | 11 步，左 37.798 cm、右 29.450 cm，差 8.3 cm，SI 24.8%；模拟数据，不是患者实测 |

## 9. 目录

| 目录 | 内容 |
|---|---|
| `model/` | 底模提取脚本、`baseline.json`（带来源标签）、DXF、SVG |
| `src/core/` | 核心算法：几何、方案差异与假设、轮椅搜索、走廊协同、夜间状态机、照度、步态 |
| `scenarios/` | 工况定义说明与全部工况重算页面 `run_all` |
| `results/` | `historical_round4/` 第四轮历史结果；`rerun_2026-12-24/` 整理后首次重跑；`release_2026-12-24/` 发布候选版本最终运行；`independent_recheck.json`、`sweep_aware_search.json` 独立复算结果 |
| `tests/` | 60 项自动测试 |
| `web/` | 交互演示系统（开发版）与 `standalone/` 单文件版 |
| `visualization/` | 二维详图、汇报模式截图、三维渲染图、数据图表、三维动画 |
| `analysis/` | 静态几何核算、PDF ↔ JSON ↔ DXF 一致性核对、Python 独立复算与连续扫掠复核、发布前边界检查 |
| `references/` | 参考文献（含核查状态）、文献与设计参数对应表、开源软件说明 |
| `docs/` | 最终复核报告 `FINAL_REVIEW.md`、发布前代码审查 `CODE_REVIEW.md`、算法说明、参数来源表（`parameter_provenance.csv` 与 Excel）、技术报告、工程实施与验收说明、复现与测试说明、PPT 与源码核对、设计修订记录、AI 辅助开发说明、上传与 Pages 部署说明、三维动画说明 |
| `tools/` | 本地服务、一键复现、参数表与单文件版生成、动画渲染脚本 |
| `vendor/` | Three.js r160（MIT 许可） |
| `exports/` | 页面运行时的输出目录（仅 `sensitivity.json` 纳入版本管理） |
| `source/` | 任务书放置位置（**任务书未经授权不随仓库公开**） |

## 10. 参考文献

完整列表与核查状态见 [`references/参考文献.md`](references/参考文献.md)，复核结论见 `docs/FINAL_REVIEW.md` 第 4 节，这里只列直接支撑设计参数的文献。

- Stokic D. S. et al. *Am J Phys Med Rehabil*, 2009, 88(6): 437–444. DOI: 10.1097/PHM.0b013e3181a5b1ec
- Little V. L. et al. *Gait & Posture*, 2020, 77: 300–307. DOI: 10.1016/j.gaitpost.2020.02.016
- Patterson K. K. et al. *Gait & Posture*, 2010, 31(2): 241–246. DOI: 10.1016/j.gaitpost.2009.10.014
- van Uden C. J. T., Besser M. P. *BMC Musculoskeletal Disorders*, 2004, 5: 13. DOI: 10.1186/1471-2474-5-13
- Silver D. Cooperative Pathfinding. AIIDE 2005.
- LaValle S. M. *Planning Algorithms*. Cambridge University Press, 2006.
- Kulhanek et al. *IEEE Open Journal of Engineering in Medicine and Biology*, 2025. DOI: 10.1109/OJEMB.2025.3548838
- GB 51039—2014《综合医院建筑设计标准》（2024 年局部修订），相关条文数值待核原文。

**开源软件**：实际依赖 Three.js r160（MIT，随仓库附带）与 PDF.js 3.11.174（Apache-2.0，仅叠合核对页在线加载）。SAT 碰撞检测、BFS 搜索、时空预约均按原理自行实现，没有调用 SAT.js 等第三方算法库；ROS 2、Nav2 等机器人框架没有接入。详见 [`references/开源软件说明.md`](references/开源软件说明.md)。

**AI 辅助开发**：本项目的代码、计算、文档与可视化使用了 AI 工具辅助，说明见 [`docs/AI辅助开发说明.md`](docs/AI辅助开发说明.md)。

## 11. 当前限制与工程部署条件

**模型与数据的限制**
- 任务书平面图为单线示意：墙厚为 0，门洞是图示开口，不是实测净宽。全部尺寸须现场复核。
- 没有现场实测与临床数据。传感器识别准确率、真实转移安全性、康复效果都**未经验证**。
- 照度只含直射与地面一次反射，加积分球间接光估算，未做 DIALux 计算。
- 速度、安全距离、体重、荷载比例、步长等假设都未做现场标定；速度未做敏感性分析。
- 复核发现的问题（代码与汇报数值未为迎合结果而修改）：
  - 轮椅搜索原算法只检查离散位姿；已用"搜索时同时检查运动过程（每条边 9 个中间位姿）"的算法复核，床旁 4/10 → 6/10 与 T1 西端可停靠的结论不变，但这仍是采样检查，不是连续保证；
  - 路径最低照度 1.04 lx 依赖采样密度，加密后约 0.96 lx；
  - 雷达中断工况下，卫生间灯不能按轨迹预亮，老周进入卫生间门口时有约 1.5 s 足前照度低于 1 lx；
  - 步长测量误差的理论上界是 2 个传感间距（2.54 cm），"≤ 1.27 cm"只是当前随机种子下的观测值。

**部署前必须完成的条件**（详见 `docs/工程实施与验收说明.md`）
1. 轮椅 1:1 空间放样，由治疗师确认转移方式、角度与陪护站位；
2. 压力步道按设备手册标定，并在杠内实测步长误差；
3. 夜间路径照度与 2 床床头照度用照度计实测；
4. 机器人在走廊与护士站门洞的通行测试，确认让行规则可由其调度系统执行；
5. 药品签收流程由护理部与药房确认；
6. 隐私与数据管理：病房与卫生间不设摄像头，雷达只输出匿名目标位置。

## 12. 版权与公开范围

- 本仓库不包含教师任务书原件与任何个人信息。
- `vendor/three@0.160.0` 为 Three.js（MIT 许可，见其中的 LICENSE）。
- 仓库是否公开、采用何种许可证，由课程小组决定。
