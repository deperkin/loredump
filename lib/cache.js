'use strict';
// What was read of a project, kept for the next time the page is written. A commit
// never changes, so only new ones have to be read; and when nothing at all changed,
// the whole project is taken as it was. Two files per project in ~/.claude/lore/cache;
// without them all is read anew, so they may be deleted at any time.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run, works } = require('./git.js');

const FORMAT = 1; // another number when what is kept changes: older files then do not count
// The code that makes a project of what git said: another version of it may make something else.
const CODE = ['build.js', 'git.js', 'numbers.js', 'sort.js'].map((f) => path.join(__dirname, f));

const hash = (text) => crypto.createHash('sha1').update(text).digest('hex');
const fileOf = (dir, repo, end) => path.join(dir, `${path.basename(repo)}-${hash(path.resolve(repo).toLowerCase()).slice(0, 10)}${end}`);
const FILES = '.json', WHOLE = '.whole.json';

function read(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** Written beside it first, so that nobody reads half a file. */
function store(file, value) {
  const next = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(next, JSON.stringify(value));
    fs.renameSync(next, file);
  } catch {
    // The page does not need it; the next time takes longer.
    fs.rmSync(next, { force: true });
  }
}

/** What can make git answer otherwise for a commit that is the same: attributes, a cut-off history. */
const aside = (repo, own) => [path.join(repo, '.gitattributes'), path.join(own, 'info', 'attributes'), path.join(own, 'shallow')].map(read);
const ownFolder = (repo) => path.resolve(repo, run(repo, ['rev-parse', '--git-common-dir']).trim());

/** `files`: commit to what it changed. `counts`: pattern to a Map of blob to how often it stands there. */
function openCache(dir, repo) {
  const files = new Map(), counts = new Map();
  if (!dir) return { files, counts, save() {} };
  const file = fileOf(dir, repo, FILES);
  const state = hash(JSON.stringify([FORMAT, aside(repo, ownFolder(repo)), run(repo, ['for-each-ref', 'refs/replace']), works(repo, ['config', '--get-regexp', '^(diff\\.|core\\.(attributesfile|bigfilethreshold))'])]));
  const size = () => files.size + [...counts.values()].reduce((a, m) => a + m.size, 0);
  try {
    const kept = JSON.parse(read(file));
    if (kept.state === state) {
      for (const [id, list] of kept.files) files.set(id, list);
      for (const [words, list] of kept.counts) counts.set(words, new Map(list));
    }
  } catch {
    // Not there, or cut off: read anew.
  }
  const was = size();
  return { files, counts, save() { if (size() !== was) store(file, { state, files: [...files], counts: [...counts].map(([words, m]) => [words, [...m]]) }); } };
}

/**
 * The project as it was made the last time: `kept`, when no branch, tag or setting
 * changed since, else null. `settings` ends with the file of the measurements.
 */
function openWhole(dir, repo, settings) {
  const none = { kept: null, keep: (value) => value };
  if (!dir) return none;
  // Asked before the history is read: a commit made meanwhile is then seen the next time.
  const [own, head] = (works(repo, ['rev-parse', '--git-common-dir', 'HEAD']) || '').split('\n');
  if (!head) return none;
  const refs = run(repo, ['for-each-ref', '--format=%(HEAD) %(refname) %(objectname) %(symref)']), place = path.resolve(repo, own);
  const configs = [path.join(place, 'config'), path.join(os.homedir(), '.gitconfig')];
  const state = hash(JSON.stringify([FORMAT, head, refs, aside(repo, place), settings, read(settings.at(-1)), ...[...configs, ...CODE].map(read)]));
  const file = fileOf(dir, repo, WHOLE);
  let kept = null;
  try {
    const last = JSON.parse(read(file));
    if (last.state === state) kept = last.value;
  } catch {
    // Not there, or cut off: read anew.
  }
  return { kept, keep(value) { store(file, { state, value }); return value; } };
}

/** Deletes what was kept of projects that are not on the list any more. */
function tidyCache(dir, repos) {
  if (!fs.existsSync(dir)) return;
  const wanted = new Set(repos.flatMap((r) => [FILES, WHOLE].map((end) => path.basename(fileOf(dir, r, end)))));
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.json') && !wanted.has(f)) fs.rmSync(path.join(dir, f), { force: true });
}

module.exports = { openCache, openWhole, tidyCache };
