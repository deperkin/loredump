#!/usr/bin/env node
'use strict';
// Writes a project's history page.
//
//   node bin/history.js [folder] [--out file.html] [--max 5000] [--open]
//
// Without --out it goes to .factory/history.html in the project, which git is
// told to leave out. The page is one file and needs no network.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { parseArgs } = require('node:util');
const { build, page } = require('../lib/build.js');

function open(file) {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [file]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [file]];
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => console.log('Open it in a browser yourself.'));
  child.unref();
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, max: { type: 'string', default: '5000' }, open: { type: 'boolean' } } });
  const max = Number(values.max);
  if (!Number.isInteger(max) || max < 1) throw new Error('--max needs a whole number above 0.');
  const { dir, data } = build(path.resolve(positionals[0] || '.'), { max });
  const out = path.resolve(values.out || path.join(dir, 'history.html'));
  if (!values.out) {
    fs.mkdirSync(dir, { recursive: true });
    const ignore = path.join(dir, '.gitignore');
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, 'history.html\n');
  }
  fs.writeFileSync(out, page(data));
  const side = data.commits.length - data.main;
  console.log(`${out}: ${data.main} commits${data.left ? ` (the newest; ${data.left} older ones left out)` : ''}, ${data.features} features, ${data.columns.length} columns${side ? `, ${side} commits on side branches` : ''}`);
  if (values.open) open(out);
}

try {
  main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
