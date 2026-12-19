'use strict';

(function () {
  const C = window.CastleCore;
  const STAGE = window.PirateStage;
  const SIDES = ['red', 'blue'];
  const SIDE_NAME = { red: '红方', blue: '蓝方' };
  const TIER_KEYS = C.TIER_KEYS;
  const TIER_UNIT = { steady: '铁甲船', assault: '快帆船', raid: '重炮船' };
  const LETTERS = ['A', 'B', 'C', 'D'];

  const TEST_CLOCK = new URLSearchParams(window.location.search).get('testClock') === '1';

  const $ = (id) => document.getElementById(id);
  const index = C.prepareBank(BANK);

  const dom = {
    app: $('app'),
    setupScreen: $('setupScreen'),
    gameScreen: $('gameScreen'),
    bookSelect: $('bookSelect'),
    unitSelect: $('unitSelect'),
    lessonSelect: $('lessonSelect'),
    rangeCount: $('rangeCount'),
    rangeEmpty: $('rangeEmpty'),
    startBtn: $('startBtn'),
    setupFullscreenBtn: $('setupFullscreenBtn'),
    gameClock: $('gameClock'),
    roundLabel: $('roundLabel'),
    redWallNumber: $('redWallNumber'),
    blueWallNumber: $('blueWallNumber'),
    redWallFill: $('redWallFill'),
    blueWallFill: $('blueWallFill'),
    redWallBar: $('redWallBar'),
    blueWallBar: $('blueWallBar'),
    gameFullscreenBtn: $('gameFullscreenBtn'),
    exitBtn: $('exitBtn'),
    stage3d: $('stage3d'),
    stageShell: $('stageShell'),
    stageCanvas: $('stageCanvas'),
    stageLabels: $('stageLabels'),
    stageStatus: $('stageStatus'),
    stageProgress: $('stageProgress'),
    stageLoading: $('stageLoading'),
    stageError: $('stageError'),
    battleHint: $('battleHint'),
    battleCallout: $('battleCallout'),
    redQuestionCard: $('redQuestionCard'),
    redQuestionNo: $('redQuestionNo'),
    redQuestionStem: $('redQuestionStem'),
    redAnswerReveal: $('redAnswerReveal'),
    redAnswerCorrectText: $('redAnswerCorrectText'),
    redAnswerDetail: $('redAnswerDetail'),
    blueQuestionCard: $('blueQuestionCard'),
    blueQuestionNo: $('blueQuestionNo'),
    blueQuestionStem: $('blueQuestionStem'),
    blueAnswerReveal: $('blueAnswerReveal'),
    blueAnswerCorrectText: $('blueAnswerCorrectText'),
    blueAnswerDetail: $('blueAnswerDetail'),
    redPanel: $('redPanel'),
    bluePanel: $('bluePanel'),
    redTierPill: $('redTierPill'),
    blueTierPill: $('blueTierPill'),
    redStatus: $('redStatus'),
    blueStatus: $('blueStatus'),
    redTimer: $('redTimer'),
    blueTimer: $('blueTimer'),
    redTiers: $('redTiers'),
    blueTiers: $('blueTiers'),
    redOptions: $('redOptions'),
    blueOptions: $('blueOptions'),
    redCooldown: $('redCooldown'),
    blueCooldown: $('blueCooldown'),
    countdownOverlay: $('countdownOverlay'),
    countdownNumber: $('countdownNumber'),
    resultOverlay: $('resultOverlay'),
    resultReason: $('resultReason'),
    resultTitle: $('resultTitle'),
    resultSub: $('resultSub'),
    resRedWall: $('resRedWall'),
    resBlueWall: $('resBlueWall'),
    resRedCorrect: $('resRedCorrect'),
    resRedWrong: $('resRedWrong'),
    resRedTimeout: $('resRedTimeout'),
    resBlueCorrect: $('resBlueCorrect'),
    resBlueWrong: $('resBlueWrong'),
    resBlueTimeout: $('resBlueTimeout'),
    resRounds: $('resRounds'),
    resultAgainBtn: $('resultAgainBtn'),
    resultChangeBtn: $('resultChangeBtn'),
    exitConfirm: $('exitConfirm'),
    cancelExitBtn: $('cancelExitBtn'),
    confirmExitBtn: $('confirmExitBtn'),
    toast: $('toast'),
  };

  const questionEls = {
    red: { card: dom.redQuestionCard, no: dom.redQuestionNo, stem: dom.redQuestionStem, reveal: dom.redAnswerReveal, correct: dom.redAnswerCorrectText, detail: dom.redAnswerDetail },
    blue: { card: dom.blueQuestionCard, no: dom.blueQuestionNo, stem: dom.blueQuestionStem, reveal: dom.blueAnswerReveal, correct: dom.blueAnswerCorrectText, detail: dom.blueAnswerDetail },
  };

  /* ------------------------------------------------------------------ */
  /* 全局界面状态                                                       */
  /* ------------------------------------------------------------------ */

  let scope = { book: 'all', unit: 'all', lesson: 'all' };
  let engine = null;
  let state = null;
  let currentScreen = 'setup';
  let exitConfirmOpen = false;
  let toastTimer = 0;
  let stageReady = false;
  let stageFailed = false;

  let testNow = 0;
  const clock = TEST_CLOCK ? () => testNow : () => performance.now();

  const ui = {
    phase: undefined,
    roundRef: undefined,
    lastFitKey: '',
    lastHint: '',
    lastBattleKey: '',
    lastCountdown: '',
  };

  const tierButtons = { red: {}, blue: {} };
  const optionButtons = { red: [], blue: [] };
  const panelEls = {
    red: { panel: dom.redPanel, status: dom.redStatus, timer: dom.redTimer, pill: dom.redTierPill, cooldown: dom.redCooldown },
    blue: { panel: dom.bluePanel, status: dom.blueStatus, timer: dom.blueTimer, pill: dom.blueTierPill, cooldown: dom.blueCooldown },
  };
  const cooldownValueEl = {
    red: dom.redCooldown.querySelector('span'),
    blue: dom.blueCooldown.querySelector('span'),
  };

  /* ------------------------------------------------------------------ */
  /* 通用工具                                                           */
  /* ------------------------------------------------------------------ */

  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function setHidden(node, hidden) {
    if (node && node.hidden !== hidden) node.hidden = hidden;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function fmtSeconds(ms) {
    // 倒计时向上取整到 0.1 秒：还剩 1ms 时显示 0.1，而不是 0.0。
    return (Math.ceil(Math.max(0, ms) / 100) / 10).toFixed(1);
  }

  function formatClock(ms) {
    const total = Math.ceil(Math.max(0, ms) / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function tierText(key) {
    const t = C.TIERS[key];
    return t ? t.label + ' · ' + t.seconds + ' 秒' : '';
  }

  function shipName(key) {
    const t = C.TIERS[key];
    return TIER_UNIT[key] || (t ? t.unit : '');
  }

  /* ------------------------------------------------------------------ */
  /* 设置页：范围筛选                                                   */
  /* ------------------------------------------------------------------ */

  function fillSelect(select, options, value) {
    const fragment = document.createDocumentFragment();
    for (const item of options) {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      fragment.appendChild(option);
    }
    select.replaceChildren(fragment);
    select.value = value;
    if (select.selectedIndex < 0 && options.length > 0) select.selectedIndex = 0;
  }

  function syncSetup() {
    const view = C.scopeOptions(index, scope);
    fillSelect(dom.bookSelect, view.books, scope.book);
    fillSelect(dom.unitSelect, view.units, scope.unit);
    fillSelect(dom.lessonSelect, view.lessons, scope.lesson);

    const count = C.filterQuestions(index, scope).length;
    dom.rangeCount.textContent = '当前范围共 ' + count + ' 题';
    dom.rangeEmpty.hidden = count > 0;
    dom.startBtn.disabled = count === 0 || !stageReady;
  }

  function bindSetup() {
    dom.bookSelect.addEventListener('change', function () {
      scope = C.applyBookSelection(scope, dom.bookSelect.value);
      syncSetup();
    });
    dom.unitSelect.addEventListener('change', function () {
      scope = C.applyUnitSelection(scope, dom.unitSelect.value);
      syncSetup();
    });
    dom.lessonSelect.addEventListener('change', function () {
      scope = C.applyLessonSelection(scope, dom.lessonSelect.value);
      syncSetup();
    });
  }

  /* ------------------------------------------------------------------ */
  /* 控件：一次建好，帧只改属性文字                                      */
  /* ------------------------------------------------------------------ */

  function buildControls() {
    for (const side of SIDES) {
      const tierRow = side === 'red' ? dom.redTiers : dom.blueTiers;
      const grid = side === 'red' ? dom.redOptions : dom.blueOptions;
      const badge = side === 'red' ? dom.redCooldown : dom.blueCooldown;

      for (const key of TIER_KEYS) {
        const t = C.TIERS[key];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tier-btn';
        btn.dataset.side = side;
        btn.dataset.tier = key;
        btn.setAttribute('aria-label', t.label + '，' + t.seconds + ' 秒，' + shipName(key) + '，耐久 ' + t.hp + '，火力 ' + t.atk);

        const top = document.createElement('span');
        top.className = 'tier-top';
        const name = document.createElement('span');
        name.className = 'tier-name';
        name.textContent = t.label;
        const seconds = document.createElement('span');
        seconds.className = 'tier-seconds';
        seconds.textContent = t.seconds + ' 秒';
        top.append(name, seconds);

        const bottom = document.createElement('span');
        bottom.className = 'tier-bottom';
        const unit = document.createElement('span');
        unit.className = 'tier-unit';
        unit.textContent = shipName(key);
        const stats = document.createElement('span');
        stats.className = 'tier-stats';
        stats.textContent = '耐久 ' + t.hp + ' · 火力 ' + t.atk;
        bottom.append(unit, stats);

        btn.append(top, bottom);
        tierRow.appendChild(btn);
        tierButtons[side][key] = btn;
      }

      for (let i = 0; i < 4; i++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'opt-btn';
        btn.dataset.side = side;
        btn.dataset.pos = String(i);

        const letter = document.createElement('span');
        letter.className = 'opt-letter';
        letter.setAttribute('aria-hidden', 'true');
        letter.textContent = LETTERS[i];

        const text = document.createElement('span');
        text.className = 'opt-text';
        text.textContent = '—';

        const mark = document.createElement('span');
        mark.className = 'opt-mark';
        mark.hidden = true;

        btn.append(letter, text, mark);
        grid.insertBefore(btn, badge);
        optionButtons[side].push({ button: btn, text: text, mark: mark });
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 回合文字与题面                                                     */
  /* ------------------------------------------------------------------ */

  function syncRound(s) {
    // 新回合（包括倒数的空题面）只改文字、重置标记；控件节点不重建。
    for (const side of SIDES) {
      const q = questionEls[side];
      q.card.classList.remove('is-tight');
      q.reveal.hidden = true;
      q.stem.style.fontSize = '3rem';
      setText(q.no, s.round ? String(s.round.no) : '1');
      setText(q.stem, s.round ? s.round.q.stem : '倒数结束，题目揭晓');
      for (let i = 0; i < 4; i++) {
        const ctrl = optionButtons[side][i];
        setText(ctrl.text, s.round ? s.round.options[side][i] : '—');
        ctrl.mark.hidden = true;
        setText(ctrl.mark, '');
        ctrl.button.style.removeProperty('--opt-size');
        ctrl.button.classList.remove('is-submitted');
      }
    }
  }

  function revealDetail(round) {
    let out = '出自' + round.source;
    if (round.q.point) out += ' · 考点：' + round.q.point;
    if (round.q.oldTitle) out += ' · 旧版课题：' + round.q.oldTitle;
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* 顶栏、状态与按钮                                                   */
  /* ------------------------------------------------------------------ */

  function battleTimings(battle) {
    const tickTimes = [];
    const hasTicks = battle.mode === 'duel' && Array.isArray(battle.ticks);
    if (hasTicks) {
      for (let i = 0; i < battle.ticks.length; i++) tickTimes.push(650 + i * 150);
    }

    if (battle.mode === 'solo') {
      return {
        tickTimes: [],
        lastTick: 600,
        moveStart: 120,
        moveEnd: 1100,
        impactAt: 1100,
        leaveAt: 1400,
      };
    }

    const lastTick = tickTimes.length ? tickTimes[tickTimes.length - 1] : 600;
    if (battle.survivor) {
      const moveStart = lastTick + 110;
      const impactAt = moveStart + 460;
      return {
        tickTimes: tickTimes,
        lastTick: lastTick,
        moveStart: moveStart,
        moveEnd: impactAt,
        impactAt: impactAt,
        leaveAt: impactAt + 230,
      };
    }
    return { tickTimes: tickTimes, lastTick: lastTick, moveStart: null, moveEnd: null, impactAt: null, leaveAt: null };
  }

  function previewWall(s) {
    const wall = { red: s.wall.red, blue: s.wall.blue };
    if (s.phase === 'battle' && s.battle) {
      const timing = battleTimings(s.battle);
      if (timing.impactAt !== null && s.now - s.battle.startedAt >= timing.impactAt) {
        wall.red = Math.max(0, wall.red - s.battle.damage.red);
        wall.blue = Math.max(0, wall.blue - s.battle.damage.blue);
      }
    }
    return wall;
  }

  function renderHud(s) {
    setText(dom.gameClock, formatClock(s.match.remainingMs));
    dom.gameClock.classList.toggle(
      'is-urgent',
      s.phase !== 'countdown' && s.phase !== 'result' && s.match.remainingMs > 0 && s.match.remainingMs <= 30000
    );

    let label = '准备出发';
    if (s.phase === 'result') label = '对局结束';
    else if (s.roundNo > 0) label = '第 ' + s.roundNo + ' 题';
    else if (s.phase === 'countdown') label = '准备出发';
    setText(dom.roundLabel, label);

    const wall = previewWall(s);
    for (const side of SIDES) {
      const val = wall[side];
      const numNode = side === 'red' ? dom.redWallNumber : dom.blueWallNumber;
      const fillNode = side === 'red' ? dom.redWallFill : dom.blueWallFill;
      const barNode = side === 'red' ? dom.redWallBar : dom.blueWallBar;
      setText(numNode, String(val));
      fillNode.style.width = (val / C.WALL_MAX) * 100 + '%';
      barNode.setAttribute('aria-valuenow', String(val));
    }
  }

  function sideStatus(s, side) {
    const ss = s.sides[side];
    if (s.phase === 'countdown') return { status: '准备开始', tone: 'ready', timer: '—' };
    if (s.phase === 'tierSelect') {
      return {
        status: ss.tierChosen ? '已选档 · 等对方' : '请选档',
        tone: ss.tierChosen ? 'chosen' : 'choose',
        timer: '—',
      };
    }
    if (s.phase === 'answer') {
      if (ss.submitted) return { status: '已作答 · 等对方', tone: 'submitted', timer: fmtSeconds(ss.answerRemainingMs) };
      if (ss.timedOut) return { status: '超时', tone: 'timeout', timer: '0.0' };
      if (ss.cooldownRemainingMs > 0) return { status: '冷却中', tone: 'cooling', timer: fmtSeconds(ss.answerRemainingMs) };
      return { status: '作答中', tone: 'answer', timer: fmtSeconds(ss.answerRemainingMs) };
    }
    if (s.phase === 'reveal' || s.phase === 'battle') {
      if (ss.timedOut) return { status: '超时', tone: 'timeout', timer: '0.0' };
      if (ss.correct) return { status: '答对', tone: 'correct', timer: fmtSeconds(ss.answerRemainingMs) };
      return { status: '答错', tone: 'wrong', timer: fmtSeconds(ss.answerRemainingMs) };
    }
    if (s.phase === 'result') return { status: '本局结束', tone: 'idle', timer: '—' };
    return { status: '准备开始', tone: 'idle', timer: '—' };
  }

  function renderPanels(s) {
    const selectedVisible = s.phase === 'answer' || s.phase === 'reveal' || s.phase === 'battle' || s.phase === 'result';
    for (const side of SIDES) {
      const ss = s.sides[side];
      const info = sideStatus(s, side);
      const p = panelEls[side];
      setText(p.status, info.status);
      p.panel.dataset.tone = info.tone;
      setText(p.timer, info.timer);

      const showTierPill = selectedVisible && ss.tierChosen;
      p.pill.hidden = !showTierPill;
      if (showTierPill) setText(p.pill, tierText(ss.tier));

      const showCooldown = s.phase === 'answer' && ss.cooldownRemainingMs > 0;
      p.cooldown.hidden = !showCooldown;
      if (showCooldown) setText(cooldownValueEl[side], fmtSeconds(ss.cooldownRemainingMs));
    }
  }

  function renderControls(s) {
    const answerPhase = s.phase === 'answer';
    const selectedVisible = s.phase === 'answer' || s.phase === 'reveal' || s.phase === 'battle' || s.phase === 'result';
    const revealed = s.round && (s.phase === 'reveal' || s.phase === 'battle' || s.phase === 'result');

    for (const side of SIDES) {
      const ss = s.sides[side];
      const tierRow = side === 'red' ? dom.redTiers : dom.blueTiers;
      tierRow.hidden = s.phase !== 'tierSelect';

      const tierAvailable = s.phase === 'tierSelect' && ss.canChooseTier;
      for (const key of TIER_KEYS) {
        const btn = tierButtons[side][key];
        const selected = !!(selectedVisible && ss.tierChosen && ss.tier === key);
        btn.classList.toggle('is-locked', !tierAvailable);
        btn.classList.toggle('is-selected', selected);
        btn.classList.toggle('is-auto', selected && !!ss.tierWasAuto);
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
        btn.setAttribute('aria-disabled', tierAvailable ? 'false' : 'true');
      }

      const canAnswer = answerPhase && ss.canAnswer;
      const cooling = answerPhase && ss.cooldownRemainingMs > 0;
      for (let i = 0; i < 4; i++) {
        const ctrl = optionButtons[side][i];
        const btn = ctrl.button;
        const chosen = ss.submitted && ss.answerPosition !== null && i === ss.answerPosition;
        const showChosen = chosen && !revealed;
        let correctMark = false;
        let wrongMark = false;
        if (revealed) {
          const correctPosition = s.round.correctPosition[side];
          const chosenPosition = ss.submitted && ss.answerPosition !== null ? ss.answerPosition : -1;
          correctMark = i === correctPosition;
          wrongMark = chosenPosition === i && !ss.correct;
        }

        btn.classList.toggle('is-answerable', canAnswer);
        btn.classList.toggle('is-locked', !canAnswer);
        btn.classList.toggle('is-cooling', cooling);
        btn.classList.toggle('is-submitted', showChosen);
        btn.classList.toggle('is-correct', correctMark);
        btn.classList.toggle('is-wrong', wrongMark);
        btn.setAttribute('aria-disabled', canAnswer ? 'false' : 'true');
        btn.setAttribute('aria-pressed', chosen ? 'true' : 'false');

        const markText = correctMark ? '✓ 正确答案' : wrongMark ? '✗ 答错' : showChosen ? '已选 ' + LETTERS[i] : '';
        setText(ctrl.mark, markText);
        ctrl.mark.hidden = markText === '';
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 3D 战场：只演引擎算好的结果                                        */
  /* ------------------------------------------------------------------ */

  function clearBattleVisuals() {
    dom.battleCallout.hidden = true;
    setText(dom.battleCallout, '');
    ui.lastBattleKey = '';
  }

  function updateBattleCallout(s) {
    let callout = '';
    if (s.phase === 'battle' && s.battle) {
      const bt = s.battle;
      const timing = battleTimings(bt);
      const t = Math.max(0, s.now - bt.startedAt);
      let targetSide = null;
      if (bt.damage.blue > 0) targetSide = 'blue';
      else if (bt.damage.red > 0) targetSide = 'red';
      const hit = timing.impactAt !== null && t >= timing.impactAt;

      if (bt.mode === 'duel' && !bt.survivor && t >= timing.lastTick + 120) {
        callout = '同归于尽';
      } else if (hit && targetSide) {
        const wallAfter = Math.max(0, s.wall[targetSide] - bt.damage[targetSide]);
        if (wallAfter <= 0) callout = '攻破要塞！';
      }
    }
    setHidden(dom.battleCallout, callout === '');
    setText(dom.battleCallout, callout);
  }

  function hintText(s) {
    if (s.phase === 'countdown') return '先读题，再择船';
    if (s.phase === 'tierSelect') return '先读题，再择船';
    if (s.phase === 'answer') return '点选项作答 · 不能更改';
    if (s.phase === 'reveal') return '答案揭晓，准备交锋';
    if (s.phase === 'battle' && s.battle) {
      const bt = s.battle;
      if (bt.mode === 'solo') {
        const side = bt.survivor;
        const key = bt.units[side].tier;
        const t = C.TIERS[key];
        return SIDE_NAME[side] + t.label + ' · ' + shipName(key) + '直取对方要塞';
      }
      const redKey = bt.units.red.tier;
      const blueKey = bt.units.blue.tier;
      if (bt.survivor) return shipName(redKey) + '与' + shipName(blueKey) + '在交战海域相遇';
      return shipName(redKey) + '与' + shipName(blueKey) + '同归于尽';
    }
    if (s.phase === 'result') return '对局结束';
    return '先读题，再择船';
  }

  function renderHint(s) {
    const text = hintText(s);
    setText(dom.battleHint, text);
    ui.lastHint = text;
    dom.battleHint.classList.toggle('is-battle', s.phase === 'battle');
  }

  /* ------------------------------------------------------------------ */
  /* 遮罩层                                                             */
  /* ------------------------------------------------------------------ */

  function populateResult(r) {
    const heading = r.winner === 'draw' ? '平局' : SIDE_NAME[r.winner] + '胜';
    dom.resultTitle.textContent = heading;
    dom.resultTitle.dataset.winner = r.winner;
    dom.resultReason.textContent = r.reason === 'breach' ? '· 率先攻破要塞' : '· 时间到，比剩余要塞耐久';

    let sub;
    if (r.reason === 'breach') {
      sub = r.winner === 'draw'
        ? '双方要塞同时被攻破，本局平局。'
        : SIDE_NAME[r.winner] + '率先攻破对方要塞，赢下本局。';
    } else {
      sub = r.winner === 'draw'
        ? '4 分钟到点，双方要塞耐久相同，本局平局。'
        : '4 分钟到点，' + SIDE_NAME[r.winner] + '的要塞耐久更多，赢下本局。';
    }
    dom.resultSub.textContent = sub;

    dom.resRedWall.textContent = String(r.wall.red);
    dom.resBlueWall.textContent = String(r.wall.blue);
    dom.resRedCorrect.textContent = String(r.stats.red.correct);
    dom.resRedWrong.textContent = String(r.stats.red.wrong);
    dom.resRedTimeout.textContent = String(r.stats.red.timeout);
    dom.resBlueCorrect.textContent = String(r.stats.blue.correct);
    dom.resBlueWrong.textContent = String(r.stats.blue.wrong);
    dom.resBlueTimeout.textContent = String(r.stats.blue.timeout);
    dom.resRounds.textContent = String(r.rounds);
  }

  function renderOverlays(s) {
    const countdown = s.phase === 'countdown';
    setHidden(dom.countdownOverlay, !countdown);
    if (countdown) {
      const elapsed = C.COUNTDOWN_MS - Math.max(0, s.phaseEndsAt - s.now);
      const digit = String(Math.max(1, 3 - Math.floor(elapsed / (C.COUNTDOWN_MS / 3))));
      if (ui.lastCountdown !== digit) {
        dom.countdownNumber.textContent = digit;
        ui.lastCountdown = digit;
      }
    } else {
      ui.lastCountdown = '';
    }

    const result = s.phase === 'result';
    setHidden(dom.resultOverlay, !result);
    if (result && s.result && ui.phase !== 'result') populateResult(s.result);

    if (result && exitConfirmOpen) exitConfirmOpen = false;
    setHidden(dom.exitConfirm, !exitConfirmOpen);
  }

  /* ------------------------------------------------------------------ */
  /* 自适应：长题干/长选项自动缩小                                      */
  /* ------------------------------------------------------------------ */

  function fits(node) {
    return node.scrollHeight <= node.clientHeight + 1;
  }

  function optionsFit() {
    for (const side of SIDES) {
      for (let i = 0; i < 4; i++) {
        if (!fits(optionButtons[side][i].button)) return false;
      }
    }
    return true;
  }

  function fitContent() {
    let stemSize = 3.0;
    for (const side of SIDES) {
      questionEls[side].card.classList.remove('is-tight');
      questionEls[side].stem.style.fontSize = stemSize.toFixed(2) + 'rem';
      for (let i = 0; i < 4; i++) optionButtons[side][i].button.style.removeProperty('--opt-size');
    }

    let guard = 0;
    while (!optionsFit() && stemSize > 2.4 + 1e-9 && guard++ < 40) {
      stemSize = Math.max(2.4, +(stemSize - 0.05).toFixed(2));
      for (const side of SIDES) questionEls[side].stem.style.fontSize = stemSize.toFixed(2) + 'rem';
    }
    if (!optionsFit()) {
      for (const side of SIDES) questionEls[side].card.classList.add('is-tight');
      guard = 0;
      while (!optionsFit() && stemSize > 2.2 + 1e-9 && guard++ < 40) {
        stemSize = Math.max(2.2, +(stemSize - 0.05).toFixed(2));
        for (const side of SIDES) questionEls[side].stem.style.fontSize = stemSize.toFixed(2) + 'rem';
      }
    }

    for (const side of SIDES) {
      for (let i = 0; i < 4; i++) {
        const btn = optionButtons[side][i].button;
        btn.style.removeProperty('--opt-size');
        let size = 2.6;
        let optionGuard = 0;
        while (!fits(btn) && size > 2.0 + 1e-9 && optionGuard++ < 40) {
          size = Math.max(2.0, +(size - 0.05).toFixed(2));
          btn.style.setProperty('--opt-size', size.toFixed(2) + 'rem');
        }
      }
    }
  }

  function fitIfNeeded(s) {
    let key = '';
    if (s.round) {
      key = [
        s.roundNo,
        s.phase,
        s.revision,
        s.sides.red.cooldownRemainingMs > 0 ? 'cr' : '-',
        s.sides.blue.cooldownRemainingMs > 0 ? 'cb' : '-',
        window.innerWidth,
        window.innerHeight,
      ].join('|');
    }
    if (key !== ui.lastFitKey) {
      ui.lastFitKey = key;
      if (s.round) fitContent();
    }
  }

  /* ------------------------------------------------------------------ */
  /* 整屏渲染                                                           */
  /* ------------------------------------------------------------------ */

  function renderGame(s) {
    if (!s || s.phase === 'setup') return;
    const previousPhase = ui.phase;

    if (s.round !== ui.roundRef) {
      syncRound(s);
      ui.roundRef = s.round;
    }

    if (previousPhase !== 'result' && s.phase === 'result' && s.result) populateResult(s.result);

    const showReveal = !!(s.round && (s.phase === 'reveal' || s.phase === 'battle' || s.phase === 'result'));
    for (const side of SIDES) {
      const q = questionEls[side];
      q.reveal.hidden = !showReveal;
      if (showReveal) {
        setText(q.correct, s.round.q.options[0]);
        setText(q.detail, revealDetail(s.round));
      }
    }

    renderHud(s);
    renderPanels(s);
    renderControls(s);
    updateBattleCallout(s);
    renderHint(s);
    renderOverlays(s);
    fitIfNeeded(s);
    if (stageReady && STAGE) STAGE.sync(s);
    ui.phase = s.phase;
  }

  /* ------------------------------------------------------------------ */
  /* 引擎驱动与对局生命周期                                             */
  /* ------------------------------------------------------------------ */

  function refreshFromEngine() {
    if (!engine) return;
    engine.tick(clock());
    state = engine.snapshot();
    if (currentScreen === 'game') renderGame(state);
  }

  function resetViewState() {
    ui.phase = undefined;
    ui.roundRef = undefined;
    ui.lastFitKey = '';
    ui.lastHint = '';
    ui.lastCountdown = '';
    ui.lastBattleKey = '';
    if (stageReady && STAGE) STAGE.reset();
    clearBattleVisuals();
    for (const side of SIDES) {
      const q = questionEls[side];
      q.reveal.hidden = true;
      q.correct.textContent = '';
      q.detail.textContent = '';
      q.card.classList.remove('is-tight');
      q.stem.style.fontSize = '';
    }
    dom.resultOverlay.hidden = true;
    dom.countdownOverlay.hidden = true;
    dom.exitConfirm.hidden = true;
    for (const side of SIDES) {
      for (let i = 0; i < 4; i++) optionButtons[side][i].button.style.removeProperty('--opt-size');
    }
  }

  function showGameScreen() {
    dom.setupScreen.hidden = true;
    dom.gameScreen.hidden = false;
    currentScreen = 'game';
    if (stageReady && STAGE) {
      STAGE.resize();
      STAGE.setActive(true);
    }
  }

  function showSetupScreen() {
    dom.gameScreen.hidden = true;
    dom.setupScreen.hidden = false;
    currentScreen = 'setup';
    dom.exitConfirm.hidden = true;
    exitConfirmOpen = false;
    if (stageReady && STAGE) {
      STAGE.setActive(false);
      STAGE.reset();
    }
  }

  function startMatchFromSetup() {
    if (dom.startBtn.disabled) return;
    const pool = C.filterQuestions(index, scope);
    if (!pool.length) {
      syncSetup();
      return;
    }
    engine = C.createEngine({ pool: pool, clock: clock, tierTimer: false });
    exitConfirmOpen = false;
    resetViewState();
    showGameScreen();
    if (!engine.start()) return;
    state = engine.snapshot();
    renderGame(state);
  }

  function restartMatch() {
    if (!engine) return;
    exitConfirmOpen = false;
    resetViewState();
    if (!engine.restart()) return;
    state = engine.snapshot();
    renderGame(state);
  }

  function abortToSetup() {
    exitConfirmOpen = false;
    if (engine) engine.abort();
    resetViewState();
    state = engine ? engine.snapshot() : null;
    showSetupScreen();
    syncSetup();
  }

  function beginRequestExit() {
    if (!engine || state.phase === 'setup' || state.phase === 'result') return;
    exitConfirmOpen = true;
    refreshFromEngine();
  }

  function cancelExitRequest() {
    exitConfirmOpen = false;
    if (state && state.phase === 'result') exitConfirmOpen = false;
    refreshFromEngine();
  }

  /* ------------------------------------------------------------------ */
  /* 输入：只用 pointerdown，所有有效点击交给引擎判定                    */
  /* ------------------------------------------------------------------ */

  function handleAction(action) {
    switch (action) {
      case 'start':
        startMatchFromSetup();
        break;
      case 'fullscreen':
        toggleFullscreen();
        break;
      case 'exit':
        beginRequestExit();
        break;
      case 'cancel-exit':
        cancelExitRequest();
        break;
      case 'confirm-exit':
        exitConfirmOpen = false;
        abortToSetup();
        break;
      case 'again':
        if (state && state.phase === 'result') restartMatch();
        break;
      case 'change':
        if (state && state.phase === 'result') {
          exitConfirmOpen = false;
          abortToSetup();
        }
        break;
      default:
        break;
    }
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const raw = event.target;
    const target = raw && raw.nodeType === 1 ? raw : raw && raw.parentElement;
    if (!target || typeof target.closest !== 'function') return;

    const actionTarget = target.closest('[data-action]');
    if (exitConfirmOpen) {
      if (!actionTarget) return;
      const action = actionTarget.dataset.action;
      if (action !== 'cancel-exit' && action !== 'confirm-exit') return;
      event.preventDefault();
      handleAction(action);
      return;
    }

    if (actionTarget) {
      event.preventDefault();
      handleAction(actionTarget.dataset.action);
      return;
    }

    if (currentScreen !== 'game' || !engine) return;

    const tierTarget = target.closest('.tier-btn');
    if (tierTarget) {
      event.preventDefault();
      const side = tierTarget.dataset.side;
      const key = tierTarget.dataset.tier;
      if (side === 'red' || side === 'blue') {
        if (engine.chooseTier(side, key)) refreshFromEngine();
      }
      return;
    }

    const optionTarget = target.closest('.opt-btn');
    if (optionTarget) {
      event.preventDefault();
      const side = optionTarget.dataset.side;
      const position = Number(optionTarget.dataset.pos);
      if (side === 'red' || side === 'blue') {
        if (engine.submitAnswer(side, position)) refreshFromEngine();
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 全屏、提示                                                         */
  /* ------------------------------------------------------------------ */

  function updateFullscreenLabels() {
    const label = document.fullscreenElement ? '退出全屏' : '全屏';
    dom.setupFullscreenBtn.textContent = label;
    dom.gameFullscreenBtn.textContent = label;
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        throw new Error('fullscreen unavailable');
      }
    } catch (err) {
      showToast('当前环境不支持一键全屏，可按 F11 进入全屏');
    }
  }

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      dom.toast.hidden = true;
    }, 2800);
  }

  /* ------------------------------------------------------------------ */
  /* 主循环与启动                                                       */
  /* ------------------------------------------------------------------ */

  function bootStage() {
    if (!STAGE || typeof STAGE.preload !== 'function') {
      stageFailed = true;
      stageReady = false;
      setHidden(dom.stageLoading, true);
      setHidden(dom.stageError, false);
      setText(dom.stageError, '当前浏览器无法初始化 3D 舞台，请使用新版 Chrome / Edge 并确认已启用 WebGL。');
      setText(dom.stageStatus, '3D 舞台不可用');
      dom.stageStatus.classList.add('is-error');
      syncSetup();
      return;
    }

    STAGE.preload(function (loaded, total) {
      const pct = total ? Math.round(loaded / total * 100) : 0;
      setText(dom.stageProgress, pct + '%');
      setText(dom.stageStatus, '正在加载 3D 海盗岛 ' + loaded + ' / ' + total + '…');
    }).then(function () {
      if (!STAGE.mount()) throw new Error('3D 舞台挂载失败');
      stageReady = true;
      stageFailed = false;
      setHidden(dom.stageLoading, true);
      setHidden(dom.stageError, true);
      dom.stageStatus.classList.remove('is-error');
      dom.stageStatus.classList.add('is-ready');
      setText(dom.stageStatus, '3D 海盗岛已就绪 · 点击开始对局');
      syncSetup();
    }).catch(function (err) {
      stageReady = false;
      stageFailed = true;
      setHidden(dom.stageLoading, true);
      setHidden(dom.stageError, false);
      setText(dom.stageError, '3D 舞台初始化失败：' + (err && err.message ? err.message : '未知错误') + '。请用新版 Chrome / Edge 打开，并确认已启用 WebGL。');
      setText(dom.stageStatus, '3D 舞台不可用 · 请检查浏览器 WebGL 支持');
      dom.stageStatus.classList.add('is-error');
      syncSetup();
    });
  }

  function frame() {
    if (TEST_CLOCK) return;
    requestAnimationFrame(frame);
    if (!engine) return;
    engine.tick(clock());
    state = engine.snapshot();
    if (currentScreen === 'game') renderGame(state);
  }

  function initialise() {
    buildControls();
    bindSetup();
    dom.startBtn.dataset.action = 'start';
    dom.setupFullscreenBtn.dataset.action = 'fullscreen';

    dom.app.addEventListener('pointerdown', onPointerDown, { passive: false });
    document.addEventListener('contextmenu', function (event) { event.preventDefault(); });
    document.addEventListener('fullscreenchange', updateFullscreenLabels);
    document.addEventListener('fullscreenerror', function () {
      showToast('当前环境不支持一键全屏，可按 F11 进入全屏');
    });
    window.addEventListener('resize', function () {
      ui.lastFitKey = '';
      if (!stageReady || !STAGE) return;
      STAGE.resize();
      if (TEST_CLOCK && state && currentScreen === 'game') renderGame(state);
    });

    syncSetup();
    bootStage();
    updateFullscreenLabels();

    if (TEST_CLOCK) {
      window.__castleDebug = {
        state: function () { return engine ? engine.snapshot() : { phase: 'setup' }; },
        clockNow: function () { return testNow; },
        scope: function () { return Object.assign({}, scope); },
        stage: function () { return window.PirateStage && typeof window.PirateStage.metrics === 'function' ? window.PirateStage.metrics() : null; },
        advanceTime: function (ms) {
          const delta = Number(ms);
          if (!Number.isFinite(delta) || delta < 0) throw new Error('advanceTime 需要非负毫秒数');
          testNow += delta;
          if (engine) {
            engine.tick(testNow);
            state = engine.snapshot();
            if (currentScreen === 'game') renderGame(state);
            return state;
          }
          return { phase: 'setup' };
        },
      };
    }

    requestAnimationFrame(frame);
  }

  initialise();
})();
