'use strict';
// Projects in a folder of their own, and the plugin's scripts run on them.
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BOX = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'lore-setup-')));
require('node:test').after(() => fs.rmSync(BOX, { recursive: true, force: true }));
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

module.exports = { BOX, home, KEY, run, git, node, project, put, text, setup };
