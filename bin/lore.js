#!/usr/bin/env node
'use strict';
// Writes the lore of a project, or of several in one page.
//
//   node bin/lore.js [folder ...] [--out file.html] [--max 5000] [--open]
//   node bin/lore.js --list projects.json --out file.html
//
// Without --out a single project's page goes to .lore/lore.html in it, which git
// is told to leave out. With --out nothing is written in a project. The list is
// [{ "folder": "...", "settings": "..." }]: settings, when given, is a folder
// that takes the place of the project's .lore/. The page needs no network.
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

function asked(values, positionals) {
  if (!values.list) return (positionals.length ? positionals : ['.']).map((folder) => ({ folder: path.resolve(folder) }));
  const file = path.resolve(values.list), at = (p) => path.resolve(path.dirname(file), p);
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list) || !list.length || list.some((p) => !p.folder)) throw new Error(`${file} needs a list of projects, each with a "folder".`);
  return list.map((p) => ({ folder: at(p.folder), settings: p.settings && at(p.settings) }));
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, list: { type: 'string' }, max: { type: 'string', default: '5000' }, open: { type: 'boolean' } } });
  const max = Number(values.max);
  if (!Number.isInteger(max) || max < 1) throw new Error('--max needs a whole number above 0.');
  const wanted = asked(values, positionals);
  if (!values.out && (wanted.length > 1 || values.list)) throw new Error('Several projects need --out: where the page is written.');
  const built = wanted.map((p) => build(p.folder, { max, settings: p.settings }));
  const out = path.resolve(values.out || path.join(built[0].dir, 'lore.html'));
  if (!values.out) {
    fs.mkdirSync(built[0].dir, { recursive: true });
    const ignore = path.join(built[0].dir, '.gitignore');
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, 'lore.html\n');
  }
  fs.writeFileSync(out, page(built.map((b) => b.data)));
  for (const { data } of built) {
    const side = data.commits.length - data.main;
    console.log(`${data.name}: ${data.main} commits${data.left ? ` (the newest; ${data.left} older ones left out)` : ''}, ${data.features} features, ${data.columns.length} columns${side ? `, ${side} commits on side branches` : ''}`);
  }
  console.log(out);
  if (values.open) open(out);
}

try {
  main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
