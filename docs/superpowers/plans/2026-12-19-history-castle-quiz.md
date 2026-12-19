# 初中历史 · 守城攻防 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付可直接双击打开的离线单文件 `历史守城战.html`：两位学生在一体机上同题、互不干扰选档答题，答对出兵攻破对方 40 血城墙；一局 ≤ 4 分 10 秒。

**Architecture:** 以 `src/` 为可维护源码，`build.cjs` 把样式、核心逻辑、界面脚本和题库内联进一个 HTML。`src/game-core.js` 是无 DOM 的 UMD 模块（常量、题材范围、战斗结算、题池、状态机），Node 单测直接 require；`src/app.js` 只做渲染、输入、倒计时刷新与动画。核心规则全部来自 `docs/superpowers/specs/2026-12-19-history-castle-quiz-design.md`，本计划不得更改那里已确认的数值与交互。

**Tech Stack:** 原生 HTML/CSS/JS（无运行时依赖）；Node 22（`node --test`、构建、数据核对）；Python 3.13 + Playwright 1.59（E2E，Chromium 已安装）。普通模式用 `performance.now()` + 单一 `requestAnimationFrame`；`?testClock=1` 才启用受控时钟。

---

### 文件职责

| 文件 | 责任 |
| --- | --- |
| `src/bank.json` | 从参考文件 `BANK` 逐字提取的六册 1792 题，不手改 |
| `src/game-core.js` | UMD；导出 `TIERS`、`TIER_KEYS`、`WALL_MAX`、`MATCH_MS`、`COUNTDOWN_MS`、`TIER_SELECT_MS`、`REVEAL_MS`、`BATTLE_MS`、`COOLDOWN_MS`、`battleOutcome`、`makeOptionOrders`、`prepareBank`、`filterQuestions`、`scopeOptions`、`applyBookSelection`、`applyUnitSelection`、`applyLessonSelection`、`createDeck`、`createEngine` |
| `src/index.template.html` | 页面骨架；含 token `/*__STYLES__*/`、`/*__BANK__*/`、`/*__CORE__*/`、`/*__APP__*/` |
| `src/styles.css` | 羊皮纸/墨色/砖红/青蓝主题、三段式战局、响应式、触控与动画关键帧 |
| `src/app.js` | 设置页、范围筛选、按钮事件（对局用 `pointerdown`）、rAF 刷新、动画、全屏、退出确认、结算、调试句柄 |
| `build.cjs` | 读取以上源码，校验并生成 `历史守城战.html`；所有题库 `<` 转义为 `\u003c` |
| `tests/data.test.cjs` | 参考题库 = 源题库 = 输出内嵌题库，题数/选项/目录核对 |
| `tests/core.test.cjs` | 战斗九宫格、单方、空结果、选项异序、范围筛选、牌堆不连重 |
| `tests/engine.test.cjs` | 状态机全流程与 4:00 边界 |
| `tests/e2e.py` | Chromium 端到端、两分辨率布局截图、离线检查、多指 pointer 事件 |
| `tests/screenshots/` | 验证截图（非运行时资源） |

---

### Task 1：题库提取与数据核对（先测试）

**Files:**
- Create: `tests/data.test.cjs`, `tools/extract-bank.cjs`, `src/bank.json`

