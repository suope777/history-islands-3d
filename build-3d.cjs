'use strict';

/**
 * 历史 · 海岛攻防 3D 成品构建
 *
 * 用法：node build-3d.cjs
 * 输出：E:\zhj\课堂小游戏\历史海岛攻防-3D版.html
 *
 * 把下面这些东西内联成一个可离线双击运行的 HTML：
 *   - src3d/template.html + src3d/styles.css
 *   - src/bank.json（1792 题，原样不动）
 *   - src/game-core.js（规则引擎，原样不动）
 *   - src3d/stage3d.js（用 esbuild 打包 Three.js + 23 个 Kenney Pirate Kit GLB）
 *   - src3d/app.js
 *
 * 旧版 历史守城战.html 和 2D 版 历史海岛攻防.html 都保留，不覆盖。
 */

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { extractBankFromHtml } = require('./tools/read-bank.cjs');

const ROOT = __dirname;
const OUT_FILE = path.join(ROOT, '历史海岛攻防-3D版.html');
const GLB_DIR = path.join(ROOT, 'kenney_pirate-kit', 'Models', 'GLB format');
const TEXTURE_FILE = path.join(GLB_DIR, 'Textures', 'colormap.png');
const TEMPLATE = path.join(ROOT, 'src3d', 'template.html');
const ENTRY = path.join(ROOT, 'src3d', 'stage3d.js');
const APP = path.join(ROOT, 'src3d', 'app.js');
const STYLES = path.join(ROOT, 'src3d', 'styles.css');
const CORE = path.join(ROOT, 'src', 'game-core.js');
const BANK_FILE = path.join(ROOT, 'src', 'bank.json');
const MAX_BYTES = 3.2 * 1024 * 1024;

// 只有真正出现在 src3d/stage3d.js 里的模型才内嵌，避免整套 72 个模型全塞进去。
const MODELS = [
  'tower-complete-large',
  'tower-complete-small',
  'tower-watch',
  'castle-gate',
  'castle-wall',
  'flag-high',
  'flag-pirate',
  'flag-pennant',
  'ship-pirate-small',
  'ship-pirate-medium',
  'ship-pirate-large',
  'cannon-mobile',
  'cannon',
  'cannon-ball',
  'palm-detailed-straight',
  'palm-bend',
  'rocks-b',
  'rocks-c',
  'barrel',
  'crate',
  'chest',
  'structure-platform-dock',
  'boat-row-small',
];

function read(file, encoding) {
  return fs.readFileSync(file, encoding || 'utf8');
}

function escapeForScript(jsonText) {
  return jsonText
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function safeScript(source) {
  return source.replace(/<\/script/gi, '<\\/script');
}

function main() {
  console.log('[3d] 检查输入…');
  for (const file of [TEMPLATE, STYLES, APP, CORE, BANK_FILE, TEXTURE_FILE]) {
    if (!fs.existsSync(file)) throw new Error('缺少构建输入：' + file);
  }
  for (const name of MODELS) {
    if (!fs.existsSync(path.join(GLB_DIR, name + '.glb'))) throw new Error('缺少 3D 模型：' + name + '.glb');
  }

  const template = read(TEMPLATE);
  const styles = read(STYLES);
  const core = read(CORE);
  const app = read(APP);
  const bank = JSON.parse(read(BANK_FILE));
  const bankKeys = Object.keys(bank);
  const total = Object.values(bank).reduce((sum, book) => sum + book.wm.length, 0);
  if (bankKeys.length !== 6 || total !== 1792) {
    throw new Error('题库应为 6 册 1792 题，实际为 ' + bankKeys.length + ' 册 ' + total + ' 题');
  }

  console.log('[3d] 打包 Three.js 场景脚本…');
  const built = esbuild.buildSync({
    entryPoints: [ENTRY],
    absWorkingDir: ROOT,
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
    write: false,
    charset: 'utf8',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const stageScript = safeScript(built.outputFiles[0].text);

  const models = {};
  let rawGlbBytes = 0;
  for (const name of MODELS) {
    const file = path.join(GLB_DIR, name + '.glb');
    models[name] = fs.readFileSync(file).toString('base64');
    rawGlbBytes += fs.statSync(file).size;
  }
  const texture = 'data:image/png;base64,' + fs.readFileSync(TEXTURE_FILE).toString('base64');
  const modelsSource = escapeForScript(JSON.stringify(models));
  const textureSource = escapeForScript(JSON.stringify(texture));
  const bankSource = escapeForScript(JSON.stringify(bank));

  const payloads = {
    STYLES: styles,
    PIRATE_MODELS: modelsSource,
    PIRATE_TEXTURE: textureSource,
    BANK: bankSource,
    CORE: safeScript(core),
    STAGE: stageScript,
    APP: safeScript(app),
  };
  console.log('[3d] 负载大小：' + Object.entries(payloads)
    .map(([name, value]) => name + ' ' + Buffer.byteLength(value, 'utf8') + 'B')
    .join(' / '));

  for (const [name, value] of Object.entries(payloads)) {
    const token = '/*__' + name + '__*/';
    const count = template.split(token).length - 1;
    if (count !== 1) throw new Error('模板占位符 ' + token + ' 应出现 1 次，实际 ' + count + ' 次');
    if (!value) throw new Error('占位符 ' + token + ' 的内容为空');
  }

  let placed = 0;
  const pattern = /\/\*__(STYLES|PIRATE_MODELS|PIRATE_TEXTURE|BANK|CORE|STAGE|APP)__\*\//g;
  const html = template.replace(pattern, (match, name) => {
    placed += 1;
    return payloads[name];
  });
  if (placed !== 7) throw new Error('应替换 7 个占位符，实际替换 ' + placed + ' 个');
  if (/\/\*__[A-Z_]+__\*\//.test(html)) throw new Error('产物里仍残留占位符');
  if (!html.includes('<script>window.PIRATE_MODELS={')) throw new Error('3D 模型数据注入失败（PIRATE_MODELS）');
  if (!html.includes('<script>const BANK={')) throw new Error('题库数据注入失败（BANK）');
  if (!html.includes('window.PirateStage=')) throw new Error('3D 舞台脚本没有注入（PirateStage）');

  const embeddedCount = Object.values(extractBankFromHtml(html))
    .reduce((sum, book) => sum + book.wm.length, 0);
  if (embeddedCount !== 1792) throw new Error('产物回读题库应为 1792 题，实际 ' + embeddedCount + ' 题');

  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes >= MAX_BYTES) throw new Error('3D 单文件超过大小上限 ' + MAX_BYTES + ' 字节，实际 ' + bytes);
  fs.writeFileSync(OUT_FILE, html, 'utf8');

  console.log('[3d] 已生成：' + OUT_FILE);
  console.log('[3d] 文件大小：' + (bytes / 1024).toFixed(1) + ' KB（' + bytes + ' 字节）');
  console.log('[3d] 内联模型：' + MODELS.length + ' 个 / GLB 原始 ' + (rawGlbBytes / 1024).toFixed(1) + ' KB');
  console.log('[3d] 内联题库：' + embeddedCount + ' 题 / ' + bankKeys.length + ' 册');
}

main();
