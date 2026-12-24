#!/usr/bin/env python3
"""生成 docs/参数来源与工况说明.xlsx。

    python tools/build_param_table.py [results/rerun_YYYY-MM-DD]

参数表中 RESULT 类的数值全部从复现输出（run_all.json、test_results.json 等）读取，不手填；
TASK / GEOMETRY / ASSUMPTION / DESIGN 类的数值从 model/baseline.json 与 scenarios.json（由 src/core 常量导出）读取。
需要 openpyxl。
"""
import csv, json, sys
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[1]
RUN = Path(sys.argv[1]) if len(sys.argv) > 1 else sorted((ROOT / "results").glob("rerun_*"))[-1]
J = lambda p: json.loads((RUN / p).read_text(encoding="utf-8-sig"))
R, SC, T = J("run_all.json"), J("scenarios.json"), J("test_results.json")
SENS = J("sensitivity_rerun.json")
B = json.loads((ROOT / "model/baseline.json").read_text(encoding="utf-8"))
AS = SC["assumptions"]
F = B["furniture"]
RUNTAG = f"{RUN.name}（{R['when'][:19]}Z）"
REP = f"计算输出（{RUN.name}）"

nb = R["night"]["main"]
gait = R["gait"]
bs = R["bedside"]
ms = SENS["summary"]
tr = {(x["k"], x["rf"]): x for x in R["lighting"]["tradeoff"]}
bar = {(x["option"], x["end"]): x for x in R["bars"]}
dock = R["dock"]

HEAD = ["编号", "参数名称", "数值", "单位", "所属场景", "数据性质", "来源文件", "文献依据", "选择原因 / 计算方法", "验证状态"]
rows = []
def add(name, val, unit, scene, nature, src, lit, why, status):
    rows.append([f"P{len(rows) + 1:03d}", name, val, unit, scene, nature, src, lit, why, status])

# ---------------- 共用：几何与任务书 ----------------
add("PDF 比例", B["meta"]["scale_pt_per_m"], "pt/m", "共用", "GEOMETRY", "model/baseline.json meta", "—", "由任务书 PDF 中已知尺寸的矢量线段反算", "consistency_check.py 通过（PDF 重新提取与 JSON 完全一致）")
add("病房 / 护士站 / 训练区 平面尺寸", "6.0×6.0 / 4.8×6.0 / 7.2×6.0", "m", "共用", "TASK", "任务书平面图尺寸标注；model/baseline.json rooms", "—", "任务书图中标注 6.0 / 4.8 / 7.2 m 与进深 6.0 m；PDF 矢量提取复核一致；原图为单线示意，墙厚为 0", "直接取用；consistency_check.py 通过")
add("走廊净宽", 2.4, "m", "早8点", "TASK", "任务书平面图尺寸标注；model/baseline.json rooms.corridor", "S1 GB 51039 5.1.6（推床通道 ≥2.40 m，条文待核）", "任务书图中标注 2.4 m；PDF 矢量提取复核一致", "直接取用；consistency_check.py 通过")
for k, lab in [("ward_door", "病房门洞"), ("nurse_door", "护士站门洞"), ("training_door", "训练区门洞"), ("bath_door", "卫生间门洞")]:
    add(f"{lab}宽度", B["openings"][k]["width"], "m", "共用", "GEOMETRY", f"model/baseline.json openings.{k}", "—", "图示开口宽度，不是实测净宽", "consistency_check.py 通过；须现场实测")
add("1床东沿 x", F["bed1"]["x1"], "m", "床旁转移", "GEOMETRY", "model/baseline.json furniture.bed1", "—", "PDF 矢量坐标", "consistency_check.py 通过")
add("2床床头柜西沿 x（原布局）", F["cabinet2"]["x0"], "m", "床旁转移", "GEOMETRY", "model/baseline.json furniture.cabinet2", "—", "PDF 矢量坐标；'床头柜'为对图元的判读", "consistency_check.py 通过")
add("2床西沿 x", F["bed2"]["x0"], "m", "床旁转移", "GEOMETRY", "model/baseline.json furniture.bed2", "—", "PDF 矢量坐标", "consistency_check.py 通过")
add("1床健侧（东侧）床头段净宽·原布局", R["model"]["bed1East_to_cabinet2_m"], "m", "床旁转移", "RESULT", "results/…/run_all.json model", "—", f"= 2床床头柜西沿 {F['cabinet2']['x0']} − 1床东沿 {F['bed1']['x1']}", REP + "；测试'底模'组通过")
add("1床健侧床头段净宽·W1（2床床头柜移到2床东侧后）", R["model"]["W1_bed1East_to_bed2West_m"], "m", "床旁转移", "RESULT", "results/…/run_all.json model", "—", f"= 2床西沿 {F['bed2']['x0']} − 1床东沿 {F['bed1']['x1']}（床头柜不再位于两床之间）", REP)
add("W1 代价：2床东侧床头段至墙净宽", round(B["rooms"]["ward"]["x"][1] - R["model"]["W1_cabinet2_after"]["x1"], 2), "m", "床旁转移", "RESULT", "geometry_checks.py 输出表 A", "S1 GB 51039 5.5.5（靠墙 ≥0.60 m，条文待核）", "2床东侧至墙 0.93 m 扣除移入的床头柜 0.55 m 宽（床头段局部）；床身段仍为 0.93 m", "geometry_checks.py 本轮重跑一致；需护士确认 2床东侧不作为通行侧")
add("平行杠长度 / 中心距", f"{F['parallel_bars']['length']} / {F['parallel_bars']['rail_spacing_cc']}", "m", "康复训练", "GEOMETRY", "model/baseline.json furniture.parallel_bars", "—", "PDF 矢量坐标", "consistency_check.py 通过")
add("平行杠两端净距（原位 T0）", "西 1.20 / 东 1.15", "m", "康复训练", "GEOMETRY", "model/baseline.json；space.js barEndCheck", "—", "杠端至训练区东、西墙线", "consistency_check.py 通过")
add("层高", AS["ceilingH"]["v"], "m", "共用", "ASSUMPTION", "src/core/model.js ASSUMPTIONS.ceilingH", "—", AS["ceilingH"]["note"], "未验证（任务书未给出）")
add("墙体显示厚度", AS["wallVisualT"]["v"], "m", "共用（仅显示）", "ASSUMPTION", "src/core/model.js ASSUMPTIONS.wallVisualT", "—", AS["wallVisualT"]["note"], "不参与计算")