- [ ] **Step 1: 写红灯测试** `tests/data.test.cjs`（用 `node:test` + `assert/strict`）。用现有 `%TEMP%\audit_hist_bank.cjs` 同样的括号/字符串扫描法从干净副本 `C:\Users\15454\AppData\Local\Temp\histgame_clean.html` 提取参考 `BANK`（不要用正则跨大括号）。断言：六个键 `h7s,h7x,h8s,h8x,h9s,h9x`；题数 `280,294,294,322,294,308` 合计 1792；`src/bank.json` 深度相等；每题 7 项、四选项非空且互不相同、正确项在四项中、meta 以 `|` 分六段；每册 `U#`/课号/单元标题/篇目名一致；册别/单元/篇目按 meta 筛出 1792 且互斥。构建脚本先创建占位 `历史守城战.html` 前先跑源数据断言；另写：若输出 HTML 存在，则从内嵌 `const BANK=` 提取并与参考深度相等。
- [ ] **Step 2: 跑红灯** `node --test tests/data.test.cjs` → 失败于缺少 `src/bank.json`（不是语法错）。
- [ ] **Step 3: 提取** `tools/extract-bank.cjs`：扫到 `const BANK=` 后用括号深度解析出对象，`JSON.stringify` 写 `src/bank.json`（UTF-8，无 BOM，2 空格或紧凑均可）。运行 `node tools/extract-bank.cjs` 后再跑数据测试应通过（输出 HTML 未建时的用例可跳过并给出原因）。
- [ ] **Step 4: 提交** `git add src/bank.json tools/extract-bank.cjs tests/data.test.cjs && git commit -m "feat: 提取并核对历史题库"`。

### Task 2：纯逻辑：数值、战斗、范围、牌堆、同题异序（TDD）

**Files:**
- Create: `tests/core.test.cjs`, `src/game-core.js`

- [ ] **Step 1: 写红灯测试**：
  - `TIERS` 三档：`steady/assault/raid` 对应秒数 20/14/9、血 12/20/30、攻 4/7/12；档名/兵种为 `稳守/强攻/奇袭` 与 `盾兵/骑兵/冲车`；`WALL_MAX=40`，`MATCH_MS=240000`。
  - `battleOutcome('steady','assault')` → `{mode:'duel', survivor:'blue', damage:{red:7,blue:0}, units:{red:{remaining:0},blue:{remaining:12}}}`；九种都来自 spec 3.4 的表；无人答对 `battleOutcome(null,null)` → `mode:'none', damage:{red:0,blue:0}`；单方 `battleOutcome('assault',null)` → `mode:'solo', survivor:'red', damage:{red:0,blue:7}`。还需 `ticks` 数组供动画。
  - `makeOptionOrders(rng)` 多组种子：两边都是 0..3 的排列，正确位置永远不同；再用 `prepareBank(bank)` 把 q 转成 `[correct,wrong1..3]`，验证 `text = q[1+order[pos]]`、`order[pos]===0`。
  - `scopeOptions(index,{book:'all',unit:'all',lesson:'all'}).questions.length===1792`。对每册：选册后单元仅属该册且题数合计=册题数；选一个单元再选题数；用 `applyLessonSelection` 从最顶层范围收窄应回填册和单元；`applyBookSelection` 要把 unit/lesson 重置为 `all`。`scopeOptions` 返回的 `units`、`lessons` 带 `全部` 选项值 `'all'`。
  - `createDeck(pool, rng)`：用 3 题池抽 60 次，连续不同、每 3 次恰好遍历；池 1 题时可重复；`reset()` 后重新洗牌。
