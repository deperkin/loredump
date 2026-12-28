#!/usr/bin/env node
'use strict';
// Sets a project up. The skill /loredump:setup asks the questions and calls this.
//
//   setup.js look [folder]          what is there: JSON. Changes nothing.
//   setup.js show [folder] < x.json  the files as they would be written. Changes nothing.
//   setup.js write [folder] < x.json writes them, and puts the project on the lore page
//   setup.js undo-show [folder]     what undo would take away, and what it leaves. Changes nothing.
//   setup.js undo [folder] [--state <folder>]  does it
//   setup.js uninstall-show          the projects set up on this computer, and the plugin's own files
//   setup.js uninstall [--forget] [--state <folder>]  undoes them all; --forget: the plugin's files too
//
// The choices, as JSON on the input: { "name", "checks": [{ name, run, slow }],
// "rules": [an id, or a sentence of your own], "steps": true, "ask": true,
// "never": [folders], "secrets": true, "notes": "docs/notes.md" }
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { works } = require('../lib/git.js');
const { HOME, listFile, readList, add, same, setups, noteSetup } = require('../lib/home.js');
const { checkFile, timesFile } = require('../lib/checks.js');
const { look, plan, write, planUndo, undo } = require('../lib/setup.js');

function choices() {
  let text = '';
  try {
    text = fs.readFileSync(0, 'utf8');
    return JSON.parse(text);
  } catch (e) {
    throw new Error(text.trim() ? `The choices are not good JSON: ${e.message}` : 'The choices are missing: JSON on the input.');
  }
}

/** What changes in one file: all of a new one, the new lines of another. */
function change({ file, text, was }) {
  const old = new Set((was || '').split(/\r?\n/)), now = text.trimEnd().split(/\r?\n/);
  const lines = was === null ? now : now.filter((l) => !old.has(l));
  return `${was === null ? 'NEW    ' : 'CHANGED'} ${file}\n${lines.map((l) => `    ${l}`).join('\n')}`;
}

const undone = ({ files, stays }) => [...files.map((f) => `${f.text === null ? 'DELETE ' : 'CHANGE '} ${f.file}`), ...stays.map((s) => `STAYS   ${s}`)].join('\n');

function takeBack(root, home, state) {
  console.log(undone(undo(root)));
  noteSetup(home, root, false);
  for (const file of [checkFile, timesFile]) fs.rmSync(file(state || HOME, root), { force: true });
  // Only when setup put it there: a project that the person added stays on the page.
  if (!readList(listFile(home)).some((p) => p.by === 'setup' && same(p.folder, root))) return;
  const r = spawnSync(process.execPath, [path.join(__dirname, 'lore.js'), 'remove', root, '--home', home], { encoding: 'utf8', windowsHide: true });
  console.log(readList(listFile(home)).some((p) => same(p.folder, root)) ? `Still on the lore page: ${r.stderr.trim()}` : 'Taken off the lore page.');
}

// What the plugin itself keeps in its folder. Anything else there, such as settings, is the person's.
const OWN = ['projects.json', 'lore.html', 'dashboard.html', 'sessions.json', 'current-step.json', 'checks', 'cache', 'yardsticks.json', 'measuring'];

function uninstallShow(home) {
  const all = setups(home);
  console.log(all.length ? 'Projects that were set up:' : 'No project is set up on this computer.');
  for (const root of all) {
    try {
      console.log(`\n${root}\n${undone(planUndo(root))}`);
    } catch (e) {
      console.log(`\n${root}\nNOTHING TO DO: ${fs.existsSync(root) ? e.message : 'the folder is not there any more.'}`);
    }
  }
  const own = OWN.filter((f) => fs.existsSync(path.join(home, f)));
  console.log(`\n${own.length ? `The plugin's own files in ${home}: ${own.join(', ')}` : 'The plugin keeps no files of its own.'}`);
}

function uninstall(home, state, forget) {
  for (const root of setups(home)) {
    console.log(`\n${root}`);
    let isOn = false;
    try {
      isOn = !!planUndo(root);
    } catch (e) {
      console.log(`Nothing to do: ${fs.existsSync(root) ? e.message : 'the folder is not there any more.'}`);
    }
    if (isOn) takeBack(root, home, state);
    else noteSetup(home, root, false);
  }
  if (!forget) return;
  for (const f of OWN) fs.rmSync(path.join(home, f), { recursive: true, force: true });
  const left = fs.existsSync(home) ? fs.readdirSync(home) : [];
  if (left.length) console.log(`\n${home} stays, for what is yours in it: ${left.join(', ')}`);
  else {
    fs.rmSync(home, { recursive: true, force: true });
    console.log(`\nDeleted ${home}`);
  }
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { home: { type: 'string', default: HOME }, state: { type: 'string' }, forget: { type: 'boolean' } } });
  const home = path.resolve(values.home), [command, given = '.'] = positionals;
  if (command === 'uninstall-show') return uninstallShow(home);
  if (command === 'uninstall') return uninstall(home, values.state, values.forget);
  const folder = path.resolve(given), root = works(folder, ['rev-parse', '--show-toplevel']);
  if (!root) throw new Error(`${folder} is not in a git project. Lore Dump needs one: git init`);
  if (command === 'look') return console.log(JSON.stringify(look(root), null, 2));
  if (command === 'show') return console.log(plan(root, choices()).files.map(change).join('\n\n') || 'Nothing would change.');
  if (command === 'undo-show') return console.log(undone(planUndo(root)));
  if (command === 'undo') return takeBack(root, home, values.state);
  if (command !== 'write') throw new Error('There are look, show, write, undo-show, undo, uninstall-show and uninstall.');

  const { files, trouble } = write(root, choices());
  noteSetup(home, root, true);
  console.log(files.map((f) => `${f.was === null ? 'Wrote' : 'Changed'} ${f.file}`).join('\n') || 'Nothing had to change.');
  if (trouble) console.log(trouble);
  try {
    console.log(add(home, [root], 'setup').added.length ? 'The project is on your lore page now. /lore opens it.' : 'The project was on your lore page already.');
  } catch (e) {
    console.log(`Not on the lore page yet: ${e.message}`);
  }
}

try {
  main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
