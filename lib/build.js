'use strict';
// Puts one project together for the page.
const fs = require('node:fs');
const path = require('node:path');
const git = require('./git.js');
const { KINDS, tidy, kind, sortFeatures, sortVersions, versionLines } = require('./sort.js');
const { counted, measured, fixes, isCode, isTest, inPage } = require('./numbers.js');
const { factory } = require('./factory.js');
const { openCache, openWhole } = require('./cache.js');
const { lately } = require('./impact.js');
const { readTimes } = require('./checks.js');

const DIR = '.lore'; // where a project keeps its settings and its page
const MOST_FILES = 300; // listed per commit; the rest is one line

function readConfig(dir) {
  const file = path.join(dir, 'lore.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${file} could not be read: ${e.message}`);
  }
}

/** Beside lore.json, or where its `files` says, seen from the project. */
function placeOf(repo, dir, config, file) {
  const other = config.files?.[file];
  if (!other) return path.join(dir, file);
  const place = path.resolve(repo, other);
  if (!fs.existsSync(place)) throw new Error(`lore.json, "files": ${place} is not there.`);
  return place;
}

function nameOf(repo) {
  try {
    const { displayName, name } = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
    if (displayName || name) return displayName || name;
  } catch {
    // No package.json, or not a readable one: the folder's name does.
  }
  return path.basename(repo);
}

function shortFiles(files) {
  if (files.length <= MOST_FILES) return files;
  const rest = files.slice(MOST_FILES), sum = (k) => rest.reduce((a, f) => a + (f[k] || 0), 0);
  return [...files.slice(0, MOST_FILES), [`… and ${rest.length} more files`, sum(1), sum(2)]];
}

/** One project. `settings` is a folder that takes the place of its .lore/; `cache` one where what git said is kept, `state` one with the times of its checks. */
function build(folder, { max = 5000, settings, cache, state } = {}) {
  const repo = git.works(folder, ['rev-parse', '--show-toplevel']);
  if (!repo) throw new Error(`${folder} is not in a git project.`);
  const dir = settings ? path.resolve(settings) : path.join(repo, DIR), config = readConfig(dir);
  const name = config.name || nameOf(repo), measurements = placeOf(repo, dir, config, 'measurements.tsv');
  const whole = openWhole(cache, repo, [max, name, config, measurements]);
  const { data, notes } = whole.kept || whole.keep(history(repo, { max, cache, config, name, measurements }));
  for (const n of notes) console.log(n);
  // The times, the rules and the drawing are files, not history: they are read each time.
  const times = state ? readTimes(state, path.resolve(repo)) : [];
  return { repo, dir, data: { ...data, measures: [...data.measures, ...times], factory: factory(repo, placeOf(repo, dir, config, 'flow.json'), config) } };
}

