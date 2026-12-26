'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { findChecks } = require('../lib/setup.js');
const { scanText } = require('../scripts/secrets.js');
const { build } = require('../lib/build.js');
const { status } = require('../scripts/status.js');

const BOX = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lore-setup-')));
test.after(() => fs.rmSync(BOX, { recursive: true, force: true }));
// A person's own git settings, such as a shared hooks folder, stay out of the tests.
const env = { ...process.env, GIT_CONFIG_GLOBAL: path.join(BOX, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
fs.writeFileSync(env.GIT_CONFIG_GLOBAL, '[user]\n\tname = t\n\temail = t@example.com\n[core]\n\tautocrlf = false\n');
const home = path.join(BOX, 'home');
const KEY = `gh${'p_'}${'a1B2'.repeat(10)}`;

function run(cmd, args, cwd, input) {
  const r = spawnSync(cmd, args, { cwd, input, env, encoding: 'utf8' });
  return { code: r.status, text: `${r.stdout}${r.stderr}` };
}
const git = (repo, ...args) => {
  const r = run('git', args, repo);
  assert.strictEqual(r.code, 0, r.text);
  return r.text;
};
const node = (name, args, cwd = BOX, input) => run(process.execPath, [path.join(__dirname, '..', 'scripts', name), ...args], cwd, input);
function project(name, files) {
  const repo = path.join(BOX, name);
  put(repo, files);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'Start');
  return repo;
}
function put(repo, files) {
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), text);
  }
}
const text = (repo, f) => fs.readFileSync(path.join(repo, f), 'utf8');
const setup = (command, repo, choices) => node('setup.js', [command, repo, '--home', home], BOX, choices && JSON.stringify(choices));

test('checks are found in the files that the tools keep', () => {
  const at = (name, files) => { put(path.join(BOX, name), files); return findChecks(path.join(BOX, name)).map((c) => `${c.name}: ${c.run}${c.slow ? ' (slow)' : ''}`); };
  assert.deepStrictEqual(at('js', { 'package.json': JSON.stringify({ scripts: { typecheck: 'x', lint: 'x', test: 'x', build: 'x', 'test:e2e': 'x' } }), 'pnpm-lock.yaml': '' }), ['types: pnpm run typecheck', 'lint: pnpm run lint', 'tests: pnpm run test', 'build: pnpm run build (slow)', 'tests in the app: pnpm run test:e2e (slow)', 'secret scan: secrets']);
  assert.deepStrictEqual(at('new', { 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) }), ['secret scan: secrets']);
  assert.deepStrictEqual(at('broken', { 'package.json': '{' }), ['secret scan: secrets']);
  assert.deepStrictEqual(at('py', { 'pyproject.toml': '[tool.ruff]\n[tool.pytest.ini_options]\n' }), ['lint: ruff check .', 'tests: python -m pytest -q', 'secret scan: secrets']);
  assert.deepStrictEqual(at('rs', { 'Cargo.toml': '' }), ['types: cargo check', 'tests: cargo test', 'secret scan: secrets']);
  assert.deepStrictEqual(at('mk', { Makefile: 'all:\n\ntest: all\n\ttrue\n' }), ['tests: make test', 'secret scan: secrets']);
});

