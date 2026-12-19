# 历史守城战 · 验收记录

- 日期：2026-12-19
- 环境：Windows；Node.js v22.18.0；Python 3.13（`C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe`）+ Playwright 1.59.0 自带 Chromium（headless）；桌面 Chromium。
- 设计依据：[设计说明 §8.1](../docs/superpowers/specs/2026-12-19-history-castle-quiz-design.md)。
- 交付物：`历史守城战.html`，单文件，910,226 字节（888.9 KB），内嵌 **1792 题 / 6 册**，无外部请求。

## 最终验证命令与结果

```powershell
node build.cjs
# 已生成：E:\zhj\课堂小游戏\历史守城战.html
# 文件大小：888.9 KB（910226 字节）
# 内联题库：1792 题 / 6 册

node --test tests/data.test.cjs tests/core.test.cjs tests/engine.test.cjs
# tests 26 / pass 26 / fail 0

& 'C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe' tests/e2e.py
# passed 8 / 8
# === tests/e2e.py ===
# [PASS] setup_scope
# [PASS] dual_answer_cycle
# [PASS] auto_steady_timeout
# [PASS] break_result_restart_exit
# [PASS] time_up_ui
# [PASS] layout_two_viewports
# [PASS] normal_clock
# [PASS] duel_battle_ui
```

## 对照验收表

