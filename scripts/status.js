#!/usr/bin/env node
'use strict';
// What the band above the chat shows, as one line of JSON.
//
//   node scripts/status.js <folder> [--state <folder>] [--project <name>]
//
// The state folder (~/.claude/lore) holds current-step.json, { projects: {
// <name>: { title, phase, saved, updated } } }, and checks/<any>.json, { app,
// ts, results: [{ name, ok }] }. What is not there is null: the band then says
// nothing of it. It never fails, since the band asks every few seconds.
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { works } = require('../lib/git.js');
const { HOME, same } = require('../lib/home.js');

function json(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** The step of the project asked for, else of the one named like the folder, else the one changed last. */
function step(state, root, project) {
  const all = Object.entries((json(path.join(state, 'current-step.json')) || {}).projects || {});
  const like = (name) => all.find(([n]) => n.toLowerCase() === String(name || '').toLowerCase());
  const found = like(project) || like(path.basename(root)) || all.sort((a, b) => String(b[1].updated).localeCompare(String(a[1].updated)))[0];
  if (!found) return null;
  const [name, s] = found;
  return { project: name, title: s.title || '', phase: s.phase || '', saved: !!s.saved };
}

/** The last check of this very project. `old` when something was committed after it. */
function check(state, root) {
  const dir = path.join(state, 'checks');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return null;
  }
  const last = files.map((f) => json(path.join(dir, f))).filter((c) => c && c.app && Array.isArray(c.results) && same(c.app, root)).sort((a, b) => String(b.ts).localeCompare(String(a.ts)))[0];
  if (!last) return null;
  const failed = last.results.filter((r) => r.ok === false).map((r) => r.name);
  const commit = Date.parse(works(root, ['log', '-1', '--format=%cI']) || '');
  return { at: Date.parse(last.ts), failed, passed: last.results.filter((r) => r.ok === true).length, old: commit > Date.parse(last.ts) };
}

function status(folder, { state = HOME, project } = {}) {
  const root = works(folder, ['rev-parse', '--show-toplevel']);
  const changes = root && works(root, ['--no-optional-locks', 'status', '--porcelain']);
  return { name: path.basename(root || folder), step: step(state, root || folder, project), check: root ? check(state, root) : null, changed: root && changes !== null ? changes.split('\n').filter(Boolean).length : null };
}

if (require.main === module) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { state: { type: 'string' }, project: { type: 'string' } } });
  console.log(JSON.stringify(status(path.resolve(positionals[0] || '.'), values)));
}

module.exports = { status };
