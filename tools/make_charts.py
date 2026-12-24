#!/usr/bin/env python3
"""第五轮：汇报用数据图（300 dpi，白底，微软雅黑）。
数据只来自 exports/chartdata.json（web/datadump.html 现场计算）与指定的敏感性结果（默认 exports/sensitivity.json）。
python tools/make_charts.py → exports/charts/ch_*.png
"""
import json
import sys
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap

ROOT = Path(__file__).resolve().parents[1]
EXP = ROOT / "exports"; OUT = EXP / "charts"; OUT.mkdir(exist_ok=True)
D = json.loads((EXP / "chartdata.json").read_text(encoding="utf-8"))
sensitivity = Path(sys.argv[1]) if len(sys.argv) > 1 else EXP / "sensitivity.json"
S = json.loads(sensitivity.read_text(encoding="utf-8-sig"))

plt.rcParams.update({"font.family": "Microsoft YaHei", "font.size": 11, "axes.unicode_minus": False,
                     "axes.spines.top": False, "axes.spines.right": False, "axes.edgecolor": "#9aa1a9",
                     "axes.labelcolor": "#1c1f24", "xtick.color": "#4b5360", "ytick.color": "#4b5360",
                     "axes.titleweight": "bold", "axes.titlesize": 13, "figure.dpi": 100, "savefig.dpi": 300})
BLUE, RED, GRAY, LGRAY, GREEN, AMBER = "#1A3FB8", "#C81E1E", "#6B7280", "#C9CED4", "#14845A", "#E08A12"


def save(fig, name):
    fig.savefig(OUT / f"{name}.png", bbox_inches="tight", facecolor="white"); plt.close(fig); print(name)


# 1 早 8 点敏感性热图：改造前人员受阻时长 / 改造后门灯稍候时长
def sens_heatmaps():
    x0s, tcs = S["x0s"], S["tCalls"]
    def grid(policy, key):
        g = np.zeros((len(x0s), len(tcs)))
        for r in S["rows"]:
            if r["policy"] == policy: g[x0s.index(r["x0"]), tcs.index(r["tCall"])] = r[key]
        return g
    gb, dl = grid("none", "blocked"), grid("none", "deadlock")
    ga, rv = grid("proposed", "gate"), grid("proposed", "reverse")
    fig, axs = plt.subplots(1, 2, figsize=(11.5, 5.2), gridspec_kw={"wspace": 0.28})
    cm1 = LinearSegmentedColormap.from_list("r", ["#ffffff", "#f6c9c4", RED])
    cm2 = LinearSegmentedColormap.from_list("b", ["#ffffff", "#c8d3f2", BLUE])
    for ax, g, cm, vmax, title, unit in [(axs[0], gb, cm1, 85, "改造前：人员受阻时长", "s"), (axs[1], ga, cm2, 5, "改造后：门灯引导稍候时长", "s")]:
        im = ax.imshow(g, cmap=cm, vmin=0, vmax=vmax, aspect="auto", origin="lower")
        ax.set_xticks(range(len(tcs)), [str(t) for t in tcs]); ax.set_yticks(range(len(x0s)), [f"{x:g}" for x in x0s])
        ax.set_xlabel("2 床呼叫时刻 tCall（s）"); ax.set_title(title, loc="left")
        for i in range(len(x0s)):
            for j in range(len(tcs)):
                v = g[i, j]
                if v > 0.5: ax.text(j, i, f"{v:.0f}", ha="center", va="center", fontsize=7, color="white" if v > 0.55 * vmax else "#1c1f24")
        cb = fig.colorbar(im, ax=ax, fraction=0.04, pad=0.02); cb.ax.set_title(unit, fontsize=9); cb.outline.set_visible(False)
    axs[0].set_ylabel("机器人初始位置 x0（m）")
    for i in range(len(x0s)):
        for j in range(len(tcs)):
            if dl[i, j]: axs[0].add_patch(plt.Rectangle((j - 0.5, i - 0.5), 1, 1, fill=False, ec="#1c1f24", lw=0.6))
            if rv[i, j] > 0: axs[1].plot(j + 0.32, i + 0.3, marker="v", ms=4, color=GREEN)
    sb, sp = S["summary"]["none"], S["summary"]["proposed"]
    axs[0].text(0, -0.2, f"黑框 = 僵持（{sb['deadlock']}/140）；受阻 > 0.5 s 工况 {sb['blocked']}/140；最长 {sb['maxBlocked']} s", transform=axs[0].transAxes, fontsize=9.5, color=GRAY)
    axs[1].text(0, -0.2, f"僵持 {sp['deadlock']}/140；稍候工况 {sp['gateAny']}/140，最长 {sp['maxGate']} s；绿色 ▼ = 机器人倒车让行（{sp['reverseAny']} 个）", transform=axs[1].transAxes, fontsize=9.5, color=GRAY)
    save(fig, "ch01_morning_sensitivity_heatmap")