| 设计要求（§8.1） | 验证方式（测试文件 / 用例） | 结果 |
| --- | --- | --- |
| 参考文件、源题库、交付 HTML 逐题一致；1792 题、六册键齐全；四选项互异且正确项在选项内 | `tests/data.test.cjs` 5 项 | ✅ 5/5（六册 280/294/294/322/294/308） |
| 元信息字段自洽；单元/篇目目录筛得出所有题且不重不漏 | `tests/data.test.cjs`；`tests/core.test.cjs`「范围选择」「范围回填」 | ✅ |
| 三档数值固定（时限/血/攻/破城次数） | `tests/core.test.cjs`「常量与三档数值固定」 | ✅ |
| 九种“双方都答对”的结果与余血、单方答对伤害、无人答对空结果、兵血不跨回合 | `tests/core.test.cjs` 2 项；`src/game-core.js` 纯函数 `battleOutcome` | ✅ 9 种全参 |
| 同题异序：每侧都是四个文本、与题库选项一致、正确位置始终不同 | `tests/core.test.cjs`（200 局）；`tests/e2e.py::dual_answer_cycle` | ✅ |
| 抽题不连续重复、一轮不重复、抽完重洗、单题池可重复、reset 重洗 | `tests/core.test.cjs`「createDeck」 | ✅ |
| 开局：3-2-1 倒数 2.4s，4:00 从倒数结束起算，初始 40/40，第 1 题 | `tests/engine.test.cjs`「开局」；`e2e::dual_answer_cycle` | ✅ |
| 选档：先选不公开不高亮；双方选完立即公开开始作答；3 秒未选自动稳守；重复/非法输入拒绝 | `tests/engine.test.cjs`「选档」；`e2e::dual_answer_cycle`、`auto_steady_timeout` | ✅ |
| 作答：第一次点击锁定，剩余时间冻结，对错不提前揭晓；双方都结束才 reveal | `tests/engine.test.cjs`「作答锁定」「揭晓与交锋」；`e2e::dual_answer_cycle` | ✅ |
| 冷却：只锁下一题作答前 3 秒；不影响选档；不延长截止；到 0 解锁；连续错误重新触发 | `tests/engine.test.cjs`「答错冷却」「双方超时」；`e2e::dual_answer_cycle`、`auto_steady_timeout` | ✅ |
| 双方同时用独立 pointer 事件点按，双人输入互不干扰，重复点击忽略 | `tests/e2e.py` 在同一个 JS task 中分别用 `pointerId=11/12` 派发 `PointerEvent('pointerdown', {pointerType:'touch'})`；所有操作仅 `pointerdown` | ✅ 模拟 pointer（见下方限制） |
| 揭晓：正确项绿色✓、错选红✗、超时无错选、两侧状态与公共解析（出处/考点/旧版课题） | `tests/e2e.py::dual_answer_cycle`；`layout_two_viewports` | ✅ |
| 单方答对：solo 动画，兵临城时 HUD 预告扣血，交锋结束才真正扣墙；兵种数值正确 | `tests/e2e.py::dual_answer_cycle`（蓝强攻骑兵对红 −7）；`layout_two_viewports` | ✅ |
| 双方都答对：两兵互击、每拍同步扣血、血条、倒地、幸存者撞城 −7、无冷却；`duel` | `tests/core.test.cjs` 九种全参；`tests/e2e.py::duel_battle_ui` | ✅ 规则全 9 种；界面抽测强攻 vs 稳守 |
| 双方都答错/超时：不出兵、不扣血、跳交锋、双方下一题冷却 | `tests/e2e.py::auto_steady_timeout`；`tests/engine.test.cjs`「揭晓与交锋」「双方超时」 | ✅ |
| 4:00 硬截止：落选档直接比血；落作答已提交有效、未提交超时、揭晓交战后结算；落交锋播完再结算；比血定胜负/平局 | `tests/engine.test.cjs` 3 个 4:00 边界用例；`tests/e2e.py::time_up_ui` | ✅ |
| 破城：血量 ≤0 立即结算（双方同归 0 平局）；4 次奇袭破城、结算统计正确 | `tests/engine.test.cjs`「破城」；`tests/e2e.py::break_result_restart_exit` | ✅ 红 40 / 蓝 0，4 回合，统计正确 |
| 结算遮罩字段：胜者、双方墙血、答对/错/超时、回合数；再来一局同范围、换范围保留范围内存 | `tests/e2e.py::break_result_restart_exit`（宽范围与七下 U3 第 18 课窄范围各一次） | ✅ |
| 退出本局确认、取消不动、确认回设置；全屏可进或失败提示 | `tests/e2e.py::break_result_restart_exit`、`setup_scope` | ✅ |
| 设置页三级联动与题数（1792→七下 294→七下 U3 98→第18课 14）；从“全部”直接选下级自动回填；开始后池固定 | `tests/e2e.py::setup_scope`、`break_result_restart_exit`；`tests/core.test.cjs`「范围回填与收窄」 | ✅ |
| `file://` 打开、控制台无错误、无外部/网络请求 | 每个 `GamePage` 的 `pageerror`、`console.error`、`request` 监听；8 项均 `assert_clean()` | ✅ 仅本地 file 请求，0 error |
| 1920×1080 与 1366×768：无滚动、不重叠、不截断；长题干（47 字）不裁切；下部答题区完整；结算面板在视口内 | `tests/e2e.py::layout_two_viewports`（每次重开直到抽到 47 字长题，逐阶段量 rect/scroll） | ✅ 两分辨率 5 阶段（选档/作答/揭晓/交锋/结算） |
| 触控高度：1080 选项 ≥110、档位 ≥96；768 选项 ≥64；长题干字号 >26@1080 | 最后一次实测：1080 最小选项高 **202.4 px**、最小档位 **96.0 px**、长题干 **36.0 px**；768 最小选项高 **143.9 px**、最小档位 68.3 px、长题干 25.6 px | ✅ |
| 动态变长的公共解析（最长题面+完整出处/考点/旧题）不裁切（`question-card.is-tight` 等） | `layout_two_viewports` reveal 阶段（1080 题卡高 154.7 px、768 为 110.5 px，overflow ≤1） | ✅ |
| 正常模式真实时钟：无 `__castleDebug`、2.4s 倒数真实结束、作答倒计时真实流动 | `tests/e2e.py::normal_clock`（无 `?testClock`，headless 真等 2.7s + 0.35s + 0.8s，读 19.7→18.9） | ✅ |
| `prefers-reduced-motion`、全屏拒绝兜底、窗口变化、切标签不暂停 | 代码审查 + core 以绝对时间 `performance.now` 驱动；CSS `@media (prefers-reduced-motion: reduce)`；`try/catch` 全屏 toast；`resize`/`orientationchange` 仅 `fitQuestion()` | ✅ 代码与引擎验证；未做真实系统全屏自动化（headless） |
| 人工验收：教室一体机真实手指同时点按、站远可读 | —— | ⏳ **请老师课前在教室设备上试玩确认**（尚未进行） |
| 真实时间完整一局不超过约 4 分 10 秒 | 正常模式已验证真实 2.4s 倒数与倒计时流动；完整一局 4:00 的墙钟等待未在自动化中实际跑 | ⚠️ 由 240000 ms 常量和受控时钟边界测试覆盖；未实测整 4 分钟墙钟（见限制） |

