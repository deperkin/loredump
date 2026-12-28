#!/usr/bin/env node
'use strict';
const HELP = `Writes the lore of a project, or of several in one page.

  lore.js [folder] [--open]          one project: .lore/lore.html in it
  lore.js <folder> ... --out x.html  one or several, written to a file of your choice

Your own projects together, in one page in ~/.claude/lore:

  lore.js add <folder> ...           put projects on the list and write the page
  lore.js remove <name> ...          take projects off the list; they are not touched
  lore.js list                       show the list
  lore.js all [--open]               write the page again

  --open   open the page      --max 5000   the most commits per project
  --list projects.json --out x.html        another list: [{ "folder", "settings" }]

"settings" in a list is a folder that takes the place of the project's .lore/, so
that nothing has to be written in the project. The page needs no network.`;
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { build, page } = require('../lib/build.js');
const { buildAll } = require('../lib/side-by-side.js');
const { tidyCache } = require('../lib/cache.js');
const { open } = require('../lib/open.js');
const { HOME, listFile, pageFile, readList, add, remove } = require('../lib/home.js');

/** Reads the projects and writes their page. One that cannot be read is named and left out. */
async function write(wanted, out, max, cache, state) {
  const read = [], answers = wanted.length === 1 ? [build(wanted[0].folder, { max, cache, state, settings: wanted[0].settings })] : await buildAll(wanted, { max, cache, state });
  answers.forEach(({ data, error }, i) => {
    if (data) return read.push(data);
    console.log(`LEFT OUT ${wanted[i].folder}: ${error}`);
    process.exitCode = 1;
  });
  if (cache) tidyCache(cache, answers.filter((a) => a.repo).map((a) => a.repo));
  if (!read.length) throw new Error('None of the projects could be read.');
  fs.writeFileSync(out, page(read));
  for (const data of read) {
    const side = data.commits.length - data.main;
    console.log(`${data.name}: ${data.main} commits${data.left ? ` (the newest; ${data.left} older ones left out)` : ''}, ${data.features} features, ${data.columns.length} columns${side ? `, ${side} commits on side branches` : ''}`);
  }
  console.log(out);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' }, list: { type: 'string' }, home: { type: 'string', default: HOME }, max: { type: 'string', default: '5000' }, open: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return console.log(HELP);
  const max = Number(values.max), home = path.resolve(values.home);
  if (!Number.isInteger(max) || max < 1) throw new Error('--max needs a whole number above 0.');
  const [command, ...rest] = positionals;
  let wanted, cache, out = values.out && path.resolve(values.out);

  if (['add', 'remove', 'list', 'all'].includes(command)) {
    if (/add|remove/.test(command) && !rest.length) throw new Error(`Which project? lore.js ${command} <folder>`);
    if (command === 'add') {
      const { added, there } = add(home, rest);
      for (const p of added) console.log(`Added ${p}`);
      for (const p of there) console.log(`Already on the list: ${p}`);
    }
    if (command === 'remove') remove(home, rest);
    wanted = readList(listFile(home));
    if (command === 'list') return console.log(wanted.map((p) => p.folder).join('\n') || 'The list is empty. Add a project: lore.js add <folder>');
    if (!wanted.length) {
      // The old page would still show what was taken off.
      fs.rmSync(pageFile(home), { force: true });
      if (command === 'remove') return console.log('The list is empty now.');
      throw new Error('The list is empty. Add a project: lore.js add <folder>');
    }
    out ||= pageFile(home);
    cache = path.join(home, 'cache');
  } else if (values.list) {
    wanted = readList(path.resolve(values.list));
    if (!wanted.length) throw new Error(`There are no projects in ${values.list}.`);
  } else wanted = (positionals.length ? positionals : ['.']).map((folder) => ({ folder: path.resolve(folder) }));

  if (!out) {
    if (wanted.length > 1 || values.list) throw new Error('Several projects need --out: where the page is written.');
    const { dir } = build(wanted[0].folder, { max: 1 });
    fs.mkdirSync(dir, { recursive: true });
    const ignore = path.join(dir, '.gitignore');
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, 'lore.html\n');
    out = path.join(dir, 'lore.html');
  }
  await write(wanted, out, max, cache, home);
  if (values.open) open(out);
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
