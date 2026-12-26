'use strict';
// Setting a project up: what is there already, and the files that setup writes.
const fs = require('node:fs');
const path = require('node:path');
const { works } = require('./git.js');
const { DIR, readConfig, nameOf } = require('./build.js');
const { bullets } = require('./factory.js');
const { RULES, RULES_HEAD, flow } = require('./first.js');

const IMPORT = '@.lore/rules.md';
const HOOK_MARK = '# Written by Lore Dump';

const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** The checks a project seems to have, from the files its tools keep. Nothing is run. */
function findChecks(root) {
  const out = [], has = (f) => fs.existsSync(path.join(root, f)), text = (f) => read(path.join(root, f)) || '';
  const put = (name, run, slow) => { if (!out.some((c) => c.name === name)) out.push(slow ? { name, run, slow: true } : { name, run }); };

  let scripts = {};
  try {
    scripts = JSON.parse(text('package.json') || '{}').scripts || {};
  } catch {
    // Not a readable package.json: no checks from it.
  }
  const tool = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun' : 'npm';
  for (const [name, pattern, slow] of [
    ['types', /^(type-?check|types|check-types|tsc)$/], ['lint', /^lint$/], ['format', /^(format|fmt|prettier)[:-]check$/], ['tests', /^test$/],
    ['build', /^build$/, true], ['tests in the app', /^(test:)?(e2e|integration|playwright|cypress)$/, true],
  ]) {
    const script = Object.keys(scripts).find((s) => pattern.test(s) && !/no test specified/.test(scripts[s]));
    if (script) put(name, `${tool} run ${script}`, slow);
  }

  if (has('Cargo.toml')) { put('types', 'cargo check'); put('tests', 'cargo test'); }
  if (has('go.mod')) { put('lint', 'go vet ./...'); put('tests', 'go test ./...'); }
  if (has('pyproject.toml') || has('requirements.txt') || has('setup.py')) {
    const said = ['pyproject.toml', 'requirements.txt', 'requirements-dev.txt', 'setup.cfg', 'tox.ini'].map(text).join('\n');
    if (/\bruff\b/.test(said) || has('ruff.toml')) put('lint', 'ruff check .');
    if (/\bmypy\b/.test(said) || has('mypy.ini')) put('types', 'mypy .');
    if (/\bpytest\b/.test(said) || has('pytest.ini') || has('conftest.py')) put('tests', 'python -m pytest -q');
  }
  if (has('gradlew')) put('tests', process.platform === 'win32' ? 'gradlew.bat test' : './gradlew test', true);
  else if (has('pom.xml')) put('tests', 'mvn -q test', true);
  if (fs.readdirSync(root).some((f) => /\.(sln|slnx|csproj)$/.test(f))) put('tests', 'dotnet test', true);
  const make = text('Makefile');
  for (const [name, target] of [['lint', 'lint'], ['tests', 'test']]) if (new RegExp(`^${target}:`, 'm').test(make)) put(name, `make ${target}`);
  put('secret scan', 'secrets');
  return out;
}

/** Where git looks for the hook that runs before a commit, and whether that place is free. */
function hookPlace(root) {
  const own = works(root, ['config', '--get', 'core.hooksPath']);
  if (own) return { free: false, why: `git takes its hooks from ${own}` };
  const dir = path.resolve(root, works(root, ['rev-parse', '--git-path', 'hooks'])), file = path.join(dir, 'pre-commit'), now = read(file);
  if (now !== null && !now.includes(HOOK_MARK)) return { free: false, why: 'the project has a pre-commit hook of its own' };
  return { free: true, dir, file, there: now !== null };
}

/** All that setup should know before it asks anything. */
function look(root) {
  const config = readConfig(path.join(root, DIR)), hook = hookPlace(root);
  const rulesIn = (f) => bullets((read(path.join(root, f)) || '').split(/\r?\n/)).length;
  return {
    folder: root,
    name: config.name || nameOf(root),
    hasCommits: works(root, ['rev-parse', '--verify', '--quiet', 'HEAD']) !== null,
    setUpBefore: config.setup || null,
    checksNow: config.checks || null,
    checksFound: findChecks(root),
    listsAlreadyIn: Object.fromEntries(['CLAUDE.md', 'AGENTS.md', `${DIR}/rules.md`].map((f) => [f, rulesIn(f)]).filter((x) => x[1])),
    rulesToOffer: RULES.map((r) => ({ id: r.id, recommended: r.best, rule: r.text.split('**')[1] })),
    notesFound: ['docs/progress.md', 'PROGRESS.md', 'docs/notes.md', 'NOTES.md', 'TODO.md', 'docs/TODO.md', 'CHANGELOG.md'].filter((f) => fs.existsSync(path.join(root, f))),
    commitCheck: hook.free ? (hook.there ? 'on' : 'can be switched on') : `cannot be switched on: ${hook.why}`,
  };
}

