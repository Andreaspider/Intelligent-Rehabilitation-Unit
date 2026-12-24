# scenarios/ · 设计工况与全部工况重算

## 工况定义

工况参数**不在这里手写**。它们是 `src/core/` 中各模块导出的常量，`run_all.js` 运行时把这些常量原样写入 `exports/repro/scenarios.json`，复现结果目录里也保存了一份（`results/release_2026-12-24/scenarios.json`）。这样做是为了保证工况定义与实际计算用的参数是同一份。

| 场景 | 工况 | 定义位置 |
|---|---|---|
| 床旁转移 | W0 / W1 × 坐位 y 4.25 / 4.60 × 陪护偏离 0.15–0.35 m（5 种）= 20 次；另加 W0 床尾侧对照 1 次 | `run_all.js`、`tests/tests.js`；算法 `space.js bedsideCheck` |
| 平行杠停靠 | T0 / T1 / T2 × 西端 / 东端 = 6 次 | `space.js BAR_OPTIONS` |
| 护士站交接点 | D1 / D1s / D1d | `space.js DOCK_OPTIONS` |
| 早 8 点 | 机器人初始位置 14 种 × 2 床呼叫时刻 10 种 × 改造前后 = 280 次；代表情景 A / B / C | `corridor.js sweepMorning`、`CASES` |
| 夜间 | 主剧本、陪护坐 1 床床沿（混淆）、雷达中断 50 s、称重中断 30 s；另有原状 PIR 对照 | `night.js NIGHT_VARIANTS`、`script()` |
| 夜间照明 | 输出比例 0.5 / 0.75 / 1.0 × 路径带地面反射比 0.30 / 0.15 | `lighting.js pathLightingTradeoff` |
| 步态 | 种子 11；第 5 步后暂停；治疗师 3 s 后确认、9 s 后恢复；另有"确认晚于按键""不要求确认"两种对照 | `training.js GAIT_DEMO`、`trainingSession` |
| 假设参数 | 速度、安全距离、阈值、反射比等 | `model.js ASSUMPTIONS` |

各参数的数据性质与来源见 `docs/参数来源与工况说明.xlsx`。

## 重算

```bash
python tools/serve.py
# 浏览器打开 http://127.0.0.1:8765/scenarios/run_all.html
```

Windows 可直接运行 `powershell -ExecutionPolicy Bypass -File tools\run_all.ps1`，它会在重算后接着运行自动测试，并把结果复制到 `results/rerun_<日期>/`。

`run_all.js` 只调用现有模块，不修改任何算法与参数。它还会做两件事：
- 把本次早 8 点结果写入 `exports/repro/sensitivity_rerun.json`，可通过 `tests/tests.html?fresh=1` 执行检查；
- 与 `results/historical_round4/sensitivity.json` 逐行比对。