# ---------------- 床旁转移 ----------------
WC = SC["bedside"]["wheelchair"]; G = SC["bedside"]["grid"]
add("轮椅足迹（长×宽）", f"{WC['L']}×{WC['W']}", "m", "床旁转移 / 早8点", "TASK", "任务书文字（'轮椅长 1.20 m、宽 0.70 m'）；src/core/space.js WC", "—", "任务书给定；BFS 中参考点取后轮轴中心", "直接取用；实际轮椅仍须 1:1 放样核对")
add("后轮轴至后缘距离", WC["axle"], "m", "床旁转移", "ASSUMPTION", "src/core/space.js WC.axle", "—", "决定原地转向的回转中心", "未验证")
add("转移时移开脚踏后的长度", WC["Ltransfer"], "m", "床旁转移", "ASSUMPTION", "src/core/space.js WC.Ltransfer", "—", "到位后再核查与陪护站位是否冲突", "未验证")
add("最小间隙（足迹外扩）", WC["gap"], "m", "床旁转移", "ASSUMPTION", "src/core/space.js WC.gap", "—", "推行误差与衣物余量", "未验证")
add("BFS 平面分辨率", G["res"], "m", "床旁转移 / 康复训练", "DESIGN", "src/core/space.js planWheelchair res", "A1 LaValle 2006（方法）", "格点 0.05 m；更细的网格计算量成倍增加", "本轮重算一致")
add("BFS 航向离散数 / 转向步长", f"{G['nTheta']} / {G['dTheta_deg']}", "个 / °", "床旁转移 / 康复训练", "DESIGN", "space.js planWheelchair nT", "A1", "360°/48 = 7.5°", "本轮重算一致")
add("BFS 运动步长", G["step_m"], "m", "床旁转移 / 康复训练", "DESIGN", "space.js planWheelchair STEP = 2 格", "A1", "动作 = 前进/后退 0.10 m 或绕后轮轴原地转向 ±7.5°（陪护推行时的原地掉头近似）", "本轮重算一致")
add("碰撞检测方法", "分离轴定理（SAT），凸多边形", "—", "床旁转移 / 康复训练 / 早8点", "DESIGN", "src/core/geom.js overlap()", "A2 Gottschalk 1996；A3 Ericson 2004", "对两凸多边形的全部边法向投影，任一轴上投影不重叠即判为不相交；接触不算相交", "测试'几何'组 3 项通过")
add("轮椅候选停靠角 φ", SC["bedside"]["phi"], "°", "床旁转移", "DESIGN", "space.js bedsideCheck phi", "N5 护理教材（偏瘫转移轮椅置健侧约 45°）", "非正式指南的常见角度；本轮只搜索了 45°", "待治疗师确认")
add("转移侧", "床头侧（老周左手侧 = 健侧，推断）", "—", "床旁转移", "DESIGN", "space.js bedsideCheck side='head'", "N5", "任务书写右手活动不便，推断右侧偏瘫，轮椅置健侧", "待治疗师确认（任务书未写明偏瘫侧）")
add("患者坐位 y（两种）", "4.25 / 4.60", "m", "床旁转移", "ASSUMPTION", "tests.js / run_all.js seatY", "—", "坐于 1 床东沿中部（4.25）或偏床头（4.60）两种可能", "未验证")
add("陪护站位偏离轴线（五种）", "0.15 / 0.20 / 0.25 / 0.30 / 0.35", "m", "床旁转移", "ASSUMPTION", "tests.js / run_all.js carerOffset", "—", "陪护在老周正前方 0.5×0.6 m 区域，向轮椅对侧偏移以便随转", "未验证；结果对此假设敏感")
add("床旁可达组合数·原布局 W0", f"{bs['count']['W0']}/10", "组", "床旁转移", "RESULT", "results/…/bedside_20.csv", "—", "2 种坐位 × 5 种陪护站位，逐一做完整 BFS", REP + "；测试'可达性'组通过")
add("床旁可达组合数·W1", f"{bs['count']['W1']}/10", "组", "床旁转移", "RESULT", "results/…/bedside_20.csv", "—", "同上；增加的 2 组均在坐位 y = 4.60", REP)
sc = bs["showcase"]
add("展示工况（W1、y=4.60、偏离 0.30）路径位姿数", sc["poses_in_path"], "个位姿", "床旁转移", "RESULT", "results/…/bedside_W1_y460_off030_path.csv", "—", f"含起点，共 {sc['moves']} 次动作；终点 ({sc['goal_x']}, {sc['goal_y']}, {sc['goal_th_deg']}°)", REP)
add("展示工况 BFS 展开状态数", sc["expanded"], "个", "床旁转移", "RESULT", "results/…/bedside_20.csv", "—", "广度优先搜索出队的状态数", REP)
add("床尾侧（右手侧）45°·原布局", "可达" if bs["footSideW0"]["found"] else "不可达", "—", "床旁转移", "RESULT", "results/…/run_all.json bedside.footSideW0", "—", "对照：原布局轮椅只能放在患侧", REP)

