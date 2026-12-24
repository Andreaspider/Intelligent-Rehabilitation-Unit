# results/

| 目录 | 内容 | 时间 |
|---|---|---|
| `historical_round4/` | 第四轮工程包中的原始结果：`test_results.json`（60/60）、`sensitivity.json`（280 行）、`chartdata.json`（汇报图表数据）、`关键数据速查表.csv` | 2026-12-18 |
| `rerun_2026-12-24/` | 整理后首次用 `tools/run_all.ps1` 重新运行的全部输出（Codex 修复签收时间线之前） | 2026-12-24 |
| `release_2026-12-24/` | 发布候选版本的最终完整运行；参数来源表的 RESULT 列引用此目录 | 2026-12-24 |
| `independent_recheck.json` | `analysis/independent_recheck.py` 的输出：Python 独立复算（SAT、轮椅 BFS 与逐边插值、平行杠、路径照度采样、间接光、步态） | 2026-12-24 |
| `sweep_aware_search.json` | `analysis/sweep_aware_search.py` 的输出：搜索时同时检查运动过程碰撞的可达性复核 | 2026-12-24 |

新的 `results/rerun_<时间>/` 目录默认被 `.gitignore` 忽略；需要发布的运行应复制为单独命名的目录。

`release_2026-12-24/` 文件说明（`rerun_2026-12-24/` 结构相同，不含 `release_checks.json`）：

| 文件 | 内容 |
|---|---|
| `run_log.txt` | 运行环境、各步骤用时与测试通过数 |
| `run_all.json` | 全部工况的原始输出（模型读取、床旁、平行杠、交接点、早 8 点汇总与代表情景事件日志、夜间 5 次回放、照度、步态） |
| `scenarios.json` | 本次使用的全部工况参数（由 `src/core` 常量导出） |
| `bedside_20.csv`、`bedside_W1_y460_off030_path.csv` | 床旁 20 次搜索；展示工况的 71 个位姿 |
| `bars_6.csv` | 平行杠 6 次搜索 |
| `morning_280.csv`、`sensitivity_rerun.json` | 早 8 点 280 次仿真；后者含与历史结果的逐行比对（0 处差异） |
| `night_events.csv` | 夜间各剧本的状态转移日志 |
| `lighting_tradeoff.csv` | 照度取舍表 |
| `gait_steps_11.csv` | 11 步模拟步态：真实 / 测得后跟与步长、误差 |
| `test_results.json` | 60 项自动测试（60/60 通过） |
| `geometry_checks.md`、`consistency_report.md` | Python 核对脚本输出 |
| `release_checks.json` | `analysis/release_checks.mjs` 发布前边界检查输出 |

所有结果的性质（几何、搜索、仿真、估算、演示数据）见 `docs/参数来源与工况说明.xlsx`。
