'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/game-core.js');
const bank = require('../src/bank.json');

const { createEngine, prepareBank, TIERS } = core;
const index = prepareBank(bank);
const POOL = index.questions.slice(0, 12);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function harness(seed = 1, pool = POOL) {
  let t = 0;
  const engine = createEngine({ pool, clock: () => t, rng: mulberry32(seed) });
  return {
    engine,
    now: () => t,
    snap() { return engine.snapshot(); },
    go(ms) {
      assert.ok(ms >= 0, '时间不能倒流');
      t += ms;
      engine.tick(t);
      return engine.snapshot();
    },
  };
}

function toFirstRound(h) {
  assert.equal(h.engine.start(), true);
  h.go(2400);
  const s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 1);
  return s;
}

test('开局：setup → countdown → 2.4 秒后 tierSelect，4:00 从倒数结束起算', () => {
  const h = harness(2);
  let s = h.snap();
  assert.equal(s.phase, 'setup');
  assert.equal(s.roundNo, 0);
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  assert.deepEqual(s.stats, { red: { correct: 0, wrong: 0, timeout: 0 }, blue: { correct: 0, wrong: 0, timeout: 0 } });
  assert.equal(s.round, null);
  assert.equal(s.result, null);

  const r0 = s.revision;
  assert.equal(h.engine.start(), true);
  s = h.snap();
  assert.equal(s.phase, 'countdown');
  assert.ok(s.revision > r0);
  assert.equal(h.engine.start(), false, 'countdown 中不能再次开始');
  assert.equal(s.match.startedAt, null);

  h.go(2399);
  s = h.snap();
  assert.equal(s.phase, 'countdown');
  assert.equal(s.roundNo, 0);

  h.go(1);
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 1);
  assert.equal(s.match.startedAt, 2400);
  assert.equal(s.match.endsAt, 242400);
  assert.equal(s.match.remainingMs, 240000);
  assert.equal(s.round.no, 1);
  assert.equal(s.round.q.id, s.round.q.id);
  assert.equal(s.round.options.red.length, 4);
  assert.equal(s.round.options.blue.length, 4);
  assert.deepEqual([...s.round.options.red].sort(), [...s.round.options.blue].sort(), '同一组四选项');
  assert.notEqual(s.round.correctPosition.red, s.round.correctPosition.blue, '正确位置左右不同');
  assert.equal(s.sides.red.canChooseTier, true);
  assert.equal(s.sides.blue.canChooseTier, true);
  assert.equal(s.sides.red.canAnswer, false);
  assert.equal(s.sides.red.correct, null);

  const empty = createEngine({ pool: [], clock: () => 0 });
  assert.equal(empty.start(), false, '空题池不能开始');
  assert.equal(empty.snapshot().phase, 'setup');
});