# ---------------- 康复训练：平行杠 ----------------
for opt, desc in [("T0", "原位"), ("T1", "整体东移 0.40 m（主方案）"), ("T2", "缩短至 4.0 m 居中（第三轮方案）")]:
    w, e = bar[(opt, "west")], bar[(opt, "east")]
    add(f"平行杠方案 {opt}：{desc}", f"西端{'可' if w['found'] else '不可'} / 东端{'可' if e['found'] else '不可'}", "—", "康复训练", "RESULT" if opt != "T1" else "DESIGN",
        "results/…/bars_6.csv；space.js BAR_OPTIONS", "—", f"杠长 {w['length_m']} m，西端净距 {w['gapWest_m']} m、东端 {w['gapEast_m']} m；轮椅需正对杠端停靠（横向偏离 ≤0.15 m、航向 ≤7.5°）",
        REP + ("；选 T1 是因为保留 4.85 m 训练长度且西端（近门）可停靠" if opt == "T1" else ""))
add("杠端停靠容差", "横向 ≤0.15 m，航向 ≤7.5°", "—", "康复训练", "ASSUMPTION", "space.js barEndCheck goal", "—", "杠内净宽约 0.94 m，站起后仍能双手握杠", "未验证；须治疗师确认")

# ---------------- 康复训练：步态 ----------------
GD = SC["gait"]["demo"]
add("演示步长均值：右 / 左", f"{GD['stepR']} / {GD['stepL']}", "m", "步态测量", "ASSUMPTION", "src/core/training.js GAIT_DEMO", "G2 Little 2020 表 2（Pshort 组 30% 减重：0.28 / 0.38 m）为量级旁证", "第四轮作为演示输入设定，代码注明'演示值，非推断'；不是由文献标定", "不适用（演示数据，非患者实测）")
add("演示步长波动", f"±{GD['sd']}（均匀分布）", "m", "步态测量", "ASSUMPTION", "training.js GAIT_DEMO.sd", "—", "使每步长度不同，检验测量链条", "不适用")
add("步宽 / 单步时间", f"{GD['width']} / {GD['stepTime']}", "m / s", "步态测量", "ASSUMPTION", "training.js GAIT_DEMO", "—", "演示值", "不适用")
add("足印尺寸", f"{GD['footL']}×{GD['footW']}", "m", "步态测量", "ASSUMPTION", "training.js GAIT_DEMO", "—", "成人足长量级", "不适用")
add("压力步道传感间距", GD["sensor"], "m", "步态测量", "ASSUMPTION", "training.js GAIT_DEMO.sensor", "G4 van Uden & Besser 2004（GAITRite：48×384 网格，中心距 1.27 cm）", "取商用步道公开规格", "规格已核（全文）；实际设备以手册为准")
add("足印位置量化方式", "round(x/1.27 cm)×1.27 cm + U(−0.5, 0.5)×1.27 cm", "—", "步态测量", "DESIGN", "training.js trainingSession q()", "—", "后跟位置先取整到传感格，再叠加半格随机误差，模拟传感器离散化", "本轮重算一致")
add("随机种子", SC["gait"]["seed"], "—", "步态测量", "DESIGN", "training.js trainingSession seed", "—", "线性同余发生器 s = (1664525 s + 1013904223) mod 2³²；同一种子结果完全可复现", "本轮重算一致")
add("暂停：第几步后按键 / 治疗师确认延迟 / 暂停总长", f"{SC['gait']['pauseAfter']} / {SC['gait']['ackDelay']} / {SC['gait']['pauseLen']}", "步 / s / s", "步态测量", "ASSUMPTION", "training.js trainingSession", "—", "演示剧本参数", "不适用")
add("恢复是否须治疗师确认", "是", "—", "步态测量", "DESIGN", "training.js requireAck = true", "—", "暂停后由治疗师确认在旁再恢复计步", "测试'训练'组通过（含晚确认、不要求确认两种对照）")
add("步长目标带", "0.30–0.40", "m", "步态测量", "ASSUMPTION", "training.js target", "—", "演示值；正式使用时由治疗师设定，系统不自动设定", "待治疗师设定")
S = gait["summary"]; RC = gait["recompute"]
add("模拟步数（左 / 右）", f"{S['nSteps']}（{S['nL']} / {S['nR']}）", "步", "步态测量", "RESULT", "results/…/gait_steps_11.csv", "—", "单程自西向东，止步线前不足一步时停止", REP)
add("左平均步长（测量值）", round(RC["meanL_unrounded"] * 100, 2), "cm", "步态测量", "RESULT", "results/…/gait_steps_11.csv", "—", "左脚 5 步 step_measured_m 的算术平均：" + " + ".join(f"{v*100:.2f}" for v in RC["L"]) + " → ÷5", REP)
add("右平均步长（测量值）", round(RC["meanR_unrounded"] * 100, 2), "cm", "步态测量", "RESULT", "results/…/gait_steps_11.csv", "—", "右脚 6 步的算术平均：" + " + ".join(f"{v*100:.2f}" for v in RC["R"]) + " → ÷6；汇报中的 29.4 cm 是程序以 m 保留三位（0.294）的结果", REP)
add("左右平均步长差", round(S["diffLR"] * 100, 1), "cm", "步态测量", "RESULT", "training.js gaitSummary diffLR", "—", f"用未取整均值相减：{RC['meanL_unrounded']*100:.3f} − {RC['meanR_unrounded']*100:.3f} = {(RC['meanL_unrounded']-RC['meanR_unrounded'])*100:.3f} cm，程序以 m 保留三位得 0.083 m = 8.3 cm。若先把两均值取整到 37.8 / 29.4 再相减会得到 8.4 cm，差别只来自取整顺序", REP)
add("对称指数 SI", S["SI"], "%", "步态测量", "RESULT", "training.js gaitSummary SI", "G3 Patterson 2010（推荐对称比）", "|L−R| / ((L+R)/2) × 100%", REP + "；测试按未取整均值复算通过")
add("对称比 L/R（补充显示）", RC["ratio_L_over_R"], "—", "步态测量", "RESULT", "results/…/run_all.json gait.recompute", "G3", "按 Patterson 推荐的比值形式由同一组均值计算；分子分母约定以原文为准", "本轮新增计算，未进入汇报")
add("患侧步长比 PSR（补充显示，右侧按患侧计）", RC["PSR_R_over_LplusR"], "—", "步态测量", "RESULT", "results/…/run_all.json gait.recompute", "G2 Little 2020（对称带 0.475–0.525）", "R / (L+R)；< 0.475 属 Pshort 型", "本轮新增计算，未进入汇报")
add("单步测量误差最大值", round(S["maxAbsErr"] * 100, 2), "cm", "步态测量", "RESULT", "results/…/gait_steps_11.csv error_m", "—", "第 7 步误差恰为 1.27 cm（= 1 个传感间距）。每个后跟误差 ≤1 格，步长是两后跟之差，理论上界为 2 格 = 2.54 cm；'≤1 格'只是本种子下的观测，不是保证", REP + "；测试'≤1 个传感间距'在边界上通过")

