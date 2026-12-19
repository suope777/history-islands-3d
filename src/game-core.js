(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CastleCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const WALL_MAX = 40;
  const MATCH_MS = 240000;
  const COUNTDOWN_MS = 2400;
  const TIER_SELECT_MS = 3000;
  const REVEAL_MS = 2000;
  const BATTLE_MS = 2000;
  const COOLDOWN_MS = 3000;
  const TIER_KEYS = ['steady', 'assault', 'raid'];
  const SIDES = ['red', 'blue'];

  const TIERS = {
    steady: { key: 'steady', label: '稳守', seconds: 20, unit: '盾兵', hp: 12, atk: 4, glyph: '盾' },
    assault: { key: 'assault', label: '强攻', seconds: 14, unit: '骑兵', hp: 20, atk: 7, glyph: '骑' },
    raid: { key: 'raid', label: '奇袭', seconds: 9, unit: '冲车', hp: 30, atk: 12, glyph: '车' },
  };

  /* ------------------------------------------------------------------ */
  /* 纯规则：战斗、选项顺序、题库与范围                                  */
  /* ------------------------------------------------------------------ */

  function battleOutcome(redTier, blueTier) {
    const red = redTier && TIERS[redTier] ? TIERS[redTier] : null;
    const blue = blueTier && TIERS[blueTier] ? TIERS[blueTier] : null;
    const units = {
      red: { tier: red ? redTier : null, hp: red ? red.hp : 0, remaining: red ? red.hp : 0 },
      blue: { tier: blue ? blueTier : null, hp: blue ? blue.hp : 0, remaining: blue ? blue.hp : 0 },
    };
    if (!red && !blue) {
      return { mode: 'none', survivor: null, damage: { red: 0, blue: 0 }, units, ticks: [] };
    }
    if (!red || !blue) {
      const survivor = red ? 'red' : 'blue';
      const attacker = red || blue;
      const damage = { red: red ? 0 : attacker.atk, blue: blue ? 0 : attacker.atk };
      const ticks = [{ redHp: units.red.remaining, blueHp: units.blue.remaining }];
      return { mode: 'solo', survivor, damage, units, ticks };
    }
    let redHp = red.hp;
    let blueHp = blue.hp;
    const ticks = [];
    while (redHp > 0 && blueHp > 0) {
      redHp = Math.max(0, redHp - blue.atk);
      blueHp = Math.max(0, blueHp - red.atk);
      ticks.push({ redHp, blueHp });
    }
    units.red.remaining = redHp;
    units.blue.remaining = blueHp;
    let survivor = null;
    const damage = { red: 0, blue: 0 };
    if (redHp > 0 && blueHp <= 0) {
      survivor = 'red';
      damage.blue = red.atk;
    } else if (blueHp > 0 && redHp <= 0) {
      survivor = 'blue';
      damage.red = blue.atk;
    }
    return { mode: 'duel', survivor, damage, units, ticks };
  }

  function shuffleInPlace(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /** 顺序数组里的数字是“题库 options 的下标”；0 = 正确项。 */
  function makeOptionOrders(rng) {
    const random = typeof rng === 'function' ? rng : Math.random;
    const red = shuffleInPlace([0, 1, 2, 3], random);
    const blue = shuffleInPlace([0, 1, 2, 3], random);
    const redPos = red.indexOf(0);
    let bluePos = blue.indexOf(0);
    if (redPos === bluePos) {
      const choices = [0, 1, 2, 3].filter((i) => i !== bluePos);
      const swapAt = choices[Math.floor(random() * choices.length)];
      blue[bluePos] = blue[swapAt];
      blue[swapAt] = 0;
      bluePos = blue.indexOf(0);
    }
    return { red, blue };
  }

  function prepareBank(bank) {
    if (!bank || typeof bank !== 'object') throw new Error('题库为空');
    const books = [];
    const questions = [];
    for (const key of Object.keys(bank)) {
      const raw = bank[key];
      if (!raw || !Array.isArray(raw.wm)) throw new Error('题库册别格式错误：' + key);
      const book = { key, name: raw.name, count: raw.wm.length, units: [] };
      const unitMap = new Map();
      raw.wm.forEach((q, i) => {
        if (!Array.isArray(q) || q.length !== 7) throw new Error('题目格式错误：' + key + ':' + i);
        const parts = String(q[6]).split('|');
        if (parts.length !== 6) throw new Error('元信息格式错误：' + key + ':' + i);
        const [unitId, lessonNo, unitName, lessonTitle, oldTitle, point] = parts;
        const item = {
          id: key + ':' + i,
          bookKey: key,
          bookName: raw.name,
          unitId,
          unitName,
          lessonNo,
          lessonTitle,
          oldTitle,
          point,
          src: q[5],
          stem: q[0],
          options: q.slice(1, 5).slice(),
          correctIndex: 0,
          metaRaw: q[6],
        };
        questions.push(item);
        let unit = unitMap.get(unitId);
        if (!unit) {
          unit = { id: unitId, name: unitName, lessons: [] };
          unitMap.set(unitId, unit);
          book.units.push(unit);
        }
        let lesson = unit.lessons.find((l) => l.no === lessonNo);
        if (!lesson) {
          lesson = { no: lessonNo, title: lessonTitle, count: 0 };
          unit.lessons.push(lesson);
        }
        lesson.count++;
      });
      books.push(book);
    }
    return { books, questions };
  }

  function parseUnitKey(value) {
    if (!value || value === 'all') return null;
    const p = String(value).split('/');
    if (p.length < 2) return null;
    return { book: p[0], id: p[1] };
  }

  function parseLessonKey(value) {
    if (!value || value === 'all') return null;
    const p = String(value).split('/');
    if (p.length < 3) return null;
    return { book: p[0], unit: p[1], no: p[2] };
  }

  function filterQuestions(index, scope) {
    const s = scope || {};
    let book = s.book || 'all';
    const unitKey = s.unit || 'all';
    const lessonKey = s.lesson || 'all';
    const lp = parseLessonKey(lessonKey);
    let up = parseUnitKey(unitKey);
    if (lp) {
      book = lp.book;
      up = { book: lp.book, id: lp.unit };
    } else if (up) {
      book = up.book;
    }
    return index.questions.filter((q) => {
      if (book !== 'all' && q.bookKey !== book) return false;
      if (lp) return q.unitId === lp.unit && q.lessonNo === lp.no;
      if (up) return q.unitId === up.id;
      return true;
    });
  }

  function scopeOptions(index, scope) {
    const s = scope || {};
    const bookKey = s.book || 'all';
    const unitKey = s.unit || 'all';
    const lessonKey = s.lesson || 'all';

    const books = [{ value: 'all', label: '全部六册' }];
    for (const b of index.books) books.push({ value: b.key, label: b.name });

    const units = [{ value: 'all', label: '全部单元' }];
    const booksForUnits = bookKey === 'all' ? index.books : index.books.filter((b) => b.key === bookKey);
    for (const b of booksForUnits) {
      for (const u of b.units) {
        units.push({
          value: b.key + '/' + u.id,
          label: bookKey === 'all' ? b.name + ' · ' + u.name : u.name,
        });
      }
    }

    const lessonParsed = parseLessonKey(lessonKey);
    const unitParsed = parseUnitKey(unitKey);
    let effectiveBook = bookKey;
    let effectiveUnitId = unitParsed ? unitParsed.id : null;
    if (lessonParsed) {
      effectiveBook = lessonParsed.book;
      effectiveUnitId = lessonParsed.unit;
    } else if (unitParsed) {
      effectiveBook = unitParsed.book;
    }

    const lessons = [{ value: 'all', label: '全部篇目' }];
    for (const b of index.books) {
      if (effectiveBook !== 'all' && b.key !== effectiveBook) continue;
      for (const u of b.units) {
        if (effectiveUnitId && u.id !== effectiveUnitId) continue;
        for (const l of u.lessons) {
          let label = l.title;
          if (bookKey === 'all' && unitKey === 'all' && lessonKey === 'all') {
            label = b.name + ' · ' + u.name + ' · ' + l.title;
          } else if (unitKey === 'all') {
            label = u.name + ' · ' + l.title;
          }
          lessons.push({ value: b.key + '/' + u.id + '/' + l.no, label });
        }
      }
    }

    const canonical = { book: bookKey, unit: unitKey, lesson: lessonKey };
    const questions = filterQuestions(index, canonical);
    return { books, units, lessons, questions, count: questions.length };
  }

  function applyBookSelection(scope, value) {
    return { book: value || 'all', unit: 'all', lesson: 'all' };
  }

  function applyUnitSelection(scope, value) {
    const s = scope || {};
    if (!value || value === 'all') {
      return { book: s.book || 'all', unit: 'all', lesson: 'all' };
    }
    const p = String(value).split('/');
    if (p.length < 2) return { book: s.book || 'all', unit: s.unit || 'all', lesson: s.lesson || 'all' };
    return { book: p[0], unit: value, lesson: 'all' };
  }

  function applyLessonSelection(scope, value) {
    const s = scope || {};
    if (!value || value === 'all') {
      return { book: s.book || 'all', unit: s.unit || 'all', lesson: 'all' };
    }
    const p = String(value).split('/');
    if (p.length < 3) return { book: s.book || 'all', unit: s.unit || 'all', lesson: s.lesson || 'all' };
    return { book: p[0], unit: p[0] + '/' + p[1], lesson: value };
  }

  function createDeck(pool, rng) {
    const source = Array.isArray(pool) ? pool.slice() : [];
    const random = typeof rng === 'function' ? rng : Math.random;
    let deck = [];
    let pos = 0;
    let lastKey = null;

    function keyOf(item) {
      if (item && typeof item === 'object' && item.id !== undefined) return item.id;
      return item;
    }

    function reshuffle(avoidKey) {
      deck = source.slice();
      shuffleInPlace(deck, random);
      if (deck.length > 1 && avoidKey !== null && keyOf(deck[0]) === avoidKey) {
        const j = 1 + Math.floor(random() * (deck.length - 1));
        const tmp = deck[0];
        deck[0] = deck[j];
        deck[j] = tmp;
      }
      pos = 0;
    }

    reshuffle(null);

    return {
      next() {
        if (source.length === 0) return null;
        if (pos >= deck.length) reshuffle(lastKey);
        const item = deck[pos++];
        lastKey = keyOf(item);
        return item;
      },
      reset() {
        lastKey = null;
        reshuffle(null);
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /* 对局引擎                                                            */
  /* ------------------------------------------------------------------ */

  function emptySide() {
    return {
      tier: null,
      tierChosen: false,
      tierWasAuto: false,
      submitted: false,
      timedOut: false,
      correct: null,
      answerPosition: null,
      answeredAt: null,
    };
  }

  function newStats() {
    return {
      red: { correct: 0, wrong: 0, timeout: 0 },
      blue: { correct: 0, wrong: 0, timeout: 0 },
    };
  }

  function copyStats(stats) {
    return {
      red: { correct: stats.red.correct, wrong: stats.red.wrong, timeout: stats.red.timeout },
      blue: { correct: stats.blue.correct, wrong: stats.blue.wrong, timeout: stats.blue.timeout },
    };
  }

  function createEngine(options) {
    const opts = options || {};
    const pool = Array.isArray(opts.pool) ? opts.pool : [];
    const clock = typeof opts.clock === 'function'
      ? opts.clock
      : (typeof performance !== 'undefined' && performance.now ? () => performance.now() : () => Date.now());
    const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
    // 3D 版不设选档倒计时，必须双方主动选完才开答；默认保留旧版的 3 秒自动稳守。
    const tierTimer = opts.tierTimer !== false;
    const deck = createDeck(pool, rng);

    let initialNow = Number(clock());
    if (!Number.isFinite(initialNow)) initialNow = 0;

    let state = {
      phase: 'setup',
      revision: 0,
      now: initialNow,
      wall: { red: WALL_MAX, blue: WALL_MAX },
      stats: newStats(),
      roundNo: 0,
      round: null,
      sides: { red: emptySide(), blue: emptySide() },
      battle: null,
      result: null,
      match: { startedAt: null, endsAt: null },
      countdownEndsAt: null,
      tierSelectEndsAt: null,
      answerDeadline: { red: null, blue: null },
      revealEndsAt: null,
      nextCooldown: { red: false, blue: false },
      cooldownUntil: { red: 0, blue: 0 },
      cooling: { red: false, blue: false },
      pendingOutcome: null,
    };

    function bump() { state.revision++; }

    function currentClock() {
      const n = Number(clock());
      return Number.isFinite(n) && n > state.now ? n : state.now;
    }

    function resetMatches() {
      state.wall = { red: WALL_MAX, blue: WALL_MAX };
      state.stats = newStats();
      state.roundNo = 0;
      state.round = null;
      state.sides = { red: emptySide(), blue: emptySide() };
      state.battle = null;
      state.result = null;
      state.match = { startedAt: null, endsAt: null };
      state.countdownEndsAt = null;
      state.tierSelectEndsAt = null;
      state.answerDeadline = { red: null, blue: null };
      state.revealEndsAt = null;
      state.nextCooldown = { red: false, blue: false };
      state.cooldownUntil = { red: 0, blue: 0 };
      state.cooling = { red: false, blue: false };
      state.pendingOutcome = null;
    }

    function buildRound(question, no) {
      if (!question) throw new Error('题池已空');
      const orders = makeOptionOrders(rng);
      const options = {};
      const correctPosition = {};
      for (const side of SIDES) {
        options[side] = orders[side].map((i) => question.options[i]);
        correctPosition[side] = orders[side].indexOf(0);
      }
      return {
        no,
        q: question,
        source: question.src,
        meta: {
          unitId: question.unitId,
          unitName: question.unitName,
          lessonNo: question.lessonNo,
          lessonTitle: question.lessonTitle,
          oldTitle: question.oldTitle,
          point: question.point,
        },
        options,
        optionOrder: { red: orders.red.slice(), blue: orders.blue.slice() },
        correctPosition,
      };
    }

    function startRound(no, at) {
      state.phase = 'tierSelect';
      state.roundNo = no;
      state.round = buildRound(deck.next(), no);
      state.sides = { red: emptySide(), blue: emptySide() };
      state.tierSelectEndsAt = tierTimer ? at + TIER_SELECT_MS : null;
      state.answerDeadline = { red: null, blue: null };
      state.revealEndsAt = null;
      state.battle = null;
      state.result = null;
      state.pendingOutcome = null;
      state.cooling = { red: false, blue: false };
      bump();
    }

    function beginAnswer(at) {
      for (const side of SIDES) {
        const s = state.sides[side];
        if (!s.tierChosen) {
          s.tier = 'steady';
          s.tierChosen = true;
          s.tierWasAuto = true;
        }
      }
      state.phase = 'answer';
      for (const side of SIDES) {
        const s = state.sides[side];
        state.answerDeadline[side] = at + TIERS[s.tier].seconds * 1000;
        if (state.nextCooldown[side]) {
          state.cooldownUntil[side] = at + COOLDOWN_MS;
          state.cooling[side] = true;
        } else {
          state.cooldownUntil[side] = at;
          state.cooling[side] = false;
        }
      }
      state.nextCooldown = { red: false, blue: false };
      bump();
    }

    function beginReveal(at) {
      state.phase = 'reveal';
      state.revealEndsAt = at + REVEAL_MS;
      for (const side of SIDES) {
        const s = state.sides[side];
        if (s.timedOut) {
          s.correct = false;
          state.stats[side].timeout++;
        } else if (s.submitted) {
          s.correct = s.answerPosition === state.round.correctPosition[side];
          state.stats[side][s.correct ? 'correct' : 'wrong']++;
        } else {
          // Defensive: a round should always end with every side submitted or timed out.
          s.timedOut = true;
          s.correct = false;
          state.stats[side].timeout++;
        }
        state.nextCooldown[side] = !s.correct;
        state.cooling[side] = false;
      }
      const redTier = state.sides.red.correct ? state.sides.red.tier : null;
      const blueTier = state.sides.blue.correct ? state.sides.blue.tier : null;
      state.pendingOutcome = battleOutcome(redTier, blueTier);
      bump();
    }

    function endMatch(reason) {
      const wall = { red: state.wall.red, blue: state.wall.blue };
      let winner = 'draw';
      if (wall.red <= 0 && wall.blue <= 0) winner = 'draw';
      else if (wall.red <= 0) winner = 'blue';
      else if (wall.blue <= 0) winner = 'red';
      else if (wall.red > wall.blue) winner = 'red';
      else if (wall.blue > wall.red) winner = 'blue';
      state.result = {
        winner,
        reason,
        wall,
        stats: copyStats(state.stats),
        rounds: state.roundNo,
      };
      state.phase = 'result';
      bump();
    }

    function finishRound(at) {
      if (state.battle) {
        state.wall.red = Math.max(0, state.wall.red - state.battle.damage.red);
        state.wall.blue = Math.max(0, state.wall.blue - state.battle.damage.blue);
      }
      if (state.wall.red <= 0 || state.wall.blue <= 0) {
        endMatch('breach');
        return;
      }
      if (at >= state.match.endsAt) {
        endMatch('time');
        return;
      }
      startRound(state.roundNo + 1, at);
    }

    function tick(nowArg) {
      let now = Number(nowArg);
      if (!Number.isFinite(now)) now = state.now;
      if (now < state.now) now = state.now;
      state.now = now;
      let guard = 0;
      while (guard++ < 1000) {
        if (state.phase === 'answer') {
          for (const side of SIDES) {
            if (state.cooling[side] && now >= state.cooldownUntil[side]) {
              state.cooling[side] = false;
              bump();
            }
          }
        }

        if (state.phase === 'countdown') {
          if (now < state.countdownEndsAt) break;
          const at = state.countdownEndsAt;
          state.match.startedAt = at;
          state.match.endsAt = at + MATCH_MS;
          startRound(1, at);
          continue;
        }

        if (state.phase === 'tierSelect') {
          const matchEnd = state.match.endsAt;
          if (!tierTimer) {
            if (matchEnd != null && now >= matchEnd) {
              endMatch('time');
            }
            break;
          }
          if (matchEnd <= state.tierSelectEndsAt) {
            if (now < matchEnd) break;
            endMatch('time');
            break;
          }
          if (now < state.tierSelectEndsAt) break;
          let auto = false;
          for (const side of SIDES) {
            const s = state.sides[side];
            if (!s.tierChosen) {
              s.tier = 'steady';
              s.tierChosen = true;
              s.tierWasAuto = true;
              auto = true;
            }
          }
          if (auto) bump();
          beginAnswer(state.tierSelectEndsAt);
          continue;
        }

        if (state.phase === 'answer') {
          const unfinished = SIDES.filter((side) => !state.sides[side].submitted && !state.sides[side].timedOut);
          if (unfinished.length === 0) {
            beginReveal(now);
            continue;
          }
          let earliest = Infinity;
          for (const side of unfinished) earliest = Math.min(earliest, state.answerDeadline[side]);
          const matchEnd = state.match.endsAt;
          if (matchEnd <= earliest && now >= matchEnd) {
            for (const side of unfinished) state.sides[side].timedOut = true;
            bump();
            beginReveal(matchEnd);
            continue;
          }
          if (now < earliest) break;
          let any = false;
          for (const side of unfinished) {
            if (state.answerDeadline[side] === earliest) {
              state.sides[side].timedOut = true;
              any = true;
            }
          }
          if (any) bump();
          const left = SIDES.filter((side) => !state.sides[side].submitted && !state.sides[side].timedOut);
          if (left.length === 0) beginReveal(earliest);
          continue;
        }

        if (state.phase === 'reveal') {
          if (now < state.revealEndsAt) break;
          const at = state.revealEndsAt;
          if (!state.pendingOutcome || state.pendingOutcome.mode === 'none') {
            finishRound(at);
          } else {
            state.battle = Object.assign({}, state.pendingOutcome, {
              startedAt: at,
              endsAt: at + BATTLE_MS,
            });
            state.phase = 'battle';
            bump();
          }
          continue;
        }

        if (state.phase === 'battle') {
          if (now < state.battle.endsAt) break;
          finishRound(state.battle.endsAt);
          continue;
        }

        break;
      }
    }

    function sideSnapshot(side) {
      const s = state.sides[side];
      const deadline = state.answerDeadline[side];
      let remaining = 0;
      if (deadline != null) {
        if (s.submitted) remaining = Math.max(0, deadline - s.answeredAt);
        else if (s.timedOut) remaining = 0;
        else if (state.phase === 'answer') remaining = Math.max(0, deadline - state.now);
      }
      const cooling = state.phase === 'answer' && state.cooling[side];
      const cooldownRemainingMs = cooling ? Math.max(0, state.cooldownUntil[side] - state.now) : 0;
      const canAnswer = state.phase === 'answer' && deadline != null &&
        !s.submitted && !s.timedOut && state.now >= state.cooldownUntil[side] && state.now < deadline;
      return {
        tier: s.tier,
        tierChosen: s.tierChosen,
        tierWasAuto: s.tierWasAuto,
        submitted: s.submitted,
        timedOut: s.timedOut,
        correct: s.correct,
        answerPosition: s.answerPosition,
        answerRemainingMs: remaining,
        cooldownRemainingMs,
        canChooseTier: state.phase === 'tierSelect' && !s.tierChosen,
        canAnswer,
      };
    }

    function phaseEndsAt() {
      if (state.phase === 'countdown') return state.countdownEndsAt;
      if (state.phase === 'tierSelect') {
        if (!tierTimer) return state.match.endsAt;
        return state.match.endsAt != null ? Math.min(state.tierSelectEndsAt, state.match.endsAt) : state.tierSelectEndsAt;
      }
      if (state.phase === 'answer') {
        const unfinished = SIDES.filter((side) => !state.sides[side].submitted && !state.sides[side].timedOut);
        if (unfinished.length === 0) return state.match.endsAt;
        let latest = 0;
        for (const side of unfinished) latest = Math.max(latest, state.answerDeadline[side]);
        return Math.min(latest, state.match.endsAt);
      }
      if (state.phase === 'reveal') return state.revealEndsAt;
      if (state.phase === 'battle') return state.battle.endsAt;
      return null;
    }

    function snapshot() {
      let remainingMs = MATCH_MS;
      if (state.match.endsAt != null) remainingMs = Math.max(0, state.match.endsAt - state.now);
      return {
        phase: state.phase,
        revision: state.revision,
        roundNo: state.roundNo,
        now: state.now,
        wall: { red: state.wall.red, blue: state.wall.blue },
        stats: copyStats(state.stats),
        match: {
          startedAt: state.match.startedAt,
          endsAt: state.match.endsAt,
          remainingMs,
        },
        round: state.round,
        sides: { red: sideSnapshot('red'), blue: sideSnapshot('blue') },
        battle: state.battle,
        result: state.result,
        phaseEndsAt: phaseEndsAt(),
      };
    }

    function start() {
      if (state.phase !== 'setup' || pool.length === 0) return false;
      state.now = currentClock();
      deck.reset();
      resetMatches();
      state.phase = 'countdown';
      state.countdownEndsAt = state.now + COUNTDOWN_MS;
      bump();
      return true;
    }

    function restart() {
      if (pool.length === 0) return false;
      state.now = currentClock();
      deck.reset();
      resetMatches();
      state.phase = 'countdown';
      state.countdownEndsAt = state.now + COUNTDOWN_MS;
      bump();
      return true;
    }

    function abort() {
      state.now = currentClock();
      resetMatches();
      state.phase = 'setup';
      bump();
      return true;
    }

    function chooseTier(side, key) {
      tick(clock());
      const s = state.sides[side];
      if (state.phase !== 'tierSelect' || !s) return false;
      if (s.tierChosen || !Object.prototype.hasOwnProperty.call(TIERS, key)) return false;
      s.tier = key;
      s.tierChosen = true;
      s.tierWasAuto = false;
      bump();
      if (state.sides.red.tierChosen && state.sides.blue.tierChosen) beginAnswer(state.now);
      return true;
    }

    function submitAnswer(side, pos) {
      tick(clock());
      const s = state.sides[side];
      if (state.phase !== 'answer' || !s || s.submitted || s.timedOut) return false;
      const n = Number(pos);
      if (!Number.isInteger(n) || n < 0 || n > 3) return false;
      if (state.now < state.cooldownUntil[side]) return false;
      if (state.now >= state.answerDeadline[side]) return false;
      s.submitted = true;
      s.answerPosition = n;
      s.answeredAt = state.now;
      bump();
      const allDone = SIDES.every((k) => state.sides[k].submitted || state.sides[k].timedOut);
      if (allDone) beginReveal(state.now);
      return true;
    }

    return {
      snapshot,
      tick,
      start,
      restart,
      abort,
      chooseTier,
      submitAnswer,
    };
  }

  return {
    WALL_MAX,
    MATCH_MS,
    COUNTDOWN_MS,
    TIER_SELECT_MS,
    REVEAL_MS,
    BATTLE_MS,
    COOLDOWN_MS,
    TIER_KEYS,
    TIERS,
    battleOutcome,
    makeOptionOrders,
    prepareBank,
    filterQuestions,
    scopeOptions,
    applyBookSelection,
    applyUnitSelection,
    applyLessonSelection,
    createDeck,
    createEngine,
  };
});
