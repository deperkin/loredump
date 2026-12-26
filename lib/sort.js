'use strict';
// Sorting commits: which feature (row), which version (column) and which kind.
// Works on any project without settings; a project can name its own features.

const KINDS = ['New or changed', 'Fix', 'Docs and upkeep', 'Tests', 'Release'];
const NEXT = 'not released yet';
const MOST_ROWS = 30;
const MOST_COLUMNS = 40;
const DAY = 86400000;

// "feat(map)!: ..." of Conventional Commits.
const TYPED = /^(feat|feature|fix|bugfix|hotfix|docs?|tests?|chore|refactor|perf|style|build|ci|revert|release)(?:\(([^)]+)\))?!?:\s*/i;
// "Tide chart: ...", a name of one to four words before a colon.
const NAMED = /^([A-Za-z][\w+&./-]*(?: [\w+&./-]+){0,3}):\s+/;
const EMOJI = /^(?:\s*(?::[a-z0-9_+-]+:|\p{Extended_Pictographic}\uFE0F?))+\s*/iu;
const RELEASE = /^(?:chore\(release\)|release\b|bump version|version\b|v?\d+\.\d+(?:\.\d+)?\b)/i;

const plainSubject = (s) => s.replace(EMOJI, '').trim();
const capital = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);

const bare = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The line without the project's own name in front, which says nothing about the feature. */
function withoutProject(s, project) {
  const m = NAMED.exec(s);
  return m && project && bare(m[1]) === bare(project) ? s.slice(m[0].length) : s;
}

/** The commit's first line without its bookkeeping. */
function tidy(subject, project) {
  const s = withoutProject(plainSubject(subject), project);
  return capital(s.replace(TYPED, '') || s).replace(/\.$/, '');
}

function kind(commit, tagged) {
  const s = plainSubject(commit.subject);
  if (tagged || RELEASE.test(s)) return 4;
  if (commit.parents.length > 1) return 2;
  const type = (TYPED.exec(s) || [])[1];
  if (type) {
    if (/fix|revert/i.test(type)) return 1;
    if (/^(docs?|chore|build|ci|style)$/i.test(type)) return 2;
    return /^test/i.test(type) ? 3 : 0;
  }
  const words = s.replace(NAMED, '');
  if (/^(docs?|readme|changelog|notes?|plan)\b/i.test(s) || (commit.files.length && commit.files.every(([p]) => /\.(md|mdx|rst|adoc)$/i.test(p)))) return 2;
  if (/\b(fix(e[sd])?|repair(s|ed)?|bug|no longer|crash|broken|regression)\b/i.test(words)) return 1;
  if (/^tests?\b/i.test(s) || /^(add |more )?tests?\b/i.test(words)) return 3;
  return 0;
}

// Folders that say how a project is laid out, not what a commit is about.
const LAYOUT = /^(src|source|sources|app|apps|lib|libs|packages|pkg|internal|cmd|main|public|static|www|web|java|kotlin|python|com|org|io|github|code|client|server|modules|features|components)$/i;

/** The folder that most of a commit's files are in, as a name. */
function folder(commit) {
  const count = new Map();
  for (const [path] of commit.files) {
    const parts = path.split('/');
    let k = 0;
    while (k < parts.length - 1 && LAYOUT.test(parts[k])) k += 1;
    const name = k < parts.length - 1 ? parts[k] : k ? 'Main code' : 'Project files';
    count.set(name, (count.get(name) || 0) + 1);
  }
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}

// Names for the same thing in every project.
const USUAL = [[/^(readme|docs?|documentation|changelog|notes?)$/i, 'Docs'], [/^(tests?|specs?|__tests__|e2e)$/i, 'Tests']];
const usual = (name) => (USUAL.find(([p]) => p.test(name)) || [])[1];
const readable = (name) => usual(name) || capital(name.replace(/^[._]+/, '').replace(/[-_]+/g, ' ').trim() || name);

function own(features) {
  return features.map((f) => ({ name: f.name, words: f.words ? new RegExp(f.words, 'i') : null, paths: f.paths || [] }));
}

/** Gives every commit its `feature`. `named` are the project's own features, tried first. */
function sortFeatures(commits, named = [], project = '') {
  const rules = own(named);
  const said = commits.map((c) => {
    const s = withoutProject(plainSubject(c.subject), project);
    const typed = TYPED.exec(s);
    if (typed) return typed[2] || null;
    const m = NAMED.exec(s);
    return m ? m[1] : null;
  });
  const uses = new Map();
  for (const n of said) if (n) uses.set(n.toLowerCase(), (uses.get(n.toLowerCase()) || 0) + 1);

  const at = new Map(commits.map((c, i) => [c.full, i]));
  commits.forEach((c, i) => {
    const by = rules.find((r) => (r.words && r.words.test(c.subject)) || r.paths.some((p) => c.files.filter(([f]) => f.startsWith(p)).length * 2 > c.files.length));
    if (by) c.feature = by.name;
    else if (RELEASE.test(plainSubject(c.subject))) c.feature = 'Releases';
    // A name used once or twice is more likely a sentence than a feature.
    else if (said[i] && uses.get(said[i].toLowerCase()) >= 3) c.feature = readable(said[i]);
    else {
      // A merge has no files of its own: it belongs to what it brought in.
      const from = c.parents.length > 1 ? commits[at.get(c.parents[1])] : null;
      c.feature = (from && from.feature) || readable(folder(c) || 'Other');
    }
  });

  // The same name in other capitals is one feature, spelled as most often.
  const spelled = new Map();
  for (const c of commits) {
    const key = c.feature.toLowerCase();
    if (!spelled.has(key)) spelled.set(key, new Map());
    spelled.get(key).set(c.feature, (spelled.get(key).get(c.feature) || 0) + 1);
  }
  const total = (m) => [...m.values()].reduce((a, b) => a + b, 0);
  const kept = new Set([...spelled].sort((a, b) => total(b[1]) - total(a[1])).slice(0, spelled.size > MOST_ROWS ? MOST_ROWS - 1 : MOST_ROWS).map((x) => x[0]));
  for (const c of commits) {
    const key = c.feature.toLowerCase();
    c.feature = kept.has(key) ? [...spelled.get(key)].sort((a, b) => b[1] - a[1])[0][0] : 'Other';
  }
}