# ---------------- 夜间 ----------------
add("老周体重", 62, "kg", "夜间感知", "ASSUMPTION", "src/core/night.js W_ZHOU", "—", "模拟体重；实际系统由入院称重或卧床稳定值标定", "不适用（模拟输入）")
add("陪护 / 2床患者体重", "60 / 70", "kg", "夜间感知", "ASSUMPTION", "night.js W_CARER / W_BED2", "—", "模拟体重", "不适用")
add("床沿坐时床体承载比例", 0.72, "—", "夜间感知", "ASSUMPTION", "night.js sensors() frac", "—", "坐床沿时部分体重经双脚传到地面；72% 为假设", "不适用；须现场标定")
add("床沿坐时 1床荷载", nb["samples"][2]["bedLoad"]["load"], "kg", "夜间感知", "RESULT", "results/…/run_all.json night.main.samples t=152", "—", "= 62 kg × 0.72 = 44.64 → 44.6 kg", REP)
add("卧位归一化荷载中心", 0.50, "—", "夜间感知", "ASSUMPTION（由剧本位置导出）", "night.js sensors()", "—", "卧位 CoP = (x − 床西沿)/床宽 = (1.56 − 1.00)/1.12 = 0.50；1.56 m 为剧本中卧位位置", "不适用")
add("床沿坐归一化荷载中心", 0.93, "—", "夜间感知", "ASSUMPTION", "night.js sensors() cop", "—", "预设的模拟输入：坐在 1 床东沿时重心靠近东沿（2 床取 0.07）", "不适用；须现场标定")
add("状态判断阈值：离床 / 额外荷载", "< 0.15 W / > 1.25 W", "—", "夜间感知", "DESIGN", "night.js classify()", "—", "W 为 1 床基准体重；>1.25W 视为床沿有他人（身份未定）", "测试'夜间·混淆'通过；须现场标定")
add("状态判断阈值：床沿坐", "CoP > 0.82 或 < 0.18", "—", "夜间感知", "DESIGN", "night.js classify()", "—", "重心移到床宽两侧 18% 以内判为床沿坐", "测试通过；须现场标定")
for k, lab in [("T_wait", "床边坐后静默呼叫陪护"), ("T_carer", "陪护未回应升级护士站"), ("T_off", "回到卧位后路径灯熄灭"), ("T_stale_radar", "雷达数据过期阈值"), ("T_stale_bed", "称重数据过期阈值")]:
    add(lab, AS[k]["v"], AS[k]["unit"], "夜间感知", "DESIGN", f"src/core/model.js ASSUMPTIONS.{k}", "N6（报警分级）" if k in ("T_wait", "T_carer") else "—", AS[k]["note"], "测试通过；可调设计参数，须护士 / 治疗师确认")
