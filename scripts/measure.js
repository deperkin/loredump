#!/usr/bin/env node
'use strict';
const HELP = `Measures the app of a project, and keeps what else the computer does out of it.

  measure.js [folder]                  measures and shows the numbers beside the last ones
  measure.js [folder] --save           and adds them to .lore/measurements.tsv
  measure.js [folder] --only start,size
  --wait 3      the most minutes to wait for the other programs to be quiet
  --anyway      does not wait; such numbers show the way only and are never saved

What is measured stands in "measurements" of .lore/lore.json, or of the lore.json in the
project's settings folder when the list of projects names one. Each has a "name", a
"unit", "better" ("up" or "down"), "what", and one of:

  "run": "node cli.js help"                 how long the command takes, in s or ms
  "run": "npm start", "until": "listening"  how long until it says that; then it is stopped
  "run": "node bench.js", "read": "(\\\\d+) MB"  the number that it prints
  "size": "dist"                            how large a file or a folder is; "bin/*.exe" too

"against": "a command" is a yardstick of the project's own, best an older build doing
the same; without it a small fixed task is used. "beforeMeasuring": "npm run build",
beside "measurements", is run once at the start. These are command lines from the
project's own file: read it before you measure a project that you do not know.`;
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { works } = require('../lib/git.js');
const { placeOf } = require('../lib/build.js');
const { HOME, settingsOf } = require('../lib/home.js');
const { measure, takeTurn, once, task, rounded, middle, nameOfPc } = require('../lib/measure.js');

const TIMES = { ms: 1, s: 1000, min: 60_000 };
const SIZES = { bytes: 1, kB: 1e3, KB: 1e3, MB: 1e6, GB: 1e9, KiB: 2 ** 10, MiB: 2 ** 20, GiB: 2 ** 30 };
const HEAD = '# date, commit, measurement, value, note: with tabs between them\n';

