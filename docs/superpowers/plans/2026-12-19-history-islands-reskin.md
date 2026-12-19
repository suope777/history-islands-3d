# 历史海岛攻防 Implementation Plan

> 按 `writing-plans` / `executing-plans` 在本会话逐项执行；每项完成后提交一个小提交。设计依据：`docs/superpowers/specs/2026-12-19-history-islands-reskin-design.md`（已获用户确认）。

**Goal:** 在不改变题库、规则、数值和现有布局骨架的前提下，把《历史守城战》的表现层整体换成“月夜海港 · 紫蓝像素 · 米白题面”的《历史海岛攻防》，交付新的单文件 `历史海岛攻防.html`，旧版保留。

**Architecture:** 继续使用 `src/bank.json`（数据）→ `src/game-core.js`（纯规则/状态机）→ `src/app.js`（DOM、文案、动画节点）→ `src/index.template.html` + `src/styles.css` + 新增 `src/harbor.css` 的分层。`build.cjs` 是唯一打包入口，额外内嵌 `src/assets/harbor/*.png`（由 `tools/make-harbor-assets.py` 从 Kenney Default tilemap 裁拼，CC0）。页面仍是一个可 `file://` 打开的离线 HTML，不用网络、字体、框架或运行时依赖。

**Tech Stack:** HTML/CSS/原生 JS、Node 22 内置测试、Python 3.13 + Pillow（仅离线生成素材）、Playwright 1.59（E2E）。

**基线：** `HEAD = 0ee0439`（仅文档提交；实现尚未开始）；旧版 910,226 字节；26 项 Node 测试与 8 项 E2E 全绿；当前 git 工作区干净。

---

## 素材与 token 约定（各任务共同遵守）

- 素材文件：`src/assets/harbor/ship-steady.png`、`ship-assault.png`、`ship-raid.png`、`fort-red.png`、`fort-blue.png`、`island-a.png`、`palm.png`。均为独立透明 PNG、nearest-neighbor 放大，不改原素材包。
- 打包后的全局常量：`const PIRATE_ASSETS = {"ship-steady":"data:image/png;base64,...","fort-red":"...",...}`（键为不含扩展名的文件名；构建时由 `fs.readdirSync` 排序生成）。模板在任何使用之前放 `<script>const PIRATE_ASSETS=/*__PIRATE_ASSETS__*/;</script>`。
- 视觉类的静态 `<img data-asset="fort-red">` 由 `app.js` 的 `hydrateAssets()` 统一填 `src`；动态船用 `PIRATE_ASSETS['ship-' + tierKey]`。
- 所有旧 id / 测试钩子保留：`#redWallNumber` 等仍叫 wall；只改显示文字。`.unit.red/.unit.blue/.unit-body/.unit-hp/.unit-hp-fill/.unit-hp-text/.unit-art/.unit-label/.is-fallen/.is-striking/.is-leaving` 保留；`.castle.red/.blue/.is-hit` 与 `#redCastle/#blueCastle/#battleStage/#battleHint/#battleCallout` 保留。
- 不改：`src/game-core.js`、`src/bank.json`、任何 TIERS 数值/时序常量/选择逻辑；不改 `html` 根字号公式、`.battlefield` 的 `28.5vh`、三段布局和既有字号缩放。

---

## Task 1 — 素材生成脚本、打包内嵌与新构建测试

**Files:**
- Create: `tools/make-harbor-assets.py`
- Create: `src/assets/harbor/*.png`（上面 7 个，脚本产物，提交）
- Modify: `build.cjs`
- Create: `tests/harbor.test.cjs`

- [ ] **Step 1: 写失败测试 `tests/harbor.test.cjs`。** 用 `node:test` + `assert/strict`，先检查 `历史海岛攻防.html` 存在、大小 `< 1.2 * 1024 * 1024`、包含 `"ship-steady":"data:image/png;base64,`、`"fort-red":"data:image/png;base64,`、`"island-a":"data:image/png;base64,`；同时断言 `!/castle-art|icon-steady|icon-assault|icon-raid/.test(html)` 且没有 `/*__PIRATE_ASSETS__*/` 残留。跑：

  `node --test tests/harbor.test.cjs`

  预期：FAIL（`历史海岛攻防.html` 不存在）。旧 `历史守城战.html` 的 SHA-256 在 Task 6 对比，本任务不写它。

