# 历史 · 海岛攻防 · 验收记录

- 日期：2026-12-19
- 环境：Windows；Node.js v22.18.0；Python 3.13（`C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe`）+ Playwright 1.59.0 自带 Chromium（headless）；桌面 Chromium。
- 设计依据：[海岛素材焕新设计说明](../docs/superpowers/specs/2026-12-19-history-islands-reskin-design.md)（父设计：[守城攻防双人答题赛设计说明](../docs/superpowers/specs/2026-12-19-history-castle-quiz-design.md)）。
- 交付物：`历史海岛攻防.html`，单文件，942,408 字节（920.3 KB），内嵌 **1792 题 / 6 册** 和 **7 张派生像素 PNG**，无外部请求。
- 旧版 `历史守城战.html`（910,226 字节）原样保留，未被新版构建覆盖；规则、题库、核心引擎和触控交互不变，仅表现层换成海岛主题。

## 最终验证命令与结果

```powershell
node build.cjs
# 已生成：E:\zhj\课堂小游戏\历史海岛攻防.html
# 文件大小：920.3 KB（942408 字节）
# 内联题库：1792 题 / 6 册
# 内嵌海港素材：7 张

node --test tests/data.test.cjs tests/core.test.cjs tests/engine.test.cjs tests/harbor.test.cjs
# tests 27 / pass 27 / fail 0

$env:PYTHONUTF8='1'
& 'C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe' tests/e2e.py
# passed 9 / 9
# [PASS] setup_scope
# [PASS] dual_answer_cycle
# [PASS] auto_steady_timeout
# [PASS] break_result_restart_exit
# [PASS] time_up_ui
# [PASS] layout_two_viewports
# [PASS] normal_clock
# [PASS] duel_battle_ui
# [PASS] reduced_motion_ui
```

## 对照验收表

| 设计要求（新设计 §8） | 验证方式（测试文件 / 用例） | 结果 |
| --- | --- | --- |
| 生成新版单文件、< 1.2 MB、运行时无网络请求、旧 HTML 不被覆盖 | `tests/harbor.test.cjs`（文件存在、942,408 B、7 素材 data URI、无旧素材占位符）；每个 E2E 用例的 request 监听 | ✅ 920.3 KB；仅本地 `file://` 请求；`git status` 显示旧 HTML 未改动 |
| 题库数据逐题与参考文件一致、六册 1792 题、范围目录完整 | `tests/data.test.cjs` 5 项；`tests/core.test.cjs`「范围选择」「范围回填」「范围回填与收窄」 | ✅ 6 册 280/294/294/322/294/308 全对；核心/引擎规则 21 项全过 |
| 新海港场景、像素船图、素材全部内嵌加载；旧 `castle-art`/三档兵 SVG 不再出现 | `tests/harbor.test.cjs`（无 `castle-art|icon-steady|icon-assault|icon-raid`）；`e2e::setup_scope`（`#setupTitle=海岛攻防`、`.harbor-backdrop` 存在、`#setupScreen img[data-asset]` 全部 naturalWidth>0、无 `svg use`） | ✅ |
| 三档用新称谓与“耐久/火力”文案，供触控按钮与读屏标签同步 | `e2e::setup_scope`（aria-label `稳守，20 秒，铁甲船，耐久 12，火力 4`）；`e2e::dual_answer_cycle`（三档显示铁甲船/快帆船/重炮船；`aria-pressed`、`aria-disabled` 状态生效） | ✅ |
| 双方都答对时两艘新战船、4 次互射 + 1 次轰要塞、HP 数字变化、沉没、要塞命中、耐久预览与 −7 跳字正确 | `e2e::duel_battle_ui`（强攻快帆船 vs 稳守铁甲船：20/20→16/20→12/20；12/12→5/12→0/12；5 个炮弹节点、两船受击闪光、`.is-fallen`、`.castle.blue.is-hit`、伤害浮字 −7、蓝要塞 40→33、无冷却）；`tests/core.test.cjs` 九种档位全参 | ✅ 数值与画面均通过；九种组合规则由核心测试全参 |
| 单方答对只有一艘船；都答错/超时不出船；完整流程（选范围→倒数→作答→揭晓→交锋→破城/到点→再来一局→换范围→退出确认）仍正常 | `e2e::dual_answer_cycle`、`auto_steady_timeout`、`break_result_restart_exit`、`time_up_ui` | ✅ |
| 1920×1080 与 1366×768 下无滚动/无裁切/无重叠，长题干 47 字、最长选项不溢出；可点区域高度达标 | `e2e::layout_two_viewports`（两分辨率分别重开抽到 47 字长题干，逐阶段量 rect/scroll） | ✅ 1080：题干 36.0px、最小选项高 200.9px、最小档位 96.0px、揭晓题卡 154.7px；768：题干 25.6px、最小选项高 142.9px、最小档位 68.3px、揭晓题卡 110.5px；两分辨率 5 阶段全过 |
| 减少动态效果时交锋仍按引擎时钟 2 秒结束，耐久/沉没仍可读；普通模式仍有 CSS 动画 | `e2e::reduced_motion_ui`（模拟 `prefers-reduced-motion: reduce`；CSS 动画 4.4s → 0.00001s；交锋结束仍扣 7 点、进入选档） | ✅ 游戏时钟独立于 CSS 动画 |
| 正常模式真实时钟：无测试句柄、2.4 秒倒数真实结束、作答倒计时真实流动 | `e2e::normal_clock`（无 `?testClock`；真实等待 2.7s + 0.35s + 0.8s，倒计时 19.7→18.9） | ✅ |
| 设置页三级联动与题数（1792→七下 294→七下 U3 98→第18课 14）；从“全部”直接选下级回填；开始后池固定 | `e2e::setup_scope`、`break_result_restart_exit`；`tests/core.test.cjs` | ✅ 与旧版完全相同 |
| 文档：README 写明新版主题、打开方式、新词、素材许可（Kenney CC0）、测试命令；ACCEPTANCE 记录环境、测试数、截图、实测和未验证项 | 本文件 + [README](../README.md) + [实现计划](../docs/superpowers/plans/2026-12-19-history-islands-reskin.md) | ✅ |

