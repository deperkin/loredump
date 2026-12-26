'use strict';
// Makes the git project of Tidepool, the made-up app in tidepool.js.
//
//   node demo/make-demo.js [folder] [--again]
//
// The same commits each time, down to their ids: no clock, no chance. --again
// replaces a folder, but only one that this script made.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const demo = require('./tidepool.js');

const MARK = 'made-by-make-demo';
const START = Date.UTC(2025, 1, 3) / 1000; // a Monday
const DAY = 86400;

/** Numbers that look like chance and are the same each time. */
function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

let roll = dice(7);
const between = (a, b) => a + Math.floor(roll() * (b - a + 1));
const capital = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);

const VERBS = ['read', 'draw', 'keep', 'find', 'sort', 'merge', 'round', 'check', 'move', 'count', 'pick', 'clear'];
const THINGS = ['Tide', 'Pool', 'Beach', 'Wave', 'Harbour', 'Crab', 'Pin', 'Day', 'Hour', 'Plan', 'Card', 'Edge'];
const STEPS = ['const low = Math.min(...list.map((x) => x.height));', 'if (!list.length) return null;', 'const sorted = [...list].sort((a, b) => a.time - b.time);', 'for (const item of list) seen.add(item.id);', 'const share = done / Math.max(1, list.length);', 'if (at < list[0].time) return list[0];', 'const next = list.find((x) => x.time > at);', 'out.push({ ...item, height: Math.round(item.height * 100) / 100 });'];

let made = 0;
function piece(test) {
  const name = `${VERBS[between(0, 11)]}${THINGS[between(0, 11)]}${(made += 1)}`;
  if (test) return `test('${name} gives the same answer twice', () => {\n  const list = harbour(${between(2, 30)});\n  assert.deepEqual(${name}(list), ${name}(list));\n});\n\n`;
  const steps = Array.from({ length: between(3, 14) }, () => `  ${STEPS[between(0, STEPS.length - 1)]}`);
  return `export function ${name}(list, at, seen = new Set(), done = 0, out = []) {\n${steps.join('\n')}\n  return out;\n}\n\n`;
}

/** What a commit changes: pieces added to a file or two, now and then some taken away. */
function change(files, commit) {
  const { dir, mark, day } = commit, changed = new Map();
  const put = (p, text) => { files.set(p, text); changed.set(p, text); };
  const grow = (p, n, test) => put(p, (files.get(p) || '') + Array.from({ length: n }, () => piece(test)).join(''));
  if (mark === '#') {
    const p = `docs/${commit.slug}.md`;
    put(p, `# ${capital(commit.text)}\n\n${'Written on a windy day.\n'.repeat(between(4, 30))}`);
    return changed;
  }
  const names = ['index', 'draw', 'data', 'view'], base = dir.split('/').pop();
  const p = `${dir}/${names[between(0, Math.min(3, 1 + Math.floor(day / 40)))]}.js`;
  if (mark === '?') grow(`tests/${base}.test.js`, between(4, 9), true);
  else if (mark === '!') {
    grow(p, 1);
    grow(`tests/${base}.test.js`, 1, true);
  } else {
    grow(p, between(2, 6));
    if (roll() < 0.35) grow(`${dir}/${names[between(0, 3)]}.js`, between(1, 3));
    if (roll() < 0.55) grow(`tests/${base}.test.js`, between(1, 3), true);
  }
  // The clean-up before 1.0.
  if (day > 150 && roll() < 0.4) {
    const text = files.get(p) || '', at = text.indexOf('export function', Math.floor(text.length / 3));
    if (at > 0) put(p, text.slice(0, at));
  }
  return changed;
}

function timeline() {
  const list = [];
  for (const { name, dir, from, to, commits } of demo.features) {
    const left = [...demo.after];
    commits.forEach((line, k) => {
      const mark = /^[!?#] /.test(line) ? line[0] : '', [text, more] = line.replace(/^[!?#] /, '').split(' | ');
      const day = from + Math.round(((to - from) * k) / Math.max(1, commits.length - 1)) + (k ? between(-2, 2) : 0);
      const add = (d, m, words, long) => list.push({ dir, mark: m, text: words, more: long, day: Math.max(0, d), subject: `${name}: ${m === '!' ? 'fix: ' : m === '?' ? 'tests: ' : ''}${words}`, slug: words.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40), minute: between(7 * 60, 22 * 60) });
      add(day, mark, text, more);
      // Work comes in bursts: some changes need nothing more, some a week of it.
      const burst = mark || dir === 'docs' ? 0 : Math.floor(roll() ** 2 * 7);
      for (let n = 0; n < burst && left.length; n += 1) {
        const [next] = left.splice(between(0, left.length - 1), 1), m = /^[!?] /.test(next) ? next[0] : '';
        add(Math.min(240, day + 1 + n), m, m ? next.slice(2) : next);
      }
    });
  }
  for (const [day, version, text] of demo.releases) list.push({ version, subject: `Release ${version}: ${text}`, day, minute: 23 * 60 });
  return list.sort((a, b) => a.day - b.day || a.minute - b.minute);
}