/** What comes from the commits, and what there is to say about it. */
function history(repo, { max, cache, config, name, measurements }) {
  const notes = [];
  const branch = git.mainBranch(repo, config.branch);
  const all = +git.run(repo, ['rev-list', '--count', branch, '--']);
  const known = openCache(cache, repo);
  const commits = git.commits(repo, [branch], max, known.files);
  const tags = git.tags(repo), tagged = new Set(tags.map((t) => t.commit));

  sortFeatures(commits, config.features, name);
  const versions = versionLines(tags, () => git.packageVersions(repo, branch), config.versions);
  for (const v of versions) {
    for (const t of v.tags) {
      const c = commits.find((q) => q.full.startsWith(t.commit));
      if (c) tagged.add(t.commit = c.full);
      else if (config.versions) notes.push(`${name}: ${v.name} ${t.name} stands on ${t.commit}, which is not on ${branch} or is too old to be in the page.`);
    }
  }
  // The same commits in the columns of each kind of version; the first kind is shown first.
  const lines = (versions.length ? versions : [{ name: '', tags: [] }]).map((v) => {
    const names = sortVersions(commits, v.tags);
    return { name: v.name, columns: names, of: commits.map((c) => [names.indexOf(c.column), c.version]) };
  });
  const { columns } = lines[0];
  const rows = [...new Set(commits.map((c) => c.feature))];
  const features = rows.length, main = commits.length;
  const index = new Map(commits.map((c, i) => [c.full, i]));
  for (const c of commits) Object.assign(c, { row: rows.indexOf(c.feature), col: lines[0].of[index.get(c.full)][0], version: lines[0].of[index.get(c.full)][1], kind: kind(c, tagged.has(c.full)), links: [] });
  const measures = [
    ...measured(measurements, config.measurements || {}, commits),
    ...counted(repo, branch, commits, max, config.counts, known),
    ...fixes(commits, (c) => (c.kind === 1 ? 1 : 0)),
  ];

  // Branches that are not merged have rows of their own at the bottom.
  for (const side of git.branches(repo)) {
    if (side === branch) continue;
    const row = `Branch ${side}`;
    for (const c of git.commits(repo, [`${branch}..${side}`], 200, known.files)) {
      if (index.has(c.full)) continue; // on another side branch already
      if (!rows.includes(row)) rows.push(row);
      const later = commits.slice(0, main).find((m) => m.date > c.date) || commits[main - 1];
      for (const l of lines) l.of.push([l.of[index.get(later.full)][0], '']);
      index.set(c.full, commits.length);
      // Where the branch left the main one, or took its changes in.
      commits.push(Object.assign(c, { row: rows.indexOf(row), col: later.col, version: '', kind: kind(c, false), links: c.parents.map((p) => index.get(p)).filter((i) => i < main) }));
    }
  }

  known.save();

  // Files of the history that are not in the project any more.
  const there = new Set(git.run(repo, ['ls-tree', '-r', '--name-only', branch]).split('\n'));
  const gone = [...new Set(commits.flatMap((c) => c.files.map(([p]) => p)))].filter((p) => isCode(p) && !isTest(p) && !there.has(p));
  const linesOf = (c, k) => c.files.reduce((sum, f) => sum + (isCode(f[0]) ? f[k] || 0 : 0), 0);

  const changesApp = config.app ? (p) => config.app.some((a) => p.startsWith(a)) : (p) => isCode(p) && !isTest(p);
  return {
    notes,
    data: {
      name,
      rows,
      features,
      columns,
      ...(lines.length > 1 ? { versions: lines } : {}),
      kinds: KINDS,
      main,
      left: all - main,
      measures,
      gone,
      commits: commits.map((c) => [c.id, c.date, c.row, c.col, c.kind, c.version, tidy(c.subject, name), c.more, c.links, shortFiles(c.files), c.subject, c.time, c.files.some(([p]) => changesApp(p)) ? 1 : 0, c.files.length, linesOf(c, 1), linesOf(c, 2)]),
    },
  };
}

const WEEK = 7 * 86400000, WEEKS = 26;

/** What the Projects tab says of each project; the weeks end at the newest commit of all of them. */
function summary(projects) {
  const trunk = (d) => d.commits.slice(0, d.main), dates = (d) => trunk(d).map((c) => Date.parse(c[1]));
  const end = projects.reduce((a, d) => dates(d).reduce((x, y) => Math.max(x, y), a), 0);
  return projects.map((d) => {
    const weeks = Array(WEEKS).fill(0), days = trunk(d).map((c) => c[1]).sort();
    for (const t of dates(d)) {
      const ago = Math.floor((end - t) / WEEK);
      if (ago < WEEKS) weeks[WEEKS - 1 - ago] += 1;
    }
    const now = (id) => { const m = d.measures.find((x) => x.id === id && x.group === 'git'); return m ? m.points.at(-1)[1] : 0; };
    const versions = d.columns.length ? trunk(d).map((c) => c[5]).filter((v) => /\d/.test(v)) : [];
    return { name: d.name, commits: d.main + d.left, from: days[0], to: days.at(-1), version: versions.at(-1) || '', features: d.features, tests: now('tests'), lines: now('lines'), weeks, lately: lately(d.measures, trunk(d), 30) };
  });
}

/** Data inside a script element. "<" is escaped so that no commit's text can end it. */
const safe = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** The page as one text, for one project or several. */
function page(projects) {
  const used = new Map();
  const named = projects.map((d) => {
    const n = (used.get(d.name) || 0) + 1;
    used.set(d.name, n);
    return n > 1 ? { ...d, name: `${d.name} (${n})` } : d;
  });
  const html = fs.readFileSync(path.join(__dirname, '..', 'page', 'lore.html'), 'utf8');
  // The page judges with the same code as the list of projects.
  const impact = fs.readFileSync(path.join(__dirname, 'impact.js'), 'utf8').replace(/^'use strict';\r?\n/, '').replace(/^module\.exports.*$/m, '').trim();
  return html
    .replace('/*IMPACT*/', () => impact)
    .replace('/*CODE*/', inPage)
    .replace('<!--PROJECTS-->', () => named.map((d) => `<script type="application/json" class="project">${safe(d)}</script>`).join('\n'))
    .replace('/*SUMMARY*/null', () => safe(summary(named)));
}

module.exports = { DIR, readConfig, placeOf, nameOf, safe, build, page };