- [ ] **Step 2: 跑红灯** `node --test tests/core.test.cjs` → 因 `GameCore` 缺失或函数未定义失败。
- [ ] **Step 3: 实现** `src/game-core.js`：
  - UMD 头：`(function(root,factory){ if(typeof module==='object'&&module.exports){module.exports=factory();} else {root.CastleCore=factory();} })(typeof globalThis!=='undefined'?globalThis:this,function(){ 'use strict'; ... return {...}; });`。
  - `battleOutcome` 流程：双方都无→none；仅一方→solo 直接用该兵 `atk` 撞城一次，remaining=满血；双方都有→循环同时出刀：`redHp=Math.max(0,redHp-blue.atk); blueHp=Math.max(0,blueHp-red.atk); ticks.push({...})`，直到一方≤0；剩余者照攻一次（伤害=其 atk），而不是余血。同归于尽 damage 都为 0。
  - `prepareBank` 返回 `{books, questions}`；question 字段固定为：`id`(如 `h7s:0`)、`bookKey/bookName`、`unitId`(U1)、`unitName`、`lessonNo`、`lessonTitle`、`oldTitle`、`point`、`src`、`stem`、`options: [correct,wrong1,wrong2,wrong3]`、`correctIndex: 0`、`metaRaw`。book 含 `key,name,count,units:[{id,name,lessons:[{no,title,count}]}]`。册单元课从 `q[6].split('|')` 得，不用标题猜。
  - `scope` 约定：`book` = `'all'` 或 `h7s`；`unit` = `'all'` 或 `h7s/U1`；`lesson` = `'all'` 或 `h7s/U1/1`。`scopeOptions` 的 `units`/`lessons` 首项固定 `{value:'all',label:'全部单元'/'全部篇目'}`，跨册标签前缀 `册名 · `。`applyUnitSelection(scope,val)` 从 `book/unit` 同时回填 book；`applyLessonSelection` 从 `book/unit/lesson` 同时回填 book、unit（父级变了下级保持所选）。`filterQuestions` 按三段有效筛选，互不重。
  - 洗牌用 Fisher–Yates（rng 可注入）；`makeOptionOrders` 各自洗，正确位置相同时把蓝方正确项与蓝方另一随机位置交换（保持蓝方也是排列，正确位置必不同）。
  - 导出不得引用 DOM/window。
- [ ] **Step 4: 跑绿** `node --test tests/core.test.cjs`；有失败先修。
- [ ] **Step 5: 提交** `git add src/game-core.js tests/core.test.cjs && git commit -m "feat: 核心规则、战斗与出题逻辑"`。

### Task 3：对局状态机（TDD）

**Files:**
- Modify: `src/game-core.js`（`createEngine`），Create: `tests/engine.test.cjs`

- [ ] **Step 1: 写红灯测试**：用假时钟 `let t=0; clock=()=>t; advance(ms){t+=ms; engine.tick(t);}`，小测试池（可从 bank 取前 10 题，保证 rng 可控）；测试调用公开 API，不访问私有时间。
  1. **阶段与开局**：`createEngine` 初始 `phase='setup'`；`start()` → `countdown`，`tick+2399`仍倒数，`tick+2400`→`tierSelect` 且 roundNo=1，`match.remainingMs=240000`；`match.endsAt` 在 countdown 结束后计 4:00，倒数不计入 4:00。
  2. **选档**：3s 内红蓝依次 `chooseTier`；先选的一方 `tierChosen=true` 但 `tier` 在快照里可见、`phase` 仍 tierSelect；双方选完立即 `answer`，两侧 `tier` 公开，answerDeadline=各自秒数；超 3s 未选 → 自动 `steady`，进入 answer；选档/答案按钮拒绝条件由 `canChooseTier/canAnswer` 体现。
  3. **作答锁定/同题异序**：任一方 `submitAnswer(side,pos)` 后 `submitted=true`、`answerRemainingMs` 冻结；另一方继续；未双方结束不进入 `reveal`，`correct` 在快照中为 null；第 2 次提交返回 false 且状态不变；到该侧 deadline 后由 tick 置 `timedOut=true` 并马上进 reveal（若另一方已提交）且其 `canAnswer=false`。
  4. **冷却**：故意答错/超时后 `finishRound` 记下 nextCooldown；下一题 `tierSelect` 期间 `canChooseTier` 仍为 true；进入 answer 时该侧 `cooldownRemainingMs=3000`、`canAnswer=false`，t+2999 仍 false，t+3000 变 true，答案截止日期不因此延长（例如 raid 只剩 6 秒），改选档不受影响。
  5. **揭晓与交锋**：双方完成后 `reveal` 持续 2000ms，进入 `battle` 时仍不扣血；battle 结束（+2000）瞬间按九宫格扣城墙、`battle` 存于快照；双方都错时 reveal 结束跳过 battle 直接下一题；只有一方答对则 solo 扣血 = atk；同档同归于尽不掉血。
  6. **4:00 边界**（使用按 spec 的约定：reveal 期间到点仍完成本回合出兵结算）：tierSelect 中到点→直接 result（比墙、同分为 draw，`reason='time'`）；answer 中到点→未作答立即超时并进 reveal，之后照常走完本回合；reveal/battle 中到点→完成本回合再 result；破城→result 且 `reason='breach'`（即使时间未到）；双方 0 或到点同血→draw。
  7. **统计/回合**：`stats.red.correct/wrong/timeout` 每题仅在 reveal 记一次；`rounds === roundNo`；`restart()` 清零数字、人数、revision 继续增长、回到 countdown 并重新洗牌；`abort()` → setup；空 pool `start()` 返回 false。
  8. **不跨回合带兵**：每回合的 battle 结果只影响当期，下一题开始时上一题 battle 不再存在；城墙在两次 tick 间保持一致。