- [ ] **Step 2: 生成素材脚本。** `tools/make-harbor-assets.py` 只读取 `kenney_monochrome-pirates/Default/Tilemap/tilemap_packed.png`，用 Pillow `Image.Resampling.NEAREST`，输出目录 `src/assets/harbor/`：

  - 船（112×132，RGBA 透明底）：船体 `im.crop((144,64,224,128))` 贴 `(16,68)`；桅杆 `(224,0,240,80)` 贴 `(48,0)`；左帆 `(240,0,256,96)` 贴 `(16,8)`；右帆 `(256,0,272,96)` 贴 `(80,22)`。三档：
    - `ship-steady.png`（铁甲船）：船体+桅杆+左帆，右舷加同调色板盾形像素徽记；
    - `ship-assault.png`（快帆船）：完整双帆版本（细长感由双帆+舰首延伸的桅杆/舷侧实现）；
    - `ship-raid.png`（重炮船）：双帆版本+加厚深色舷线+两枚金色圆形炮门/深色炮管（用调色板 `#44415D/#666389/#B5B0DD` 补画）。
  - 要塞（约 112×130）：把上层甲板 `(144,0,224,48)` 和船体 `(144,64,224,128)` 竖拼成 80×112 的像素船堡，再加旗杆/旗；`fort-red.png` 用队伍红（`#E85D54/#8F2538` 主导的映射）重映射紫色，`fort-blue.png` 用队伍蓝（`#4B9FD8/#1C5A7E`），保留深色描边。素材紫蓝的明暗层级不能丢，保持像素边缘。
  - `island-a.png` = `crop((0,32,48,64))` 的小岛（含棕榈/礁石）；`palm.png` = 单独棕榈图块（`crop((48,80,64,96))`）。如裁出来有空边，可 `getbbox()` 后补透明边，不拉伸。
  - 末尾打印每个文件名、尺寸和字节数；脚本是幂等的。先运行 `python tools/make-harbor-assets.py`，用临时文件放大查看 7 张图是否清晰、船不能裁掉帆/船底。

- [ ] **Step 3: 改 `build.cjs`。**
  - `OUT_FILE` 改成 `path.join(ROOT, '历史海岛攻防.html')`；不再写 `历史守城战.html`。
  - 读新增 `src/harbor.css`（下一步会建）并与 `styles.css` 合并成 `STYLES`。
  - 读 `src/assets/harbor/*.png`（必须 7 个全存在）→ `PIRATE_ASSETS = { "文件名去后缀": "data:image/png;base64,…" }`，`JSON.stringify` 后同样把 `<` 转成 `\u003c`。
  - `payloads` 增加 `PIRATE_ASSETS`；对 `/*__PIRATE_ASSETS__*/` 同样断言"恰好出现一次"。保留原有的 6 册/1792/四选项数据校验、BANK 回读校验。
  - 断言最终产物：字节数 `< 1.2*1024*1024`；不含 `castle-art`、`icon-steady`、`icon-assault`、`icon-raid`；log 输出新文件名与字节数。

- [ ] **Step 4:** 先跑 `node build.cjs`（还没改模板时占位符在模板中缺失会失败，正好据此在 Task 2 补上）。Task 2/3 完成后此测试转绿。本任务最后单独提交：`feat: add harbor pixel assets and embed them at build`。

---

## Task 2 — 模板换场景并改全套文案

**Files:**
- Modify: `src/index.template.html`

- [ ] **Step 1: 头部与脚本。** `<title>` 改 `历史海岛攻防 · 双人答题对决`；`meta name="color-scheme"` 改 `dark`；`/*__STYLES__*/` 保留；在 `const BANK=/*__BANK__*/;` 之前加 `<script>const PIRATE_ASSETS=/*__PIRATE_ASSETS__*/;</script>`。删掉旧 `<svg class="sprite">…</svg>` 整个 11–92 行（`castle-art` 与 `icon-*` 符号不再存在）。