test('setup writes what was chosen, and only after show', () => {
  const repo = project('tide', { 'package.json': JSON.stringify({ name: 'tide', scripts: { test: 'node -e 0' } }), 'CLAUDE.md': '# Tide\r\n\r\n- My own rule.\r\n' });
  const found = JSON.parse(setup('look', repo).text);
  assert.strictEqual(found.commitCheck, 'can be switched on');
  assert.deepStrictEqual(found.listsAlreadyIn, { 'CLAUDE.md': 1 });
  assert.strictEqual(git(repo, 'status', '--porcelain'), '', 'look changes nothing');

  const choices = { name: 'Tide', checks: found.checksFound, rules: ['try', 'keys', 'Be kind to crabs.'], steps: true, ask: true, never: ['real-photos', '~/secret'], secrets: true, notes: 'docs/notes.md' };
  assert.match(setup('show', repo, choices).text, /NEW +\.lore\/lore\.json[\s\S]*CHANGED CLAUDE\.md\n {4}@\.lore\/rules\.md/);
  assert.strictEqual(git(repo, 'status', '--porcelain'), '', 'show changes nothing');
  assert.ok(!fs.existsSync(path.join(repo, '.git', 'hooks', 'lore-secrets.js')));

  assert.match(setup('write', repo, choices).text, /on your lore page now/);
  assert.strictEqual(text(repo, 'CLAUDE.md'), '# Tide\r\n\r\n- My own rule.\r\n\r\n@.lore/rules.md\r\n');
  assert.match(text(repo, '.lore/rules.md'), /- \*\*Try it[\s\S]*- \*\*Keys[\s\S]*- Be kind to crabs\.\n$/);
  assert.match(text(repo, 'docs/notes.md'), /^# Notes/);

  const now = status(repo, { state: path.join(BOX, 'none') }).setup;
  assert.deepStrictEqual([now.steps, now.ask, now.never], [true, true, [`${repo}/real-photos`, `${os.homedir()}/secret`].map((p) => p.replace(/\\/g, '/'))]);
  const { factory } = build(repo).data;
  assert.deepStrictEqual(factory.groups.map((g) => [g.file, g.rules.length]), [['.lore/rules.md', 3], ['CLAUDE.md', 1]]);
  assert.strictEqual(factory.flow.steps.length, 7);
  assert.deepStrictEqual(factory.checks, [['tests', false], ['secret scan', false]]);
});

test('a second setup keeps the person’s own words', () => {
  const repo = path.join(BOX, 'tide'), before = text(repo, 'CLAUDE.md');
  setup('write', repo, { rules: [], steps: true, notes: 'docs/notes.md' });
  assert.match(text(repo, '.lore/flow.json'), /No guards/, 'the drawing follows the choices');
  put(repo, { '.lore/rules.md': text(repo, '.lore/rules.md').replace('Be kind to crabs.', 'Be kind to all crabs.'), '.lore/flow.json': '{"mine":1}', 'docs/notes.md': 'mine' });
  const config = JSON.parse(text(repo, '.lore/lore.json'));
  put(repo, { '.lore/lore.json': JSON.stringify({ ...config, features: [{ name: 'Tides', words: 'tide' }] }) });
  setup('write', repo, { checks: [], rules: ['try', 'small', 'small'], notes: 'docs/notes.md' });
  const rules = text(repo, '.lore/rules.md'), after = JSON.parse(text(repo, '.lore/lore.json'));
  assert.match(rules, /all crabs\.\n- \*\*One thing per commit/);
  assert.strictEqual(rules.match(/Try it before/g).length, 1);
  assert.strictEqual(rules.match(/One thing per commit/g).length, 1, 'chosen twice is written once');
  assert.deepStrictEqual([text(repo, 'CLAUDE.md'), text(repo, '.lore/flow.json'), text(repo, 'docs/notes.md')], [before, '{"mine":1}', 'mine']);
  assert.deepStrictEqual([after.name, after.features.length, after.setup.ask], ['Tide', 1, false]);
});

test('a project with AGENTS.md only keeps being read', () => {
  const repo = project('agents', { 'AGENTS.md': '- One.\n' });
  setup('write', repo, { rules: ['try'] });
  assert.strictEqual(text(repo, 'CLAUDE.md'), '@AGENTS.md\n@.lore/rules.md\n');
});

test('choices that cannot work are refused before anything is written', () => {
  const repo = project('wrong', { 'a.txt': 'a' });
  for (const [choices, why] of [[{ rules: ['tyr'] }, /no rule "tyr"/], [{ checks: [{ name: 'tests' }] }, /"name" without a comma, and a "run"/], [{ never: 'C:/x' }, /list of folders/], [{ notes: '../out.md' }, /inside the project/]]) {
    const r = setup('write', repo, choices);
    assert.strictEqual(r.code, 1);
    assert.match(r.text, why);
  }
  assert.match(node('setup.js', ['write', repo], BOX, '').text, /choices are missing/);
  assert.match(setup('look', BOX).text, /not in a git project/);
  assert.strictEqual(git(repo, 'status', '--porcelain'), '');
});

test('a commit with a key in it is refused, and another hook is left alone', () => {
  const repo = path.join(BOX, 'tide');
  put(repo, { 'key.js': `const token = '${KEY}';\n` });
  git(repo, 'add', '-A');
  const refused = run('git', ['commit', '-m', 'Oops'], repo);
  assert.notStrictEqual(refused.code, 0);
  assert.match(refused.text, /Commit refused[\s\S]*key\.js:1 {2}GitHub token {2}ghp_/);
  assert.ok(!refused.text.includes(KEY), 'the key itself is not printed');
  assert.strictEqual(node('secrets.js', [repo]).code, 1);
  put(repo, { 'key.js': 'const token = read();\n' });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'Set up');
  assert.strictEqual(node('secrets.js', [repo]).code, 0);
  assert.strictEqual(node('secrets.js', [BOX]).code, 2, 'not looked at is not "nothing found"');

  const other = project('hooked', { 'a.txt': 'a' });
  put(other, { '.git/hooks/pre-commit': '#!/bin/sh\nexit 0\n' });
  assert.match(setup('write', other, { secrets: true }).text, /not switched on: the project has a pre-commit hook of its own/);
  assert.strictEqual(text(other, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 0\n');
});

test('kinds of secrets, and what only looks like one', () => {
  const hits = (line) => scanText(line, 'f').length;
  for (const line of [KEY, `AKIA${'ABCD1234'.repeat(2)}`, `API_KEY=${'abc123'.repeat(5)}`, `"password": "${'abc123'.repeat(5)}"`, `-----BEGIN PRIVATE KEY-----\n${'MIIE'.repeat(12)}`]) assert.strictEqual(hits(line), 1, line.slice(0, 8));
  for (const line of [`${KEY} gitleaks:allow`, 'API_KEY=your-key-goes-right-here', 'token: "translation.of.the.page.title"', '-----BEGIN PRIVATE KEY-----\n${key}']) assert.strictEqual(hits(line), 0, line);
});

test('check runs the checks and keeps the result for the band', () => {
  const state = path.join(BOX, 'state');
  const checks = [{ name: 'good', run: 'node -e 0' }, { name: 'bad', run: 'node -e "console.log(41 + 1); process.exit(3)"' }, { name: 'long', run: 'node -e 0', slow: true }];
  const repo = project('checked', { '.lore/lore.json': JSON.stringify({ checks }) });
  const first = node('check.js', ['--state', state], repo);
  assert.strictEqual(first.code, 1);
  assert.match(first.text, /ok {6}good[\s\S]*FAILED {2}bad[\s\S]* 42\n[\s\S]*Not run: long\n1 of 2 checks failed/);
  assert.deepStrictEqual(status(repo, { state }).check.failed, ['bad']);
  assert.strictEqual(node('check.js', ['--only', 'long', '--state', state], repo).code, 0);
  assert.deepStrictEqual(status(repo, { state }).check.failed, ['bad'], 'a chosen check is not how the project stands');
  assert.match(node('check.js', ['--only', 'nope'], repo).text, /no check called nope. There are: good, bad, long/);
  const none = project('unchecked', { 'a.txt': 'a' });
  assert.deepStrictEqual([node('check.js', [], none).code, /has no checks yet/.test(node('check.js', [], none).text)], [2, true]);
});

test('a step is kept, saved, and never at the cost of another one', () => {
  const state = path.join(BOX, 'steps'), repo = project('stepped', { 'a.txt': 'a' });
  const step = (...args) => node('step.js', [...args, '--state', state]);
  step('set', '--project', 'Other', '--title', 'Else');
  step('set', '--project', 'stepped', '--title', 'Crabs', '--phase', 'Building', '--left', 'claws', '--left', 'eyes');
  step('phase', '--project', 'stepped', '--phase', 'Testing', '--done', 'claws');
  assert.match(step('show').text, /stepped: Crabs, Testing\. Left: claws; eyes\nOther: Else/);
  put(repo, { 'b.txt': 'b' });
  const save = () => node('save.js', ['--next', 'Shells', '--state', state, '--home', home], repo);
  const not = save();
  assert.deepStrictEqual([not.code, not.text], [1, 'NOT SAVED  ?? b.txt\n']);
  assert.strictEqual(status(repo, { state }).step.saved, false);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'Claws');
  assert.match(save().text, /^Saved\. .*Claws/);
  assert.strictEqual(status(repo, { state }).step.saved, true);
  assert.match(step('show').text, /Other: Else/);
  assert.match(step('phase', '--project', 'nobody').text, /no step for nobody/);

  put(state, { 'current-step.json': '{ half' });
  assert.match(step('set', '--project', 'x', '--title', 'y').text, /cannot be read/);
  assert.strictEqual(text(state, 'current-step.json'), '{ half', 'a file that cannot be read is not overwritten');
});
