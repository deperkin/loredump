#!/usr/bin/env node
'use strict';
// Writes the dashboard: how each project on the list stands now, what needs
// attention, and what the sessions cost. One file in ~/.claude/lore; it needs
// no network. In the projects it only reads.
//
//   dash.js [--open] [--no-cost] [--state <folder>]
//   dash.js --json [--state <folder>]   the same without the cost, for the side panel; writes nothing
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { works } = require('../lib/git.js');
const { nameOf, safe } = require('../lib/build.js');
const { HOME, listFile, pageFile, readList, settingsOf } = require('../lib/home.js');
const { sessions } = require('../lib/cost.js');
const { open } = require('../lib/open.js');
const { json, check } = require('./status.js');

const DAY = 86_400_000;
const plain = (p) => { const q = path.resolve(p).replace(/\\/g, '/').replace(/\/$/, ''); return process.platform === 'win32' ? q.toLowerCase() : q; };

function projectNow({ folder }, home, state, steps) {
  const base = path.basename(folder);
  if (!works(folder, ['rev-parse', '--show-toplevel'])) return { name: base, folder, gone: true };
  let config = {}, wrong = '';
  try {
    ({ config } = settingsOf(folder, home));
  } catch (e) {
    wrong = e.message;
  }
  const name = config.name || nameOf(folder);
  const [hash, date, subject] = (works(folder, ['log', '-1', '--format=%h%x1f%cI%x1f%s']) || '').split('\x1f');
  const step = steps.find(([n]) => [base, name].some((x) => x.toLowerCase() === n.toLowerCase()));
  return {
    name, folder, wrong,
    changed: (works(folder, ['--no-optional-locks', 'status', '--porcelain']) || '').split('\n').filter(Boolean).length,
    commit: hash ? { hash, at: Date.parse(date), subject } : null,
    check: check(state, folder),
    step: step ? step[0] : null,
    setup: config.setup ? { ask: !!config.setup.ask, never: (config.setup.never || []).length } : null,
  };
}

/** The cost per day, per folder and per model. A session counts on the day it began. */
function costs({ runs, waiting }, projects, now) {
  if (!runs.length) return null;
  const today = new Date(now).setHours(0, 0, 0, 0);
  // Noon, so that a day of 23 or 25 hours does not move the count.
  const ago = (t) => Math.round((today + DAY / 2 - (new Date(t).setHours(0, 0, 0, 0) + DAY / 2)) / DAY);
  const days = Array.from({ length: 30 }, () => ({ usd: 0, n: 0 })), folders = new Map(), models = new Map(), tiles = [0, 0, 0, 0].map(() => ({ usd: 0, n: 0 }));
  for (const r of runs) {
    const back = ago(r.start), put = (o) => { o.usd += r.usd; o.n += 1; };
    if (back >= 0 && back < 30) put(days[29 - back]);
    for (const [i, most] of [1, 7, 30, Infinity].entries()) if (back < most) put(tiles[i]);
    const inside = projects.find((p) => r.folder && `${plain(r.folder)}/`.startsWith(`${plain(p.folder)}/`));
    const name = inside ? inside.name : path.win32.basename(r.folder) || 'not known', f = folders.get(name) || { name, usd: 0, month: 0, n: 0, minutes: 0, last: 0 };
    put(f);
    if (back < 30) f.month += r.usd;
    f.minutes += r.minutes;
    f.last = Math.max(f.last, r.start);
    folders.set(name, f);
    if (back < 30) for (const [m, usd] of Object.entries(r.models)) models.set(m, (models.get(m) || 0) + usd);
  }
  return {
    from: runs[0].start, waiting, tiles, days: days.map((d, i) => ({ ...d, back: 29 - i })),
    folders: [...folders.values()].sort((a, b) => b.month - a.month || b.usd - a.usd),
    models: [...models].sort((a, b) => b[1] - a[1]).map(([name, usd]) => ({ name: name.replace(/^claude-/, ''), usd })),
  };
}

function collect({ home = HOME, state = home, cost = true, transcripts = path.join(os.homedir(), '.claude', 'projects'), now = Date.now() } = {}) {
  const steps = Object.entries((json(path.join(state, 'current-step.json')) || {}).projects || {});
  const projects = readList(listFile(home)).map((p) => projectNow(p, home, state, steps));
  return {
    now, projects, lore: fs.existsSync(pageFile(home)) ? path.basename(pageFile(home)) : '',
    // A step that was saved more than a week ago is no news.
    steps: steps.map(([project, s]) => ({ project, title: s.title || '', phase: s.phase || '', done: s.done || [], left: s.left || [], next: s.next || '', saved: !!s.saved, at: Date.parse(s.updated) || 0 })).filter((s) => !s.saved || now - s.at < 7 * DAY).sort((a, b) => b.at - a.at),
    cost: cost ? costs(sessions(path.join(home, 'sessions.json'), transcripts), projects, now) : null,
  };
}

function write(home, data) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'page', 'dash.html'), 'utf8'), out = path.join(home, 'dashboard.html');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(out, html.replace('/*DATA*/null', () => safe(data)));
  return out;
}

function main() {
  try {
    const one = { type: 'string' }, { values } = parseArgs({ options: { open: { type: 'boolean' }, json: { type: 'boolean' }, 'no-cost': { type: 'boolean' }, state: one, home: one, transcripts: one } });
    const home = path.resolve(values.home || HOME);
    const data = collect({ home, state: values.state || home, cost: !values['no-cost'] && !values.json, transcripts: values.transcripts });
    if (values.json) return console.log(JSON.stringify(data));
    const out = write(home, data);
    console.log(`${data.projects.length} project${data.projects.length === 1 ? '' : 's'}${data.projects.length ? '' : ': add one with /lore add'}${data.cost?.waiting ? `, ${data.cost.waiting} older sessions not read yet; the next time goes on with them` : ''}\n${out}`);
    if (values.open) open(out);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { collect, costs, write };
