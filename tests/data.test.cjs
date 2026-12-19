'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  extractBankFromHtml,
  readReferenceBank,
  readBankFile,
  repoRoot,
} = require('../tools/read-bank.cjs');

const BOOK_KEYS = ['h7s', 'h7x', 'h8s', 'h8x', 'h9s', 'h9x'];
const COUNTS = { h7s: 280, h7x: 294, h8s: 294, h8x: 322, h9s: 294, h9x: 308 };
const SRC_BANK = path.join(repoRoot, 'src', 'bank.json');
const OUT_HTML = path.join(repoRoot, '历史守城战.html');

test('参考文件 BANK：六册、1792 题、字段完整、选项无重复', () => {
  const bank = readReferenceBank();
  assert.deepEqual(Object.keys(bank), BOOK_KEYS);
  let total = 0;
  for (const key of BOOK_KEYS) {
    const wm = bank[key].wm;
    assert.equal(wm.length, COUNTS[key], key);
    total += wm.length;
    assert.equal(typeof bank[key].name, 'string');
    for (const q of wm) {
      assert.ok(Array.isArray(q), '题目必须是数组');
      assert.equal(q.length, 7, '题干/四项/出处/元信息 = 7 段');
      const options = q.slice(1, 5);
      assert.ok(options.every((x) => typeof x === 'string' && x.trim()), '选项非空');
      assert.equal(new Set(options).size, 4, '四个选项互不相同');
      assert.equal(typeof q[0] === 'string' && q[0].trim().length > 0, true);
      assert.equal(typeof q[5] === 'string' && q[5].trim().length > 0, true);
      const meta = q[6].split('|');
      assert.equal(meta.length, 6, '元信息必须六段');
      assert.match(meta[0], /^U\d+$/);
      assert.match(meta[1], /^\d+$/);
      assert.ok(meta[2].trim() && meta[3].trim());
    }
  }
  assert.equal(total, 1792);
});

test('元信息自洽：每册课号、篇目名、单元、旧课题和考点固定', () => {
  const bank = readReferenceBank();
  let total = 0;
  for (const key of BOOK_KEYS) {
    const lessons = new Map();
    const units = new Set();
    for (const q of bank[key].wm) {
      const [unitId, no, unitName, title, oldTitle, point] = q[6].split('|');
      units.add(unitId);
      assert.match(unitName, /^第.+单元/);
      const k = no + '|' + title;
      const prev = lessons.get(k) || { unitId, unitName, oldTitle, count: 0 };
      assert.equal(prev.unitId, unitId, '同一课只能属于一个单元：' + k);
      assert.equal(prev.unitName, unitName);
      assert.equal(prev.oldTitle, oldTitle);
      assert.equal(typeof point, 'string');
      prev.count++;
      lessons.set(k, prev);
    }
    for (const lesson of lessons.values()) {
      assert.equal(lesson.count, 14, '原始题库每课 14 题');
    }
    assert.equal(lessons.size, COUNTS[key] / 14);
    total += lessons.size;
  }
  assert.equal(total, 128);
});

test('源题库 src/bank.json 与参考文件逐题相等', () => {
  assert.ok(fs.existsSync(SRC_BANK), '缺少 src/bank.json，请先运行 node tools/extract-bank.cjs');
  const src = readBankFile(SRC_BANK);
  const ref = readReferenceBank();
  assert.deepEqual(src, ref);
});

test('源题库按元信息三层筛选：册 / 单元 / 篇目都互不重漏', () => {
  assert.ok(fs.existsSync(SRC_BANK), '缺少 src/bank.json');
  const bank = readBankFile(SRC_BANK);
  let all = 0;
  for (const key of BOOK_KEYS) {
    const qs = bank[key].wm;
    all += qs.length;
    assert.equal(qs.length, COUNTS[key]);
    const unitIds = [...new Set(qs.map((q) => q[6].split('|')[0]))];
    for (const unit of unitIds) {
      const inUnit = qs.filter((q) => q[6].split('|')[0] === unit);
      const lessonNos = [...new Set(inUnit.map((q) => q[6].split('|')[1]))];
      let sum = 0;
      for (const no of lessonNos) {
        const inLesson = inUnit.filter((q) => q[6].split('|')[1] === no);
        assert.ok(inLesson.length > 0);
        assert.ok(inLesson.every((q) => q[6].split('|')[0] === unit));
        sum += inLesson.length;
      }
      assert.equal(sum, inUnit.length);
    }
  }
  assert.equal(all, 1792);
});

test('输出 HTML（若已构建）内嵌 BANK 与参考完全一致', (t) => {
  if (!fs.existsSync(OUT_HTML)) {
    t.skip('尚未构建 历史守城战.html');
    return;
  }
  const embedded = extractBankFromHtml(fs.readFileSync(OUT_HTML, 'utf8'));
  assert.deepEqual(embedded, readReferenceBank());
});