- [ ] **Step 2: 跑红灯** → `createEngine is not a function`。
- [ ] **Step 3: 实现状态机**：
  - `createEngine({pool,clock=()=>performance.now(),rng=Math.random})`，`clock` 是毫秒单调钟；所有转换用 `phaseStartedAt/deadline`，自动推进循环按“应发生的时刻”而不是到达时时刻计费。
  - `snapshot()` 做纯读取；返回：`{phase,revision,roundNo,now,wall:{red,blue},stats:{red:{correct,wrong,timeout},blue:{...}},match:{startedAt,endsAt,remainingMs},round:null|{no,q,source,meta,options:{red:[4 texts],blue:[4 texts]},optionOrder:{red,blue},correctPosition:{red,blue}},sides:{red:{tier,tierChosen,tierWasAuto,submitted,timedOut,correct,answerPosition,answerRemainingMs,cooldownRemainingMs,canChooseTier,canAnswer},blue:{...}},battle,result,phaseEndsAt}`。在 tierSelect/answer 快照中 `correct` 必须非 true（null）；`canAnswer` 仅在 answer 且未提交未超时、t≥cooldownUntil、t<answerDeadline。`result` = `{winner:'red'|'blue'|'draw',reason:'breach'|'time',wall,stats,rounds}`。
  - `start()` 只在 setup 有效，重置全部状态、洗牌、设 countdown；`chooseTier(side,key)`/`submitAnswer(side,pos)` 先 `tick(clock())` 再验证；`revision` 只在状态确实变化时加一，输入被拒绝不加。
  - `tick(now)` 每次只以 `now` 为上限，用 while 循环依次处理因离开页面/一跳很久而落后的多个 deadline，转换时刻使用真实 deadline（如 deadline 为 3000，now 跳到 8000，则 reveal 从 3000 开始算 2000，battle 到 7000，下一题从 7000 开始，而不是从 8000 重新计时）。
  - 4:00 约定：tierSelect 到点直接 `endMatch('time')`；answer 到点把未结束方置 timedOut 后 `beginReveal(atMatchEnd)`；reveal 结束若需要 battle 仍进入 battle；battle 结束 `finishRound` 时扣血并检查 break / 时间到。`wall` 不得低于 0。
  - cooldown 标记只由上一题 `correct===false`（含超时）产生，在下一题 answer 开始启用，仅 3 秒；不影响 tierSelect；下一题无则作废。
  - `restart()` 复用 pool（重新洗牌）、重置血量/统计/轮次/冷却后回到 countdown；`abort()` 回到 setup 并递增 revision。
- [ ] **Step 4: 跑绿** `node --test tests/engine.test.cjs`；确保前面的 core/data 测试仍绿。
- [ ] **Step 5: 提交** `git add src/game-core.js tests/engine.test.cjs && git commit -m "feat: 守城对局状态机与边界规则"`。

### Task 4：单文件骨架、设置页与初版视觉

**Files:**
- Create: `src/index.template.html`, `src/styles.css`, `src/app.js`, `build.cjs`, `src/present.js`（可并入 app；若拆则在模板中按 `/*__PRESENT__*/` 插入）, `README.md`