- [ ] **Step 2: 设置页背景与文案。** 把旧 `<svg class="setup-hills">…</svg>` 换成海港背景 DOM（由 harbor.css 画）：

  ```html
  <div class="harbor-backdrop" aria-hidden="true">
    <div class="harbor-sky"><i class="harbor-stars"></i><i class="harbor-moon"></i></div>
    <span class="harbor-cloud cloud-a"></span><span class="harbor-cloud cloud-b"></span>
    <img class="harbor-island island-a" data-asset="island-a" alt="">
    <img class="harbor-island island-b" data-asset="island-a" alt="">
    <img class="harbor-palm palm-a" data-asset="palm" alt="">
    <img class="harbor-palm palm-b" data-asset="palm" alt="">
    <div class="harbor-sea"><i></i><i></i><i></i></div>
    <img class="harbor-idle-ship" data-asset="ship-assault" alt="">
  </div>
  ```
  `main.setup-card` 保留。按设计说明 §4 的文案表替换：h1 `海岛` / `攻防`；副标题 `同题竞答 · 择船出征`；导语 `答得越快，船越强。守住自己的要塞，先攻破对方要塞的同学获胜。`；规则标题 `先认识三档战船`；引语 `同题 · 各选时限 · 答对出船`；三张 `guide-icon` 的旧 `<svg><use …></svg>` 改成 `<img data-asset="ship-steady">`/`ship-assault`/`ship-raid`（类 `guide-ship`）；三档名称/数值 `铁甲船 耐久 12 · 火力 4`、`快帆船 耐久 20 · 火力 7`、`重炮船 耐久 30 · 火力 12`；三条 tips 按 spec §4 表；`.setup-foot` 改 `1792 题沿用参考题库 · 离线可用 · 场景素材：Kenney Monochrome Pirates · CC0`。

- [ ] **Step 3: 对局 HUD 与战场。** `section#gameScreen` 的 `aria-label` 改 `历史海岛攻防对局`；`.brand-seal` 改 `岛`、品牌文字 `海岛攻防`；两队侧名/进度条 aria 改 `红方要塞`/`蓝方要塞`。整个旧 `section.battlefield` 的内部视觉层改为：

  ```html
  <section class="battlefield" id="battlefield" aria-label="中部海战战场">
    <div class="harbor-sky" aria-hidden="true"><i class="harbor-stars"></i><i class="harbor-moon"></i></div>
    <img class="harbor-far-island far-a" data-asset="island-a" alt="">
    <img class="harbor-far-island far-b" data-asset="island-a" alt="">
    <img class="harbor-palm far-palm" data-asset="palm" alt="">
    <div class="harbor-sea" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="harbor-midline" aria-hidden="true"><span></span><b>交战海域</b><span></span></div>
    <div class="castle red" id="redCastle" aria-hidden="true">
      <div class="castle-name">◆ 红方要塞</div>
      <img class="fort-art" data-asset="fort-red" alt="">
    </div>
    <div class="castle blue" id="blueCastle" aria-hidden="true">
      <div class="castle-name">■ 蓝方要塞</div>
      <img class="fort-art" data-asset="fort-blue" alt="">
    </div>
    <div class="battle-stage" id="battleStage"></div>
    <div class="battle-hint" id="battleHint">先读题，再择船</div>
    <div class="battle-callout" id="battleCallout" hidden></div>
  </section>
  ```
  旧 `bf-sun`、`bf-mountains`、`bf-ground`、`bf-midline`、`castle-svg/#castle-art` 全部移除；现有 `#answer-area` 结构、id、class 不动（只改会出现的静态文字：倒计时小标 `守城攻防`→`海岛攻防`，结果标题/原因/说明用 §4 新词）。

- [ ] **Step 4: 可访问性/残余检查。** `grep` 模板确认再没有 `守城|城墙|城门|兵种|盾兵|骑兵|冲车|择兵|血 ` 与 `castle-art|icon-steady|icon-assault|icon-raid`；保留 `红方/蓝方/胜/平局/回合/题/耐久/火力/船`。提交：`feat: switch template to harbor scene and copy`。

---

## Task 3 — 新海港主题样式与战船动画

**Files:**
- Create: `src/harbor.css`（build 已把它接在 `styles.css` 之后）
- Modify: `build.cjs` if Task 1 时未接好（应已接好）

