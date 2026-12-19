'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const core = require('../src/game-core.js');
const { readBankFile } = require('../tools/read-bank.cjs');

const {
  TIERS, TIER_KEYS, WALL_MAX, MATCH_MS, COUNTDOWN_MS, TIER_SELECT_MS,
  REVEAL_MS, BATTLE_MS, COOLDOWN_MS,
  battleOutcome, makeOptionOrders, prepareBank, scopeOptions, filterQuestions,
  applyBookSelection, applyUnitSelection, applyLessonSelection, createDeck,
} = core;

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

const rawBank = readBankFile(path.join(__dirname, '..', 'src', 'bank.json'));
let index;

test('常量与三档数值固定', () => {
  assert.deepEqual(TIER_KEYS, ['steady', 'assault', 'raid']);
  for (const [key, sec, hp, atk, label, unit] of [
    ['steady', 20, 12, 4, '稳守', '盾兵'],
    ['assault', 14, 20, 7, '强攻', '骑兵'],
    ['raid', 9, 30, 12, '奇袭', '冲车'],
  ]) {
    assert.equal(TIERS[key].seconds, sec);
    assert.equal(TIERS[key].hp, hp);
    assert.equal(TIERS[key].atk, atk);
    assert.equal(TIERS[key].label, label);
    assert.equal(TIERS[key].unit, unit);
  }
  assert.equal(WALL_MAX, 40);
  assert.equal(MATCH_MS, 240000);
  assert.equal(COUNTDOWN_MS, 2400);
  assert.equal(TIER_SELECT_MS, 3000);
  assert.equal(REVEAL_MS, 2000);
  assert.equal(BATTLE_MS, 2000);
  assert.equal(COOLDOWN_MS, 3000);
});

test('九种双方都答对的结果、余血、撞城伤害全部匹配规则表', () => {
  const cases = {
    'steady/steady': { winner: null, dmg: [0, 0], rem: [0, 0] },
    'steady/assault': { winner: 'blue', dmg: [7, 0], rem: [0, 12] },
    'steady/raid': { winner: 'blue', dmg: [12, 0], rem: [0, 26] },
    'assault/steady': { winner: 'red', dmg: [0, 7], rem: [12, 0] },
    'assault/assault': { winner: null, dmg: [0, 0], rem: [0, 0] },
    'assault/raid': { winner: 'blue', dmg: [12, 0], rem: [0, 16] },
    'raid/steady': { winner: 'red', dmg: [0, 12], rem: [26, 0] },
    'raid/assault': { winner: 'red', dmg: [0, 12], rem: [16, 0] },
    'raid/raid': { winner: null, dmg: [0, 0], rem: [0, 0] },
  };
  for (const r of TIER_KEYS) {
    for (const b of TIER_KEYS) {
      const out = battleOutcome(r, b);
      const want = cases[`${r}/${b}`];
      assert.equal(out.mode, 'duel', `${r}/${b} mode`);
      assert.equal(out.survivor, want.winner, `${r}/${b} survivor`);
      assert.deepEqual(out.damage, { red: want.dmg[0], blue: want.dmg[1] }, `${r}/${b} damage`);
      assert.equal(out.units.red.remaining, want.rem[0], `${r}/${b} red rem`);
      assert.equal(out.units.blue.remaining, want.rem[1], `${r}/${b} blue rem`);
      assert.ok(Array.isArray(out.ticks) && out.ticks.length > 0, `${r}/${b} ticks`);
      assert.deepEqual(
        { redHp: out.ticks.at(-1).redHp, blueHp: out.ticks.at(-1).blueHp },
        { redHp: want.rem[0], blueHp: want.rem[1] },
      );
      assert.equal(out.units.red.tier, r);
      assert.equal(out.units.blue.tier, b);
      assert.equal(out.units.red.hp, TIERS[r].hp);
      assert.equal(out.units.blue.hp, TIERS[b].hp);
    }
  }
});