# 2 早 8 点汇总对比
def sens_summary():
    sb, sp = S["summary"]["none"], S["summary"]["proposed"]
    items = [("僵持工况", sb["deadlock"], sp["deadlock"]), ("人员受阻 > 0.5 s 工况", sb["blocked"], sp["blocked"]), ("最长受阻（s）", sb["maxBlocked"], sp["maxBlocked"])]
    fig, ax = plt.subplots(figsize=(7.5, 3.6))
    y = np.arange(len(items))[::-1]
    ax.barh(y + 0.18, [i[1] for i in items], height=0.34, color=LGRAY, label="改造前")
    ax.barh(y - 0.18, [max(i[2], 0.6) for i in items], height=0.34, color=BLUE, label="改造后")
    for yy, (k, a, b) in zip(y, items):
        ax.text(a + 1.5, yy + 0.18, f"{a:g}", va="center", fontsize=11, color=GRAY)
        ax.text(2.5, yy - 0.18, f"{b:g}", va="center", fontsize=11, color=BLUE, fontweight="bold")
    ax.set_yticks(y, [i[0] for i in items]); ax.set_xlabel("140 种工况（14 个机器人初始位置 × 10 个呼叫时刻）")
    ax.legend(frameon=False, loc="lower right"); ax.set_xlim(0, 125)
    save(fig, "ch02_morning_summary")


# 3 夜间照明取舍：路径最低照度 vs 2 床床头间接光估算
def light_tradeoff():
    rows = D["lighting"]["rows"]
    ks = sorted({r["k"] for r in rows})
    pm = [next(r["pathMin"] for r in rows if r["k"] == k and r["rf"] == 0.3) for k in ks]
    i30 = [next(r["indirect"] for r in rows if r["k"] == k and r["rf"] == 0.3) for k in ks]
    i15 = [next(r["indirect"] for r in rows if r["k"] == k and r["rf"] == 0.15) for k in ks]
    fig, (a1, a2) = plt.subplots(2, 1, figsize=(7.8, 6.4), sharex=True, gridspec_kw={"hspace": 0.12})
    a1.plot(np.array(ks) * 100, pm, color=AMBER, lw=2.4, marker="o", ms=3.5)
    a1.axhline(1.0, color=GRAY, ls="--", lw=1); a1.text(31, 1.03, "有效照明下限 1 lx（假设，另做 0.5 / 2 lx 敏感性）", fontsize=9, color=GRAY)
    a1.set_ylabel("路径最低地面照度（lx）"); a1.set_title("老周离床路径：越亮越安全", loc="left")
    a2.plot(np.array(ks) * 100, i30, color=LGRAY, lw=2.2, marker="o", ms=3, label="地面反射比 0.30")
    a2.plot(np.array(ks) * 100, i15, color=BLUE, lw=2.4, marker="o", ms=3.5, label="路径带深色哑光地面 0.15（选用）")
    a2.axhline(0.1, color=RED, ls="--", lw=1); a2.text(31, 0.103, "2 床床头夜间上限 0.1 lx（GB 51039 二手来源，原文待核）", fontsize=9, color=RED)
    a2.set_ylabel("2 床床头间接光估算（lx）"); a2.set_xlabel("路径灯夜间档输出比例（%）"); a2.legend(frameon=False, loc="upper left", fontsize=9.5)
    a2.set_title("2 床浅眠：越暗越好", loc="left")
    for a in (a1, a2): a.axvspan(72.5, 77.5, color="#fde7c4", alpha=0.6, lw=0)
    k75 = ks.index(0.75)
    a1.annotate(f"75%：{pm[k75]} lx", (75, pm[k75]), xytext=(80, pm[k75] - 0.35), fontsize=10, color="#1c1f24", fontweight="bold", arrowprops=dict(arrowstyle="-", color=GRAY))
    a2.annotate(f"75%：{i15[k75]} lx", (75, i15[k75]), xytext=(80, i15[k75] - 0.04), fontsize=10, color=BLUE, fontweight="bold", arrowprops=dict(arrowstyle="-", color=GRAY))
    fig.text(0.125, 0.005, "【计算】逐点直射 + 积分球间接估算 E≈ρf·Φ/(A·(1−ρavg))；估算值须 DIALux 与现场照度计复核", fontsize=9, color=GRAY)
    save(fig, "ch03_night_lighting_tradeoff")