test('选档：先选不公开不亮档、重复/非法输入被拒且不涨 revision；双方选完立刻作答；3 秒自动稳守', () => {
  const h = harness(3);
  toFirstRound(h);
  let s = h.snap();
  const rev0 = s.revision;

  assert.equal(h.engine.chooseTier('red', 'raid'), true);
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.sides.red.tierChosen, true);
  assert.equal(s.sides.red.tier, 'raid');
  assert.equal(s.sides.red.tierWasAuto, false);
  assert.equal(s.sides.red.canChooseTier, false);
  assert.equal(s.sides.blue.canChooseTier, true);
  assert.equal(s.sides.blue.tierChosen, false);
  assert.equal(s.revision, rev0 + 1);

  assert.equal(h.engine.chooseTier('red', 'assault'), false, '同侧不能选第二次');
  assert.equal(h.engine.chooseTier('purple', 'steady'), false);
  assert.equal(h.engine.chooseTier('blue', 'warp'), false);
  s = h.snap();
  assert.equal(s.revision, rev0 + 1, '被拒的输入不增加 revision');

  h.go(1000);
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.revision, rev0 + 1, '没有事件发生的 tick 不增加 revision');
  // 在选档阶段不能作答
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), false);

  assert.equal(h.engine.chooseTier('blue', 'assault'), true);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.roundNo, 1);
  assert.equal(s.sides.red.tier, 'raid');
  assert.equal(s.sides.blue.tier, 'assault');
  assert.equal(s.sides.red.tierWasAuto, false);
  assert.equal(s.sides.blue.tierWasAuto, false);
  assert.equal(s.sides.red.answerRemainingMs, 9000);
  assert.equal(s.sides.blue.answerRemainingMs, 14000);
  assert.equal(s.sides.red.canAnswer, true);
  assert.equal(s.sides.blue.canAnswer, true);
  assert.equal(s.phaseEndsAt, 3400 + 14000, '下一事件是较晚结束的蓝方截止时间');

  // 一方选完后 3 秒到：未选方按稳守自动补齐，并进入作答
  const h2 = harness(4);
  toFirstRound(h2);
  assert.equal(h2.engine.chooseTier('red', 'assault'), true);
  h2.go(2999);
  s = h2.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.sides.blue.tierChosen, false);
  h2.go(1);
  s = h2.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.tier, 'assault');
  assert.equal(s.sides.red.tierWasAuto, false);
  assert.equal(s.sides.blue.tier, 'steady');
  assert.equal(s.sides.blue.tierWasAuto, true);
  assert.equal(s.sides.blue.tierChosen, true);
  assert.equal(s.sides.red.answerRemainingMs, 14000);
  assert.equal(s.sides.blue.answerRemainingMs, 20000);

  // 双方都不选：两人都按稳守
  const h3 = harness(5);
  toFirstRound(h3);
  h3.go(3000);
  s = h3.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.tier, 'steady');
  assert.equal(s.sides.blue.tier, 'steady');
  assert.equal(s.sides.red.tierWasAuto, true);
  assert.equal(s.sides.blue.tierWasAuto, true);
  assert.equal(s.sides.red.answerRemainingMs, 20000);
});

test('作答锁定：只认第一次，提交后剩余时间冻结、对错不提前揭晓；对方超时后才统一进入 reveal', () => {
  const h = harness(6);
  toFirstRound(h);
  assert.equal(h.engine.chooseTier('red', 'steady'), true);
  assert.equal(h.engine.chooseTier('blue', 'steady'), true); // 作答从 t=2400 开始
  let s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.answerRemainingMs, 20000);
  assert.equal(s.sides.red.correct, null);
  assert.equal(s.sides.blue.correct, null);

  // 非法位置被拒
  assert.equal(h.engine.submitAnswer('blue', 4), false);
  assert.equal(h.engine.submitAnswer('red', -1), false);
  assert.equal(h.engine.submitAnswer('blue', 1.5), false);
  assert.equal(h.snap().sides.blue.submitted, false);

  h.go(600); // t=3000
  s = h.snap();
  const redWrong = (s.round.correctPosition.red + 1) % 4;
  assert.equal(h.engine.submitAnswer('red', redWrong), true);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.submitted, true);
  assert.equal(s.sides.red.answerPosition, redWrong);
  assert.equal(s.sides.red.answerRemainingMs, 19400);
  assert.equal(s.sides.red.correct, null, '另一方没答完前不显示对错');
  assert.equal(s.sides.red.canAnswer, false);
  assert.equal(s.sides.blue.canAnswer, true);
  assert.deepEqual(s.stats.red, { correct: 0, wrong: 0, timeout: 0 }, '揭晓前不记统计');

  const rev = s.revision;
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), false, '不能改选');
  s = h.snap();
  assert.equal(s.revision, rev);
  assert.equal(s.sides.red.answerPosition, redWrong);

  h.go(100); // t=3100
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.answerRemainingMs, 19400, '提交后本侧倒计时冻结');
  assert.equal(s.sides.blue.answerRemainingMs, 19300, '另一侧继续走');
  assert.equal(s.sides.blue.canAnswer, true);

  assert.equal(h.engine.submitAnswer('blue', s.round.correctPosition.blue), true);
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  assert.equal(s.sides.red.correct, false);
  assert.equal(s.sides.blue.correct, true);
  assert.deepEqual(s.stats, {
    red: { correct: 0, wrong: 1, timeout: 0 },
    blue: { correct: 1, wrong: 0, timeout: 0 },
  });

  // 超时路径：红方提交后，蓝方到点超时 → 立即进入 reveal
  const h2 = harness(7);
  toFirstRound(h2);
  assert.equal(h2.engine.chooseTier('red', 'steady'), true);
  assert.equal(h2.engine.chooseTier('blue', 'steady'), true);
  h2.go(600); // t=3000
  let t = h2.snap();
  assert.equal(h2.engine.submitAnswer('red', t.round.correctPosition.red), true);
  h2.go(19400); // t=22400 = 蓝方截止时间
  t = h2.snap();
  assert.equal(t.phase, 'reveal');
  assert.equal(t.sides.blue.timedOut, true);
  assert.equal(t.sides.blue.canAnswer, false);
  assert.equal(t.sides.blue.answerRemainingMs, 0);
  assert.equal(t.sides.red.correct, true);
  assert.equal(t.sides.blue.correct, false);
  assert.equal(t.sides.red.answerRemainingMs, 19400);
  assert.deepEqual(t.stats.red, { correct: 1, wrong: 0, timeout: 0 });
  assert.deepEqual(t.stats.blue, { correct: 0, wrong: 0, timeout: 1 });
  assert.equal(h2.engine.submitAnswer('blue', t.round.correctPosition.blue), false);
});