## 截图（由 E2E 实际产出）

- 1920×1080：`tests/screenshots/e2e-setup-1920.png`、`e2e-tier-1920.png`、`e2e-answer-1920.png`、`e2e-reveal-1920.png`、`e2e-battle-1920.png`、`e2e-cooldown-1920.png`、`e2e-duel-1920.png`、`e2e-duel-impact-1920.png`、`e2e-result-breach-1920.png`、`e2e-result-time-1920.png`。
- 双视口逐阶段：`layout-1080p-*.png`、`layout-768p-*.png`（各 setup/tierSelect/answer/reveal/battle/result）。
- 已用图像查看器人工目检 1080p 的 setup/answer/reveal/battle/duel/result 和 768p 的 answer/reveal/result：三段式竖直布局、红左蓝右、兵线与中部战场、长题换行、结算遮罩均正常；无溢出、无控件被挡。

## 限制与诚实说明

1. **真实触摸屏硬件未测试**。自动化在桌面 Chromium 中用 `PointerEvent` 模拟 `pointerType:'touch'` 以及两个 `pointerId`，并在同一个 JS task 中派发；这验证了触控处理逻辑、双人独立输入和重复点击忽略，但不能证明具体教室一体机的触摸驱动、多点协议或多点防误触表现。**请课前用真实设备试一次**。
2. **真实时间整局 4 分钟未实际等待**。`normal_clock` 实测了正常模式的 2.4s 倒数、真实时间推动倒计时以及没有测试句柄；完整 4:00 及“时间到落在不同阶段”的完整边界由 `tests/engine.test.cjs` 的受控时钟用例和 E2E 的 `advanceTime(240000)` 加 8 次补帧覆盖。正常模式的 `performance.now` 是唯一时钟，时长常量未被测试模式改动。
3. 全屏 API 在 headless 下不能真实验证系统全屏切换；E2E 断言“进入全屏或出现提示 toast”，并要求无错误；实际全屏请现场按右上角“全屏”确认。
4. 视觉验收只覆盖 1920×1080 与 1366×768 两个视口；其他比例按同一结构伸缩，但未逐个实测。
5. 数据提取/对照测试需要原始参考文件仍在 `E:\安装包\初中历史王者对决-升级版_20261211_073234.html`；已交付的 `历史守城战.html` 内嵌题库，上课电脑不需要该参考文件。

## 覆盖备注

- 界面 E2E 对九种档位战斗是**抽测**（强攻胜稳守的双方互击、单方答对 solo、双方都错/超时跳过交锋）；九种组合的完整数值由 `tests/core.test.cjs` 的 `battleOutcome` 表驱动验证；`tests/engine.test.cjs` 覆盖引擎在每个边界的时间推进。没有单独为九种组合各做一次浏览器动画测试。
- 没有遗留影响课堂使用的已知缺陷；未完成项仅为上表标注的两项“需现场确认真实硬件/真实整局墙钟”。