- [ ] **Step 1: 页面骨架**：`#setupScreen`（`h1` 守城攻防、范围三项 `select`：`#bookSelect`、`#unitSelect`、`#lessonSelect`，`#rangeCount`，规则卡，`#startBtn`，`#setupFullscreenBtn`）、`#gameScreen`（`.hud`、`.battlefield`、`.answer-area`、`#resultOverlay`、`#countdownOverlay`、`#exitConfirm`）；`<script>` 顺序为 BANK → core → app。default 初始 scope `{book:'all',unit:'all',lesson:'all'}`，页脚注明「1792 题沿用参考题库 · 离线可用」。
- [ ] **Step 2: 构建**：`build.cjs` 读取模板和四段文件，用函数 replacer 内联；`JSON.stringify(bank)` 转义 `<`/`\u2028`/`\u2029`，写 `历史守城战.html` 并打印字节数。先校验 `src/bank.json` 与参考一致；模板 token 只允许出现一次。
- [ ] **Step 3: 设置页逻辑**：`prepareBank` 建 catalog；`scope` + `scopeOptions` 填 select（`all` 全部项，unit/lesson 值符合 Task 2 约定）；change 时调用 apply* 并重绘；实时 `#rangeCount` 文案 `当前范围共 N 题`；`startBtn.disabled = questions.length===0`；开始创建 engine、切到 `#gameScreen`、启动 rAF；全屏按钮请求/捕获异常提示。**无姓名、英雄选择、答错重答**。
- [ ] **Step 4: 视觉**：羊皮纸渐变底 + 朱砂/靛青双色、原创建城 SVG（内嵌 `<svg>`，不引用外部图片/字体/CDN）、采用系统中文栈；三段式战局：`gameScreen` 用 `display:flex;flex-direction:column`，战场约占 27vh，下部答题区占剩余；`answer-area` 上方公共题面，下方 `.play-grid` 左右等宽、红左蓝右；三档按钮与 2×2 选项；CSS 变量调字号；确保 1366×768 也不滚动；`touch-action:none|manipulation`、`user-select:none`、`-webkit-tap-highlight-color: transparent`；红蓝加「红方/蓝方」文字与不同标识；对错用 ✓/✗+文字。HUD 含两侧 40/40 血条与数字、04:00、第 N 题、全屏、退出。按钮 pointerdown 而非 click（对局区）。
- [ ] **Step 5: 手测加载**：`node build.cjs` 后 Playwright 打开 `file:///E:/zhj/课堂小游戏/历史守城战.html?testClock=1` 断言设置页可见、3 个 select 有选项、初始计数含 1792、开始按钮可用；`node --test tests/data.test.cjs` 校验输出内嵌题库。
- [ ] **Step 6: 提交** `git add src/index.template.html src/styles.css src/app.js build.cjs README.md 历史守城战.html && git commit -m "feat: 设置页与守城对局界面骨架"`。

### Task 5：界面与引擎接通：输入、计时、揭晓、结算（E2E TDD）

**Files:**
- Modify: `src/app.js`、`src/styles.css`；Create: `tests/e2e.py`；Test: `tests/engine.test.cjs`

