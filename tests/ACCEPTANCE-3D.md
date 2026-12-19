# 历史 · 海岛攻防 3D 版 · 验收记录

- 日期：2026-12-20
- 环境：Windows；Node.js v22.18.0；Python 3.13（`C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe`）+ Playwright 1.59.0 自带 Chromium（headless，SwiftShader 软件渲染）；three `0.187.0`、esbuild `0.28.2` 仅用于开发构建。
- 依据：用户确认 3D 试看 Demo 后要求继续做最终成品，并指定“题目 UI 风格接近整体素材”“尽量改善帧率”（对话 m01496）；随后按课堂试玩反馈（m01978）调整两座要塞大小与位置、答对前不出船、取消选档倒计时、显示已选项、红蓝两侧各一份题面。
- 交付物：`历史海岛攻防-3D版.html`，单文件 **2,996,737 字节（2926.5 KB）**；内嵌 **1792 题 / 6 册**、**23 个 GLB 模型**（原始 1045.6 KB）、**1 张共享贴图**；不请求网络、不需要 Node/npm。
- 保留：2D 轻量版 `历史海岛攻防.html`（942,408 字节）、3D 试看 `3D海盗要塞-试看.html` 和更早的 `历史守城战.html` 均未改动；规则、数值、题库、引擎与核心交互沿用。

## 最终构建与验证

```powershell
node build-3d.cjs
# 负载大小：STYLES 34714B / PIRATE_MODELS 1428028B / PIRATE_TEXTURE 13440B /
#          BANK 789265B / CORE 25979B / STAGE 653317B / APP 37667B
# 已生成：E:\zhj\课堂小游戏\历史海岛攻防-3D版.html
# 文件大小：2926.5 KB（2996737 字节）
# 内联模型：23 个 / GLB 原始 1045.6 KB
# 内联题库：1792 题 / 6 册

node --test tests/data.test.cjs tests/core.test.cjs tests/engine.test.cjs tests/harbor.test.cjs tests/harbor3d.test.cjs
# tests 30 / pass 30 / fail 0
# 分项：题库 5 + 纯规则 9 + 引擎 14 + 2D/3D 成品完整性 2

$env:PYTHONUTF8='1'
& 'C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe' tests/e2e3d.py
# passed 9 / 9
# [PASS] setup_scope
# [PASS] dual_answer_cycle
# [PASS] no_tier_timer_timeout
# [PASS] break_result_restart_exit
# [PASS] time_up_ui
# [PASS] layout_two_viewports
# [PASS] normal_clock
# [PASS] duel_battle_ui
# [PASS] reduced_motion_ui
```

## 对照验收表

