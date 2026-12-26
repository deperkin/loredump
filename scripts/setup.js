#!/usr/bin/env node
'use strict';
// Sets a project up. The skill /lore-dump:setup asks the questions and calls this.
//
//   setup.js look [folder]          what is there: JSON. Changes nothing.
//   setup.js show [folder] < x.json  the files as they would be written. Changes nothing.
//   setup.js write [folder] < x.json writes them, and puts the project on the lore page
//
// The choices, as JSON on the input: { "name", "checks": [{ name, run, slow }],
// "rules": [an id, or a sentence of your own], "steps": true, "ask": true,
// "never": [folders], "secrets": true, "notes": "docs/notes.md" }
const fs = require('node:fs');
const path = require('node:path');
const { works } = require('../lib/git.js');
const { HOME, add } = require('../lib/home.js');
const { look, plan, write } = require('../lib/setup.js');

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

function main() {
  const args = process.argv.slice(2), at = args.indexOf('--home');
  const home = at < 0 ? HOME : path.resolve(args.splice(at, 2)[1]);
  const [command, given = '.'] = args, folder = path.resolve(given), root = works(folder, ['rev-parse', '--show-toplevel']);
  if (!root) throw new Error(`${folder} is not in a git project. Lore Dump needs one: git init`);
  if (command === 'look') return console.log(JSON.stringify(look(root), null, 2));
  if (command === 'show') return console.log(plan(root, choices()).files.map(change).join('\n\n') || 'Nothing would change.');
  if (command !== 'write') throw new Error('There are look, show and write.');

  const { files, trouble } = write(root, choices());
  console.log(files.map((f) => `${f.was === null ? 'Wrote' : 'Changed'} ${f.file}`).join('\n') || 'Nothing had to change.');
  if (trouble) console.log(trouble);
  try {
    console.log(add(home, [root]).added.length ? 'The project is on your lore page now. /lore opens it.' : 'The project was on your lore page already.');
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