- [ ] **Step 1: 先写 E2E 骨架**：Python 3.13 Playwright（`sync_playwright`，headless chromium，参数 `--disable-dev-shm-usage`，打开 `file:///.../历史守城战.html?testClock=1`，监听 `pageerror/console.error`，记录外部请求）。断言初始 setup；点击 `#startBtn` 后 `phase='countdown'`，通过 `page.evaluate("__castleDebug.advanceTime(2400)")` 到 tierSelect；此时 `__castleDebug.state.round.options.red/blue` 文本集合相同且正确位置不同。 
- [ ] **Step 2: 实现 testClock**：`?testClock=1` → 虚拟 now；暴露 `window.__castleDebug`：getter `state`（engine.snapshot() 或 `{phase:'setup'}`）、`clockNow`、`scope`；test 模式附加 `advanceTime(ms)`（更新虚拟钟→engine.tick→sync）。普通模式无 advance 函数；不改正常时长。
- [ ] **Step 3: 场景测试（全部先写再实现）**：
  1. **双选档/作答**：`advanceTime` 到 tierSelect；用 `page.evaluate` 在红/蓝按钮上同时 `dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:11/12,pointerType:'touch'}))`；断言红选 `raid`、蓝选 `assault` 时分别进入 answer 显示对应档且选项可点状态正确；红方点错误选项，`advanceTime` 到蓝方提交或超时前，断言页面未显示「正确答案」；蓝方答对；`advanceTime(2000)` 进入 reveal→（再 2000）battle；battle 结束后红墙 −12、蓝墙不变（奇袭胜强攻）。再推进到下一题，断言冷却选项锁定 ≥3s 出现、3 秒后可点、选档阶段仍能选。用 `advanceTime` + `tick` 驱动而非真实等 20s。
  2. **同题异序与 UI**：比较 `state.round.options` 与 `correctPosition`，两侧正确位置不同，DOM 的 `.opt-btn` 文本与 state 一致；在揭晓前 `.opt-btn.correct` 数量为 0；揭晓后正确按钮有「✓ 正确答案」，错选有「✗ 答错」。
  3. **自动稳守/超时**：仅红方选档，`advanceTime(3000)` → 双方 answer 且蓝 tier=steady；红不答推进到超时 → reveal，红 `超时`、蓝「请作答」状态消失；下一题红方冷却，蓝方无冷却。
  4. **结算**：用 `advanceTime` 驱动一方连续答对奇袭 4 次（或使用 seed 找到的题）破城 → `phase='result'`，overlay 可见、显示 `红方胜`（或实际方）、剩余城墙/答对/答错/超时/回合数；点「再来一局（同范围）」→ countdown、墙 40/40、stats 清零、roundNo 将重新从 1；点「换范围」→ setup 保留原 scope；对局中点「退出本局」弹出确认，取消仍在原阶段，确认回 setup；`pageerror` 为空。
- [ ] **Step 4: 跑 E2E** `& 'C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe' tests/e2e.py`；失败修复，每次改动先跑 core/engine 回归。
- [ ] **Step 5: 提交** `git add src/app.js src/styles.css tests/e2e.py && git commit -m "feat: 接入触控、倒计时、揭晓与结算"`。

### Task 6：兵线动画、布局适配与可访问性

**Files:**
- Modify: `src/app.js`、`src/styles.css`、`src/index.template.html`；Test: `tests/e2e.py`

