'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT_HTML = path.join(ROOT, '历史海岛攻防-3D版.html');
const { extractBankFromHtml } = require('../tools/read-bank.cjs');

test('3D 成品单文件：离线模型/贴图内嵌、题库完整、旧场景清理', () => {
  assert.ok(fs.existsSync(OUT_HTML), '尚未构建 历史海岛攻防-3D版.html');
  assert.ok(fs.existsSync(path.join(ROOT, '历史海岛攻防.html')), '旧 2D 版本应保留');
  const html = fs.readFileSync(OUT_HTML, 'utf8');
  const bytes = Buffer.byteLength(html);
  assert.ok(bytes < 3.2 * 1024 * 1024, `3D 成品超过 3.2 MB：${bytes}`);

  const modelsMatch = html.match(/window\.PIRATE_MODELS=(\{[\s\S]*?\});<\/script>/);
  assert.ok(modelsMatch, '缺少内嵌 PIRATE_MODELS');
  const models = JSON.parse(modelsMatch[1]);
  assert.equal(Object.keys(models).length, 23, '内嵌模型数量应为 23');
  for (const name of [
    'tower-complete-large', 'castle-gate', 'ship-pirate-small', 'ship-pirate-medium',
    'ship-pirate-large', 'cannon-mobile', 'flag-pirate', 'palm-detailed-straight',
  ]) {
    assert.ok(typeof models[name] === 'string' && models[name].length > 1000, `模型 ${name} 未内嵌或为空`);
  }

  const textureMatch = html.match(/window\.PIRATE_TEXTURE=("data:image\/png;base64,[A-Za-z0-9+/=]+");/);
  assert.ok(textureMatch, '缺少内嵌 PIRATE_TEXTURE');
  assert.ok(textureMatch[1].length > 5000, '贴图内嵌数据过短');

  const bank = extractBankFromHtml(html);
  const count = Object.values(bank).reduce((sum, book) => sum + book.wm.length, 0);
  assert.equal(count, 1792, '成品应完整内嵌参考题库 1792 题');
  assert.equal(Object.keys(bank).length, 6, '题库应为六册');

  assert.ok(html.includes('window.PirateStage'), '缺少 3D 舞台脚本');
  assert.ok(html.includes('Kenney Pirate Kit 2.1'), '缺少 3D 素材署名');
  assert.ok(html.includes('3D 海盗岛已就绪') || html.includes('3D 海盗岛'), '缺少 3D 加载状态文案');
  assert.doesNotMatch(html, /\/\*__(STYLES|PIRATE_MODELS|PIRATE_TEXTURE|BANK|CORE|STAGE|APP)__\*\//, '仍有未替换的占位符');
  assert.doesNotMatch(html, /castle-art|icon-steady|harbor-backdrop/, '仍残留旧 2D 场景素材');
});
