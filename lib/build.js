'use strict';
// Puts one project together for the page.
const fs = require('node:fs');
const path = require('node:path');
const git = require('./git.js');
const { KINDS, tidy, kind, sortFeatures, sortVersions } = require('./sort.js');
const { counted, measured, isCode, isTest } = require('./numbers.js');
const { factory } = require('./factory.js');

const DIR = '.factory'; // where a project keeps its settings and its page
const MOST_FILES = 300; // listed per commit; the rest is one line

function readConfig(dir) {
  const file = path.join(dir, 'history.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`${file} could not be read: ${e.message}`);
  }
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

function build(folder, { max = 5000 } = {}) {
  const repo = git.works(folder, ['rev-parse', '--show-toplevel']);
  if (!repo) throw new Error(`${folder} is not in a git project.`);
  const dir = path.join(repo, DIR), config = readConfig(dir);
  const branch = git.mainBranch(repo, config.branch);
  const all = +git.run(repo, ['rev-list', '--count', branch, '--']);
  const commits = git.commits(repo, [branch], max);
  const tags = git.tags(repo), tagged = new Set(tags.map((t) => t.commit));

  sortFeatures(commits, config.features);
  const columns = sortVersions(commits, tags);
  const rows = [...new Set(commits.map((c) => c.feature))];
  const features = rows.length, main = commits.length;
  const index = new Map(commits.map((c, i) => [c.full, i]));
  for (const c of commits) Object.assign(c, { row: rows.indexOf(c.feature), col: columns.indexOf(c.column), kind: kind(c, tagged.has(c.full)), links: [] });
  const measures = [
    ...measured(path.join(dir, 'measurements.tsv'), config.measurements || {}, commits),
    ...counted(repo, branch, commits, max),
  ];

  // Branches that are not merged have rows of their own at the bottom.
  for (const side of git.branches(repo)) {
    if (side === branch) continue;
    const name = `Branch ${side}`;
    for (const c of git.commits(repo, [`${branch}..${side}`], 200)) {
      if (index.has(c.full)) continue; // on another side branch already
      if (!rows.includes(name)) rows.push(name);
      const later = commits.slice(0, main).find((m) => m.date > c.date) || commits[main - 1];
      index.set(c.full, commits.length);
      // Where the branch left the main one, or took its changes in.
      commits.push(Object.assign(c, { row: rows.indexOf(name), col: later.col, version: '', kind: kind(c, false), links: c.parents.map((p) => index.get(p)).filter((i) => i < main) }));
    }
  }

  const changesApp = config.app ? (p) => config.app.some((a) => p.startsWith(a)) : (p) => isCode(p) && !isTest(p);
  return {
    repo,
    dir,
    data: {
      name: config.name || nameOf(repo),
      rows,
      features,
      columns,
      kinds: KINDS,
      main,
      left: all - main,
      measures,
      factory: factory(repo, dir, config),
      commits: commits.map((c) => [c.id, c.date, c.row, c.col, c.kind, c.version, tidy(c.subject), c.more, c.links, shortFiles(c.files), c.subject, c.time, c.files.some(([p]) => changesApp(p)) ? 1 : 0, c.files.length]),
    },
  };
}

/** The page as one text. "<" is escaped so that no commit's text can end the script element. */
function page(data) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'page', 'history.html'), 'utf8');
  const blob = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return html.replace('/*DATA*/null', () => blob);
}

module.exports = { DIR, build, page };
