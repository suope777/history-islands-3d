// 海盗要塞 3D 试看 Demo 构建：Three.js 场景 + GLB + 贴图 → 单个离线 HTML
// 运行：node demo/build-demo.cjs
'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const GLB_DIR = path.join(ROOT, 'kenney_pirate-kit', 'Models', 'GLB format');
const TEXTURE_FILE = path.join(ROOT, 'kenney_pirate-kit', 'Models', 'GLB format', 'Textures', 'colormap.png');
const TEMPLATE = path.join(__dirname, 'template.html');
const ENTRY = path.join(__dirname, 'main.js');
const OUT_FILE = path.join(ROOT, '3D海盗要塞-试看.html');

// 试看场景用到的模型。新增/减少模型时同时在本表维护，避免把整套素材无差别塞进 HTML。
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
  'rocks-a',
  'rocks-b',
  'rocks-c',
  'barrel',
  'crate',
  'chest',
  'structure-platform-dock',
  'boat-row-small',
  'boat-row-large',
  'patch-sand',
  'patch-grass',
  'patch-grass-foliage',
];

function readModel(name) {
  const file = path.join(GLB_DIR, name + '.glb');
  if (!fs.existsSync(file)) throw new Error('缺少模型：' + file);
  return fs.readFileSync(file).toString('base64');
}

function main() {
  console.log('[demo] 打包 Three.js 场景…');
  const bundled = esbuild.buildSync({
    entryPoints: [ENTRY],
    absWorkingDir: ROOT,
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
    write: false,
    charset: 'utf8',
  });
  const script = bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

  const models = {};
  let rawBytes = 0;
  for (const name of MODELS) {
    models[name] = readModel(name);
    rawBytes += fs.statSync(path.join(GLB_DIR, name + '.glb')).size;
  }
  const texture = 'data:image/png;base64,' + fs.readFileSync(TEXTURE_FILE).toString('base64');

  let html = fs.readFileSync(TEMPLATE, 'utf8');
  const replace = (marker, value) => {
    if (!html.includes(marker)) throw new Error('模板缺少标记：' + marker);
    html = html.replace(marker, () => value);
  };
  replace('/*__DEMO_MODELS__*/', JSON.stringify(models));
  replace('/*__DEMO_TEXTURE__*/', JSON.stringify(texture));
  replace('/*__DEMO_SCRIPT__*/', script);

  if (/\/\*__DEMO_[A-Z_]+\*\/|__DEMO_[A-Z_]+__/.test(html)) {
    throw new Error('模板仍有未替换的占位符');
  }
  if (!html.includes('window.DEMO_MODELS')) throw new Error('Demo 数据注入失败');
  fs.writeFileSync(OUT_FILE, html, 'utf8');
  console.log(`[demo] 模型 ${MODELS.length} 个 / GLB 原始 ${(rawBytes / 1024).toFixed(1)} KB`);
  console.log(`[demo] 输出 ${OUT_FILE}`);
  console.log(`[demo] 大小 ${(fs.statSync(OUT_FILE).size / 1024).toFixed(1)} KB`);
}

main();
