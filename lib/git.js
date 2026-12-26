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

/** Commits, oldest first, each with the files it changed. No names or addresses of people are read. */
function commits(repo, range, max) {
  const raw = run(repo, ['log', '--date-order', '--reverse', `--max-count=${max}`, '--date=format:%Y-%m-%d %H:%M', '--no-renames', '--numstat', '--format=%x1e%H%x1f%P%x1f%ad%x1f%s%x1f%b%x1f', ...range, '--']);
  return raw.split('\x1e').slice(1).map((rec) => {
    const [full, parents, when, subject, body, rest] = rec.split('\x1f');
    const [date, time] = when.split(' ');
    const files = (rest || '').split('\n').filter((l) => l.includes('\t')).map((l) => {
      const [added, removed, ...path] = l.split('\t');
      // A binary file has "-" for its lines.
      return [path.join('\t'), added === '-' ? null : +added, removed === '-' ? null : +removed];
    });
    return { id: full.slice(0, 8), full, parents: parents.split(' ').filter(Boolean), date, time, subject, more: body.replace(ATTRIBUTION, '').trim().slice(0, 4000), files };
  });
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

module.exports = { run, works, mainBranch, commits, tags, packageVersions, branches };