test('揭晓与交锋：2 秒揭晓 → 2 秒交锋 → 结束后才扣血；双方都错跳过交锋；单方答对为 solo', () => {
  const h = harness(8);
  toFirstRound(h);
  assert.equal(h.engine.chooseTier('red', 'raid'), true);
  assert.equal(h.engine.chooseTier('blue', 'assault'), true); // t=2400
  h.go(100); // t=2500
  let s = h.snap();
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);
  assert.equal(h.engine.submitAnswer('blue', s.round.correctPosition.blue), true);
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  assert.equal(s.battle, null);
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  assert.equal(s.sides.red.correct, true);
  assert.equal(s.sides.blue.correct, true);
  assert.deepEqual([s.stats.red.correct, s.stats.blue.correct], [1, 1]);

  h.go(1999);
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  h.go(1); // t=4500
  s = h.snap();
  assert.equal(s.phase, 'battle');
  assert.equal(s.battle.mode, 'duel');
  assert.equal(s.battle.survivor, 'red');
  assert.deepEqual(s.battle.damage, { red: 0, blue: 12 });
  assert.equal(s.battle.units.red.remaining, 16);
  assert.equal(s.battle.units.blue.remaining, 0);
  assert.deepEqual(s.wall, { red: 40, blue: 40 }, '动画开始时不提前扣血');
  assert.equal(s.battle.startedAt, 4500);
  assert.equal(s.battle.endsAt, 6500);
  assert.equal(s.phaseEndsAt, 6500);

  h.go(1999);
  s = h.snap();
  assert.equal(s.phase, 'battle');
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  h.go(1); // t=6500
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 2);
  assert.deepEqual(s.wall, { red: 40, blue: 28 }, '交锋结束瞬间扣城血，随后开下一题');
  assert.equal(s.battle, null, '兵不跨回合保留');
  assert.deepEqual(s.sides.red, {
    tier: null, tierChosen: false, tierWasAuto: false, submitted: false, timedOut: false,
    correct: null, answerPosition: null, answerRemainingMs: 0, cooldownRemainingMs: 0,
    canChooseTier: true, canAnswer: false,
  });
  assert.equal(s.round.no, 2);
  assert.deepEqual(s.stats.red, { correct: 1, wrong: 0, timeout: 0 });

  // 双方都错：reveal 结束直接下一题，不进入 battle 动画，城墙不变
  const h2 = harness(9);
  toFirstRound(h2);
  assert.equal(h2.engine.chooseTier('red', 'steady'), true);
  assert.equal(h2.engine.chooseTier('blue', 'steady'), true);
  s = h2.snap();
  assert.equal(h2.engine.submitAnswer('red', (s.round.correctPosition.red + 1) % 4), true);
  assert.equal(h2.engine.submitAnswer('blue', (s.round.correctPosition.blue + 1) % 4), true);
  s = h2.snap();
  assert.equal(s.phase, 'reveal');
  h2.go(2000);
  s = h2.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 2);
  assert.equal(s.battle, null);
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  assert.deepEqual(s.stats.red, { correct: 0, wrong: 1, timeout: 0 });
  assert.deepEqual(s.stats.blue, { correct: 0, wrong: 1, timeout: 0 });

  // 单方答对：steady 的 4 点撞城
  const h3 = harness(10);
  toFirstRound(h3);
  assert.equal(h3.engine.chooseTier('red', 'steady'), true);
  assert.equal(h3.engine.chooseTier('blue', 'steady'), true);
  s = h3.snap();
  assert.equal(h3.engine.submitAnswer('red', s.round.correctPosition.red), true);
  assert.equal(h3.engine.submitAnswer('blue', (s.round.correctPosition.blue + 1) % 4), true);
  h3.go(2000); // reveal -> battle
  s = h3.snap();
  assert.equal(s.phase, 'battle');
  assert.equal(s.battle.mode, 'solo');
  assert.equal(s.battle.survivor, 'red');
  assert.deepEqual(s.battle.damage, { red: 0, blue: 4 });
  h3.go(2000);
  s = h3.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.deepEqual(s.wall, { red: 40, blue: 36 });
});

