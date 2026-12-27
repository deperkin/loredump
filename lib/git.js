'use strict';
// Reading a project's history. Nothing here writes to the project.
const { execFileSync } = require('node:child_process');

/** A git command in a repo; `data` goes to its input. */
function run(repo, args, { data, raw } = {}) {
  const out = execFileSync('git', ['-c', 'core.quotepath=off', ...args], {
    cwd: repo,
    input: data,
    maxBuffer: 2 ** 31 - 1,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return raw ? out : out.toString('utf8');
}

function works(repo, args) {
  try {
    return run(repo, args).trim();
  } catch {
    return null;
  }
}

/** The branch the map is drawn from: the one asked for, else the usual names, else the current one. */
function mainBranch(repo, asked) {
  if (asked) {
    if (works(repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${asked}`]) === null) throw new Error(`There is no branch called "${asked}".`);
    return asked;
  }
  const origin = works(repo, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
  for (const name of [origin && origin.replace(/^origin\//, ''), 'main', 'master', 'trunk', 'develop']) {
    if (name && works(repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${name}`]) !== null) return name;
  }
  const now = works(repo, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  if (now && works(repo, ['rev-parse', '--verify', '--quiet', 'HEAD']) !== null) return now;
  if (works(repo, ['rev-parse', '--verify', '--quiet', 'HEAD']) !== null) return 'HEAD';
  throw new Error('This project has no commits yet.');
}

const ATTRIBUTION = /^(co-authored-by|signed-off-by|reviewed-by|claude-session|🤖).*$/gim;

/**
 * What each commit changed against its first parent: Map of commit to
 * [[path, added, removed, status, blob]]. A binary file has null for its lines.
 * This is the slow part of git, so what `known` holds already is not asked again.
 */
function details(repo, ids, known = new Map()) {
  const missing = [...new Set(ids)].filter((id) => !known.has(id));
  if (!missing.length) return known;
  const raw = run(repo, ['log', '--no-walk=unsorted', '--stdin', '-m', '--first-parent', '--no-renames', '--no-abbrev', '--raw', '--numstat', '--format=%x1e%H'], { data: `${missing.join('\n')}\n` });
  for (const rec of raw.split('\x1e').slice(1)) {
    const [full, ...lines] = rec.split('\n'), files = new Map();
    for (const line of lines) {
      if (line.startsWith(':')) {
        const [meta, p] = line.split('\t'), [, , , blob, status] = meta.split(' ');
        files.set(p, [p, null, null, status, blob]);
      } else if (line.includes('\t')) {
        const [added, removed, p] = line.split('\t'), f = files.get(p);
        if (f && added !== '-') { f[1] = +added; f[2] = +removed; }
      }
    }
    known.set(full, [...files.values()]);
  }
  return known;
}

/** Commits, oldest first, each with the files it changed. No names or addresses of people are read. */
function commits(repo, range, max, known) {
  const raw = run(repo, ['log', '--date-order', '--reverse', `--max-count=${max}`, '--date=format:%Y-%m-%d %H:%M', '--format=%x1e%H%x1f%P%x1f%ad%x1f%s%x1f%b%x1f', ...range, '--']);
  const list = raw.split('\x1e').slice(1).map((rec) => {
    const [full, parents, when, subject, body] = rec.split('\x1f');
    const [date, time] = when.split(' ');
    return { id: full.slice(0, 8), full, parents: parents.split(' ').filter(Boolean), date, time, subject, more: body.replace(ATTRIBUTION, '').trim().slice(0, 4000), files: [] };
  });
  // A merge has no files of its own.
  const own = list.filter((c) => c.parents.length < 2), found = details(repo, own.map((c) => c.full), known);
  for (const c of own) c.files = found.get(c.full).map(([p, added, removed]) => [p, added, removed]);
  return list;
}

/** Tags with the commit each one stands on. */
function tags(repo) {
  return run(repo, ['for-each-ref', 'refs/tags', '--format=%(refname:short)%09%(objectname)%09%(*objectname)']).split('\n').filter(Boolean).map((line) => {
    const [name, object, peeled] = line.split('\t');
    return { name, commit: peeled || object };
  });
}

/** Each change of the version in package.json, as if it were a tag, for a project that sets none. */
function packageVersions(repo, branch) {
  const raw = works(repo, ['log', '--first-parent', '-m', '--reverse', '--no-renames', '-U0', '-G"version"', '--format=%x1e%H', '-p', branch, '--', 'package.json']) || '';
  return raw.split('\x1e').slice(1).flatMap((rec) => {
    const name = /^\+\s*"version":\s*"(\d+\.\d+[^"]*)"/m.exec(rec)?.[1];
    return name ? [{ name, commit: rec.split('\n', 1)[0] }] : [];
  });
}

const branches = (repo) => run(repo, ['for-each-ref', 'refs/heads', '--format=%(refname:short)']).split('\n').filter(Boolean);

module.exports = { run, works, mainBranch, details, commits, tags, packageVersions, branches };