## 截图（由 E2E 实际产出）

- 1920×1080：`tests/screenshots/e2e-setup-1920.png`、`e2e-tier-1920.png`、`e2e-answer-1920.png`、`e2e-reveal-1920.png`、`e2e-battle-1920.png`、`e2e-cooldown-1920.png`、`e2e-duel-1920.png`、`e2e-duel-hit-1920.png`、`e2e-duel-shot-1920.png`、`e2e-duel-impact-1920.png`、`e2e-result-breach-1920.png`、`e2e-result-breach-narrow-1920.png`、`e2e-result-time-1920.png`。
- 双视口逐阶段：`layout-1080p-*.png`、`layout-768p-*.png`（各 setup/tierSelect/answer/reveal/battle/result）。
- 已人工查看：1080p 的 setup / tier / answer / reveal / solo battle / duel 互射与受击 / 红船轰城 / 要塞命中 / 破城结算 / 时间到结算，768p 的 setup / reveal / battle / answer / result。夜海底、红蓝要塞与战船、海水/月/星、长题换行、结算遮罩都正常；无控件遮挡、无溢出。像素图经 CSS 最近邻放大，边缘清晰。
- 768p 下长题字号随根字号缩放为 25.6px（与旧版实测相同），没有裁切；父设计的“长题干字号 > 26px”阈值针对 1080p，本次 1080p 实测为 36.0px。其余可点区域均高于设计阈值。

## 限制与诚实说明

1. **真实触摸屏硬件未测试**。自动化在桌面 Chromium 中用 `PointerEvent` 模拟 `pointerType:'touch'` 与两个 `pointerId`，验证了双人独立输入和重复点击忽略；请在教室一体机上课前用两双手指试一次。
2. **真实时间整局 4 分钟未实际等待**。正常模式实测了 2.4 秒倒数和真实倒计时流动；完整 4:00 及所有边界由 `tests/engine.test.cjs` 受控时钟用例和 E2E 的虚拟时钟覆盖，`performance.now` 仍是正常模式唯一时钟。
3. 全屏 API 在 headless 下不能真实验证系统全屏切换；E2E 断言“进入全屏或得到提示 toast”，无报错。实际全屏请在教室电脑右上角试一次。
4. 视觉验收只覆盖 1920×1080 与 1366×768 两个视口；其他横屏比例按同一布局伸缩，未逐个实测。
5. 新主题参考 `kenney_monochrome-pirates` 的 Default 紫蓝图集（CC0 1.0）。3D `kenney_pirate-kit` 仅用于比较方向，未进入游戏；原始素材包不纳入 git（`.gitignore`），成品 HTML 自带所有派生 PNG。
6. 若从头重新运行 `tools/make-harbor-assets.py`，需要工作区仍保留原始 `kenney_monochrome-pirates` 文件夹；日常构建 `node build.cjs` 只需仓库内已有的 `src/assets/harbor/*.png`。
7. 数据提取/对照测试需要参考文件 `E:\安装包\初中历史王者对决-升级版_20261211_073234.html` 仍在；上课用成品不需要它。

## 覆盖备注

- `tests/harbor.test.cjs` 只检查派生素材与构建洁净度，不重做素材生成脚本的运行回归；`tools/make-harbor-assets.py` 已在本次生成 7 张 PNG 时实际运行成功。
- 战斗规则九种档位组合仍由 `tests/core.test.cjs` 表驱动全参；界面动画只抽测双方都答对（强攻 vs 稳守）与单方答对（强攻 vs 稳守）及无人答对跳过交锋。
- 没有遗留影响课堂使用的已知缺陷。