- [ ] **Step 1: 主题底座。** 在 `harbor.css` 顶部重写旧暖色 tokens：夜海 `--night:#171A36; --night-2:#23264A`；素材紫 `--pix-light:#B5B0DD; --pix-mid:#8E8BB7; --pix-dark:#666389; --pix-deep:#44415D`；纸面 `--paper:#FBF4E3; --paper-light:#FFF9EC; --paper-deep:#EFE3C8`；墨 `--ink:#231F3D; --ink-soft:#4A4261; --ink-faint:#6F6784`；队色 `--red:#E85D54; --red-deep:#8F2538; --red-bright:#FF8D7E; --red-soft:#FBE3DF; --red-line:#CA6A70; --blue:#4B9FD8; --blue-deep:#1C5A7E; --blue-bright:#8DD4F3; --blue-soft:#DEEFF5; --blue-line:#7CAFCB; --gold:#F0C666; --gold-deep:#B98423; --good:#2B7A5D; --good-soft:#DDF1E6; --bad:#A52C3C; --bad-soft:#F8DDE0; --line:#C9B9A0; --line-soft:#E3D6BC`。`html,body{background:#171A36}`、focus 轮廓改金色。旧元素圆角压为方角（卡/按钮/输入统一 `border-radius:0` 或 `0.2rem`）+ `box-shadow:0 .35rem 0 #2c2748` 的硬像素投影；保留原字号/间距/尺寸，不引入新字体。

- [ ] **Step 2: 设置页与背景场景。** `.setup-screen` 改深蓝渐变底；`.harbor-backdrop{position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none}`；用 radial-gradient/box-shadow 画星点和金月；`.harbor-sea` 底部绝对定位多条深蓝→紫蓝渐变 + 重复波浪线，`<i>` 用 `animation: harbor-swell 7s ease-in-out infinite alternate`（只动 transform）；`.harbor-island` 绝对定位在左右，使用素材 PNG、`image-rendering:pixelated`、尺寸由 `rem` 指定并保持 aspect-ratio；`.harbor-palm` 同；`.harbor-idle-ship` 在底部中间/右侧，轻微 bob。确保设置卡（`.setup-card`/`.setup-block`）仍米白纸面、可操作性不变；`setup-hills` 旧规则不用管（DOM 已删）。
  色块和背景的对比度：米白纸面→墨 `--ink`；深蓝底→米白/浅紫；亮队色只做边条/进度条/图形。

- [ ] **Step 3: HUD、战场、要塞。** `.game-screen` 深海底；`.hud` 深蓝底+米白字（`background:#171A36`，金色时钟），`.hud-brand` 金边印章 `岛`，旧墙条渐变改成红/蓝队色（`--red-bright→--red-deep`等），保留高度；`.battlefield` 与旧位置尺寸保持 28.5vh；`.bf-sun/...` 旧样式块可留死规则但 DOM 不用（更干净是标记废弃不引用）。为新的 `.battlefield .harbor-sky,.harbor-far-island,.harbor-sea,.harbor-midline` 写层叠（sky 0、岛 1、海 2、midline 2、castle 3、stage 4、hint/callout 5），`pointer-events:none`。`.castle.red{left:2%;bottom:2.2rem}`、`.castle.blue{right:2%;...}`；`.fort-art{height:17.5rem;width:auto;image-rendering:pixelated;display:block}`（1920×1080 约 175px；按 E2E 截图微调，不盖题卡/不挡船）；`.castle-name` 夜海底米白字+队色条，左红右蓝。`#battleHint`/`#battleCallout` 改深色小牌+金字；`.is-battle` 用金色/米白。海面/浪/岛只作场景，不挡点击且不改 `getBoundingClientRect`。 

- [ ] **Step 4: 题卡、选项、选档状态。** `.answer-area` 改深海底；`.question-card` 米白纸面、墨字、方角、`border:.25rem solid var(--ink)`、硬投影；`.question-kicker/.question-no` 改墨/深紫；`#answerCorrectText` 用 `--good`、`.answer-detail` 用 `--ink-soft`。`.player-panel[data-tone=...]` 用红蓝浅底/深描边（在现有 data-tone 体系上覆盖旧暖色）；`.tier-btn` 纸面底墨字、3px 方框、选中=队色粗描边+浅队色底、锁定=`filter:grayscale(.5); opacity:.72`、自动保留 `is-auto` 的标记；`.opt-btn` 纸面底方角、`is-answerable:hover` 用浅队色、`is-correct` 绿底/绿粗框、`is-wrong` 红底/红粗框、`.opt-mark` 清晰；`.cooldown-badge` 深底金字；`.opt-btn .opt-text` 字号变量仍有效。只覆盖颜色/边框/阴影，不改 `.question-card` max-height、`.question-stem` 3.6rem→2.7rem、`--opt-size` 2.8→2.0rem 逻辑。 

