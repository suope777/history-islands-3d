'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readReferenceBank, repoRoot } = require('./read-bank.cjs');

const outDir = path.join(repoRoot, 'src');
const outFile = path.join(outDir, 'bank.json');
const bank = readReferenceBank();

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(bank), 'utf8');
const counts = Object.keys(bank).map((key) => `${key}=${bank[key].wm.length}`).join(', ');
console.log(`已写出 ${outFile}（${counts}）`);
