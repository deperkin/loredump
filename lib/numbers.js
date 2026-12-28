'use strict';
// The charts: numbers counted from git for every commit, and the project's own
// measurements from .lore/measurements.tsv, when it keeps any.
const fs = require('node:fs');
const path = require('node:path');
const { run, details } = require('./git.js');

const CODE = /\.(js|jsx|mjs|cjs|ts|tsx|mts|cts|vue|svelte|astro|css|scss|less|html|py|rb|php|go|rs|java|kt|kts|scala|swift|m|mm|c|h|cc|cpp|hpp|cs|fs|vb|dart|lua|r|jl|ex|exs|erl|clj|hs|ml|sh|ps1|sql|mc|gd|zig)$/i;
const NOT_OURS = /(^|\/)(node_modules|vendor|third_party|dist|build|out|target|\.next|coverage)\/|\.min\.(js|css)$/i;
const TEST = /(^|\/)(tests?|__tests__|specs?|e2e)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$|_test\.\w+$|Tests?\.(java|kt|cs|swift)$/;
// How a test is written, over the common languages.
const ONE_TEST = /^[ \t]*(?:(?:test|it)(?:\.\w+)*\s*\(|(?:async\s+)?def test_|func Test\w*\(|func test\w*\(|@Test\b|#\[(?:\w+::)?test\]|\[(?:Fact|Theory|Test|TestMethod)\b)/gm;

const isCode = (p) => CODE.test(p) && !NOT_OURS.test(p);
const isTest = (p) => TEST.test(p);

const COUNTED = {
  tests: ['Tests in the code', '', 'up', 'Tests as they are written. One written in a loop counts once, so a test run can report more.'],
  lines: ['Lines of code', '', '', 'Comments and style sheets too; tests, data files and folders of other people’s code not.'],
  testLines: ['Lines of test code', '', '', 'The same count, for the test files.'],
  files: ['Files of code', '', '', 'Without the test files.'],
  ratio: ['Test code for 100 lines of code', '', 'up', 'How well the tests keep up with the code. Lines of test code, for each 100 lines that are not.'],
};

/** How often `words` stands in each version of a file. What `counts` holds already is not counted again. */
function countIn(repo, blobs, words, counts) {
  if (!counts.has(words.source)) counts.set(words.source, new Map());
  const out = counts.get(words.source), ids = [...blobs].filter((b) => !out.has(b));
  // In parts, so that a long history does not have to fit in memory at once.
  for (let k = 0; k < ids.length; k += 2000) {
    const part = ids.slice(k, k + 2000);
    const raw = run(repo, ['cat-file', '--batch'], { data: part.join('\n') + '\n', raw: true });
    let at = 0;
    for (const id of part) {
      const end = raw.indexOf(10, at), size = +raw.toString('latin1', at, end).split(' ')[2];
      if (!Number.isFinite(size)) { out.set(id, 0); at = end + 1; continue; }
      out.set(id, (raw.toString('utf8', end + 1, end + 1 + size).match(words) || []).length);
      at = end + size + 2;
    }
  }
  return out;
}

/**
 * Counted along the first parents, where a merge counts as all that it brought
 * in: so the last value is exactly what the branch holds.
 */
function counted(repo, branch, commits, max, counts = [], known = { files: new Map(), counts: new Map() }) {
  const own = counts.map(({ name, files, words, unit = '', better = '', what = '', of }, k) => {
    try {
      if (!name || !files || !words) throw new Error('it needs "name", "files" and "words"');
      return { id: `count-${k}`, name, unit, better, what, ...(of ? { of } : {}), files: new RegExp(files), words: new RegExp(words, 'gm'), changes: [], held: new Map(), now: 0, points: [] };
    } catch (e) {
      throw new Error(`lore.json, "counts", ${name || `number ${k + 1}`}: ${e.message}`);
    }
  });
  const raw = run(repo, ['log', '--first-parent', '--reverse', `--max-count=${max}`, '--format=%H%x1f%P', branch, '--']);
  const heads = raw.split('\n').filter(Boolean).map((line) => line.split('\x1f'));
  const changed = details(repo, heads.map(([full]) => full), known.files);
  const steps = heads.map(([full, parents]) => {
    const step = { full, parent: parents.split(' ')[0], lines: 0, testLines: 0, files: 0, tests: [] };
    for (const [p, added, removed, status, blob] of changed.get(full)) {
      for (const o of own) if (o.files.test(p)) o.changes.push([full, p, status === 'D' ? null : blob]);
      if (!isCode(p)) continue;
      if (isTest(p)) step.tests.push([p, status === 'D' ? null : blob]);
      else step.files += status === 'A' ? 1 : status === 'D' ? -1 : 0;
      if (added !== null) step[isTest(p) ? 'testLines' : 'lines'] += added - removed;
    }
    return step;
  });

  const now = { tests: 0, lines: 0, testLines: 0, files: 0, ratio: 0 }, held = new Map();
  // A history cut off at its start begins with what was there before.
  const base = steps[0] && steps[0].parent;
  let there = [], every = [];
  if (base) {
    const empty = run(repo, ['hash-object', '-t', 'tree', '--stdin'], { data: '' }).trim();
    for (const line of run(repo, ['diff', '--no-renames', '--numstat', empty, base]).split('\n')) {
      const [a, , p] = line.split('\t');
      if (!p || a === '-' || !isCode(p)) continue;
      now[isTest(p) ? 'testLines' : 'lines'] += +a;
      if (!isTest(p)) now.files += 1;
    }
    every = run(repo, ['ls-tree', '-r', base]).split('\n').filter(Boolean).map((l) => l.split('\t')).map(([meta, p]) => [p, meta.split(' ')[2]]);
    there = every.filter(([p]) => isCode(p) && isTest(p));
  }
  const blobs = new Set([...there, ...steps.flatMap((s) => s.tests)].map((t) => t[1]).filter(Boolean));
  const tests = countIn(repo, blobs, ONE_TEST, known.counts);
  const set = ([p, blob]) => {
    const n = blob ? tests.get(blob) : 0;
    now.tests += n - (held.get(p) || 0);
    held.set(p, n);
  };
  there.forEach(set);

  const place = new Map(commits.map((c, i) => [c.full, i]));
  const points = Object.fromEntries(Object.keys(COUNTED).map((k) => [k, []]));
  const last = {};
  for (const s of steps) {
    now.lines += s.lines;
    now.testLines += s.testLines;
    now.files += s.files;
    s.tests.forEach(set);
    now.ratio = now.lines > 0 ? Math.round((now.testLines / now.lines) * 1000) / 10 : 0;
    const i = place.get(s.full);
    if (i === undefined) continue;
    for (const k of Object.keys(COUNTED)) if (now[k] !== (last[k] ?? 0)) points[k].push([i, (last[k] = now[k])]);
  }
  for (const o of own) {
    const start = every.filter(([p]) => o.files.test(p)), found = countIn(repo, new Set([...start, ...o.changes.map((c) => c.slice(1))].map((c) => c[1]).filter(Boolean)), o.words, known.counts);
    const put = (p, blob) => { const n = blob ? found.get(blob) : 0; o.now += n - (o.held.get(p) || 0); o.held.set(p, n); };
    for (const [p, blob] of start) put(p, blob);
    o.changes.forEach(([full, p, blob], k) => {
      put(p, blob);
      const i = place.get(full), same = o.changes[k + 1]?.[0] === full;
      if (!same && i !== undefined && o.now !== (o.points.at(-1)?.[1] ?? 0)) o.points.push([i, o.now]);
    });
  }
  return Object.entries(COUNTED).filter(([k]) => points[k].length).map(([id, [name, unit, better, what]]) => ({ id, group: 'git', name, unit, better, what, points: points[id] })).concat(own.filter((o) => o.points.length).map(({ id, name, unit, better, what, of, points: list }) => ({ id, group: 'git', name, unit, better, what, ...(of ? { of } : {}), points: list })));
}

const LAST_FEW = 50;
/** Of the last commits before each one, how many repaired something. It begins where there are enough of them. */
function fixes(commits, isFix) {
  const points = [];
  let n = 0;
  commits.forEach((c, i) => {
    n += isFix(c) - (i >= LAST_FEW ? isFix(commits[i - LAST_FEW]) : 0);
    const value = Math.round((n / Math.min(i + 1, LAST_FEW)) * 100);
    if (i + 1 >= 20 && value !== points.at(-1)?.[1]) points.push([i, value]);
  });
  return points.length ? [{ id: 'fixes', group: 'git', name: 'Fixes in 100 commits', unit: '', better: '', what: `Of the last ${LAST_FEW} commits at each moment. Many can mean trouble, or care: so it is not judged.`, points }] : [];
}

/** The lines of measurements.tsv: date, commit, measurement, value, note. */
function measured(file, kinds, commits) {
  const points = Object.fromEntries(Object.keys(kinds).map((k) => [k, []]));
  if (fs.existsSync(file)) {
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, n) => {
      if (!line.trim() || line.startsWith('#')) return;
      const [date, commit, id, value, note] = line.split('\t'), where = `${path.basename(file)}, line ${n + 1}`;
      if (!points[id]) throw new Error(`${where}: "${id}" is not one of the measurements in lore.json.`);
      if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(parseFloat(value))) throw new Error(`${where}: it needs a date (2025-06-30), a commit, a measurement and a number, with tabs between them.`);
      points[id].push([commit ? commits.findIndex((c) => c.full.startsWith(commit)) : -1, parseFloat(value), date, note || '']);
    });
  }
  return Object.entries(kinds).map(([id, m]) => ({ id, group: 'app', ...(m.card ? { card: m.card } : {}), name: m.name || id, unit: m.unit || '', better: m.better || '', what: m.what || '', stray: m.stray || (m.size ? 0.01 : 0), points: points[id].sort((a, b) => a[2].localeCompare(b[2])) }));
}

/** The same rules for the page, as text. */
const inPage = () => [`const CODE = ${CODE}, NOT_OURS = ${NOT_OURS}, TEST = ${TEST};`, `const isCode = ${isCode}, isTest = ${isTest};`].join('\n');

module.exports = { inPage, counted, measured, fixes, isCode, isTest, ONE_TEST };