// "android-v0.1.2": whose version it is, and the version.
const VERSIONED = /^(?:(.*?[^-_/@])[-_/@]*)??v?(\d+\.\d+.*)$/i;
const MOST_LINES = 5;

/**
 * The kinds of version a project has, each with its tags: the app's own, and one
 * for each name in front of a version, such as "android". `asked` is `versions`
 * of lore.json; `inPackage` gives the versions of package.json when they are needed.
 */
function versionLines(tags, inPackage, asked) {
  const named = tags.map((t) => ({ ...t, parts: VERSIONED.exec(t.name) })).filter((t) => t.parts);
  const from = (start) => named.filter((t) => (t.parts[1] || '').toLowerCase() === start.toLowerCase()).map((t) => ({ name: t.parts[2], commit: t.commit }));
  const own = () => {
    const plain = from('');
    if (plain.length) return plain;
    const list = inPackage();
    // Two or three numbers over years say less than the months do.
    return new Set(list.map((t) => t.name)).size > 3 ? list : [];
  };
  if (asked) {
    return asked.map(({ name, tags: start, commits }) => {
      if (!name) throw new Error('lore.json: each of "versions" needs a "name".');
      return { name, tags: commits ? Object.entries(commits).map(([version, commit]) => ({ name: version, commit })) : start ? from(start) : own() };
    });
  }
  const starts = new Map();
  for (const t of named) if (t.parts[1]) starts.set(t.parts[1].toLowerCase(), (starts.get(t.parts[1].toLowerCase()) || 0) + 1);
  const others = [...starts].sort((a, b) => b[1] - a[1]).map(([start]) => ({ name: capital(start), tags: from(start) }));
  return [{ name: 'App', tags: own() }, ...others].filter((l) => l.tags.length).slice(0, MOST_LINES);
}

/** Gives every commit its `version` and `column`: the first version it came out in, else its month. */
function sortVersions(commits, tags) {
  const at = new Map(commits.map((c, i) => [c.full, i]));
  const here = tags.filter((t) => at.has(t.commit));
  let versions = here.filter((t) => /^v?\d+\.\d+/i.test(t.name));
  if (!versions.length) versions = here.filter((t) => /\d+\.\d+/.test(t.name));
  const stable = versions.filter((t) => !/\d[-.]?(alpha|beta|rc|dev|pre|canary|next)/i.test(t.name));
  if (stable.length && versions.length > MOST_COLUMNS) versions = stable;
  versions.sort((a, b) => at.get(a.commit) - at.get(b.commit) || a.name.localeCompare(b.name, 'en', { numeric: true }));

  for (const c of commits) c.version = '';
  for (const t of versions) {
    const todo = [at.get(t.commit)];
    while (todo.length) {
      const c = commits[todo.pop()];
      if (!c || c.version) continue;
      c.version = t.name.replace(/^v(?=\d)/i, '');
      for (const p of c.parents) if (at.has(p)) todo.push(at.get(p));
    }
  }

  if (versions.length) {
    const short = (v, parts) => { const m = /(\d+)\.(\d+)/.exec(v); return parts === 2 ? `${m[1]}.${m[2]}` : `${m[1]}.x`; };
    const names = new Set(commits.map((c) => c.version));
    let name = (v) => v;
    if (names.size > MOST_COLUMNS) name = (v) => short(v, 2);
    if (new Set([...names].filter(Boolean).map(name)).size > MOST_COLUMNS) name = (v) => short(v, 1);
    for (const c of commits) {
      c.column = c.version ? name(c.version) : 'next';
      c.version ||= NEXT;
    }
    const order = [...new Set(versions.map((t) => name(t.name.replace(/^v(?=\d)/i, ''))))];
    const used = new Set(commits.map((c) => c.column));
    return [...order, 'next'].filter((n) => used.has(n));
  }
  // Weeks, months or years, whichever gives a map of a good width.
  const times = commits.map((c) => Date.parse(c.date)), from = Math.min(...times), to = Math.max(...times);
  if (to - from < 120 * DAY) {
    const monday = (t) => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;
    const label = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    commits.forEach((c, i) => { c.column = label(monday(times[i])); });
    return [...new Set(times.map(monday).sort((a, b) => a - b))].map(label);
  }
  const months = new Set(commits.map((c) => c.date.slice(0, 7)));
  const long = months.size > MOST_COLUMNS ? 4 : 7;
  for (const c of commits) c.column = c.date.slice(0, long);
  return [...new Set(commits.map((c) => c.column))].sort();
}

module.exports = { KINDS, tidy, kind, folder, sortFeatures, sortVersions, versionLines };