test('答错冷却：只锁下一题作答前 3 秒，不影响选档；答题截止不延长；冷却结束解锁一次', () => {
  const h = harness(11);
  toFirstRound(h);
  assert.equal(h.engine.chooseTier('red', 'steady'), true);
  assert.equal(h.engine.chooseTier('blue', 'steady'), true);
  let s = h.snap();
  h.go(100); // t=2500
  s = h.snap();
  assert.equal(h.engine.submitAnswer('red', (s.round.correctPosition.red + 1) % 4), true);
  h.go(100); // t=2600
  s = h.snap();
  assert.equal(h.engine.submitAnswer('blue', s.round.correctPosition.blue), true);
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  assert.equal(s.sides.red.correct, false);
  assert.equal(s.sides.blue.correct, true);
  h.go(2000); // t=4600 battle
  s = h.snap();
  assert.equal(s.phase, 'battle');
  h.go(2000); // t=6600 next tierSelect
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 2);
  assert.deepEqual(s.wall, { red: 36, blue: 40 }, '蓝方稳守答对，红城 −4');
  assert.equal(s.sides.red.canChooseTier, true, '选档前不会被冷却锁住');

  assert.equal(h.engine.chooseTier('red', 'raid'), true, '冷却中仍能选奇袭');
  assert.equal(h.engine.chooseTier('blue', 'steady'), true);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.cooldownRemainingMs, 3000);
  assert.equal(s.sides.red.canAnswer, false);
  assert.equal(s.sides.red.answerRemainingMs, 9000);
  assert.equal(s.sides.blue.cooldownRemainingMs, 0);
  assert.equal(s.sides.blue.canAnswer, true);
  assert.equal(s.sides.blue.answerRemainingMs, 20000);

  h.go(2999); // t=9599
  s = h.snap();
  assert.equal(s.sides.red.canAnswer, false);
  assert.equal(s.sides.red.cooldownRemainingMs, 1);
  assert.equal(s.sides.red.answerRemainingMs, 6001);
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), false, '冷却中点击无效');

  h.go(1); // t=9600
  s = h.snap();
  assert.equal(s.sides.red.cooldownRemainingMs, 0);
  assert.equal(s.sides.red.canAnswer, true);
  assert.equal(s.sides.red.answerRemainingMs, 6000, '冷却 3 秒后奇袭只剩 6 秒，不延期');
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);

  h.go(6000); // t=15600：红方自己的奇袭截止已到，但它已提交；蓝方稳守还没到点
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.submitted, true);
  assert.equal(s.sides.red.answerRemainingMs, 6000, '提交后剩余时间冻结');
  assert.equal(s.sides.blue.answerRemainingMs, 11000);
  assert.equal(s.sides.blue.canAnswer, true);

  h.go(11000); // t=26600 = 蓝方稳守截止
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  assert.equal(s.sides.red.correct, true);
  assert.equal(s.sides.blue.timedOut, true);
  assert.equal(s.sides.blue.correct, false);
  assert.equal(s.phaseEndsAt, 28600);
  assert.deepEqual(s.stats.red, { correct: 1, wrong: 1, timeout: 0 });
  assert.deepEqual(s.stats.blue, { correct: 1, wrong: 0, timeout: 1 });

  h.go(2000); // 28600 battle：红方 solo
  s = h.snap();
  assert.equal(s.phase, 'battle');
  assert.equal(s.battle.mode, 'solo');
  assert.equal(s.battle.survivor, 'red');
  h.go(2000); // 30600
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 3);
  assert.deepEqual(s.wall, { red: 36, blue: 28 });
});