function stream() {
  roll = dice(7);
  made = 0;
  const out = [], files = new Map(), list = timeline(), marks = {};
  const blob = (text) => `data ${Buffer.byteLength(text)}\n${text}\n`;
  let mark = 0;
  const commit = (branch, c, changed, from) => {
    const when = `Tidepool <tidepool@example.com> ${START + c.day * DAY + c.minute * 60} +0000`;
    out.push(`commit refs/heads/${branch}\nmark :${(mark += 1)}\nauthor ${when}\ncommitter ${when}\n${blob(c.more ? `${c.subject}\n\n${c.more}\n` : `${c.subject}\n`)}`);
    if (from) out.push(`from :${from}\n`);
    for (const [p, text] of changed) out.push(`M 100644 inline ${p}\n${blob(text)}`);
    out.push('\n');
    return mark;
  };
  const lastBefore = {};
  for (const c of list) {
    let changed;
    if (c.version) {
      const text = `${JSON.stringify({ name: 'tidepool', version: c.version, private: true }, null, 2)}\n`;
      changed = new Map([['package.json', text]]);
    } else changed = change(files, c);
    const m = commit('main', c, changed);
    lastBefore[c.day] = m;
    if (c.version) {
      marks[c.version] = m;
      out.push(`reset refs/tags/v${c.version}\nfrom :${m}\n\n`);
    }
  }
  const end = Math.max(...list.map((c) => c.day)) + 1;
  commit('main', { subject: 'Tests and tools: the history page, its drawing and the rules', day: end, minute: 600 }, new Map([
    ['CLAUDE.md', demo.claude],
    ['docs/release.md', demo.release],
    ['.factory/.gitignore', 'history.html\nmeasurements.tsv\n'],
    ['.factory/history.json', `${JSON.stringify(demo.config, null, 2)}\n`],
    ['.factory/flow.json', `${JSON.stringify(demo.flow, null, 2)}\n`],
  ]));
  for (const { name, day, commits } of demo.branches) {
    const start = Math.max(...Object.keys(lastBefore).map(Number).filter((d) => d <= day));
    commits.forEach((subject, k) => commit(name, { subject, day: day + k * 2, minute: 700 + k * 40 }, new Map([[`src/${name}/index.js`, Array.from({ length: k + 2 }, () => piece()).join('')]]), k ? 0 : lastBefore[start]));
  }
  return out.join('');
}

/** Makes the project in `folder`, which has to be empty or not there. */
function make(folder) {
  fs.mkdirSync(folder, { recursive: true });
  if (fs.readdirSync(folder).length) throw new Error(`${folder} is not empty.`);
  const git = (args, input) => execFileSync('git', args, { cwd: folder, input, encoding: 'utf8', windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  git(['init', '-q', '-b', 'main']);
  git(['config', 'core.autocrlf', 'false']);
  fs.writeFileSync(path.join(folder, '.git', MARK), '');
  git(['fast-import', '--quiet'], stream());
  git(['reset', '-q', '--hard', 'main']);
  const ids = Object.keys(demo.config.measurements);
  const rows = demo.releases.flatMap(([day, version]) => {
    const commit = git(['rev-parse', '--short=8', `v${version}^{commit}`]).trim(), date = new Date((START + day * DAY) * 1000).toISOString().slice(0, 10);
    return demo.measured[version].map((value, k) => [date, commit, ids[k], value, version].join('\t'));
  });
  fs.writeFileSync(path.join(folder, '.factory', 'measurements.tsv'), `# date, commit, measurement, value, note\n${rows.join('\n')}\n`);
}

if (require.main === module) {
  const again = process.argv.includes('--again');
  const folder = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(__dirname, 'tidepool'));
  if (again && fs.existsSync(path.join(folder, '.git', MARK))) fs.rmSync(folder, { recursive: true, force: true });
  try {
    make(folder);
    console.log(`${folder}: Tidepool, a project that does not exist`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

module.exports = { make };