| 验收点 | 验证方式 | 结果 |
| --- | --- | --- |
| 新成品单文件、内嵌模型/贴图/题库、无外链请求、旧文件保留 | `tests/harbor3d.test.cjs`（<3.2 MB、23 模型、贴图、BANK 1792/6、无占位符/旧场景）；每个 E2E 监听 request 并断言只有 `file:` | ✅ 2926.5 KB；无外部请求；旧 2D HTML 仍在 |
| 题库与规则不变（同题异序、三档数值、九种交战、冷却、4:00 边界、破城） | `data/core/engine` 现有 28 项（题库 5 + 规则 9 + 引擎 14，含本轮新增 2 项 tierTimer 用例），加 2D/3D 完整性 2 项；3D `app.js` 直接调用同一 `src/game-core.js` | ✅ 30 项全过 |
| 3D 舞台加载与双人流程：设置范围 → 两侧各选战船（无倒计时）→ 作答 → 揭晓 → 3D 交锋 → 结算；没有用试看 Demo 的脚本冒充规则 | `e2e3d.py::setup_scope`（等 `PirateStage.metrics().ready`、开始按钮启用）；`dual_answer_cycle`（作答锁定/冷却/回合计时）；`no_tier_timer_timeout`（不选不自动开局、无选档读秒） | ✅ 设置菜单、范围联动、触控锁定、两方独立倒计时与冷值照旧 |
| 双方都答对 3D 战船：红强攻快帆船 vs 蓝稳守铁甲船，20/20→16→12、12→5→0、快帆船轰击蓝要塞 −7；炮弹、命中光、跳字、统计与冷却 | `e2e3d.py::duel_battle_ui`（3D stage metrics：projectiles/flash/hitnums、舰铭牌耐久、蓝墙 33、下一回合状态） | ✅ 时序在 2 秒交锋窗内完成，赛后蓝要塞 33/40 |
| 单方答对、双方都错/超时、无选档倒计时、4:00 硬截止、破城、重开/换范围/退出 | `dual_answer_cycle`、`no_tier_timer_timeout`、`break_result_restart_exit`、`time_up_ui` | ✅ 与 2D 版和引擎测试一致；选档久等 60 秒仍停在本阶段、双方各 10 秒选档后超时流程正确 |
| 1920×1080 与 1366×768 设置/选档/作答/揭晓/交锋/结算布局，长题干 47 字不裁切、不滚动、可点区达标 | `e2e3d.py::layout_two_viewports` | ✅ 1080：题干 30.0px、最小选项高 162.5px、最小档位 96.0px；768：题干 21.3px、最小选项高 115.0px、最小档位 68.3px；两档 5 阶段全过 |
| 真实时钟模式：无 `?testClock` 时 2.4 秒倒数真实结束、倒计时真实流动、3D 动画循环自动渲染 | `e2e3d.py::normal_clock`（真实等待，倒计时 19.7→18.9） | ✅ |
| 减少动态偏好下，3D 舞台仍按引擎 2 秒交锋结束并照常扣血 | `e2e3d.py::reduced_motion_ui`（模拟 `prefers-reduced-motion: reduce`；3D tagHp 20→16→12、12→5→0、40→33） | ✅ 不依赖 CSS 动画 |
| 题目 UI 与 3D 素材风格一致 | 人工查看 `3d-layout-1080p-tierSelect.png`、`3d-layout-768p-tierSelect.png`、`3d-layout-1080p-reveal.png`、`3d-e2e-duel-1920.png`、`3d-e2e-result-time-1920.png`、`3d-layout-768p-result.png` | ✅ 深海军港玻璃面板/金色描边/红蓝侧色与 3D 舞台统一；选项、倒计时、结果弹层均清晰 |
| 两座要塞放大并靠两侧 | `src3d/stage3d.js`：`ISLAND_X 11.3→27.5`、`ISLAND_SCALE=1.25`、镜头 `z 37.5→27.0`；人工查看 `3d-layout-1080p-tierSelect.png`、`3d-layout-768p-reveal.png` | ✅ 两座岛屿各占左右一侧，模型约放大 25%，不再挤在中间 |
| 答对前不出现战船 | 3D 舞台 `shipsVisible` 状态；`e2e3d.py::dual_answer_cycle` 断言选档/作答为 `{red:false,blue:false}`，只有蓝方答对时揭晓为 `{red:false,blue:true}`，下一题前复位 | ✅ 答错一方无船；双方都答对时两船在揭晓阶段出现；单方答对只在揭晓后出现该船 |
| 取消选档倒计时 | `src/game-core.js` 新增 `tierTimer` 选项（3D 引擎传 `false`，2D 与旧测试默认 `true` 不变）；`engine.test.cjs` 新增 2 项；`e2e3d.py::no_tier_timer_timeout` 验证 timer 显示“—”、等 60 秒仍为 tierSelect、不自动稳守 | ✅ 选档不限时；4:00 硬时钟到点仍可直接按耐久结算；作答超时与冷却照旧 |
| 选中答案清晰可见 | `e2e3d.py::dual_answer_cycle` 检查唯一 `.opt-btn.is-submitted` 带 `aria-pressed=true`、`.opt-mark` 文本以“已选”开头；截图中高亮边框与“已选 C”可见 | ✅ 红方点错后所选 C 有红金高亮与“已选 C”，揭晓前不泄露对错；揭晓后该标记消失，保留正确项绿色与错选红色 |
| 红蓝两侧各一份题面 | 模板改为 `#redQuestionCard` / `#blueQuestionCard` 各含题号、题干、揭晓区；`e2e3d.py::layout_two_viewports` 检查两边题面文本一致、各自在玩家面板内、不压状态栏；README 说明更新 | ✅ 两处题面同为 47 字长题干，四个选项区各自完整显示 |
| 文档：README 主推 3D 成品、写清操作/素材许可/性能限制；3D 验收记录 | 本文件 + [README](../README.md) + [demo/README](../demo/README.md) | ✅ |

### 实测布局数据（3D 成品）