test('双方超时：都冷却、无兵不扣血；下一题作答开始时两人都被锁 3 秒', () => {
  const h = harness(12);
  toFirstRound(h);
  h.go(3000); // 选档没人选 → 自动稳守，作答从 5400 开始
  let s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.canAnswer, true);
  h.go(20000); // t=25400 双方超时
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  assert.equal(s.sides.red.timedOut, true);
  assert.equal(s.sides.blue.timedOut, true);
  assert.deepEqual(s.stats.red, { correct: 0, wrong: 0, timeout: 1 });
  assert.deepEqual(s.stats.blue, { correct: 0, wrong: 0, timeout: 1 });
  h.go(2000); // t=27400，双方都无兵 → 直接下一题
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 2);
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  assert.equal(s.battle, null);
  assert.equal(h.engine.chooseTier('red', 'steady'), true);
  assert.equal(h.engine.chooseTier('blue', 'steady'), true);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.canAnswer, false);
  assert.equal(s.sides.blue.canAnswer, false);
  assert.equal(s.sides.red.cooldownRemainingMs, 3000);
  assert.equal(s.sides.blue.cooldownRemainingMs, 3000);
  h.go(3000);
  s = h.snap();
  assert.equal(s.sides.red.canAnswer, true);
  assert.equal(s.sides.blue.canAnswer, true);
});

test('自动稳守的空回合一直走到 4:00：未作答方在到点时超时，先揭晓再按血结算', () => {
  const h = harness(13);
  toFirstRound(h); // t=2400
  h.go(240000); // t=242400 = endsAt；空回合每轮 25 秒，正好第 10 轮作答中
  let s = h.snap();
  assert.equal(s.phase, 'reveal');
  assert.equal(s.roundNo, 10);
  assert.equal(s.result, null);
  assert.equal(s.match.remainingMs, 0);
  assert.equal(s.sides.red.timedOut, true);
  assert.equal(s.sides.blue.timedOut, true);
  assert.equal(s.sides.red.canAnswer, false);
  assert.deepEqual(s.stats.red, { correct: 0, wrong: 0, timeout: 10 });
  assert.deepEqual(s.stats.blue, { correct: 0, wrong: 0, timeout: 10 });
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  assert.equal(s.phaseEndsAt, 244400, '到点后仍要走完本回合揭晓');

  h.go(2000); // t=244400
  s = h.snap();
  assert.equal(s.phase, 'result');
  assert.equal(s.result.reason, 'time');
  assert.equal(s.result.winner, 'draw');
  assert.equal(s.result.rounds, 10);
  assert.deepEqual(s.result.wall, { red: 40, blue: 40 });
});

/**
 * 用 1 号轮延迟 d 毫秒提交红方答案来微调时间，再玩 58 个“双方稳守、同时答对”的瞬间回合：
 * 第 60 题在 238400+d 毫秒开始（match 结束于 242400）。
 */
