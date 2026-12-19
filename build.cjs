'use strict';

/**
 * 把模板、样式、题库、核心引擎与应用脚本合并成一个可离线双击运行的 HTML。
 *
 * 用法：node build.cjs
 * 输出：E:\zhj\课堂小游戏\历史海岛攻防.html
 *
 * 旧版 历史守城战.html 作为回退文件原样保留，本脚本只生成新版。
 */

const fs = require('node:fs');
const path = require('node:path');
const { extractBankFromHtml } = require('./tools/read-bank.cjs');

const ROOT = __dirname;
const OUT_FILE = path.join(ROOT, '历史海岛攻防.html');
const ASSET_DIR = path.join(ROOT, 'src', 'assets', 'harbor');
const MAX_BYTES = 1.2 * 1024 * 1024;
const REQUIRED_ASSETS = ['fort-blue', 'fort-red', 'island-a', 'palm', 'ship-assault', 'ship-raid', 'ship-steady'];

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function main() {
  const template = read('src/index.template.html');
  const styles = read('src/styles.css') + '\n' + read('src/harbor.css');
  const core = read('src/game-core.js');
  const app = read('src/app.js');
  const bank = JSON.parse(read('src/bank.json'));

  if (Object.keys(bank).length !== 6) {
    throw new Error('题库应包含六册，实际为 ' + Object.keys(bank).length + ' 册');
  }
  const total = Object.values(bank).reduce((sum, book) => sum + book.wm.length, 0);
  if (total !== 1792) {
    throw new Error('题库应为 1792 题，实际为 ' + total + ' 题');
  }

  // JSON 是 JS 的合法子集；转义 < 以免题目里的文字意外结束 script 标签。
  const bankSource = JSON.stringify(bank)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  const assetFiles = fs.readdirSync(ASSET_DIR).filter((name) => name.endsWith('.png')).sort();
  const assetNames = assetFiles.map((name) => name.slice(0, -4));
  const missingAssets = REQUIRED_ASSETS.filter((name) => !assetNames.includes(name));
  if (missingAssets.length > 0) {
    throw new Error('海港素材缺失：' + missingAssets.join('、'));
  }
  const assets = {};
  for (const file of assetFiles) {
    assets[file.slice(0, -4)] = 'data:image/png;base64,' + fs.readFileSync(path.join(ASSET_DIR, file)).toString('base64');
  }
  const assetSource = JSON.stringify(assets)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  // 防止脚本源码里的 </script 字面量打断内联脚本。
  const safeScript = (source) => source.replace(/<\/script/gi, '<\\/script');

  const payloads = {
    STYLES: styles,
    BANK: bankSource,
    PIRATE_ASSETS: safeScript(assetSource),
    CORE: safeScript(core),
    APP: safeScript(app),
  };

  for (const [name, value] of Object.entries(payloads)) {
    const token = '/*__' + name + '__*/';
    const count = template.split(token).length - 1;
    if (count !== 1) {
      throw new Error('模板中的占位符 ' + token + ' 应出现 1 次，实际出现 ' + count + ' 次');
    }
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error('占位符 ' + token + ' 的内容为空');
    }
  }

  let placed = 0;
  const html = template.replace(/\/\*__(STYLES|BANK|PIRATE_ASSETS|CORE|APP)__\*\//g, (token, name) => {
    placed += 1;
    return payloads[name];
  });
  if (placed !== 5) {
    throw new Error('应替换 5 个占位符，实际替换 ' + placed + ' 个');
  }
  if (!html.includes('<script>const BANK={')) {
    throw new Error('构建结果里找不到合法的 BANK 定义');
  }
  if (!html.includes('<script>const PIRATE_ASSETS={')) {
    throw new Error('构建结果里找不到合法的 PIRATE_ASSETS 定义');
  }
  if (/castle-art|icon-steady|icon-assault|icon-raid/.test(html)) {
    throw new Error('构建结果仍残留旧城堡/旧兵种场景素材');
  }

  // 构建后从产物中回读题库，确认内联的 JSON 没有被破坏。
  const embeddedCount = Object.values(extractBankFromHtml(html))
    .reduce((sum, book) => sum + book.wm.length, 0);
  if (embeddedCount !== 1792) {
    throw new Error('产物中回读题库应为 1792 题，实际为 ' + embeddedCount + ' 题');
  }

  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= MAX_BYTES) {
    throw new Error('新版单文件应小于 1.2 MB，实际为 ' + bytes + ' 字节');
  }
  fs.writeFileSync(OUT_FILE, html, 'utf8');
  console.log('已生成：' + OUT_FILE);
  console.log('文件大小：' + (bytes / 1024).toFixed(1) + ' KB（' + bytes + ' 字节）');
  console.log('内联题库：' + embeddedCount + ' 题 / ' + Object.keys(bank).length + ' 册');
  console.log('内嵌海港素材：' + assetFiles.length + ' 张');
}

main();
