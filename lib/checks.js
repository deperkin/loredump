'use strict';
// Where the results of a project's checks are kept: how the last ones went, for the
// band, and how long each one took every time, for the graph.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/** Two projects may have folders of the same name. */
const nameFor = (root) => `${path.basename(root)}-${crypto.createHash('sha1').update(root).digest('hex').slice(0, 6)}`;
const checkFile = (state, root) => path.join(state, 'checks', `${nameFor(root)}.json`);
const timesFile = (state, root) => path.join(state, 'checks', `${nameFor(root)}.times.tsv`);

/** The time on the clock here, as git writes it for the commits. */
const stamp = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Adds the seconds of the checks that passed: one that failed may have ended early. */
function noteTimes(state, root, results, now = new Date()) {
  const lines = results.filter((r) => r.ok).map((r) => `${stamp(now)}\t${r.name.replace(/\s+/g, ' ')}\t${r.seconds}\n`), file = timesFile(state, root);
  if (!lines.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, lines.join(''));
}

/** One number for each check, in the form of lib/numbers.js. A line that cannot be read is left out. */
function readTimes(state, root) {
  const file = timesFile(state, root), points = new Map();
  if (!fs.existsSync(file)) return [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const [at, name, seconds] = line.split('\t');
    if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(at) || !name || !Number.isFinite(parseFloat(seconds))) continue;
    if (!points.has(name)) points.set(name, []);
    points.get(name).push([-1, parseFloat(seconds), at, '']);
  }
  return [...points].map(([name, list]) => ({ id: `check-${name}`, group: 'checks', name, unit: 's', better: '', what: 'Each time it passed, with /loredump:check. More tests take longer, so it is not judged.', points: list }));
}

module.exports = { checkFile, timesFile, noteTimes, readTimes };