- [ ] **Step 5: 船图与 2 秒演出 CSS。** `.unit{...}` 尺寸不改纵向占位；`.unit-art` 变成约 `11.5rem × 9rem` 并 `image-rendering:pixelated`，`.unit-ship` 100% 宽高、`object-fit:contain`、`pointer-events:none`；`.unit.red{--team:var(--red);--team-deep:var(--red-deep);--team-bright:var(--red-bright)}` / blue 同理。船体待机 `animation: unit-bob 1.6s ease-in-out infinite alternate`（`prefers-reduced-motion` 关）；`.unit::after` 可画淡浪花尾迹；`.unit.is-striking .unit-ship` 用 `animation: ship-strike .14s`（红向右+，蓝向左−的 `translateX`，轻微后坐）；`.unit.is-striking .unit-art::after` 用金/橙短闪与向右/左移动的炮弹（`@keyframes volley`，0→100% `translateX`，80ms 左右），不另改 JS 时钟；`.unit.is-fallen .unit-body{transform:rotate(-18deg) translateY(1.4rem);opacity:.45;animation:ship-sink .9s ease-in forwards}`（红左倾，蓝右倾；保留到回合结束，不清 stage）；`.unit.is-leaving .unit-body{opacity→0, translateY(-.6rem)}`。`.castle.is-hit .fort-art{animation:fort-hit .34s}`（transform:translateX ±8–10px，320ms 衰减；不触发重排）；`.castle.is-hit::after` 火光/烟雾脉冲；`.damage-float` 金/米白大字、深描边、`animation: damage-rise .82s` 上浮淡出（JS 已有）。`.battle-callout` 深色+金边弹出。`battle-hint.is-battle` 金色。 
  `@keyframes harbor-swell/flag-wave/unit-bob/ship-strike/volley/fort-hit/damage-rise` 全部只动 `transform/opacity/filter`（不做布局动画）。末尾 `@media (prefers-reduced-motion: reduce){ .harbor-sea i,.harbor-idle-ship,.unit-body,.unit-art::after,.fort-art{animation:none!important} .castle.is-hit .fort-art{transform:none} }`；`.toast{pointer-events:none}`；所有新装饰 `pointer-events:none`，战场层 z-index 低于题卡。确保 `.question-card` 与 `.unit` 的旧级联被覆盖且 1920/1366 无溢出（后续 E2E 验）。提交：`feat: restyle harbor palette and warship battle animations`。

---

## Task 4 — app.js 文案、船图节点与演出接线

**Files:**
- Modify: `src/app.js`

- [ ] **Step 1: 显示映射与素材填充。** 顶部加 `const SHIP_NAMES = { steady:'铁甲船', assault:'快帆船', raid:'重炮船' };` 与 `const SHIP_STATS = ...`（口径 `耐久 X · 火力 Y`）；不要改 `C.TIERS`。加 `hydrateAssets()`：`document.querySelectorAll('img[data-asset]').forEach(img=>{ const key=img.dataset.asset; if(PIRATE_ASSETS[key]) img.src=PIRATE_ASSETS[key]; });`，并在 `initialise()` 最先调用；对 `<img>` 设 `draggable=false`。若无素材键在控制台 warn 但不抛错。
- [ ] **Step 2: 所有 UI 文字。** `buildControls()` 的 `aria-label` 改 `稳守，20 秒，铁甲船，耐久 12，火力 4` 形式；`.tier-unit` 用 `SHIP_NAMES[tier]`；`.tier-stats` 用 `耐久 N · 火力 N`。`hintText`：no tier 的 `先读题，再择船`；单方 `红方强攻 · 快帆船直取对方要塞`；duel `快帆船与铁甲船在交战海域相遇` / `同归于尽`；`battleCallout` 破要塞时 `要塞攻破！`；`populateResult()` 的 `resultReason/resultSub` 与 `resultTitle` 全部按 spec §4（`率先攻破要塞`、`时间到，比要塞耐久`、`双方要塞同时被攻破，本局平局。`、`4 分钟到点，…剩余要塞耐久相同/更多…`）。保留 `红方/蓝方/对局结束/第 N 题/作答中/冷却中/已选档 · 等对方/已作答 · 等对方/超时/答对/答错/正确答案/再来一局（同范围）/换范围/退出本局`。用 `rg -n` 查 app.js 无旧术语残留（排除代码注释）。
- [ ] **Step 3: `createUnitNode` 改用船图。** 保留 `.unit` → `.unit-body` → `.unit-hp`（fill+text）→ `.unit-art` → `.unit-label`（`t.label + ' · ' + SHIP_NAMES[tierKey]`）结构；删掉 `<svg><use href="#icon-...">` 的创建；改成：

  ```js
  const art = document.createElement('img');
  art.className = 'unit-ship'; art.alt = ''; art.draggable = false;
  art.src = PIRATE_ASSETS['ship-' + tierKey] || '';
  artwork.appendChild(art);
  const flag = document.createElement('span');
  flag.className = 'unit-flag'; flag.setAttribute('aria-hidden', 'true');
  artwork.appendChild(flag);
  ```
  （`artwork` 就是 `.unit-art`）。这样 `.unit.red/.blue` 决定旗/HP 条颜色，图片保持素材紫蓝。若 resource 缺失，alt 空+可加 `is-missing` 类。
