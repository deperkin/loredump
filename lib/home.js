'use strict';
// The person's own list of projects, and the page of all of them. It lives
// outside every project: ~/.claude/lore/projects.json, lore.html beside it.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { works } = require('./git.js');
const { DIR, readConfig } = require('./build.js');

const HOME = path.join(os.homedir(), '.claude', 'lore');
const listFile = (home) => path.join(home, 'projects.json');
const pageFile = (home) => path.join(home, 'lore.html');
const setupsFile = (home) => path.join(home, 'setups.json');

/** Two spellings of one folder are one folder; Windows does not mind capitals. */
const same = (a, b) => {
  const plain = (p) => { const q = path.resolve(p).replace(/\\/g, '/').replace(/\/$/, ''); return process.platform === 'win32' ? q.toLowerCase() : q; };
  return plain(a) === plain(b);
};

/** [{ folder, settings? }] with full paths. A list that is not there is empty. */
function readList(file) {
  if (!fs.existsSync(file)) return [];
  let list;
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${file} could not be read: ${e.message}`);
  }
  if (!Array.isArray(list) || list.some((p) => !p || typeof p.folder !== 'string')) throw new Error(`${file} needs a list of projects, each with a "folder".`);
  const at = (p) => path.resolve(path.dirname(file), p);
  return list.map((p) => ({ folder: at(p.folder), ...(p.settings ? { settings: at(p.settings) } : {}), ...(p.by ? { by: p.by } : {}) }));
}

function writeList(home, list) {
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(listFile(home), `${JSON.stringify(list, null, 2)}\n`);
}

/** Adds projects; any folder inside one will do. Answers what was added and what was there already. `by` says who did, for undo. */
function add(home, folders, by) {
  const list = readList(listFile(home)), added = [], there = [];
  for (const folder of folders) {
    const root = works(path.resolve(folder), ['rev-parse', '--show-toplevel']);
    if (!root) throw new Error(`${folder} is not a git project, so it has no history to show.`);
    if (works(root, ['rev-parse', '--verify', '--quiet', 'HEAD']) === null) throw new Error(`${folder} has no commits yet.`);
    if (list.some((p) => same(p.folder, root))) there.push(root);
    else {
      list.push({ folder: root, ...(by ? { by } : {}) });
      added.push(root);
    }
  }
  if (added.length) writeList(home, list);
  return { added, there };
}

/** Takes projects off the list, by folder or by the folder's name. The projects themselves are not touched. */
function remove(home, names) {
  let list = readList(listFile(home));
  for (const name of names) {
    const rest = list.filter((p) => !same(p.folder, name) && path.basename(p.folder).toLowerCase() !== name.toLowerCase());
    if (rest.length === list.length) throw new Error(`${name} is not on the list. On it: ${list.map((p) => path.basename(p.folder)).join(', ') || 'nothing'}.`);
    list = rest;
  }
  writeList(home, list);
}

/** The projects that were set up on this computer, so that uninstall can find them all. */
function setups(home) {
  try {
    return JSON.parse(fs.readFileSync(setupsFile(home), 'utf8')).filter((f) => typeof f === 'string');
  } catch {
    return [];
  }
}

function noteSetup(home, root, isOn) {
  const list = setups(home).filter((f) => !same(f, root));
  if (isOn) list.push(root);
  fs.mkdirSync(home, { recursive: true });
  if (list.length) fs.writeFileSync(setupsFile(home), `${JSON.stringify(list, null, 2)}\n`);
  else fs.rmSync(setupsFile(home), { force: true });
}

/** Where the last check of a project is kept. Two projects may have folders of the same name. */
const checkFile = (state, root) => path.join(state, 'checks', `${path.basename(root)}-${crypto.createHash('sha1').update(root).digest('hex').slice(0, 6)}.json`);

/** A project's settings: its own .lore/, else the folder that the person's list names for it. */
function settingsOf(root, home = HOME) {
  const own = path.join(root, DIR);
  const dir = fs.existsSync(path.join(own, 'lore.json')) ? own : readList(listFile(home)).find((p) => p.settings && same(p.folder, root))?.settings || own;
  return { dir, config: readConfig(dir) };
}

module.exports = { HOME, listFile, pageFile, readList, add, remove, same, settingsOf, checkFile, setups, noteSetup };
