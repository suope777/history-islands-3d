'use strict';

(function () {
  const C = window.CastleCore;
  const SIDES = ['red', 'blue'];
  const SIDE_NAME = { red: '红方', blue: '蓝方' };
  const TIER_KEYS = C.TIER_KEYS;
  const TIER_UNIT = { steady: '铁甲船', assault: '快帆船', raid: '重炮船' };
  const LETTERS = ['A', 'B', 'C', 'D'];
  const REDUCE_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const TEST_CLOCK = new URLSearchParams(window.location.search).get('testClock') === '1';

  const $ = (id) => document.getElementById(id);
  const index = C.prepareBank(BANK);
  const ASSETS = typeof PIRATE_ASSETS !== 'undefined' ? PIRATE_ASSETS : {};

  function assetSrc(name) {
    return ASSETS[name] || '';
  }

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
    redCastle: $('redCastle'),
    blueCastle: $('blueCastle'),
    battleStage: $('battleStage'),
    battleHint: $('battleHint'),
    battleCallout: $('battleCallout'),
    questionCard: $('questionCard'),
    questionNo: $('questionNo'),
    questionStem: $('questionStem'),
    answerReveal: $('answerReveal'),
    answerCorrectText: $('answerCorrectText'),
    answerDetail: $('answerDetail'),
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

  /* ------------------------------------------------------------------ */
  /* 全局界面状态                                                       */
  /* ------------------------------------------------------------------ */

  let scope = { book: 'all', unit: 'all', lesson: 'all' };
  let engine = null;
  let state = null;
  let currentScreen = 'setup';
  let exitConfirmOpen = false;
  let toastTimer = 0;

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

  let battleCtx = null;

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
    dom.startBtn.disabled = count === 0;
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
    if (!s.round) {
      setText(dom.questionNo, '1');
      setText(dom.questionStem, '倒数结束，题目揭晓');
      dom.answerReveal.hidden = true;
      for (const side of SIDES) {
        for (let i = 0; i < 4; i++) {
          setText(optionButtons[side][i].text, '—');
          optionButtons[side][i].mark.hidden = true;
          setText(optionButtons[side][i].mark, '');
          optionButtons[side][i].button.style.removeProperty('--opt-size');
        }
      }
      dom.questionCard.classList.remove('is-tight');
      dom.questionStem.style.fontSize = '3.6rem';
      return;
    }

    const r = s.round;
    setText(dom.questionNo, String(r.no));
    setText(dom.questionStem, r.q.stem);
    dom.answerReveal.hidden = true;
    dom.questionCard.classList.remove('is-tight');
    dom.questionStem.style.fontSize = '3.6rem';

    for (const side of SIDES) {
      for (let i = 0; i < 4; i++) {
        const ctrl = optionButtons[side][i];
        setText(ctrl.text, r.options[side][i]);
        ctrl.mark.hidden = true;
        setText(ctrl.mark, '');
        ctrl.button.style.removeProperty('--opt-size');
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
        timer: fmtSeconds(s.phaseEndsAt - s.now),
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
        btn.classList.toggle('is-submitted', false);
        btn.classList.toggle('is-correct', correctMark);
        btn.classList.toggle('is-wrong', wrongMark);
        btn.setAttribute('aria-disabled', canAnswer ? 'false' : 'true');

        const markText = correctMark ? '✓ 正确答案' : wrongMark ? '✗ 答错' : '';
        setText(ctrl.mark, markText);
        ctrl.mark.hidden = markText === '';
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 中部战场：只演引擎算好的结果                                        */
  /* ------------------------------------------------------------------ */

  function clearBattleVisuals() {
    dom.battleStage.replaceChildren();
    dom.battleCallout.hidden = true;
    setText(dom.battleCallout, '');
    dom.redCastle.classList.remove('is-hit');
    dom.blueCastle.classList.remove('is-hit');
    battleCtx = null;
  }

  function createUnitNode(side, tierKey, hp, hpMax) {
    const t = C.TIERS[tierKey];
    const unit = document.createElement('div');
    unit.className = 'unit ' + side;
    unit.dataset.side = side;

    const body = document.createElement('div');
    body.className = 'unit-body';

    const hpBox = document.createElement('div');
    hpBox.className = 'unit-hp';
    const hpFill = document.createElement('div');
    hpFill.className = 'unit-hp-fill';
    const hpText = document.createElement('div');
    hpText.className = 'unit-hp-text';
    hpText.textContent = hp + '/' + hpMax;
    hpBox.append(hpFill, hpText);

    const art = document.createElement('div');
    art.className = 'unit-art';
    const img = document.createElement('img');
    img.className = 'unit-icon';
    img.alt = '';
    img.draggable = false;
    img.src = assetSrc('ship-' + tierKey);
    art.appendChild(img);

    const label = document.createElement('div');
    label.className = 'unit-label';
    label.textContent = t.label + ' · ' + shipName(tierKey);

    body.append(hpBox, art, label);
    unit.appendChild(body);
    return { node: unit, hpFill: hpFill, hpText: hpText, label: label, side: side };
  }

  function startBattle(s) {
    clearBattleVisuals();
    const bt = s.battle;
    const timing = battleTimings(bt);
    const ctx = {
      key: s.roundNo + ':' + bt.startedAt,
      startedAt: bt.startedAt,
      roundNo: s.roundNo,
      mode: bt.mode,
      survivor: bt.survivor,
      timing: timing,
      units: {},
      shots: [],
      damage: null,
    };

    for (const side of SIDES) {
      const bu = bt.units[side];
      if (!bu || !bu.tier || !(bu.hp > 0)) continue;
      const unit = createUnitNode(side, bu.tier, bu.hp, bu.hp);
      unit.lastHp = bu.hp;
      unit.node.style.left = (side === 'red' ? 14 : 86) + '%';
      unit.node.style.opacity = '0';
      dom.battleStage.appendChild(unit.node);
      ctx.units[side] = unit;
    }

    function addShot(side, kind, startAt, endAt) {
      const shot = document.createElement('div');
      shot.className = 'shot ' + side + ' is-trail ' + (side === 'red' ? 'shot-right' : 'shot-left');
      shot.hidden = true;
      shot.setAttribute('aria-hidden', 'true');
      dom.battleStage.appendChild(shot);
      ctx.shots.push({ el: shot, side: side, kind: kind, start: startAt, end: endAt });
    }

    if (ctx.mode === 'duel' && timing.tickTimes.length) {
      let prevRed = bt.units.red.hp;
      let prevBlue = bt.units.blue.hp;
      for (let i = 0; i < bt.ticks.length; i++) {
        const after = bt.ticks[i];
        if (prevRed - after.redHp > 0) addShot('blue', 'tick', timing.tickTimes[i] - 160, timing.tickTimes[i]);
        if (prevBlue - after.blueHp > 0) addShot('red', 'tick', timing.tickTimes[i] - 160, timing.tickTimes[i]);
        prevRed = after.redHp;
        prevBlue = after.blueHp;
      }
    }
    if (ctx.survivor && timing.impactAt !== null && (bt.damage.red > 0 || bt.damage.blue > 0)) {
      addShot(ctx.survivor, 'castle', timing.impactAt - 180, timing.impactAt);
    }

    const damageSide = bt.damage.blue > 0 ? 'blue' : bt.damage.red > 0 ? 'red' : null;
    if (damageSide) {
      const floating = document.createElement('div');
      floating.className = 'damage-float';
      floating.hidden = true;
      floating.style.left = (damageSide === 'blue' ? 86.5 : 13.5) + '%';
      floating.textContent = '−' + bt.damage[damageSide];
      dom.battleStage.appendChild(floating);
      ctx.damage = { node: floating, side: damageSide };
    }

    battleCtx = ctx;
    ui.lastBattleKey = ctx.key;
  }

  function renderBattle(s) {
    if (s.phase !== 'battle' || !s.battle) {
      if (battleCtx) clearBattleVisuals();
      dom.battleHint.classList.remove('is-battle');
      return;
    }

    const bt = s.battle;
    const key = s.roundNo + ':' + bt.startedAt;
    if (!battleCtx || battleCtx.key !== key) startBattle(s);
    const ctx = battleCtx;
    const timing = ctx.timing;
    const t = Math.max(0, s.now - bt.startedAt);
    const pos = {};
    const strike = { red: false, blue: false };

    if (ctx.mode === 'solo') {
      const attacker = ctx.survivor;
      const startX = attacker === 'red' ? 14 : 86;
      const endX = attacker === 'red' ? 86.5 : 13.5;
      const p = easeInOut(clamp((t - timing.moveStart) / (timing.moveEnd - timing.moveStart), 0, 1));
      pos[attacker] = lerp(startX, endX, p);
      if (t >= timing.impactAt && t < timing.impactAt + 140) strike[attacker] = true;
      if (t < timing.moveStart) pos[attacker] = startX;
    } else {
      const travelP = easeInOut(clamp((t - 120) / (600 - 120), 0, 1));
      pos.red = lerp(14, 44, travelP);
      pos.blue = lerp(86, 56, travelP);
      if (ctx.survivor && timing.moveStart !== null) {
        const sp = easeInOut(clamp((t - timing.moveStart) / (timing.impactAt - timing.moveStart), 0, 1));
        if (ctx.survivor === 'red') pos.red = lerp(44, 86.5, sp);
        else pos.blue = lerp(56, 13.5, sp);
        if (t >= timing.impactAt && t < timing.impactAt + 140) strike[ctx.survivor] = true;
      }
      for (let i = 0; i < timing.tickTimes.length; i++) {
        const tt = timing.tickTimes[i];
        if (t >= tt && t < tt + 130) {
          const after = bt.ticks[i];
          if (after.redHp > 0) strike.red = true;
          if (after.blueHp > 0) strike.blue = true;
        }
      }
    }

    const hpNow = {};
    let passed = 0;
    for (let i = 0; i < timing.tickTimes.length; i++) {
      if (t >= timing.tickTimes[i]) passed = i + 1;
    }
    for (const side of SIDES) {
      const unit = ctx.units[side];
      if (!unit) continue;
      const initial = bt.units[side].hp;
      const hp = passed > 0 && bt.ticks[passed - 1] ? bt.ticks[passed - 1][side + 'Hp'] : initial;
      hpNow[side] = hp;
      unit.node.style.left = pos[side].toFixed(2) + '%';
      unit.node.style.opacity = t < 120 ? String(clamp(t / 120, 0.25, 1)) : '1';

      if (unit.lastHp !== hp) {
        unit.lastHp = hp;
        unit.hpText.textContent = Math.max(0, hp) + '/' + initial;
        unit.hpFill.style.width = Math.max(0, hp) / initial * 100 + '%';
      }

      const fallen = ctx.mode === 'duel' && hp <= 0;
      unit.node.classList.toggle('is-fallen', fallen);
      unit.node.classList.toggle('is-striking', !fallen && strike[side]);
      const leaving = (ctx.survivor === side) && timing.leaveAt !== null && t >= timing.leaveAt;
      unit.node.classList.toggle('is-leaving', leaving);
    }

    // 炮弹在 tick 前沿路径飞行，到点即命中；演示只用状态时间，不额外计时。
    for (const shot of ctx.shots) {
      if (t < shot.start || t >= shot.end) {
        shot.el.hidden = true;
        continue;
      }
      const sp = clamp((t - shot.start) / (shot.end - shot.start), 0, 1);
      const fromX = shot.kind === 'castle' ? pos[shot.side] : (shot.side === 'red' ? 44 : 56);
      if (fromX === undefined) {
        shot.el.hidden = true;
        continue;
      }
      const targetX = shot.side === 'red'
        ? (shot.kind === 'castle' ? 90 : 56)
        : (shot.kind === 'castle' ? 10 : 44);
      shot.el.style.left = lerp(fromX, targetX, easeInOut(sp)).toFixed(2) + '%';
      shot.el.style.top = lerp(45, shot.kind === 'castle' ? 28 : 42, sp).toFixed(2) + '%';
      shot.el.hidden = false;
    }

    const hitByTick = { red: false, blue: false };
    if (ctx.mode === 'duel') {
      for (let i = 0; i < bt.ticks.length; i++) {
        const tt = timing.tickTimes[i];
        if (t >= tt + 30 && t < tt + 190) {
          const before = i === 0 ? { redHp: bt.units.red.hp, blueHp: bt.units.blue.hp } : bt.ticks[i - 1];
          const current = bt.ticks[i];
          if (before.redHp - current.redHp > 0) hitByTick.red = true;
          if (before.blueHp - current.blueHp > 0) hitByTick.blue = true;
        }
      }
    }
    for (const side of SIDES) {
      const unit = ctx.units[side];
      if (unit) unit.node.classList.toggle('is-hit', hitByTick[side]);
    }

    // 命中时才让顶栏血条预告扣血（引擎的血量在交锋结束才结算）。
    let targetSide = null;
    if (bt.damage.blue > 0) targetSide = 'blue';
    else if (bt.damage.red > 0) targetSide = 'red';
    const hit = timing.impactAt !== null && t >= timing.impactAt;

    if (ctx.damage) {
      setHidden(ctx.damage.node, !hit);
    }
    if (targetSide) {
      const castle = targetSide === 'red' ? dom.redCastle : dom.blueCastle;
      castle.classList.toggle('is-hit', hit && t < timing.impactAt + 340);
      if (hit) {
        const otherCastle = targetSide === 'red' ? dom.blueCastle : dom.redCastle;
        otherCastle.classList.remove('is-hit');
      }
    }

    // 中场的“同归于尽 / 攻破要塞”提示。
    let callout = '';
    if (ctx.mode === 'duel' && !ctx.survivor && t >= timing.lastTick + 120) {
      callout = '同归于尽';
    } else if (hit && targetSide) {
      const wallAfter = Math.max(0, s.wall[targetSide] - bt.damage[targetSide]);
      if (wallAfter <= 0) callout = '攻破要塞！';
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

  function fitContent() {
    dom.questionCard.classList.remove('is-tight');
    let stemSize = 3.6;
    dom.questionStem.style.fontSize = stemSize.toFixed(2) + 'rem';
    let guard = 0;
    while (!fits(dom.questionCard) && stemSize > 2.7 + 1e-9 && guard++ < 40) {
      stemSize = Math.max(2.7, +(stemSize - 0.05).toFixed(2));
      dom.questionStem.style.fontSize = stemSize.toFixed(2) + 'rem';
    }
    if (!fits(dom.questionCard)) {
      dom.questionCard.classList.add('is-tight');
      guard = 0;
      while (!fits(dom.questionCard) && stemSize > 2.7 + 1e-9 && guard++ < 40) {
        stemSize = Math.max(2.7, +(stemSize - 0.05).toFixed(2));
        dom.questionStem.style.fontSize = stemSize.toFixed(2) + 'rem';
      }
    }

    for (const side of SIDES) {
      for (let i = 0; i < 4; i++) {
        const btn = optionButtons[side][i].button;
        btn.style.removeProperty('--opt-size');
        let size = 2.8;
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
    setHidden(dom.answerReveal, !showReveal);
    if (showReveal) {
      setText(dom.answerCorrectText, s.round.q.options[0]);
      setText(dom.answerDetail, revealDetail(s.round));
    }

    renderHud(s);
    renderPanels(s);
    renderControls(s);
    renderBattle(s);
    renderHint(s);
    renderOverlays(s);
    fitIfNeeded(s);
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
    clearBattleVisuals();
    dom.answerReveal.hidden = true;
    dom.answerCorrectText.textContent = '';
    dom.answerDetail.textContent = '';
    dom.questionCard.classList.remove('is-tight');
    dom.questionStem.style.fontSize = '';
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
  }

  function showSetupScreen() {
    dom.gameScreen.hidden = true;
    dom.setupScreen.hidden = false;
    currentScreen = 'setup';
    dom.exitConfirm.hidden = true;
    exitConfirmOpen = false;
  }

  function startMatchFromSetup() {
    if (dom.startBtn.disabled) return;
    const pool = C.filterQuestions(index, scope);
    if (!pool.length) {
      syncSetup();
      return;
    }
    engine = C.createEngine({ pool: pool, clock: clock });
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

  function frame() {
    requestAnimationFrame(frame);
    if (!engine) return;
    engine.tick(clock());
    state = engine.snapshot();
    if (currentScreen === 'game') renderGame(state);
  }

  function initialise() {
    for (const img of document.querySelectorAll('img[data-asset]')) {
      const src = assetSrc(img.dataset.asset);
      if (src) img.src = src;
    }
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

    syncSetup();
    updateFullscreenLabels();

    if (TEST_CLOCK) {
      window.__castleDebug = {
        state: function () { return engine ? engine.snapshot() : { phase: 'setup' }; },
        clockNow: function () { return testNow; },
        scope: function () { return Object.assign({}, scope); },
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