- [ ] **Step 4: 演出类名接线（不改时间表）。** 在 `renderBattle` 中沿用现有 `battleTimings`、`previewWall`、`tickTimes`、`is-fallen/is-striking/is-leaving/is-hit`；只额外切换 `.is-firing`（`fireWindow` 用 `tickTimes` 的 ±90ms；solo 在 `impactAt` 前 90ms）以便 CSS 给船开火/受击做短促闪动。不要新增 `setTimeout` 或改变 `C.BATTLE_MS`/`battle.endsAt`。`clearBattleVisuals` 保留，任何回合切换仍会移除 `.unit/.damage-float` 和 `is-hit`。检查 `renderBattle` 结束阶段 `.is-leaving` 不早于 `leaveAt`；`.is-fallen` 在 `hp<=0` 当拍起保留到清场。 
- [ ] **Step 5: 静态 `data-action` 的逻辑核对。** 启动时保持 `hydrateAssets()->buildControls()->bindSetup()->bindEvents()->syncSetup()->requestAnimationFrame` 顺序；countdown、result overlay、exit confirm、fullscreen labels 的现有逻辑不改；对旧注释做同义新词清理。提交：`feat: wire harbor ships and copy into the battle UI`。

---

## Task 5 — 测试更新、回归与人工截图复核

**Files:**
- Modify: `tests/e2e.py`, `tests/data.test.cjs`, `tests/ACCEPTANCE.md`, `README.md`
- Replace: `tests/screenshots/` 中改版前的页面截图

- [ ] **Step 1: 改路径。** `tests/e2e.py:14` 的 `HTML = ROOT / "历史守城战.html"` → `ROOT / "历史海岛攻防.html"`；`tests/data.test.cjs:17` 的 `OUT_HTML` 同样改新路径、skip 文案改新文件。先用 `node --test tests/data.test.cjs tests/core.test.cjs tests/engine.test.cjs` 跑 26 项：必须全过（核心未动）。
- [ ] **Step 2: 更新 E2E 旧文案 + 新断言。** 用 `grep` 找 e2e 内所有 `城墙|城门|盾兵|骑兵|冲车|守城|择兵|血 |破城|交战区|兵种`；按 spec §4 改期望字符串（`红方要塞/蓝方要塞/铁甲船/快帆船/重炮船/耐久/火力/要塞攻破/交战海域/…`）。保留原 8 个场景数不变并修改：
  - 设置页断言 `#setupScreen` 文本含 `海岛`、`攻防`、`三档战船`、`耐久 12 · 火力 4`，页脚含 `Kenney Monochrome Pirates · CC0`；
  - 对局内断言 `document.querySelectorAll('svg use[href="#castle-art"], svg use[href^="#icon-"]').length === 0`，存在 `.fort-art[src^="data:image/png"]` 与 `.harbor-sea`；三档按钮文字/aria 含新船名与耐久/火力；duel 场景 `.unit-ship` 的 `src.startsWith('data:image/png')`、两个 `.unit` HP/`.is-fallen`/`.is-hit`/−N/墙预览等断言在新素材下仍正确；
  - 在现有布局量测场景 1080p/768p 中，验证新 DOM 未使 `.hud/.battlefield/.question-card/.play-grid` 互相覆盖或出屏，`scrollWidth <= innerWidth`；现有阈值不变（`opt`、`tier`、`stem` 字号下限）。
  - 加一个 `reduced_motion` E2E：`context = browser.new_context(reduced_motion="reduce")`，打开新版，同 testClock 快进一回合到 battle（可简化：选档→作答→揭晓→battle→结束），断言无 JS 异常、2s 后进入下一题，`.unit-ship` 的 CSS `animation-name` 为 none/循环动画停，HP/墙值正确。截图保存（可复用一套新名如 `e2e-reduced-battle-1920.png`）。