function prepareRound60(h, delay) {
  let s = toFirstRound(h); // t=2400
  assert.equal(h.engine.chooseTier('red', 'steady'), true);
  assert.equal(h.engine.chooseTier('blue', 'steady'), true);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(h.engine.submitAnswer('blue', s.round.correctPosition.blue), true);
  h.go(delay);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  h.go(2000);
  s = h.snap();
  assert.equal(s.phase, 'battle');
  h.go(2000);
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 2);
  for (let round = 2; round < 60; round++) {
    assert.equal(s.phase, 'tierSelect');
    assert.equal(s.roundNo, round);
    assert.equal(h.engine.chooseTier('red', 'steady'), true);
    assert.equal(h.engine.chooseTier('blue', 'steady'), true);
    s = h.snap();
    assert.equal(s.phase, 'answer');
    assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);
    assert.equal(h.engine.submitAnswer('blue', s.round.correctPosition.blue), true);
    s = h.snap();
    assert.equal(s.phase, 'reveal');
    h.go(2000);
    s = h.snap();
    assert.equal(s.phase, 'battle');
    h.go(2000);
    s = h.snap();
  }
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 60);
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  return s;
}

test('4:00 落在选档阶段：不开始作答，直接按剩余城墙结算（同血平局）；restart/abort 全清但 revision 继续增长', () => {
  const h = harness(14);
  let s = prepareRound60(h, 2000);
  assert.equal(h.now(), 240400);
  h.go(2000); // 到 242400，此时第 60 题才过了 2 秒选档
  s = h.snap();
  assert.equal(s.phase, 'result');
  assert.equal(s.result.reason, 'time');
  assert.equal(s.result.winner, 'draw');
  assert.equal(s.result.rounds, 60);
  assert.deepEqual(s.result.wall, { red: 40, blue: 40 });
  assert.equal(h.now(), 242400);

  const rev = s.revision;
  assert.equal(h.engine.restart(), true);
  s = h.snap();
  assert.equal(s.phase, 'countdown');
  assert.equal(s.roundNo, 0);
  assert.equal(s.round, null);
  assert.equal(s.result, null);
  assert.equal(s.battle, null);
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  assert.deepEqual(s.stats.red, { correct: 0, wrong: 0, timeout: 0 });
  assert.equal(s.match.startedAt, null);
  assert.equal(s.match.remainingMs, 240000);
  assert.ok(s.revision > rev, 'restart 的 revision 接着增长');
  h.go(2399);
  assert.equal(h.snap().phase, 'countdown');
  h.go(1);
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 1, '再来一局从第 1 题重新开始');
  assert.ok(s.round && s.round.q);

  const beforeAbort = s.revision;
  assert.equal(h.engine.abort(), true);
  s = h.snap();
  assert.equal(s.phase, 'setup');
  assert.equal(s.round, null);
  assert.equal(s.roundNo, 0);
  assert.equal(s.result, null);
  assert.ok(s.revision > beforeAbort);
  assert.equal(h.engine.start(), true);
  assert.equal(h.snap().phase, 'countdown');
});

test('4:00 落在作答阶段：已提交答案有效、未提交按超时；照常揭晓、出兵、扣血后按时间结算', () => {
  const h = harness(15);
  let s = prepareRound60(h, 2000); // t=240400
  assert.equal(h.engine.chooseTier('red', 'raid'), true);
  assert.equal(h.engine.chooseTier('blue', 'steady'), true);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);
  h.go(2000); // t=242400 = 到点；蓝方稳守还没答
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  assert.equal(s.roundNo, 60);
  assert.equal(s.sides.red.submitted, true);
  assert.equal(s.sides.red.correct, true);
  assert.equal(s.sides.blue.timedOut, true);
  assert.equal(s.sides.blue.correct, false);
  assert.equal(s.sides.blue.canAnswer, false);
  assert.equal(s.result, null);

  h.go(2000); // 244400 → battle 开始
  s = h.snap();
  assert.equal(s.phase, 'battle');
  assert.equal(s.battle.mode, 'solo');
  assert.equal(s.battle.survivor, 'red');
  assert.deepEqual(s.battle.damage, { red: 0, blue: 12 });
  assert.deepEqual(s.wall, { red: 40, blue: 40 });

  h.go(2000); // 246400 → 交锋结束
  s = h.snap();
  assert.equal(s.phase, 'result');
  assert.equal(s.result.reason, 'time');
  assert.equal(s.result.winner, 'red');
  assert.equal(s.result.rounds, 60);
  assert.deepEqual(s.result.wall, { red: 40, blue: 28 });
});

