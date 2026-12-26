#!/usr/bin/env node
'use strict';
// Proves that a step is saved: nothing is left uncommitted. Then it closes the
// step for the band and writes the page again, when the project is on the list.
//
//   save.js [folder] [--project P] [--next N] [--state <folder>]
//
// Exit 1, with a line for each, when something is not saved. It commits nothing.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { run, works } = require('../lib/git.js');
const { HOME, listFile, readList, same } = require('../lib/home.js');
const { load, store, apply } = require('./step.js');

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { project: { type: 'string' }, next: { type: 'string' }, state: { type: 'string' }, home: { type: 'string', default: HOME } } });
  const folder = path.resolve(positionals[0] || '.'), root = works(folder, ['rev-parse', '--show-toplevel']);
  if (!root) throw new Error(`${folder} is not in a git project.`);
  const left = run(root, ['--no-optional-locks', 'status', '--porcelain']).split('\n').filter(Boolean);
  if (left.length) {
    console.log(left.map((l) => `NOT SAVED  ${l}`).join('\n'));
    process.exitCode = 1;
  } else {
    const project = values.project || path.basename(root), steps = load(values.state);
    if (steps.projects[project]) store(values.state, apply(steps, 'saved', { project, next: values.next }));
    console.log(`Saved. Everything is committed; the last commit is ${works(root, ['log', '-1', '--format=%h %s'])}`);
    // The page is a view of what is saved already: its trouble is said, and is not the step's.
    if (readList(listFile(values.home)).some((p) => same(p.folder, root))) {
      const page = spawnSync(process.execPath, [path.join(__dirname, 'lore.js'), 'all', '--home', values.home], { encoding: 'utf8', windowsHide: true });
      if (page.status === 0) console.log('The lore is written again.');
      else console.log(`The lore was not written: ${(page.stdout.split('\n').find((l) => l.startsWith('LEFT OUT')) || page.stderr).trim()}`);
    }
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
}