- [ ] **Step 1: 先加布局断言**（在 E2E 中）：设置视口 `1920×1080` 和 `1366×768`，开始后逐阶段截图到 `tests/screenshots/`。对两视口断言：`document.documentElement.scrollWidth<=innerWidth`、`scrollHeight<=innerHeight`；`.hud`、`.battlefield`、`.question-card`、`.play-grid` 相邻/不重叠（用 getBoundingClientRect 比较）；`#gameScreen`、`.tier-btn`、`.opt-btn` 完全在视口内；`.opt-btn` 高度 ≥110@1080 / ≥64@768，`.tier-btn` ≥96@1080；红蓝操作区最右/最左边界不重叠，至少 1 个间隙。公共题面长题（找题库中 47 字题干）字号 > 26@1080 且无裁切（`scrollHeight <= clientHeight+1`）；在 768 也不溢出。
- [ ] **Step 2: 战场动画**：`battlefield` 内用内嵌 SVG 城门（带红旗/青旗、可辨「红方城门/蓝方城门」）；攻城 `battleOutcome` 的 `mode` 为 `duel`/`solo` 时在 battle 阶段生成 `.unit.red/.unit.blue`（盾兵=盾与矛、骑兵=马与骑手、冲车=带轮木车，全部原创内联 SVG，各带兵名与血条）。WAAPI/定时器编排约 2s：出兵→行进→中心互击（按 `ticks` 更新兵血条与 `-x` 浮字）→倒地利害→幸存者到城下→城墙轻微震动+伤害浮字；纯装饰，不阻塞引擎，stage 改变/回合切换即清理并作废旧定时器；`prefers-reduced-motion` 下可缩短或保持静止。HUD 血条用最终 `wall` 更新。
- [ ] **Step 3: 答题反馈与倒计时刷新**：每帧只改 `textContent`/样式缓存；选档 3.0s 大倒计时；答对/错/超时/已作答等状态文字；冷却 `冷却 x.x 秒` 覆盖层逐步解锁；公共题面在 reveal 后显示 `正确答案：…` + `出自… · 考点：… · 旧版课题：…`（空字段省略）；长题用 JS fit + CSS 换行不截断；倒计时使用 `Math.ceil(ms/100)/10` 显示一位小数；阶段切换由 `revision` 驱动结构重绘。
- [ ] **Step 4: 截图复验**（read image）与 E2E 通过；根据需要微调 CSS，改动后跑全体回归。
- [ ] **Step 5: 提交** `git add src/app.js src/styles.css src/index.template.html tests/e2e.py tests/screenshots && git commit -m "feat: 兵线动画与双分辨率布局"`。

### Task 7：全矩阵与真实时间验证、交付收尾

**Files:**
- Modify: `tests/e2e.py`、`tests/engine.test.cjs`、`README.md`；Create 或更新 `历史守城战.html`

- [ ] **Step 1: 对照 spec §8.1 建验收表**（写进 `tests/ACCEPTANCE.md` 或 README 的检查清单）逐条打勾：数据=参考；三档数值；九种 duel（核心单测）；冷却；抽题；同题异序；file:///无外链；设置范围；2 分辨率布局；触摸同时 pointerdown；退出/全屏；4:00 各阶段；破城；结算统计；再来一局/换范围；正常模式真实计时（用 Playwright 正常模式，选 shortest 9s 档 × 2 回合或不等待整局，核验 `performance.now` 驱动的倒计时与 4:00 从 countdown 结束起算；可断言 `match.endsAt - match.startedAt = 240000` 并以构造/假钟覆盖边界。若要测整局 4 分钟，可用空转等待但限于本地验证且不必长期保留；至少一次正常模式倒计时会真实流动、不是测试钟）。
- [ ] **Step 2: 全之外链检查**：E2E 注册 `page.on('request')` 断言除 `file://...历史守城战.html` 外无 http(s) 请求；请求失败仍能玩；删除没有用到的网络引用。控制台无 error；`pageerror` 为空。
- [ ] **Step 3: 跑全套**：`node tools/extract-bank.cjs`（仅验证可复现时不要覆盖源）、`node build.cjs`、`node --test tests/data.test.cjs tests/core.test.cjs tests/engine.test.cjs`、Python 3.13 E2E。把各命令原文/通过数/截图路径写进 `tests/ACCEPTANCE.md`。若有失败不得标完成。
- [ ] **Step 4: 最终 diff 审查**：`git diff --stat`、检查无临时调试输出/无外部资源/无测试专用按钮；正常模式 debug 句柄不含可改变状态的接口；spec 与实际一致（尤其 1) 下部题面/选项靠下，2) 城门和交战区在中，3) 4:00 硬时钟，4) 冷却只锁选项）。 
- [ ] **Step 5: 提交并保留交付**：`git add -A && git commit -m "feat: 完成历史守城战课堂单文件游戏"`；更新 timeline tasks 为 done。向用户汇报：文件路径、怎么用（双击浏览器横屏/全屏、红左蓝右同题选档答题）、验证结果与注意事项（须在教室一体机真实手指试玩，自动测试是桌面 Chromium 模拟 pointer）；如有任何未完成/阻塞如实写明。