test('4:00 落在交锋阶段：继续播完当前回合，伤害正常入账，然后比血结算', () => {
  const h = harness(16);
  let s = prepareRound60(h, 1500); // 第 60 题从 239900 开始
  assert.equal(h.now(), 239900);
  assert.equal(h.engine.chooseTier('red', 'raid'), true);
  assert.equal(h.engine.chooseTier('blue', 'assault'), true);
  s = h.snap();
  assert.equal(s.phase, 'answer');
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);
  assert.equal(h.engine.submitAnswer('blue', s.round.correctPosition.blue), true);
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  h.go(2000); // t=241900 → 进入 battle
  s = h.snap();
  assert.equal(s.phase, 'battle');
  assert.equal(s.battle.mode, 'duel');
  assert.equal(s.battle.survivor, 'red');
  assert.deepEqual(s.battle.damage, { red: 0, blue: 12 });
  assert.deepEqual(s.wall, { red: 40, blue: 40 });

  h.go(500); // t=242400，到点但交锋尚未播完
  s = h.snap();
  assert.equal(s.phase, 'battle');
  assert.equal(s.result, null);
  assert.equal(s.match.remainingMs, 0);
  assert.deepEqual(s.wall, { red: 40, blue: 40 });
  assert.equal(s.phaseEndsAt, 243900);

  h.go(1500); // t=243900，交锋结束
  s = h.snap();
  assert.equal(s.phase, 'result');
  assert.equal(s.result.reason, 'time');
  assert.equal(s.result.winner, 'red');
  assert.equal(s.result.rounds, 60);
  assert.deepEqual(s.result.wall, { red: 40, blue: 28 });
});

test('破城：红方连续 4 次奇袭答对，第 4 次交锋结束立刻蓝城归零并结算，不再开新题', () => {
  const h = harness(17);
  toFirstRound(h); // t=2400
  let s;
  for (let round = 1; round <= 4; round++) {
    s = h.snap();
    assert.equal(s.phase, 'tierSelect');
    assert.equal(s.roundNo, round);
    assert.equal(h.engine.chooseTier('red', 'raid'), true);
    assert.equal(h.engine.chooseTier('blue', 'raid'), true);
    s = h.snap();
    assert.equal(s.phase, 'answer');
    assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);
    // 蓝方选奇袭但一直不作答
    h.go(9000); // 蓝方奇袭 9 秒到点超时，立即进入 reveal
    s = h.snap();
    assert.equal(s.phase, 'reveal');
    assert.equal(s.sides.blue.timedOut, true);
    assert.equal(s.sides.red.correct, true);
    assert.equal(s.sides.blue.correct, false);
    h.go(2000);
    s = h.snap();
    assert.equal(s.phase, 'battle');
    assert.equal(s.battle.mode, 'solo');
    assert.equal(s.battle.damage.blue, 12);
    h.go(2000);
    s = h.snap();
    if (round < 4) {
      assert.equal(s.phase, 'tierSelect');
      assert.equal(s.wall.blue, 40 - 12 * round);
    }
  }
  assert.equal(s.phase, 'result');
  assert.equal(s.result.reason, 'breach');
  assert.equal(s.result.winner, 'red');
  assert.equal(s.result.rounds, 4);
  assert.deepEqual(s.result.wall, { red: 40, blue: 0 });
  assert.deepEqual(s.result.stats, {
    red: { correct: 4, wrong: 0, timeout: 0 },
    blue: { correct: 0, wrong: 0, timeout: 4 },
  });
  assert.equal(s.roundNo, 4, '破城后不再产生第 5 题');
  h.go(999999);
  assert.equal(h.snap().phase, 'result', '结算后时间继续走也不改变结果');
  assert.deepEqual(h.snap().result.wall, { red: 40, blue: 0 });
});