test('单方答对按攻击力打城一次；无人答对无兵无伤害', () => {
  for (const key of TIER_KEYS) {
    const red = battleOutcome(key, null);
    assert.equal(red.mode, 'solo');
    assert.equal(red.survivor, 'red');
    assert.deepEqual(red.damage, { red: 0, blue: TIERS[key].atk });
    assert.equal(red.units.red.remaining, TIERS[key].hp);
    assert.equal(red.units.blue.remaining, 0);
    assert.ok(Array.isArray(red.ticks) && red.ticks.length > 0);

    const blue = battleOutcome(null, key);
    assert.equal(blue.mode, 'solo');
    assert.equal(blue.survivor, 'blue');
    assert.deepEqual(blue.damage, { red: TIERS[key].atk, blue: 0 });
    assert.equal(blue.units.red.remaining, 0);
    assert.equal(blue.units.blue.remaining, TIERS[key].hp);
  }
  const none = battleOutcome(null, null);
  assert.equal(none.mode, 'none');
  assert.equal(none.survivor, null);
  assert.deepEqual(none.damage, { red: 0, blue: 0 });
  assert.deepEqual(none.ticks, []);
  assert.equal(none.units.red.remaining, 0);
  assert.equal(none.units.blue.remaining, 0);
});

test('同题异序：两侧都是 0..3 排列，正确位置永不相同（200 局）', () => {
  const rng = mulberry32(20261219);
  let redCorrectPositions = new Set();
  let blueCorrectPositions = new Set();
  for (let i = 0; i < 200; i++) {
    const { red, blue } = makeOptionOrders(rng);
    assert.deepEqual([...red].sort(), [0, 1, 2, 3]);
    assert.deepEqual([...blue].sort(), [0, 1, 2, 3]);
    assert.notEqual(red.indexOf(0), blue.indexOf(0));
    redCorrectPositions.add(red.indexOf(0));
    blueCorrectPositions.add(blue.indexOf(0));
    assert.equal(red.length, 4);
  }
  assert.equal(redCorrectPositions.size, 4, '红方正确位置应覆盖全部四个位置');
  assert.equal(blueCorrectPositions.size, 4, '蓝方正确位置应覆盖全部四个位置');
});

test('prepareBank：六册、1792 题与目录层级都来自元信息', () => {
  index = prepareBank(rawBank);
  assert.equal(index.books.length, 6);
  assert.equal(index.questions.length, 1792);
  const counts = { h7s: 280, h7x: 294, h8s: 294, h8x: 322, h9s: 294, h9x: 308 };
  for (const b of index.books) assert.equal(b.count, counts[b.key], b.key);
  const h7s = index.books[0];
  assert.equal(h7s.key, 'h7s');
  assert.equal(h7s.units.length, 4);
  const unit = h7s.units[0];
  assert.equal(unit.id, 'U1');
  assert.equal(unit.lessons.length, 3);
  assert.equal(unit.lessons[0].no, '1');
  assert.equal(unit.lessons[0].title, '远古时期的人类活动');
  assert.equal(unit.lessons[0].count, 14);
  let totalLessons = 0;
  let totalQuestions = 0;
  for (const b of index.books) {
    let bq = 0;
    for (const u of b.units) {
      let uq = 0;
      for (const l of u.lessons) { uq += l.count; totalLessons++; }
      assert.equal(u.questions, undefined);
      bq += uq;
    }
    assert.equal(bq, b.count);
    totalQuestions += bq;
  }
  assert.equal(totalLessons, 128);
  assert.equal(totalQuestions, 1792);
  const q = index.questions[0];
  assert.equal(q.id, 'h7s:0');
  assert.equal(q.bookKey, 'h7s');
  assert.equal(q.bookName, h7s.name);
  assert.equal(q.unitId, 'U1');
  assert.equal(q.unitName, unit.name);
  assert.equal(q.lessonNo, '1');
  assert.equal(q.lessonTitle, '远古时期的人类活动');
  assert.equal(q.correctIndex, 0);
  assert.equal(q.options.length, 4);
  assert.equal(q.options[0], rawBank.h7s.wm[0][1]);
  assert.equal(q.stem, rawBank.h7s.wm[0][0]);
  assert.equal(q.src, rawBank.h7s.wm[0][5]);
  assert.equal(q.metaRaw, rawBank.h7s.wm[0][6]);
  const [unitId, no, unitName, title, oldTitle, point] = rawBank.h7s.wm[0][6].split('|');
  assert.equal(q.unitId, unitId);
  assert.equal(q.lessonNo, no);
  assert.equal(q.unitName, unitName);
  assert.equal(q.lessonTitle, title);
  assert.equal(q.oldTitle, oldTitle);
  assert.equal(q.point, point);
  for (const qq of index.questions) {
    assert.equal(qq.options.length, 4);
    assert.equal(new Set(qq.options).size, 4);
    assert.equal(qq.options[0], rawBank[qq.bookKey].wm[Number(qq.id.split(':')[1])][1]);
    assert.equal(qq.correctIndex, 0);
  }
});