function sizeOf(root, what) {
  const full = path.resolve(root, what), name = path.basename(full), dir = path.dirname(full);
  const sum = (p) => { const s = fs.statSync(p); return s.isDirectory() ? fs.readdirSync(p).reduce((a, f) => a + sum(path.join(p, f)), 0) : s.size; };
  let found = [full];
  if (name.includes('*')) {
    const like = new RegExp(`^${name.split('*').map((t) => t.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
    found = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => like.test(f)).map((f) => path.join(dir, f)) : [];
  }
  if (!found.length || !fs.existsSync(found[0])) throw new Error(`${what} is not there. Has the app been built?`);
  return found.reduce((a, p) => a + sum(p), 0);
}

/** One measurement: { value, note } or { problem }. */
async function take(id, m, root, { yardsticks, minutes, anyway }) {
  if (m.size) {
    if (!SIZES[m.unit]) throw new Error(`"unit" has to be one of ${Object.keys(SIZES).join(', ')}.`);
    return { value: sizeOf(root, m.size) / SIZES[m.unit], note: '' };
  }
  const isTime = !!TIMES[m.unit], pattern = m.read && (m.read === true ? /(-?\d+(?:\.\d+)?)(?!.*\d)/s : new RegExp(m.read));
  if (!m.read && !isTime) throw new Error(`"unit" has to be one of ${Object.keys(TIMES).join(', ')}, or "read" says where the number stands in what the command prints.`);
  const run = async () => {
    const { ms, text } = await once(m.run, { cwd: root, until: m.until });
    if (!pattern) return ms / TIMES[m.unit];
    const value = parseFloat(pattern.exec(text)?.[1]);
    if (!Number.isFinite(value)) throw new Error(`"${m.run}" printed no number where "read" looks for it:\n${text.trimEnd().split(/\r?\n/).slice(-5).join('\n')}`);
    return value;
  };
  const own = m.against && (async () => (await once(m.against, { cwd: root, until: m.until })).ms);
  const key = own ? `${root} ${id}: ${m.against}` : `task, ${nameOfPc()}`;
  const r = await measure({ run, yardstick: isTime ? own || task : null, usual: yardsticks[key], patience: minutes * 60_000, isBusyFine: anyway });
  if (r.tooBusy) return { problem: `not measured: other programs kept the computer busy (${Math.round(r.busy * 100)}% now). Close what you can, or try again later` };
  const note = `±${Math.max(1, Math.round(r.within * 100))}%, the middle of ${r.runs} runs`;
  if (isTime && !anyway && !r.isVague) yardsticks[key] ??= r.usual;
  const said = [note, r.thrown && `${r.thrown} disturbed ones thrown away`, Math.abs(r.slow - 1) > 0.05 && `the computer was ${Math.round(Math.abs(r.slow - 1) * 100)}% ${r.slow > 1 ? 'slower' : 'faster'} than usual, taken out`].filter(Boolean).join('; ');
  return { value: r.value, note, said, ...(r.isVague ? { problem: 'too unsure to keep: it moves too much from run to run' } : {}) };
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { save: { type: 'boolean' }, only: { type: 'string' }, wait: { type: 'string', default: '3' }, anyway: { type: 'boolean' }, home: { type: 'string', default: HOME }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) return console.log(HELP);
  const folder = path.resolve(positionals[0] || '.'), root = works(folder, ['rev-parse', '--show-toplevel']), minutes = Number(values.wait);
  if (!root) throw new Error(`${folder} is not in a git project.`);
  if (!(minutes >= 0)) throw new Error('--wait needs a number of minutes.');
  if (values.save && values.anyway) throw new Error('Numbers taken with --anyway are not saved.');
  const { dir, config } = settingsOf(root, path.resolve(values.home)), all = Object.entries(config.measurements || {});
  const known = all.filter(([, m]) => m.run || m.size), only = values.only && values.only.split(',').map((n) => n.trim()).filter(Boolean);
  if (!known.length) throw new Error(`${all.length ? 'The measurements of this project are taken in a way of its own: none has a "run" or a "size".' : 'This project has no measurements yet. /loredump:measure in Claude Code sets them up; --help says how they are written.'}\nThey stand in ${path.join(dir, 'lore.json')}`);
  const strange = (only || []).filter((n) => !known.some(([id]) => id === n));
  if (strange.length) throw new Error(`There is no measurement called ${strange.join(', ')}. There are: ${known.map(([id]) => id).join(', ')}.`);

  const file = placeOf(root, dir, config, 'measurements.tsv'), old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  // A number stands at a commit, so what is measured has to be that commit.
  const changed = (works(root, ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=no']) || '').split('\n').filter((l) => l && !/\.lore\/|measurements\.tsv/.test(l));
  if (values.save && changed.length) throw new Error(`Not measured: ${changed.length} files are changed and not committed, so the numbers would stand at the wrong commit. Commit first, or measure without --save.`);
  const commit = works(root, ['rev-parse', '--short=8', 'HEAD']);
  if (!(await takeTurn(path.resolve(values.home), minutes * 60_000))) throw new Error('Not measured: another measurement is still running on this computer. Try again when it is done.');
  if (config.beforeMeasuring) {
    console.log(`First: ${config.beforeMeasuring}`);
    const r = spawnSync(config.beforeMeasuring, { cwd: root, shell: true, encoding: 'utf8', windowsHide: true, maxBuffer: 2 ** 28 });
    if (r.status !== 0) throw new Error(`"${config.beforeMeasuring}" failed:\n${`${r.stdout}${r.stderr}`.trimEnd().split(/\r?\n/).slice(-10).join('\n')}`);
  }

  const store = path.join(path.resolve(values.home), 'yardsticks.json');
  let yardsticks = {};
  try { yardsticks = JSON.parse(fs.readFileSync(store, 'utf8')); } catch { /* the first time */ }
  const was = JSON.stringify(yardsticks), today = new Date(), two = (n) => String(n).padStart(2, '0');
  const date = `${today.getFullYear()}-${two(today.getMonth() + 1)}-${two(today.getDate())}`;
  let lines = '', missing = 0;
  for (const [id, m] of known.filter(([k]) => !only || only.includes(k))) {
    let r;
    try {
      r = await take(id, m, root, { yardsticks, minutes, anyway: values.anyway });
    } catch (e) {
      r = { problem: e.message };
    }
    const earlier = old.split(/\r?\n/).map((l) => l.split('\t')).filter((l) => l[2] === id && !l[0].startsWith('#')).slice(-5).map((l) => parseFloat(l[3]));
    if (r.value !== undefined) console.log(`${m.name || id}: ${rounded(r.value)} ${m.unit || ''}${earlier.length ? `, before ${rounded(middle(earlier))}` : ''}${r.said ? `  (${r.said})` : ''}`);
    if (r.problem) { missing += 1; console.log(`${r.value === undefined ? `${m.name || id}: ` : '  '}${r.problem}`); }
    else lines += `${date}\t${commit}\t${id}\t${rounded(r.value)}${r.note ? `\t${r.note}` : ''}\n`;
  }
  if (JSON.stringify(yardsticks) !== was) {
    fs.mkdirSync(path.dirname(store), { recursive: true });
    fs.writeFileSync(store, `${JSON.stringify(yardsticks, null, 2)}\n`);
  }
  if (values.save && lines) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${old || HEAD}${old && !old.endsWith('\n') ? '\n' : ''}${lines}`);
    console.log(`Saved in ${file}, at commit ${commit}.`);
  } else if (!values.save) console.log('Not saved; --save does that.');
  if (missing) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 2;
});