kt = nb["keyTimes"]
add("主剧本：床边坐 → 呼叫陪护 → 升级护士站 → 陪护回应", f"{kt['bed1EdgeFirst']} → {kt['carerAlert']} → {kt['nurseAlert']} → {kt['ack']}", "s（剧本时间）", "夜间感知", "RESULT", "results/…/night_events.csv", "—", "150 + 30 = 180；180 + 60 = 240；陪护于 250 s 确认（剧本）", REP)
add("PIR 原状对照：定时熄灭时长", AS["pirHold"]["v"], "s", "夜间感知", "ASSUMPTION", "model.js ASSUMPTIONS.pirHold", "—", AS["pirHold"]["note"], "不适用")
add("原状：需要光时足前 <1 lx 时长", R["night"]["pir"]["metrics"]["darkWhileNeeded_s"], "s", "夜间感知", "RESULT", "results/…/run_all.json night.pir", "—", "PIR 只对行走敏感，床边静坐时定时熄灭", REP)
add("原状：只为陪护亮灯时长", R["night"]["pir"]["metrics"]["litForCarerOnly_s"], "s", "夜间感知", "RESULT", "results/…/run_all.json night.pir", "—", "复现题干'陪护走过床尾灯就亮'", REP)
add("本方案：需要光时足前最低照度", nb["metrics"]["minEWhileNeeded"], "lx", "夜间照明", "RESULT", "results/…/run_all.json night.main", "—", "逐帧计算老周足前地面的直射照度（坐床沿时取床沿外 0.45 m）", REP + "；模型估算，非实测")
add("异常工况：雷达中断（278–330 s）", f"保持路径灯；足前 <1 lx 共 {R['night']['radarOff']['metrics']['darkWhileNeeded_s']} s", "—", "夜间感知", "RESULT", "results/…/run_all.json night.radarOff", "—", "雷达中断时卫生间灯不能按轨迹预亮，进入卫生间门口时约 1.5 s 足前照度不足；本轮新发现，测试项未覆盖此指标", "本轮重算发现的局限，已写入 docs")
add("异常工况：称重中断（100–130 s）", "进入保守照明（床下灯 40%）并通知维护", "—", "夜间感知", "RESULT", "results/…/run_all.json night.bedStale", "—", "称重数据过期 >3 s 即保守开灯", REP + "；测试通过")
add("混淆工况：陪护坐 1 床床沿", f"保守开床下灯、不呼叫、标注身份未定；为陪护亮灯 {R['night']['carerOnBed']['metrics']['litForCarerOnly_s']} s", "—", "夜间感知", "RESULT", "results/…/run_all.json night.carerOnBed", "—", "荷载与重心无法区分是谁坐在床沿时，宁可多亮灯也不漏亮", REP + "；测试通过")

# ---------------- 夜间照明 ----------------
add("2床床头部位夜间照度上限", AS["nightLimitHead"]["v"], "lx", "夜间照明", "LITERATURE", "model.js ASSUMPTIONS.nightLimitHead", "S1 GB 51039 8.6.6（条文待核）", "规范限值", "条文待核")
add("夜间路径有效照度下限", AS["E_path_min"]["v"], "lx", "夜间照明", "ASSUMPTION", "model.js ASSUMPTIONS.E_path_min", "—（未找到权威条文）", "取 1 lx，并做 0.5 / 1 / 2 lx 敏感性", "未验证；须现场试验确定")
for L in R["lighting"]["lights"]:
    if L["id"] in ("L_underbed1", "L_path1", "L_path2", "L_bath", "L_underbed2"):
        add(f"灯具 {L['id']}：{L['name']}", L["flux_lm"], "lm（满输出）", "夜间照明", "DESIGN", "src/core/model.js designDevices", "N1、N2（低位暖色夜灯）" if L["id"] != "L_bath" else "—", f"安装高度 {L['h']} m，截光角 {L['cutoff_deg']}°" + ("；第四轮按足前 ≥1 lx 重新整定" if L["id"] in ("L_underbed1", "L_path1", "L_path2") else ""), "待选型与实测")
add("路径灯夜间档输出比例", AS["nightDim"]["v"], "—", "夜间照明", "DESIGN", "model.js ASSUMPTIONS.nightDim", "—", "比较 0.5 / 0.75 / 1.0 三档 × 地面反射比 0.30 / 0.15 共 6 种组合：历史粗采样下选择 75% 档及反射比 0.15。独立加密采样见 docs/CODE_REVIEW.md，最低约 0.96 lx，75% 档需复核", REP)
add("路径带地面反射比", AS["pathFloorRefl"]["v"], "—", "夜间照明", "DESIGN", "model.js ASSUMPTIONS.pathFloorRefl", "—", "1床—卫生间路径带采用深色哑光地面", "待选材与实测")
add("一般地面 / 墙面 / 顶棚反射比", f"{AS['floorRefl']['v']} / {AS['wallRefl']['v']} / {AS['ceilRefl']['v']}", "—", "夜间照明", "ASSUMPTION", "model.js ASSUMPTIONS", "—", "常见装修材料量级", "未验证")
r = tr[(0.75, 0.15)]
add("75% 档路径最低直射照度", r["pathMin"], "lx", "夜间照明", "RESULT", "results/…/lighting_tradeoff.csv", "—", "路径 3 段 × 11 个采样点（NIGHT_ROUTE，共 33 点），对床下灯、床尾灯、踢脚灯做逐点直射计算（I = I0·cos^1.5 γ，含床体、隔帘、卫生间墙遮挡），取最小值", REP + "；简化模型，非照度验收。每段加密到 100 / 1000 等分时最低 0.99 / 0.96 lx（docs/FINAL_REVIEW.md），不能表述为整条路径 ≥1 lx")
add("75% 档 2床床头间接光估算", r["indirect"], "lx", "夜间照明", "RESULT", "results/…/lighting_tradeoff.csv", "—", f"积分球法 E ≈ ρf·Φ / (A·(1 − ρavg))，Φ = {R['lighting']['indirect']['fluxOn_lm']} lm，A = {R['lighting']['indirect']['At_m2']} m²，ρavg = {R['lighting']['indirect']['ravg_rf015']}；不计隔帘分区，偏保守", REP + "；量级估算，须 DIALux 与照度计实测")
add("同档若地面反射比 0.30", tr[(0.75, 0.3)]["indirect"], "lx", "夜间照明", "RESULT", "results/…/lighting_tradeoff.csv", "—", "说明深色哑光路径带是必要条件", REP)
add("原状 PIR 顶灯：2床床头直射 + 间接", f"{R['lighting']['receivers'][0]['baselinePIR']} + {R['lighting']['indirect']['baseline']}", "lx", "夜间照明", "RESULT", "results/…/run_all.json lighting", "—", "原状顶灯为解释题干现象的假设配置（300 lm）", REP)

