'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REFERENCE_PATH = 'E:/安装包/初中历史王者对决-升级版_20261211_073234.html';

/** Extract the object literal assigned to `const BANK=` in a reference/deliverable HTML file. */
function extractBankFromHtml(html) {
  const marker = 'const BANK=';
  const markerAt = html.indexOf(marker);
  if (markerAt < 0) throw new Error('找不到 BANK 定义');
  const start = markerAt + marker.length;
  if (html[start] !== '{') throw new Error('BANK 定义不是对象字面量');
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end < 0) throw new Error('BANK 对象花括号未闭合');
  return JSON.parse(html.slice(start, end));
}

function readBankFile(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readReferenceBank() {
  return extractBankFromHtml(fs.readFileSync(REFERENCE_PATH, 'utf8'));
}

module.exports = {
  REFERENCE_PATH,
  extractBankFromHtml,
  readBankFile,
  readReferenceBank,
  repoRoot: path.resolve(__dirname, '..'),
};