test('统计只记一次；每回合重置；被拒操作不改状态', () => {
  const h = harness(18);
  toFirstRound(h);
  assert.equal(h.engine.chooseTier('red', 'steady'), true);
  assert.equal(h.engine.chooseTier('blue', 'steady'), true);
  let s = h.snap();
  assert.equal(h.engine.submitAnswer('red', s.round.correctPosition.red), true);
  assert.equal(h.engine.submitAnswer('blue', (s.round.correctPosition.blue + 1) % 4), true);
  s = h.snap();
  assert.equal(s.phase, 'reveal');
  const statsAtReveal = JSON.parse(JSON.stringify(s.stats));
  assert.deepEqual(statsAtReveal, {
    red: { correct: 1, wrong: 0, timeout: 0 },
    blue: { correct: 0, wrong: 1, timeout: 0 },
  });
  h.go(1000);
  s = h.snap();
  assert.deepEqual(s.stats, statsAtReveal, '揭晓中途不重复计数');
  h.go(1000);
  s = h.snap();
  assert.equal(s.phase, 'battle');
  assert.deepEqual(s.stats, statsAtReveal);
  h.go(2000);
  s = h.snap();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.roundNo, 2);
  assert.deepEqual(s.stats, statsAtReveal);
  assert.deepEqual(s.wall, { red: 40, blue: 36 });
  assert.equal(s.round.no, 2);
  assert.equal(s.sides.red.tier, null);
  assert.equal(s.sides.red.answerPosition, null);
  assert.equal(s.sides.blue.correct, null);
  assert.equal(s.sides.red.canChooseTier, true);
  const rev = s.revision;
  assert.equal(h.engine.submitAnswer('red', 0), false, 'tierSelect 阶段不能作答');
  assert.equal(h.engine.chooseTier('red', 'bogus'), false);
  s = h.snap();
  assert.equal(s.revision, rev);
});

test('3D 无选档计时：只选一方等待再久也不自动稳守；双方选完才开始作答', () => {
  let t = 0;
  const engine = createEngine({ pool: POOL, clock: () => t, rng: mulberry32(31), tierTimer: false });
  const go = (ms) => {
    t += ms;
    engine.tick(t);
    return engine.snapshot();
  };

  assert.equal(engine.start(), true);
  go(2400);
  let s = engine.snapshot();
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.phaseEndsAt, 242400, '选档阶段没有 3 秒截止，只有整局时钟');

  s = go(9000);
  assert.equal(s.phase, 'tierSelect', '超过旧版 3 秒也不能自动进作答');
  assert.equal(s.sides.red.tierChosen, false);
  assert.equal(s.sides.blue.tierChosen, false);
  assert.equal(s.sides.red.tier, null);
  assert.equal(engine.submitAnswer('red', 0), false, '还没选档不能作答');

  assert.equal(engine.chooseTier('red', 'raid'), true);
  s = go(8000);
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.sides.blue.tierChosen, false);
  assert.equal(s.sides.blue.tierWasAuto, false, '没选的一方不能被自动补成稳守');

  assert.equal(engine.chooseTier('blue', 'assault'), true);
  s = engine.snapshot();
  assert.equal(s.phase, 'answer');
  assert.equal(s.sides.red.tier, 'raid');
  assert.equal(s.sides.blue.tier, 'assault');
  assert.equal(s.sides.red.tierWasAuto, false);
  assert.equal(s.sides.blue.tierWasAuto, false);
  assert.equal(s.sides.red.answerRemainingMs, 9000);
  assert.equal(s.sides.blue.answerRemainingMs, 14000);
});

test('3D 无选档计时：整局到点仍未选完，直接按剩余要塞结算', () => {
  let t = 0;
  const engine = createEngine({ pool: POOL, clock: () => t, rng: mulberry32(32), tierTimer: false });
  const go = (ms) => {
    t += ms;
    engine.tick(t);
    return engine.snapshot();
  };

  assert.equal(engine.start(), true);
  go(2400);
  assert.equal(engine.chooseTier('blue', 'steady'), true);
  let s = go(239999);
  assert.equal(s.phase, 'tierSelect');
  assert.equal(s.sides.red.tierChosen, false);
  s = go(1);
  assert.equal(s.phase, 'result');
  assert.equal(s.result.reason, 'time');
  assert.equal(s.result.winner, 'draw');
  assert.deepEqual(s.result.wall, { red: 40, blue: 40 });
  assert.equal(s.result.rounds, 1);
  assert.equal(engine.chooseTier('red', 'steady'), false, '结算后不能再选档');
});