test('选项文本映射：text = q[1 + order[pos]]，正确答案 index 0 永远是该侧正确位置', () => {
  const rng = mulberry32(7);
  const q = index.questions[0];
  for (let i = 0; i < 30; i++) {
    const orders = makeOptionOrders(rng);
    for (const side of ['red', 'blue']) {
      const displayTexts = orders[side].map((originalIndex) => q.options[originalIndex]);
      assert.deepEqual(displayTexts, orders[side].map((originalIndex) => rawBank.h7s.wm[0][1 + originalIndex]));
      const correctPos = orders[side].indexOf(0);
      assert.equal(displayTexts[correctPos], rawBank.h7s.wm[0][1]);
      assert.equal(new Set(displayTexts).size, 4);
    }
    assert.notEqual(orders.red.indexOf(0), orders.blue.indexOf(0));
  }
});

test('范围选择：全部→册→单元→篇目，选项与题数准确且互不重漏', () => {
  const ALL = { book: 'all', unit: 'all', lesson: 'all' };
  const top = scopeOptions(index, ALL);
  assert.equal(top.questions.length, 1792);
  assert.equal(top.units[0].value, 'all');
  assert.equal(top.units[0].label, '全部单元');
  assert.equal(top.lessons[0].value, 'all');
  assert.equal(top.lessons[0].label, '全部篇目');
  assert.equal(top.books[0].value, 'all');
  assert.ok(top.units.length > 1);
  assert.ok(top.units.slice(1).every((u) => /^h\d[sx]\//.test(u.value) && u.label.includes(' · ')));
  assert.ok(top.lessons.slice(1).every((l) => /^h\d[sx]\/U\d+\/\d+$/.test(l.value)));

  for (const book of index.books) {
    const scope = applyBookSelection(ALL, book.key);
    assert.deepEqual(scope, { book: book.key, unit: 'all', lesson: 'all' });
    const opts = scopeOptions(index, scope);
    assert.equal(opts.questions.length, book.count);
    assert.equal(opts.units[0].value, 'all');
    assert.ok(opts.units.slice(1).every((u) => u.value.startsWith(book.key + '/')));
    let sum = 0;
    for (const u of book.units) {
      const uScope = applyUnitSelection(scope, `${book.key}/${u.id}`);
      assert.equal(uScope.book, book.key);
      assert.equal(uScope.unit, `${book.key}/${u.id}`);
      assert.equal(uScope.lesson, 'all');
      const uOpts = scopeOptions(index, uScope);
      assert.equal(uOpts.questions.length, u.lessons.reduce((a, l) => a + l.count, 0));
      assert.ok(uOpts.questions.every((q) => q.bookKey === book.key && q.unitId === u.id));
      assert.ok(uOpts.lessons.slice(1).every((l) => l.value.startsWith(`${book.key}/${u.id}/`)));
      sum += uOpts.questions.length;
      for (const l of u.lessons) {
        const lScope = applyLessonSelection(scope, `${book.key}/${u.id}/${l.no}`);
        assert.deepEqual(lScope, { book: book.key, unit: `${book.key}/${u.id}`, lesson: `${book.key}/${u.id}/${l.no}` });
        const lOpts = scopeOptions(index, lScope);
        assert.equal(lOpts.questions.length, l.count);
        assert.equal(lOpts.questions.length, 14);
        assert.ok(lOpts.questions.every((q) => q.unitId === u.id && q.lessonNo === l.no));
      }
    }
    assert.equal(sum, book.count);
  }
});

test('范围回填与收窄：从“全部”直接选篇目/单元会回填上级；选“全部”只清本级及以下', () => {
  const ALL = { book: 'all', unit: 'all', lesson: 'all' };
  const top = scopeOptions(index, ALL);
  const lessonVal = top.lessons.find((l) => l.value !== 'all' && !l.value.startsWith('h9s')).value;
  const [book, unit, no] = lessonVal.split('/');
  const narrow = applyLessonSelection(ALL, lessonVal);
  assert.deepEqual(narrow, { book, unit: `${book}/${unit}`, lesson: lessonVal });
  assert.equal(filterQuestions(index, narrow).length, 14);
  assert.deepEqual(filterQuestions(index, narrow), scopeOptions(index, narrow).questions);
  const narrowOpts = scopeOptions(index, narrow);
  assert.ok(narrowOpts.units.slice(1).every((u) => !u.label.includes(' · ')), '选中册别后单元标签不再加册名前缀');
  assert.ok(narrowOpts.lessons.slice(1).every((l) => l.value.startsWith(`${book}/${unit}/`)));

  const unitVal = top.units[3].value;
  const fromUnit = applyUnitSelection(ALL, unitVal);
  assert.deepEqual(fromUnit, { book: unitVal.split('/')[0], unit: unitVal, lesson: 'all' });
  assert.ok(scopeOptions(index, fromUnit).questions.every((q) => q.bookKey === fromUnit.book));

  const someBook = applyBookSelection(narrow, book);
  assert.deepEqual(someBook, { book, unit: 'all', lesson: 'all' });
  assert.deepEqual(applyLessonSelection(narrow, 'all'), { book, unit: narrow.unit, lesson: 'all' });
  assert.deepEqual(applyUnitSelection(narrow, 'all'), { book, unit: 'all', lesson: 'all' });

  const questions = filterQuestions(index, ALL);
  assert.equal(new Set(questions.map((q) => q.id)).size, 1792);
});

test('createDeck：不连续重复、每三抽遍历一次；单题池可重复；reset 重新洗牌', () => {
  const pool = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const deck = createDeck(pool, mulberry32(99));
  const draws = [];
  for (let i = 0; i < 60; i++) draws.push(deck.next().id);
  for (let i = 1; i < draws.length; i++) assert.notEqual(draws[i], draws[i - 1], `第 ${i} 抽连续重复`);
  for (let i = 0; i < draws.length; i += 3) {
    assert.deepEqual([...draws.slice(i, i + 3)].sort(), ['a', 'b', 'c'], `第 ${i / 3} 轮应遍历三题`);
  }
  assert.deepEqual(pool.map((x) => x.id), ['a', 'b', 'c'], '不得改动输入池的顺序');

  const single = createDeck([{ id: 'one' }], mulberry32(1));
  for (let i = 0; i < 10; i++) assert.equal(single.next().id, 'one');

  const before = [];
  for (let i = 0; i < 2; i++) before.push(deck.next().id);
  deck.reset();
  assert.ok(before.length === 2);
  const after = [deck.next().id, deck.next().id, deck.next().id];
  assert.deepEqual([...after].sort(), ['a', 'b', 'c']);
  const empty = createDeck([], mulberry32(1));
  assert.equal(empty.next(), null);
});