/** Refuses what would not work later, with a sentence that says what to change. */
function checked(root, wanted) {
  const out = { name: wanted.name, checks: wanted.checks || [], rules: wanted.rules || [], setup: { steps: !!wanted.steps, ask: !!wanted.ask, never: wanted.never || [] }, secrets: !!wanted.secrets, notes: wanted.notes || '' };
  const list = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim());
  if (!Array.isArray(out.checks) || out.checks.some((c) => !c || typeof c.name !== 'string' || typeof c.run !== 'string' || !c.name.trim() || !c.run.trim() || c.name.includes(','))) throw new Error('Each check needs a "name" without a comma, and a "run".');
  if (!list(out.rules)) throw new Error('"rules" is a list of ids or of your own sentences.');
  if (!list(out.setup.never)) throw new Error('"never" is a list of folders.');
  const word = out.rules.find((r) => /^\S+$/.test(r) && !RULES.some((x) => x.id === r));
  if (word) throw new Error(`There is no rule "${word}". There are: ${RULES.map((r) => r.id).join(', ')}. A rule of your own is a sentence.`);
  if (out.notes && (path.isAbsolute(out.notes) || path.relative(root, path.resolve(root, out.notes)).startsWith('..'))) throw new Error('"notes" is a file inside the project.');
  return out;
}

/** The files as they will be: [{ file, text, was }]. Nothing is written here, and nothing of a person's own is lost. */
function plan(root, wanted) {
  const w = checked(root, wanted), out = [], at = (f) => path.join(root, f);
  const put = (file, text) => { const was = read(at(file)); if (was !== text) out.push({ file, text, was }); };

  const config = readConfig(path.join(root, DIR));
  // The drawing of an earlier setup follows the new choices; one that somebody changed is theirs.
  const drawn = (setup, secrets) => `${JSON.stringify(flow({ ...setup, secrets }), null, 2)}\n`, drawing = read(at(`${DIR}/flow.json`));
  const isOurs = drawing === null || (config.setup && [true, false].some((secrets) => drawn(config.setup, secrets) === drawing));
  if (w.name) config.name = w.name;
  config.checks = w.checks.map((c) => ({ name: c.name.trim(), run: c.run.trim(), ...(c.slow ? { slow: true } : {}) }));
  config.setup = { ...w.setup, ...(w.notes ? { notes: w.notes } : {}) };
  put(`${DIR}/lore.json`, `${JSON.stringify(config, null, 2)}\n`);
  if (read(at(`${DIR}/.gitignore`)) === null) put(`${DIR}/.gitignore`, 'lore.html\n');
  if (isOurs) put(`${DIR}/flow.json`, drawn(config.setup, w.secrets));

  // Rules that stand there already stay as they are, in the person's own words.
  const was = read(at(`${DIR}/rules.md`)), start = was ?? RULES_HEAD;
  const fresh = [...new Set(w.rules.map((r) => RULES.find((x) => x.id === r)?.text || r.trim()))].filter((r) => !start.includes(r));
  if (fresh.length) put(`${DIR}/rules.md`, `${start.replace(/\s*$/, was === null ? '\n\n' : '\n')}${fresh.map((r) => `- ${r}\n`).join('')}`);

  if (fresh.length || was !== null) {
    const claude = read(at('CLAUDE.md'));
    if (claude === null) {
      // Claude Code reads AGENTS.md only while there is no CLAUDE.md, so the new one has to name it.
      put('CLAUDE.md', `${read(at('AGENTS.md')) !== null ? '@AGENTS.md\n' : ''}${IMPORT}\n`);
    } else if (!claude.includes(IMPORT)) {
      const eol = claude.includes('\r\n') ? '\r\n' : '\n';
      put('CLAUDE.md', `${claude.replace(/\s*$/, '')}${claude.trim() ? eol + eol : ''}${IMPORT}${eol}`);
    }
  }
  if (w.notes && read(at(w.notes)) === null) put(w.notes, '# Notes\n\nThe newest first: what was done, what was not tried, what is left.\n');
  return { files: out, secrets: w.secrets };
}

/** The scan before each commit. The script is copied, since the plugin's own folder changes with each version. */
function addHook(root) {
  const place = hookPlace(root);
  if (!place.free) return `The check before a commit was not switched on: ${place.why}.`;
  fs.mkdirSync(place.dir, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'scripts', 'secrets.js'), path.join(place.dir, 'lore-secrets.js'));
  fs.writeFileSync(place.file, `#!/bin/sh\n${HOOK_MARK}: refuses a commit with a key in it. Delete this file to switch it off.\nexec node "$(dirname "$0")/lore-secrets.js" --staged\n`, { mode: 0o755 });
  return '';
}

function write(root, wanted) {
  const { files, secrets } = plan(root, wanted);
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(root, f.file)), { recursive: true });
    fs.writeFileSync(path.join(root, f.file), f.text);
  }
  return { files, trouble: secrets ? addHook(root) : '' };
}

module.exports = { look, plan, write, findChecks };