- 1920×1080：选档阶段题干 30.0px，最小选项高 162.5px，最小档位高 96.0px，题卡高 109.5px；作答阶段最小选项高 213.0px；揭晓阶段题干 30.0px、最小选项高 190.4px、题卡高 154.7px。
- 1366×768：选档阶段题干 21.3px，最小选项高 115.0px，最小档位高 68.3px，题卡高 78.4px；作答阶段最小选项高 150.9px；揭晓阶段最小选项高 134.8px、题卡高 110.5px。
- 两分辨率 5 阶段：无横向/纵向滚动、无裁切、无越界；E2E 在选档阶段确认档位按钮存在，在作答/揭晓/交锋阶段确认档位按钮收起，空间留给题面与选项。

## 截图（由最终 E2E 产出）

- 1920×1080：`tests/screenshots/3d-e2e-setup-1920.png`、`3d-e2e-answer-1920.png`、`3d-e2e-reveal-1920.png`、`3d-e2e-tier-1920.png`、`3d-e2e-duel-1920.png`、`3d-e2e-duel-hit-1920.png`、`3d-e2e-duel-shot-1920.png`、`3d-e2e-duel-impact-1920.png`、`3d-e2e-result-breach-1920.png`、`3d-e2e-result-breach-narrow-1920.png`、`3d-e2e-result-time-1920.png`。
- 双视口逐阶段：`3d-layout-1080p-*.png`、`3d-layout-768p-*.png`（setup / tierSelect / answer / reveal / battle / result）。
- 已人工查看：本轮调整后的 `3d-layout-1080p-tierSelect.png`、`3d-layout-768p-answer.png`、`3d-layout-768p-reveal.png`、`3d-layout-768p-result.png`、`3d-e2e-result-time-1920.png`，以及 1600×900 冒烟流程的 setup/选档/已选高亮/揭晓/交锋/续局。两座 3D 要塞分居左右、两侧题面清晰、选档显示“请选档 —”、已选项有“已选 C”标记；无控件遮挡或裁切。

## 性能说明与诚实限制

1. **没有在真实教室电脑/真实 GPU 上测帧率**。自动化 Chromium 为 SwiftShader 软件渲染，不能代表一体机性能。针对反馈已做结构优化：只打包 23 个低面数模型 + 一张共享贴图；舰船节点隐藏而非销毁/重建；空闲场景渲染上限 24 FPS，交锋最高 60 FPS；无实时阴影、无后处理；规则引擎与 3D 绘制解耦，掉帧不改变胜负。建议课前在实际教室机上试玩；明显卡顿就用 2D 轻量版。
2. **3D 版需要 WebGL2**；旧一体机若不支持，会在加载舞台时显示失败提示，2D 版无条件保留。这个失败分支未在真实无 WebGL 设备上实测。
3. 真实触摸屏未测试；E2E 用桌面 Chromium 的 `PointerEvent`（含两个 `pointerId`）验证双人同时点按、已锁后忽略重复点击。
4. 全屏 API 在 headless 下不能真实进入系统全屏，E2E 只验证“进入全屏或提示且无报错”。
5. 3D 成品为固定海港视角（不提供试看 Demo 的轨道旋转/缩放）；Pirate Kit 没有人形角色，因此三档“小兵”为三档战船（铁甲船 small / 快帆船 medium / 重炮船 large）。
6. 4:00 整局未真实等待 240 秒；E2E 用虚拟时钟覆盖完整边界，`engine.test.cjs` 覆盖 4:00 落在选档/作答/交锋与破城；正常时钟模式单独验证了 2.4 秒倒数与真实倒计时流动。
7. 只有 1920×1080 与 1366×768 两个视口做了量测；其他横屏比例按同一弹性布局伸缩。
8. 原始素材包 `kenney_pirate-kit`、`kenney_monochrome-pirates` 不进 git；构建/使用成品不需要它们，只有重跑模型素材筛选或重生成 2D 派生素材时才需要原包。测试 `data.test.cjs` 中与源参考 HTML 对照的用例需要参考文件仍在，但成品完全不依赖它。

## 覆盖备注

- 旧 2D 版的验收记录保留在 [ACCEPTANCE.md](ACCEPTANCE.md)，本轮没有修改 `src/` 下的 2D 实现，只新增 `src3d/`、`build-3d.cjs`、3D 测试和成品 HTML。
- 3D E2E 的 `harbor3d.test.cjs` 只做静态内嵌完整性校验；真正的加载、渲染、交互、计时与布局由 9 项 Playwright E2E 覆盖。3D 舞台的 `window.PirateStage` 与规则引擎的 `window.CastleCore` 是两层，3D 绘画只读引擎快照（由 `sync(state)` 传入）。
- 本次没有遗留影响课堂基本使用的已知缺陷；硬件性能与真实触摸屏仍需按上面的建议在上课前实测。