# ---------------- 早 8 点 ----------------
for k, lab in [("v_wc", "轮椅组合单元直行速度"), ("v_wc_turn", "轮椅出门转向段速度"), ("v_nurse", "护士快步速度"), ("v_robot", "机器人走廊限速")]:
    add(lab, AS[k]["v"], AS[k]["unit"], "早8点", "ASSUMPTION", f"model.js ASSUMPTIONS.{k}", "—（未找到可直接引用的数值）", AS[k]["note"] + "；常见量级的设定值", "未验证；未做速度敏感性")
for k, lab in [("robotFront", "机器人前向安全距离"), ("robotSide", "机器人侧向安全距离"), ("humanGap", "人与人最小间隙"), ("wcUnitL", "轮椅 + 陪护组合单元长度")]:
    add(lab, AS[k]["v"], AS[k]["unit"], "早8点", "ASSUMPTION", f"model.js ASSUMPTIONS.{k}", "R2、S4（只作方向参考）" if k.startswith("robot") else "—", AS[k]["note"], "未验证")
add("送药机器人外形尺寸", "0.80×0.60", "m", "早8点", "TASK", "任务书文字；corridor.js runMorning agents", "—", "任务书给定", "直接取用")
add("仿真步长", SC["morning"]["dt"], "s", "早8点", "DESIGN", "corridor.js DT", "—", "确定性运动学情景仿真", "本轮重算一致")
add("机器人初始位置 x0（14 种）", " / ".join(str(x) for x in SC["morning"]["sweep"]["x0s"]), "m", "早8点", "DESIGN", "corridor.js sweepMorning；web/sensitivity.js", "—", "覆盖护士站门西侧到电梯厅口；改造前后使用同一组 x0", "本轮重算一致")
add("2床呼叫时刻（10 种）", " / ".join(str(x) for x in SC["morning"]["sweep"]["tCalls"]), "s", "早8点", "DESIGN", "corridor.js sweepMorning", "—", "轮椅出发后 0–15 s 内呼叫；护士在呼叫后 2 s 出发", "本轮重算一致")
add("代表情景 A / B / C 的 x0", f"{SC['morning']['cases']['A']['x0']} / {SC['morning']['cases']['B']['x0']} / {SC['morning']['cases']['C']['x0']}", "m", "早8点", "DESIGN", "corridor.js CASES", "—", "A：题干'出门即遇机器人'；B：训练区门前；C：刚出电梯厅", "本轮重算一致")
add("门前区段预约裕量", 2.0, "s", "早8点", "DESIGN", "corridor.js MARGIN", "A4 Silver 2005（时空预约思想）", "人员事件发布后按名义速度预约各门前区段 [进入 − 2 s, 离开 + 2 s]", "本轮重算一致")
add("门前区段范围", "病房门 x 3.2–5.4；护士站门 8.9–10.9；训练区门 11.3–13.7（y −2.4–0.6）", "m", "早8点", "DESIGN", "model.js ZONES", "—", "门洞两侧各外扩约 0.3–0.6 m；区段内禁止机器人停留", "本轮重算一致")
add("门洞单车道规则", "护士站门洞进出共用；机器人已承诺进站时护士由门灯引导站内稍候", "—", "早8点", "DESIGN", "corridor.js committed() / GATE", "—", "门洞 1.40 m 不能同时容纳机器人（0.6 + 2×0.3）与护士", "本轮重算一致")
add("僵持判定", "任一人员非让行受阻 >10 s", "s", "早8点", "DESIGN", "corridor.js runMorning stuck", "—", "需要人工介入的情形", "本轮重算一致")
add("改造前僵持工况", f"{ms['none']['deadlock']}/140", "工况", "早8点", "RESULT", "results/…/morning_280.csv", "—", "W0 原状：机器人只靠自身避障，开到病房门口交药", REP + "（与 2026-12-18 结果逐行一致）")
add("改造后僵持工况", f"{ms['proposed']['deadlock']}/140", "工况", "早8点", "RESULT", "results/…/morning_280.csv", "—", "主方案：区段预约 + 门洞单车道 + D1 停靠", REP)
add("改造前 / 后 非计划受阻（>0.5 s）工况", f"{ms['none']['blocked']} / {ms['proposed']['blocked']}", "/140", "早8点", "RESULT", "results/…/morning_280.csv blocked", "—", "受阻 = 轮椅等待 + 护士等待 − 门灯稍候；不含有序等待", REP)
add("改造后 有序等待：护士门灯稍候", f"{ms['proposed']['gateAny']} 工况，最长 {ms['proposed']['maxGate']} s", "—", "早8点", "RESULT", "results/…/morning_280.csv gate", "—", "有界、有提示的短时等待，不计为受阻", REP)
add("改造后 有序等待：机器人让行", f"{ms['proposed']['holdAny']} 工况，最长 {ms['proposed']['maxHold']} s", "—", "早8点", "RESULT", "results/…/morning_280.csv robotHold", "—", "机器人在门前区段外的合法等待位等候", REP)
add("改造后 机器人倒车让行", f"{ms['proposed']['reverseAny']} 工况，最长 {ms['proposed']['maxReverse']} m", "—", "早8点", "RESULT", "results/…/morning_280.csv reverse", "—", "停在已被预约的区段内时倒车退出", REP)
add("机器人行驶中与人员最近距离：前 / 后", f"{ms['none']['minMoving']} / {ms['proposed']['minMoving']}", "m", "早8点", "RESULT", "results/…/morning_280.csv minMoving", "—", "全部 140 工况中的最小值", REP)
for k, d in dock.items():
    add(f"交接点 {d['name']}", f"站内行驶 {d['inStation']} m；车道占用 {d['tGate']} s；停靠后{'' if d['parkedVsThroat'] else '未'}退出门洞；储物柜前 {d['storageAccess']} m", "—", "早8点", "DESIGN" if k == "D1" else "RESULT",
        "src/core/space.js DOCK_OPTIONS / dockReview", "R1 Mutlu & Forlizzi 2008", "选 D1：停靠后完全退出门洞区段，且储物柜前仍有 ≥0.9 m 操作空间（D1s 停在门洞内，D1d 压缩储物柜前空间）" if k == "D1" else "三种交接点比较", REP + "；测试'可达性'组 D1 项通过")
