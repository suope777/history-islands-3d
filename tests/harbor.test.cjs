'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT_HTML = path.join(ROOT, '历史海岛攻防.html');
const MAX_BYTES = 1.2 * 1024 * 1024;

test('新版单文件：打包、尺寸、内嵌像素素材与旧场景清理', () => {
  assert.ok(fs.existsSync(OUT_HTML), '尚未构建 历史海岛攻防.html');
  const html = fs.readFileSync(OUT_HTML, 'utf8');
  const bytes = Buffer.byteLength(html);
  assert.ok(bytes < MAX_BYTES, `新版单文件超过 1.2 MB：${bytes}`);

  for (const key of ['ship-steady', 'ship-assault', 'ship-raid', 'fort-red', 'fort-blue', 'island-a', 'palm']) {
    assert.ok(
      html.includes(`"${key}":"data:image/png;base64,`),
      `缺少内嵌素材 ${key}`,
    );
  }

  assert.doesNotMatch(html, /castle-art|icon-steady|icon-assault|icon-raid/, '仍残留旧城堡/旧兵种场景素材');
  assert.doesNotMatch(html, /\/\*__[A-Z_]+__\*\//, '仍有未替换的构建占位符');
  assert.ok(html.includes('Kenney Monochrome Pirates · CC0'), '缺少素材署名');
});