- [ ] **Step 3: 构建并跑全量。** 
  ```
  & 'C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe' tools/make-harbor-assets.py
  node build.cjs
  node --test tests/data.test.cjs tests/core.test.cjs tests/engine.test.cjs tests/harbor.test.cjs
  & 'C:\Users\15454\AppData\Local\Programs\Python\Python313\python.exe' tests/e2e.py
  ```
  预期 26 项旧 Node 测试 + 新构建测试全绿，E2E 全部通过（含新场景/动效/reduced-motion）。如有截图/字体不达标，按量化结果修 CSS/app 后再跑，不降低阈值。
- [ ] **Step 4: 人工看截图。** 逐张看 `tests/screenshots/` 中 1920×1080 的设置、选档、作答、揭晓、双方交锋（含沉没/命中）、单方航行、结算，和 1366×768 的选档、作答、揭晓、结算；确认夜色、红蓝识别、船/旗/浪/要塞/月光清楚，题卡米白可读，船不遮题卡、不溢出、文字不截断；旧版截图要么已被同名新版覆盖，要么移除（不再把旧的当新版）。若外观仍像旧版暖色，回 Task 3 修（不留半套配色）。
- [ ] **Step 5: 文档。** `README.md`：顶部新版主链接 `历史海岛攻防.html`，说明旧版保留；打开/玩法/三档战船/素材 CC0（Kenney Monochrome Pirates、Pillow 生成脚本仅开发用）/开发与测试命令/目录结构（含 `src/harbor.css`、`src/assets/harbor`、`tools/make-harbor-assets.py`）。`tests/ACCEPTANCE.md`：新交付文件字节数、26 Node + 新 harbor 测试数、E2E 数量、1920/1366 实测数据、截图路径、未验证项（实体触屏、实体全屏）和旧版保留说明。提交：`test: update harbor e2e and acceptance evidence`。

---

## Task 6 — 最终回归、提交与交付

**Files:** 无新文件（最终校验）

- [ ] **Step 1: 旧版保护。** 在改动前记录或从 git 查 `git show HEAD:历史守城战.html | hash-object --stdin` 与当前文件 `hash-object 历史守城战.html` 对比一致；`git status --short` 只应包含本计划相关文件（src、build、tests、docs、README、新 html、素材、tools）；旧 `历史守城战.html` 不应出现在改动里。确认新 `历史海岛攻防.html` 已入 git（不是 untracked）并 `< 1.2MB`。
- [ ] **Step 2: 末轮全套命令。** 重新跑：`node build.cjs`（打印大小/1792）、Node 测试（26+新增全绿）、Python E2E（全绿）。用 Node/fs 检查输出中没有 `/*__…__*/` 占位、没有 `castle-art`/`icon-*`、没有外部 http(s) 资源引用（CSS/HTML 中除注释外）。检查 E2E 最新截图已对应新版。
- [ ] **Step 3: 清理与提交。** 移除任何临时文件/旧 smoke 截图（用完整路径确认后删除）；`git diff --stat` 复核；`git add -A && git commit -m "feat: deliver harbor defense game reskin"`；`git status` 干净。更新 timeline：`implement-reskin` done、`verify-deliver` active→done，note 填最终测试数与提交号；`timeline_pull` 确认无未完成。
- [ ] **Step 4: 向用户交付。** 在回复中给出新单文件路径、旧版仍可回退、玩法和数值不变的摘要、26 Node + 新 harbor 测试 + E2E 结果、2 句素材许可；用 `present` 提交 `历史海岛攻防.html` + 一张新版关键截图（+可选 README/验收）。不把旧截图当新版。若用户有最后修改（颜色/动画）再迭代。