add("签收前置条件", "机器人到达 D1；护士完成 2床处置（90 s）；护士走到机器人旁；刷工牌 + 逐件扫码", "—", "早8点", "DESIGN", "corridor.js handoverTimeline", "N7 Poon 2010", "任何前置条件不满足时不生成签收事件；签收 ≠ 给药", "测试'签收'组 3 项通过")

# ---------------- 任务书文字给定的情境（TASK，追加在末尾以保持既有编号） ----------------
add("老周功能特征", "右手活动不便；说话费力；平时坐轮椅；在治疗师协助下练走", "—", "全部场景", "TASK", "任务书文字", "—", "推断右侧偏瘫（任务书未写明诊断），据此把手操作界面放在左手侧、轮椅置于左侧", "偏瘫侧待治疗师确认")
add("2床患者特征", "睡眠较浅", "—", "夜间照明", "TASK", "任务书文字", "—", "据此设定 2 床床头夜间照度上限并采用低位截光灯", "—")
add("陪护行为", "帮老周换乘轮椅；夜里会走过床尾", "—", "夜间感知 / 床旁转移", "TASK", "任务书文字", "—", "陪护是 PIR 误触发来源，也是夜间第一响应人", "—")
add("早 8 点事件", "老周坐轮椅出门训练、2床按铃呼叫、送药机器人到达、护士签收", "—", "早8点", "TASK", "任务书文字", "—", "构成三方交汇情景", "—")

# ---------------- 工作簿 ----------------
wb = Workbook()
thin = Side(style="thin", color="000000"); none = Side(style=None)
hfont = Font(name="黑体", bold=True, size=10.5); bfont = Font(name="宋体", size=10)
def sheet(ws, head, data, widths):
    ws.append(head)
    for row in data: ws.append(row)
    for i, w in enumerate(widths, 1): ws.column_dimensions[get_column_letter(i)].width = w
    n = len(data) + 1
    for r_, row in enumerate(ws.iter_rows(min_row=1, max_row=n), 1):
        for c in row:
            c.font = hfont if r_ == 1 else bfont
            c.alignment = Alignment(wrap_text=True, vertical="top")
            c.border = Border(top=thin if r_ == 1 else none, bottom=thin if r_ in (1, n) else none)
    ws.freeze_panes = "A2"

ws = wb.active; ws.title = "说明"
intro = [
    ["康复护理单元智能化改造 · 参数来源与工况说明"],
    [f"生成：tools/build_param_table.py；数据来自 {RUNTAG} 的复现输出与 model/baseline.json、src/core 常量。"],
    ["RESULT 类数值全部从程序输出读取，不手填。"],
    [""],
    ["数据性质", "含义"],
    ["TASK", "任务书文字明确给定"],
    ["GEOMETRY", "由任务书 PDF 矢量坐标提取（原图为单线示意，门洞为图示开口）"],
    ["LITERATURE", "文献或规范直接给出的数值"],
    ["ASSUMPTION", "人为设置的模型参数或模拟输入，可调"],
    ["DESIGN", "经过方案比较后确定的设计参数或规则"],
    ["RESULT", "程序计算输出"],
    [""],
    ["说明", "任务书给定的数值只有送药机器人尺寸 0.80×0.60 m，其余 TASK 项是人物与情境的文字描述；平面尺寸由任务书 PDF 矢量提取，标为 GEOMETRY。凡是从任务书推断的内容都标为 DESIGN 或 ASSUMPTION，并在'选择原因'中注明。"],
    ["说明", "文献编号（G1–G4、S1–S4、A1–A4、N1–N7、R1–R2、B1–B2）见 references/参考文献.md；文献与参数的关系见 references/文献—参数对应表.md。"],
    ["说明", "床旁可达性结果属于几何可达性分析，不代表患者临床转移成功率；步态与夜间传感器数据均为模拟数据；照度为简化模型估算，不是照明验收结果。"],
    ["工作表", "参数来源 | 床旁搜索20次 | 平行杠停靠6次 | 交接点3种 | 早8点280次 | 夜间工况 | 步态11步 | 照度取舍 | 测试60项"],
]
for row in intro: ws.append(row)
ws["A1"].font = Font(name="黑体", bold=True, size=14)
ws.column_dimensions["A"].width = 16; ws.column_dimensions["B"].width = 110
for row in ws.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top"); c.font = c.font if c.row == 1 else bfont
for r_ in (5,): ws.cell(r_, 1).font = hfont; ws.cell(r_, 2).font = hfont

