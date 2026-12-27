'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { status } = require('../scripts/status.js');

const BOX = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lore-home-')));
test.after(() => fs.rmSync(BOX, { recursive: true, force: true }));
const git = (repo, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
function project(name) {
  const repo = path.join(BOX, name);
  fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'src', 'a.js'), '1\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'Start');
  return repo;
}
const home = path.join(BOX, 'home');
const lore = (...args) => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'lore.js'), ...args, '--home', home], { encoding: 'utf8' });
  return { code: r.status, text: r.stdout + r.stderr };
};
const names = () => JSON.parse(fs.readFileSync(path.join(home, 'lore.html'), 'utf8').split('const PROJECTS = ')[1].split(';\n')[0]).map((p) => p.name);

test('projects are added to the page and taken off it', () => {
  const one = project('one'), two = project('two');
  assert.match(lore('all').text, /list is empty/);
  assert.strictEqual(lore('add', one).code, 0);
  assert.deepStrictEqual(names(), ['one']);
  // A folder inside the project will do; the same project is not added twice.
  assert.match(lore('add', path.join(two, 'src'), one).text, /Added .*two[\s\S]*Already on the list: .*one/);
  assert.deepStrictEqual(names(), ['one', 'two']);
  assert.ok(!fs.existsSync(path.join(two, '.lore')), 'nothing is written in the project');
  const wrong = lore('add', BOX);
  assert.strictEqual(wrong.code, 1);
  assert.match(wrong.text, /not a git project/);
  assert.match(lore('remove', 'three').text, /not on the list. On it: one, two/);

  fs.renameSync(one, path.join(BOX, 'moved'));
  const left = lore('all');
  assert.strictEqual(left.code, 1);
  assert.match(left.text, /LEFT OUT .*one/);
  assert.deepStrictEqual(names(), ['two'], 'one project that is gone does not take the page with it');
  assert.strictEqual(lore('remove', 'ONE').code, 0);
  assert.match(lore('remove', 'two').text, /empty now/);
  assert.ok(!fs.existsSync(path.join(home, 'lore.html')));
  assert.ok(fs.existsSync(path.join(two, 'src', 'a.js')), 'the project itself is not touched');
});

test('what was read is kept, and is right after each change', () => {
  const box = path.join(home, 'cache'), one = project('kept'), two = project('kept-too');
  const page = () => fs.readFileSync(path.join(home, 'lore.html'), 'utf8').replace(/"read":"[^"]*"/g, '');
  const fresh = () => { fs.rmSync(box, { recursive: true, force: true }); assert.strictEqual(lore('all').code, 0); return page(); };
  const isRight = (why) => { assert.strictEqual(lore('all').code, 0); const kept = page(); assert.strictEqual(kept, fresh(), why); };
  assert.strictEqual(lore('add', one, two).code, 0);
  assert.strictEqual(fs.readdirSync(box).length, 4);
  isRight('nothing changed');
  fs.writeFileSync(path.join(one, 'src', 'a.test.js'), "test('a', () => {});\n");
  git(one, 'add', '-A');
  git(one, 'commit', '-q', '-m', 'A test');
  assert.strictEqual(lore('all').code, 0);
  assert.match(page(), /A test/, 'a new commit is seen');
  isRight('a commit');
  git(one, 'tag', 'v1.0.0');
  isRight('a tag');
  git(one, 'checkout', '-q', '-b', 'side');
  git(one, 'commit', '-q', '--allow-empty', '-m', 'On the side');
  isRight('a branch');
  fs.writeFileSync(path.join(one, '.gitattributes'), '*.js binary\n');
  isRight('attributes');
  fs.mkdirSync(path.join(one, '.lore'));
  fs.writeFileSync(path.join(one, '.lore', 'lore.json'), '{ "name": "Other name" }');
  assert.strictEqual(lore('all').code, 0);
  assert.match(page(), /Other name/, 'a setting is seen');
  for (const f of fs.readdirSync(box)) fs.writeFileSync(path.join(box, f), '{ "cut');
  isRight('files that were cut off');
  assert.strictEqual(lore('remove', 'kept').code, 0);
  assert.deepStrictEqual(fs.readdirSync(box).filter((f) => !f.startsWith('kept-too')), [], 'nothing stays of a project taken off');
  lore('remove', 'kept-too');
});

test('the band’s line: step, check, files not committed', () => {
  const repo = project('band'), state = path.join(BOX, 'state');
  assert.deepStrictEqual(status(repo, { state }), { name: 'band', step: null, check: null, changed: 0, setup: null });
  fs.mkdirSync(path.join(state, 'checks'), { recursive: true });
  const steps = { Other: { title: 'O', phase: 'x', updated: '2030' }, Band: { title: 'B', phase: 'y', saved: true, updated: '2020' } };
  fs.writeFileSync(path.join(state, 'current-step.json'), JSON.stringify({ projects: steps }));
  const result = (app, ts, ok) => JSON.stringify({ app, ts, results: [{ name: 'lint', ok }, { name: 'tests', ok: true }] });
  fs.writeFileSync(path.join(state, 'checks', 'a.json'), result(repo, '2040-01-01T00:00:00Z', false));
  fs.writeFileSync(path.join(state, 'checks', 'b.json'), result(path.join(BOX, 'elsewhere'), '2050-01-01T00:00:00Z', true));
  fs.writeFileSync(path.join(state, 'checks', 'broken.json'), '{');
  fs.writeFileSync(path.join(repo, 'new.txt'), 'x');
  const s = status(repo, { state });
  assert.deepStrictEqual(s.step, { project: 'Band', title: 'B', phase: 'y', saved: true });
  assert.deepStrictEqual(s.check, { at: Date.parse('2040-01-01T00:00:00Z'), failed: ['lint'], passed: 1, old: false });
  assert.strictEqual(s.changed, 1);
  assert.strictEqual(status(repo, { state, project: 'other' }).step.title, 'O');
  fs.writeFileSync(path.join(state, 'checks', 'a.json'), result(repo, '2001-01-01T00:00:00Z', true));
  assert.strictEqual(status(repo, { state }).check.old, true);
  assert.strictEqual(status(BOX, { state }).changed, null, 'a folder without git');
});