# 4 夜间：老周足前照度时间曲线（改造前 / 后）
def night_timeline():
    fig, axs = plt.subplots(2, 1, figsize=(10, 5.2), sharex=True, gridspec_kw={"hspace": 0.25})
    for ax, key, title, col in [(axs[0], "before", "改造前（PIR + 定时熄灭）", GRAY), (axs[1], "after", "改造后（称重 + 雷达规则融合）", AMBER)]:
        m = D["night"][key]; ser = m["series"]
        t = np.array([s["t"] for s in ser]); E = np.array([np.nan if s["E"] is None else s["E"] for s in ser], dtype=float)
        need = ~np.isnan(E)
        ax.fill_between(t, 0, 6, where=need, color="#eef1f4", step="mid", lw=0, label="老周坐床沿 / 站立 / 行走（需要照明）")
        dark = need & (E < 1.0)
        ax.fill_between(t, 0, 6, where=dark, color="#f6c9c4", step="mid", lw=0, label="需要照明但足前 < 1 lx")
        ax.plot(t, np.where(need, np.minimum(E, 5.8), np.nan), color=col, lw=1.8)
        ax.axhline(1.0, color=GRAY, ls="--", lw=0.9); ax.set_ylim(0, 6); ax.set_ylabel("足前照度（lx）")
        ax.set_title(f"{title}：需要照明时不足 {m['darkWhileNeeded_s']:g} s；只为陪护亮灯 {m['litForCarerOnly_s']:g} s", loc="left", fontsize=12)
    h, l = axs[0].get_legend_handles_labels(); fig.legend(h, l, frameon=False, fontsize=9.5, loc="lower right", ncol=2, bbox_to_anchor=(0.9, -0.07)); axs[1].set_xlabel("情景时间（s）")
    fig.text(0.125, -0.1, "【仿真】同一夜间情景脚本（陪护经过床尾、老周起身坐床沿等待、去卫生间、返回）；照度为逐点法计算值，上限截取 6 lx 显示", fontsize=9, color=GRAY)
    save(fig, "ch04_night_feet_illuminance_timeline")


# 5 有效照明阈值敏感性
def night_threshold():
    a, b = D["night"]["before"]["darkByEmin"], D["night"]["after"]["darkByEmin"]
    th = ["0.5", "1", "2"]
    fig, ax = plt.subplots(figsize=(6, 3.4)); x = np.arange(3)
    ax.bar(x - 0.18, [a[k] for k in th], 0.34, color=LGRAY, label="改造前"); ax.bar(x + 0.18, [b[k] for k in th], 0.34, color=AMBER, label="改造后")
    for i, k in enumerate(th):
        ax.text(i - 0.18, a[k] + 2, f"{a[k]:g}", ha="center", color=GRAY); ax.text(i + 0.18, b[k] + 2, f"{b[k]:g}", ha="center", color="#1c1f24", fontweight="bold")
    ax.set_xticks(x, [f"阈值 {k} lx" for k in th]); ax.set_ylabel("需要照明但不足的时长（s）"); ax.legend(frameon=False)
    save(fig, "ch05_night_threshold_sensitivity")


# 6 步长：逐步柱状 + 目标带
def gait_steps():
    st, sm, tg, pz = D["training"]["steps"], D["training"]["summary"], D["training"]["target"], D["training"]["pause"]
    fig, ax = plt.subplots(figsize=(8.5, 3.9))
    x = np.arange(1, len(st) + 1); v = [s["len"] * 100 for s in st]; c = [BLUE if s["foot"] == "L" else "#7f93c9" for s in st]
    ax.axhspan(tg["min"] * 100, tg["max"] * 100, color="#e8f4ee", lw=0); ax.text(len(st) + 0.6, tg["max"] * 100 - 1.2, "目标带\n（治疗师设定）", fontsize=9, color=GREEN, va="top")
    ax.bar(x, v, color=c, width=0.62)
    for xi, vi, s in zip(x, v, st): ax.text(xi, vi + 0.8, f"{vi:.1f}", ha="center", fontsize=8.5, color="#1c1f24", bbox=dict(boxstyle="square,pad=0.1", fc="white", ec="none")); ax.text(xi, 2, s["foot"], ha="center", fontsize=9, color="white", fontweight="bold")
    ax.axhline(sm["meanL"] * 100, color=BLUE, lw=1, ls="--"); ax.axhline(sm["meanR"] * 100, color="#7f93c9", lw=1, ls="--")
    ax.axvline(5.5, color=RED, lw=1.2); ax.text(5.55, 44, f"左手暂停 {pz['tResume'] - pz['tStart']:.0f} s\n（治疗师确认后恢复）", color=RED, fontsize=9)
    ax.set_xticks(x); ax.set_xlabel("步序"); ax.set_ylabel("步长（cm，后跟到后跟）"); ax.set_ylim(0, 48)
    ax.set_title(f"左 {sm['meanL']*100:.1f} cm / 右 {sm['meanR']*100:.1f} cm，左右差 {sm['diffLR']*100:.1f} cm，SI = {sm['SI']}%", loc="left")
    fig.text(0.125, -0.08, f"【演示】脚本生成的演示数据，不代表老周真实步态；测量误差上限 {sm['maxAbsErr']*100:.2f} cm（1 个传感间距，假设 1.27 cm）", fontsize=9, color=GRAY)
    save(fig, "ch06_gait_step_length")


sens_heatmaps(); sens_summary(); light_tradeoff(); night_timeline(); night_threshold(); gait_steps()