sheet(wb.create_sheet("参数来源"), HEAD, rows, [7, 30, 22, 10, 12, 13, 30, 26, 52, 28])

def csv_rows(name):
    with open(RUN / name, encoding="utf-8-sig") as f: rd = list(csv.reader(f))
    return rd[0], rd[1:]
h, d = csv_rows("bedside_20.csv"); sheet(wb.create_sheet("床旁搜索20次"), h, d, [8, 8, 14, 8, 12, 8, 12, 8, 10, 8, 8, 10, 10, 10, 12, 18, 8])
h, d = csv_rows("bars_6.csv"); sheet(wb.create_sheet("平行杠停靠6次"), h, d, [8, 36, 8, 10, 10, 10, 8, 12, 10, 8, 8, 10])
dk = [[k, v["name"], v["inStation"], v["tGate"], v["gapWB"], "是" if v["parkedVsThroat"] else "否", v["storageAccess"], "是" if v["nursePathCross"] else "否", v["doorShare"]] for k, v in dock.items()]
sheet(wb.create_sheet("交接点3种"), ["编号", "方案", "站内行驶m", "车道占用s", "与工作台端净距m", "停靠后退出门洞", "储物柜前操作空间m", "护士出站路径穿越车道", "门洞余宽m"], dk, [8, 36, 10, 10, 14, 12, 16, 16, 10])
mr = []
for x in SENS["rows"]:
    cls = "僵持（需人工介入）" if x["deadlock"] else ("非计划受阻" if x["blocked"] > 0.5 else ("有序等待" if (x["gate"] > 0 or x["robotHold"] > 0 or x["reverse"] > 0) else "无等待"))
    mr.append([x["x0"], x["tCall"], "改造前（W0 原状）" if x["policy"] == "none" else "改造后（主方案）", "是" if x["deadlock"] else "否", x["blocked"], x["gate"], x["robotHold"], x["reverse"], x["minMoving"], x["minWcRobot"], x["robotArrive"], cls])
sheet(wb.create_sheet("早8点280次"), ["机器人x0 m", "呼叫时刻 s", "方案", "僵持", "人员非计划受阻 s", "护士门灯稍候 s", "机器人让行 s", "机器人倒车 m", "行驶中与人员最近 m", "轮椅与机器人最近 m", "机器人到达 s", "分类"], mr, [10, 10, 18, 6, 14, 13, 12, 12, 16, 16, 12, 18])
nr = []
for k in ["pir", "main", "carerOnBed", "radarOff", "bedStale"]:
    v = R["night"][k]; m_ = v["metrics"]; kt_ = v.get("keyTimes") or {}
    nr.append([k, "原状 PIR 对照" if k == "pir" else v["name"], m_["darkWhileNeeded_s"], m_["minEWhileNeeded"], f"{m_['darkByEmin']['0.5']} / {m_['darkByEmin']['1']} / {m_['darkByEmin']['2']}", m_["litForCarerOnly_s"], m_["bed2HeadMax"], m_["bed2OverLimit_s"],
               kt_.get("carerAlert"), kt_.get("nurseAlert"), kt_.get("underbedOn"), kt_.get("pathOn"), kt_.get("bathOn")])
sheet(wb.create_sheet("夜间工况"), ["工况", "说明", "需要光时足前<1lx s", "需要光时足前最低 lx", "0.5/1/2 lx 阈值下不足 s", "只为陪护亮灯 s", "2床床头逐点最大 lx", "2床床头超限 s", "呼叫陪护 t", "升级护士 t", "床下灯亮 t", "路径灯亮 t", "卫生间灯亮 t"], nr, [11, 34, 12, 12, 14, 10, 12, 10, 9, 9, 9, 9, 9])
h, d = csv_rows("gait_steps_11.csv"); sheet(wb.create_sheet("步态11步"), h, d, [5, 6, 8, 12, 12, 14, 14, 10, 9])
h, d = csv_rows("lighting_tradeoff.csv"); sheet(wb.create_sheet("照度取舍"), ["输出比例", "地面反射比", "路径灯总光通量 lm", "路径最低直射照度 lx", "2床床头间接估算 lx"], d, [10, 12, 16, 18, 18])
HT = json.loads((ROOT / "results/historical_round4/test_results.json").read_text(encoding="utf-8"))
hmap = {x["name"]: x for x in HT["results"]}
tt = [[x["group"], x["name"], "通过" if x["ok"] else "失败", x["detail"], ("通过" if hmap[x["name"]]["ok"] else "失败") if x["name"] in hmap else "—", "一致" if x["name"] in hmap and hmap[x["name"]]["detail"] == x["detail"] else "细节不同（见说明）"] for x in T["results"]]
sheet(wb.create_sheet("测试60项"), ["组", "检查项", f"本轮结果（{T['when'][:10]}）", "本轮细节", f"历史记录（{HT['when'][:10]}）", "细节比对"], tt, [10, 56, 12, 50, 14, 16])

with open(ROOT / "docs" / "parameter_provenance.csv", "w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f); w.writerow(["id", "parameter", "value", "unit", "scenario", "data_type", "source_file", "literature", "rationale_or_method", "verification"]); w.writerows(rows)
out = ROOT / "docs" / "参数来源与工况说明.xlsx"
wb.save(out)
print(out, len(rows), "rows")
