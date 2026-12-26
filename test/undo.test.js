'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { status } = require('../scripts/status.js');
const { BOX, home, node, project, put, text, setup } = require('./helpers.js');

const ALL = { name: 'X', checks: [{ name: 'tests', run: 'node -e 0' }], rules: ['try', 'Be kind.'], steps: true, ask: true, secrets: true, notes: 'docs/notes.md' };
/** Every file of a project with its text, the hooks too. */
const everything = (repo) => {
  const out = {};
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name), name = path.relative(repo, f).replace(/\\/g, '/'); if (e.isDirectory()) { if (!/^\.git\/(?!hooks)/.test(name)) { out[name] = 'folder'; walk(f); } } else if (!name.startsWith('.git/') || name.startsWith('.git/hooks')) out[name] = fs.readFileSync(f, 'utf8'); } };
  walk(repo);
  return out;
};

test('undo leaves a project as it was, to the letter', () => {
  const state = path.join(BOX, 'undo-state');
  for (const [name, files] of Object.entries({
    bare: { 'a.txt': 'a' },
    agents2: { 'AGENTS.md': '- One.\n' },
    claude: { 'CLAUDE.md': '# Mine\r\n\r\n- Rule.\r\n', 'docs/guide.md': 'g' },
    both: { 'CLAUDE.md': '@AGENTS.md\n', 'AGENTS.md': '- One.\n' },
    settings: { '.lore/lore.json': `${JSON.stringify({ checks: ['old'], features: [] }, null, 2)}\n`, 'docs/notes.md': 'mine' },
  })) {
    const repo = project(name, files), before = everything(repo);
    assert.strictEqual(setup('write', repo, ALL).code, 0);
    setup('write', repo, { ...ALL, rules: ['small'], ask: false }); // changed once, as people do
    const isLong = ['bare', 'settings'].includes(name);
    if (isLong) { node('check.js', ['--state', state], repo); node('lore.js', [repo]); }
    const shown = setup('undo-show', repo).text, r = node('setup.js', ['undo', repo, '--home', home, '--state', state]);
    assert.strictEqual(r.code, 0, r.text);
    assert.ok(r.text.startsWith(shown.trim()), 'what was shown is what was done');
    assert.match(r.text, /Taken off the lore page/);
    assert.deepStrictEqual(everything(repo), before, name);
    assert.strictEqual(status(repo, { state }).check, null);
    if (isLong) assert.match(setup('undo', repo).text, /nothing to undo/);
  }
});

test('undo keeps what somebody changed or added', () => {
  const repo = project('changed', { 'CLAUDE.md': 'Top\n' });
  node('lore.js', ['add', repo, '--home', home]);
  setup('write', repo, ALL);
  const rules = `${text(repo, '.lore/rules.md')}- Mine.\n`, config = { ...JSON.parse(text(repo, '.lore/lore.json')), checks: [{ name: 'mine', run: 'x' }] };
  put(repo, { '.lore/rules.md': rules, 'docs/notes.md': '# Notes\n\nA day.\n', '.lore/lore.json': JSON.stringify(config), '.git/hooks/pre-commit': `${text(repo, '.git/hooks/pre-commit')}echo mine\n` });
  const r = setup('undo', repo);
  for (const f of ['.lore/rules.md: you', 'docs/notes.md: you', '.lore/lore.json: it holds', 'CLAUDE.md: its line', '.git/hooks/pre-commit: you']) assert.ok(r.text.includes(`STAYS   ${f}`), `${f}\n${r.text}`);
  assert.deepStrictEqual([text(repo, '.lore/rules.md'), text(repo, 'CLAUDE.md')], [rules, 'Top\n\n@.lore/rules.md\n']);
  assert.deepStrictEqual(JSON.parse(text(repo, '.lore/lore.json')), { name: 'X', checks: config.checks });
  assert.ok(!fs.existsSync(path.join(repo, '.lore', 'flow.json')) && fs.existsSync(path.join(repo, '.git', 'hooks', 'lore-secrets.js')));
  assert.strictEqual(status(repo, { state: path.join(BOX, 'none') }).setup, null, 'the guards are off');
  assert.ok(!/Taken off/.test(r.text), 'the person put it on the page, not setup');
});

test('a line of ours in the middle of CLAUDE.md goes alone', () => {
  const repo = project('middle', { 'CLAUDE.md': 'Top\n' });
  setup('write', repo, ALL);
  put(repo, { 'CLAUDE.md': `${text(repo, 'CLAUDE.md')}\nBelow\n` });
  setup('undo', repo);
  assert.strictEqual(text(repo, 'CLAUDE.md'), 'Top\n\n\nBelow\n');
});

test('uninstall undoes every project and leaves what is the person’s', () => {
  const own = path.join(BOX, 'own-home'), state = path.join(BOX, 'own-state');
  const call = (...args) => node('setup.js', [...args, '--home', own, '--state', state]).text;
  const one = project('u-one', { 'a.txt': 'a' }), two = project('u-two', { 'a.txt': 'a' }), gone = project('u-gone', { 'a.txt': 'a' });
  const before = [everything(one), everything(two)];
  for (const repo of [one, two, gone]) node('setup.js', ['write', repo, '--home', own], BOX, JSON.stringify(ALL));
  fs.rmSync(gone, { recursive: true, force: true });
  node('lore.js', ['remove', two, '--home', own]); // taken off the page, and still found
  put(own, { 'settings/one/lore.json': '{}' });
  assert.match(call('uninstall-show'), /u-one\nDELETE [\s\S]*u-two\nDELETE [\s\S]*u-gone\nNOTHING TO DO: the folder is not there[\s\S]*projects\.json/);
  assert.ok(fs.existsSync(path.join(one, '.lore')), 'show changes nothing');
  assert.match(call('uninstall', '--forget'), /stays, for what is yours in it: settings/);
  assert.deepStrictEqual([everything(one), everything(two)], before);
  assert.deepStrictEqual(fs.readdirSync(own), ['settings']);
  assert.match(call('uninstall-show'), /No project is set up/);
});
