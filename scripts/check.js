#!/usr/bin/env node
'use strict';
// Runs the project's checks: "checks" in its .lore/lore.json, each { name, run,
// slow }. `run` is a command line, or "secrets" for this plugin's own scan.
//
//   check.js [folder] [--all] [--only name,name] [--state <folder>]
//
// One line per check, and the end of the output of each that failed. The result
// goes to <state>/checks/, where the band reads it, and the seconds to a list there. Exit 1 when one failed, 2
// when there was nothing to run.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { works } = require('../lib/git.js');
const { HOME, settingsOf } = require('../lib/home.js');
const { checkFile, noteTimes } = require('../lib/checks.js');

const LINES = 15;
const LONGEST = 15 * 60_000;

function runOne(check, root) {
  const start = Date.now();
  const options = { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true, timeout: LONGEST, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: process.env.CI || '1' } };
  // CI is set so that a test runner ends instead of watching for changes.
  const r = check.run === 'secrets' ? spawnSync(process.execPath, [path.join(__dirname, 'secrets.js'), root], options) : spawnSync(check.run, { ...options, shell: true });
  const late = r.error?.code === 'ETIMEDOUT' ? `Stopped after ${LONGEST / 60_000} minutes.` : r.error ? String(r.error.message) : '';
  const tail = `${r.stdout || ''}${r.stderr || ''}${late}`.trimEnd().split(/\r?\n/).slice(-LINES).join('\n');
  return { name: check.name, ok: r.status === 0, seconds: Math.round((Date.now() - start) / 100) / 10, tail };
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { all: { type: 'boolean' }, only: { type: 'string' }, state: { type: 'string' } } });
  const folder = path.resolve(positionals[0] || '.'), root = works(folder, ['rev-parse', '--show-toplevel']);
  if (!root) throw new Error(`${folder} is not in a git project.`);
  const known = (settingsOf(root).config.checks || []).filter((c) => c && c.name && c.run);
  if (!known.length) throw new Error('This project has no checks yet. /loredump:setup finds them.');
  const only = values.only && values.only.split(',').map((n) => n.trim()).filter(Boolean);
  const strange = (only || []).filter((n) => !known.some((c) => c.name === n));
  if (strange.length) throw new Error(`There is no check called ${strange.join(', ')}. There are: ${known.map((c) => c.name).join(', ')}.`);
  const wanted = known.filter((c) => (only ? only.includes(c.name) : values.all || !c.slow));
  if (!wanted.length) throw new Error('All checks of this project are slow ones; they run with --all.');

  const results = wanted.map((c) => {
    const r = runOne(c, root);
    console.log(`${r.ok ? 'ok    ' : 'FAILED'}  ${r.name}  (${r.seconds} s)${r.ok ? '' : `\n${r.tail.replace(/^/gm, '        ')}`}`);
    return r;
  });
  const skipped = known.filter((c) => !wanted.includes(c)).map((c) => c.name), failed = results.filter((r) => !r.ok).length;
  if (skipped.length) console.log(`Not run: ${skipped.join(', ')}`);
  console.log(failed ? `${failed} of ${results.length} checks failed.` : results.length === 1 ? 'The check passed.' : `All ${results.length} checks passed.`);
  process.exitCode = failed ? 1 : 0;

  noteTimes(values.state || HOME, path.resolve(root), results);
  // A few chosen checks are not how the project stands.
  if (only) return;
  const file = checkFile(values.state || HOME, root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ project: path.basename(root), app: root, ts: new Date().toISOString(), all: !!values.all, results, skipped }, null, 2)}\n`);
}

try {
  main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
}
