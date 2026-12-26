#!/usr/bin/env node
'use strict';
// The step being worked on, for the band above the chat. One file per computer,
// outside every project: ~/.claude/lore/current-step.json
//
//   step.js set   --project P --title T [--phase X] [--left L]... [--next N]
//   step.js phase --project P --phase X [--done D]... [--left L]...
//   step.js saved --project P [--next N]
//   step.js show
//
// `set` starts a step; `phase` says what is happening now, adds to "done" and,
// with --left, replaces what is left; `saved` closes it. --state is another folder.
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { HOME } = require('../lib/home.js');

const fileIn = (state) => path.join(state || HOME, 'current-step.json');

function load(state) {
  let text;
  try {
    text = fs.readFileSync(fileIn(state), 'utf8');
  } catch {
    return { projects: {} };
  }
  // A file that is there but cannot be read is not overwritten: it holds other projects' steps.
  try {
    const data = JSON.parse(text);
    if (data && typeof data.projects === 'object' && data.projects) return data;
  } catch {
    // Said below.
  }
  throw new Error(`${fileIn(state)} cannot be read. Look at it, or move it away.`);
}

function store(state, data) {
  const file = fileIn(state), next = `${file}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Written beside it first, so that the band never reads half a file.
  fs.writeFileSync(next, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(next, file);
}

/** The new data after one command. */
function apply(data, command, v, now = new Date().toISOString()) {
  if (!v.project) throw new Error('--project is needed.');
  const old = data.projects[v.project];
  if (command !== 'set' && !old) throw new Error(`There is no step for ${v.project} yet: use set first.`);
  let step;
  if (command === 'set') {
    if (!v.title) throw new Error('--title is needed.');
    step = { title: v.title, phase: v.phase || 'started', done: v.done || [], left: v.left || [], next: v.next || '', saved: false, started: now };
  } else if (command === 'phase') {
    step = { ...old, phase: v.phase || old.phase, done: [...(old.done || []), ...(v.done || [])], left: v.left || old.left || [], next: v.next ?? old.next, saved: false };
  } else if (command === 'saved') {
    step = { ...old, phase: 'Saved', left: [], next: v.next ?? old.next, saved: true };
  } else throw new Error(`"${command}" is not known. There are set, phase, saved and show.`);
  return { ...data, projects: { ...data.projects, [v.project]: { ...step, updated: now } }, last: v.project };
}

function main() {
  const one = { type: 'string' }, many = { type: 'string', multiple: true };
  const { values, positionals: [command = 'show'] } = parseArgs({ allowPositionals: true, options: { project: one, title: one, phase: one, next: one, state: one, done: many, left: many } });
  const data = load(values.state);
  if (command === 'show') {
    const all = Object.entries(data.projects).sort((a, b) => String(b[1].updated).localeCompare(String(a[1].updated)));
    return console.log(all.map(([name, s]) => `${name}: ${s.title}, ${s.phase}${s.left?.length ? `. Left: ${s.left.join('; ')}` : ''}${s.next ? `. Next: ${s.next}` : ''}`).join('\n') || 'No step yet.');
  }
  const next = apply(data, command, values);
  store(values.state, next);
  console.log(`${values.project}: ${next.projects[values.project].title}, ${next.projects[values.project].phase}`);
}

if (require.main === module) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

module.exports = { load, store, apply };
