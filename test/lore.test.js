'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { make } = require('../demo/make-demo.js');
const { build, page } = require('../lib/build.js');
const { tidy, kind, sortFeatures, sortVersions, versionLines } = require('../lib/sort.js');
const { isCode, isTest, ONE_TEST } = require('../lib/numbers.js');
const { split, bullets, section } = require('../lib/factory.js');
const { noteTimes, timesFile } = require('../lib/checks.js');
const { effect, leap, turn, limitOf, lately, pointsOf, dayOf } = require('../lib/impact.js');

const BOX = fs.mkdtempSync(path.join(os.tmpdir(), 'lore-test-'));
test.after(() => fs.rmSync(BOX, { recursive: true, force: true }));

const git = (repo, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false', ...args], { cwd: repo, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
function project(name, commits) {
  const repo = path.join(BOX, name);
  fs.mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  for (const [subject, files] of commits) put(repo, subject, files);
  return repo;
}
function put(repo, subject, files) {
  for (const [p, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, p)), { recursive: true });
    fs.writeFileSync(path.join(repo, p), text);
  }
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '--allow-empty', '-m', subject);
}
const c = (subject, files = [], more = {}) => ({ full: subject, subject, files: files.map((p) => [p, 1, 0]), parents: [], date: '2025-01-01', ...more });
const last = (data, id) => data.measures.find((m) => m.id === id).points.at(-1)[1];

/** The lines, files and tests that are really in the working tree. */
function counts(repo) {
  const out = { lines: 0, testLines: 0, files: 0, tests: 0 };
  for (const p of git(repo, 'ls-files').split('\n').filter((f) => f && isCode(f))) {
    const text = fs.readFileSync(path.join(repo, p), 'utf8'), n = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    out[isTest(p) ? 'testLines' : 'lines'] += text ? n : 0;
    if (isTest(p)) out.tests += (text.match(ONE_TEST) || []).length;
    else out.files += 1;
  }
  return out;
}

test('the made-up project gives a full page', () => {
  const repo = path.join(BOX, 'demo');
  make(repo);
  const { data } = build(repo);
  assert.strictEqual(data.name, 'Tidepool');
  assert.ok(data.main > 300, `${data.main} commits`);
  assert.deepStrictEqual(data.columns, ['0.1.0', '0.2.0', '0.3.0', '0.4.0', '0.5.0', '1.0.0', '1.0.1', '1.1.0', '1.2.0', 'next']);
  assert.deepStrictEqual(data.rows.slice(data.features), ['Branch boats', 'Branch tide-sounds']);
  assert.ok(data.rows.includes('Beach planner'));
  assert.strictEqual(data.measures.filter((m) => m.group === 'app').length, 4);
  assert.ok(data.measures[0].points.every((p) => p[0] >= 0), 'every measurement finds its commit');
  assert.ok(data.factory.groups.every((g) => g.rules.length && !g.error));
  for (const [k, v] of Object.entries(counts(repo))) assert.strictEqual(last(data, k), v, k);
  const again = path.join(BOX, 'demo2');
  make(again);
  assert.strictEqual(git(again, 'rev-parse', 'main'), git(repo, 'rev-parse', 'main'), 'the same commits each time');
  assert.throws(() => make(repo), /not empty/);
});

test('counts are right after merges, deletions, and in a history cut off at its start', () => {
  const repo = project('merged', [['Start', { 'src/a.js': 'a\nb\n', 'tests/a.test.js': "test('x', () => {});\n" }]]);
  git(repo, 'checkout', '-q', '-b', 'side');
  put(repo, 'On the side', { 'src/b.js': 'one\ntwo\nthree\n', 'tests/b.test.js': "it('y', () => {});\n" });
  git(repo, 'checkout', '-q', 'main');
  put(repo, 'Same line as the side has', { 'src/b.js': 'one\ntwo\nthree\n' });
  git(repo, 'merge', '-q', '--no-ff', '-m', 'Merge side', 'side');
  fs.rmSync(path.join(repo, 'src/a.js'));
  put(repo, 'Take a away', {});
  for (const max of [5000, 2]) {
    const { data } = build(repo, { max });
    for (const [k, v] of Object.entries(counts(repo))) assert.strictEqual(last(data, k), v, `${k}, max ${max}`);
  }
  assert.strictEqual(build(repo, { max: 2 }).data.left, 3);
});

test('a project with nothing in it, or that is not one, says so', () => {
  const empty = path.join(BOX, 'empty');
  fs.mkdirSync(empty);
  git(empty, 'init', '-q', '-b', 'main');
  assert.throws(() => build(empty), /no commits yet/);
  assert.throws(() => build(path.parse(BOX).root), /not in a git project/);
});

test('without settings: name, months, folders, no factory; and no text can break out of the page', () => {
  const repo = project('plain', [['Start </script><script>alert(1)</script> $& $1', { 'src/engine/a.py': 'def test_no():\n  pass\n' }], ['More', { 'README.md': 'x\n' }]]);
  const { data } = build(repo);
  assert.strictEqual(data.name, 'plain');
  assert.strictEqual(data.factory, null);
  assert.match(data.columns[0], /^\d{1,2} \w+$/);
  assert.deepStrictEqual(data.rows, ['Engine', 'Project files']);
  const html = page([data]);
  assert.strictEqual(html.match(/<\/script>/g).length, 2);
  const json = html.split('class="project">')[1].split('</script>')[0];
  assert.deepStrictEqual(JSON.parse(json), JSON.parse(JSON.stringify(data)));
  assert.ok(!html.includes('t@example.com'), 'no address of a person');
  assert.ok(html.includes('function effect(') && !html.includes('module.exports') && !html.includes('/*IMPACT*/'), 'the page judges by itself');
  assert.ok(html.includes('const isCode = ') && !html.includes('/*CODE*/'), 'and knows what code is');
  const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
  assert.doesNotThrow(() => new vm.Script(script), 'the script of the page can be read');
});

test('did it help: better, worse, the same, and what cannot be said', () => {
  const m = (values, more = {}, every = 10) => ({ group: 'app', better: 'down', points: values.map((value, k) => ({ at: k * every, value })), ...more });
  const state = (x, from, to) => effect(x, from, to).state;
  assert.strictEqual(state(m([10, 8]), 5, 20), 'better');
  assert.strictEqual(state(m([10, 8], { better: 'up' }), 5, 20), 'worse');
  assert.strictEqual(state(m([10, 8], { better: '' }), 5, 20), 'moved');
  assert.strictEqual(state(m([10, 9.8]), 5, 20), 'same', 'less than 3%');
  assert.strictEqual(state(m([10, 9.8], { stray: 0.01 }), 5, 20), 'better', 'it says itself how much it moves');
  assert.strictEqual(state(m([10, 8]), 15, 20), 'old');
  assert.strictEqual(state(m([10]), 0, 20), 'first');
  assert.strictEqual(state(m([]), 0, 20), 'none');
  // Without one from before the dates, the first in them stands for it.
  assert.strictEqual(effect(m([10, 9, 5]), 0, 30).before.value, 10);
  assert.strictEqual(state(m([0, 3], { better: 'up' }), 5, 20), 'better', 'from nothing');
  // Counted in the code: exact, and it holds until it changes.
  assert.strictEqual(state(m([500, 501], { group: 'git', better: 'up' }), 5, 20), 'better');
  assert.strictEqual(state(m([500, 501], { group: 'git', better: 'up' }), 15, 20), 'same');
});

test('one odd run does not decide, and is not taken for the change', () => {
  const at = (values) => ({ group: 'app', better: 'down', points: values.map((value, k) => ({ at: k * 0.01, value })) });
  const quiet = [60, 61, 60, 62, 61, 60, 61, 60, 62, 61], from = 0.095;
  assert.strictEqual(effect(at([...quiet, 61, 60, 90, 61, 60]), from, 1).state, 'same');
  const slower = at([...quiet, 61, 60, 90, 61, 60, 70, 71, 70, 72, 71]), e = effect(slower, from, 1);
  assert.strictEqual(e.state, 'worse');
  assert.strictEqual(turn(slower, e, from, 1).point.at, 15 * 0.01, 'where it stayed higher, not where it leapt');
  const back = at([...quiet, 61, 60, 90, 61, 60, 40, 41, 40, 41, 40]);
  assert.deepStrictEqual([leap(back, 0, 1).point.at, leap(back, 0, 1).by < 0], [15 * 0.01, true], 'either way, when nobody asks for one');
  assert.strictEqual(leap(at([5, 5, 5]), 0, 1), null, 'it never moved');
  const creeping = at(Array.from({ length: 40 }, (_, k) => 100 + k));
  assert.strictEqual(turn(creeping, effect(creeping, from, 1), from, 1), null, 'little by little');
  // How much it moves is taken from measurements close together; over months a step is a real change.
  assert.ok(limitOf(slower) < 0.05, `${limitOf(slower)}`);
  assert.strictEqual(limitOf({ group: 'app', points: Array.from({ length: 20 }, (_, k) => ({ at: k * 30, value: k % 2 ? 10 : 20 })) }), 0.05);
});

test('the list of projects says how the measured ones went', () => {
  const rows = [['a', '2025-01-01'], ['b', '2025-02-20']].map(([id, date]) => [id, date, 0, 0, 0, '', '', '', [], [], '', '12:00']);
  const start = { id: 'start', group: 'app', better: 'down', points: [[0, 10, '2025-01-01'], [1, 5, '2025-02-20']] };
  assert.deepStrictEqual(lately([start, { ...start, better: 'up' }], rows, 30), { days: 30, better: 1, worse: 1, same: 0 });
  assert.strictEqual(lately([{ ...start, points: [] }], rows, 30), null);
});

test('fixes in 100 commits, and test code for 100 lines', () => {
  const repo = project('safe', Array.from({ length: 24 }, (_, i) => [i % 4 ? `Part ${i}` : `Fix part ${i}`, { 'src/a.js': 'x\n'.repeat(i + 1), 'tests/a.test.js': 'y\n'.repeat(12) }]));
  const { measures } = build(repo).data, of = (id) => measures.find((m) => m.id === id);
  assert.deepStrictEqual(of('fixes').points[0], [19, 25]);
  assert.strictEqual(last({ measures }, 'ratio'), 50);
  assert.strictEqual(build(project('young', [['Fix a', { 'a.js': '1\n' }]])).data.measures.some((m) => m.id === 'fixes'), false, 'too few to say');
});

test('files that are gone, and lines of code added and removed', () => {
  const { data } = build(project('gone', [['A', { 'a.js': '1\n2\n', 'old.js': '1\n', 'notes.md': 'x\n' }], ['B', { 'a.js': '1\n3\n4\n', 'tests/a.test.js': 'y\n' }]]));
  assert.deepStrictEqual(data.commits.map((x) => x.slice(14)), [[3, 0], [3, 1]], 'code and tests, no notes');
  assert.deepStrictEqual(data.gone, []);
  const repo = path.join(BOX, 'gone');
  git(repo, 'rm', '-q', 'old.js');
  git(repo, 'commit', '-q', '-m', 'C');
  const later = build(repo).data;
  assert.deepStrictEqual(later.gone, ['old.js']);
  // What was added less what was removed is what is there.
  const total = later.commits.reduce((n, x) => n + x[14] - x[15], 0);
  assert.strictEqual(total, last(later, 'lines') + last(later, 'testLines'));
});

test('how long the checks took, each time they passed', () => {
  const repo = project('timed', [['A', { 'a.js': '1\n' }]]), state = path.join(BOX, 'state'), root = build(repo).repo;
  const at = (minute) => new Date(2025, 0, 2, 9, minute);
  noteTimes(state, path.resolve(root), [{ name: 'tests', ok: true, seconds: 12.5 }, { name: 'lint', ok: false, seconds: 1 }], at(5));
  noteTimes(state, path.resolve(root), [{ name: 'tests', ok: true, seconds: 13 }], at(7));
  fs.appendFileSync(timesFile(state, path.resolve(root)), 'cut off');
  const times = build(repo, { state }).data.measures.filter((m) => m.group === 'checks');
  assert.deepStrictEqual(times.map((m) => [m.name, m.points]), [['tests', [[-1, 12.5, '2025-01-02 09:05', ''], [-1, 13, '2025-01-02 09:07', '']]]]);
  const [first] = pointsOf(times[0], []);
  assert.strictEqual(first.at, dayOf('2025-01-02', '09:05'), 'at its own time, not at noon');
  assert.strictEqual(build(repo).data.measures.some((m) => m.group === 'checks'), false, 'only for who has them');
});

test('a branch and a measurement that are not there are named', () => {
  const repo = project('wrong', [['Start', { 'a.js': '1\n', '.lore/lore.json': '{"branch":"nope"}' }]]);
  assert.throws(() => build(repo), /no branch called "nope"/);
  fs.writeFileSync(path.join(repo, '.lore/lore.json'), '{"measurements":{"start":{}}}');
  fs.writeFileSync(path.join(repo, '.lore/measurements.tsv'), '2025-01-01\t\tstrat\t1\n');
  assert.throws(() => build(repo), /line 1: "strat" is not one/);
});

test('features: own ones first, then scopes and names used often, then folders', () => {
  const list = [c('feat(tide-chart): a'), c('fix(Tide-chart): b'), c('feat(tide-chart): c'), c('Note: only once', ['src/map/x.js']), c('Pay by card', ['src/x.js']), c('Up', ['lib/net/a.js', 'lib/net/b.js', 'docs/c.md']), c('Release 1.0.0', ['package.json'])];
  sortFeatures(list, [{ name: 'Money', words: '\\bpay\\b' }]);
  assert.deepStrictEqual(list.map((x) => x.feature), ['Tide chart', 'Tide chart', 'Tide chart', 'Map', 'Money', 'Net', 'Releases']);
});

test('the project’s own name is no feature, and README is Docs', () => {
  const list = ['Deep Sea: a crab', 'Deep Sea: a clam', 'Deep Sea: a pearl', 'README: how'].map((s) => c(s, ['public/fish/a.js']));
  sortFeatures(list, [], 'DeepSea');
  assert.deepStrictEqual(list.map((x) => x.feature), ['Fish', 'Fish', 'Fish', 'Fish']);
  assert.strictEqual(tidy('Deep Sea: a crab', 'DeepSea'), 'A crab');
  const docs = Array.from({ length: 3 }, () => c('README: how'));
  sortFeatures(docs, [], 'DeepSea');
  assert.strictEqual(docs[0].feature, 'Docs');
});

test('columns without versions: weeks, months, years', () => {
  const at = (...dates) => dates.map((date) => c(date, [], { date }));
  assert.deepStrictEqual(sortVersions(at('2024-12-30', '2025-01-05', '2025-01-06'), []), ['30 Dec', '6 Jan']);
  assert.deepStrictEqual(sortVersions(at('2024-01-01', '2025-03-01'), []), ['2024-01', '2025-03']);
  const long = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2018, i, 1)).toISOString().slice(0, 10));
  assert.deepStrictEqual(sortVersions(at(...long), []), ['2018', '2019', '2020', '2021', '2022']);
});

test('several projects in one page, with settings kept elsewhere', () => {
  const one = project('one', [['A', { 'a.js': '1\n' }]]), two = project('two', [['B', { 'b.js': '1\n2\n' }], ['C', { 'c.js': '1\n' }]]);
  const settings = path.join(BOX, 'settings');
  fs.mkdirSync(settings);
  fs.writeFileSync(path.join(settings, 'lore.json'), '{"name":"one","features":[{"name":"Mine","words":"."}]}');
  const html = page([build(one).data, build(two, { settings }).data]);
  const sum = JSON.parse(html.split('const PROJECTS = ')[1].split(';\n')[0]);
  assert.deepStrictEqual(sum.map((p) => [p.name, p.commits, p.lines, p.weeks.at(-1)]), [['one', 1, 1, 1], ['one (2)', 2, 3, 2]]);
  assert.strictEqual(html.match(/class="project"/g).length, 2);
  assert.ok(!fs.existsSync(path.join(two, '.lore')), 'nothing is written in the project');
});

test('versions: a commit belongs to the first version it came out in', () => {
  const list = [c('a'), c('b', [], { parents: ['a'] }), c('side', [], { parents: ['a'] }), c('merge', [], { parents: ['b', 'side'] }), c('later', [], { parents: ['merge'] })];
  const columns = sortVersions(list, [{ name: 'v1.0.0', commit: 'b' }, { name: 'v1.1.0', commit: 'merge' }, { name: 'nightly', commit: 'later' }]);
  assert.deepStrictEqual(list.map((x) => x.version), ['1.0.0', '1.0.0', '1.1.0', '1.1.0', 'not released yet']);
  assert.deepStrictEqual(columns, ['1.0.0', '1.1.0', 'next']);
});

test('versions of an app and of its phone app stand beside each other', () => {
  const at = (v) => ({ 'package.json': `{\n  "name": "both",\n  "version": "${v}"\n}\n` });
  const repo = project('both', [['Start', at('0.1.0')], ['Release 0.2.0', at('0.2.0')], ['A', { 'a.js': '1\n' }], ['Release 0.3.0', at('0.3.0')], ['B', { 'b.js': '1\n' }], ['Release 0.4.0', at('0.4.0')], ['C', { 'c.js': '1\n' }]]);
  git(repo, 'tag', 'android-v0.1.0', 'HEAD~2');
  const { data } = build(repo);
  assert.deepStrictEqual(data.columns, ['0.1.0', '0.2.0', '0.3.0', '0.4.0', 'next']);
  assert.deepStrictEqual(data.versions.map((v) => [v.name, v.columns]), [['App', data.columns], ['Android', ['0.1.0', 'next']]]);
  assert.deepStrictEqual(data.versions[1].of.map((x) => x[0]), [0, 0, 0, 0, 0, 1, 1]);
  assert.deepStrictEqual(data.commits.map((x) => x[3]), [0, 1, 2, 2, 3, 3, 4]);

  const first = git(repo, 'rev-parse', '--short=8', 'HEAD~3').trim();
  const settings = path.join(BOX, 'both-settings');
  fs.mkdirSync(settings);
  fs.writeFileSync(path.join(settings, 'lore.json'), JSON.stringify({ versions: [{ name: 'Mac', commits: { '0.3.0': first } }, { name: 'Windows' }, { name: 'Phone', tags: 'android' }] }));
  const asked = build(repo, { settings }).data;
  assert.deepStrictEqual(asked.versions.map((v) => [v.name, v.columns.length]), [['Mac', 2], ['Windows', 5], ['Phone', 2]]);
  // A project with tags of one kind only has no buttons, and few versions in package.json do not count.
  assert.strictEqual(build(project('few', [['Start', at('1.0.0')], ['Release', at('1.1.0')]])).data.versions, undefined);
  assert.deepStrictEqual(versionLines([{ name: 'v1.0', commit: 'a' }, { name: 'nightly', commit: 'b' }], () => []), [{ name: 'App', tags: [{ name: '1.0', commit: 'a' }] }]);
});

test('counts of one\u2019s own, and files kept in another place', () => {
  const repo = project('own', [['A', { 'a.js': '// later\n// later\n', 'b.md': 'later\n' }], ['B', { 'c.js': '// later\n' }], ['C', { 'x.js': '1\n' }], ['D', { 'a.js': '1\n' }]]);
  const settings = path.join(BOX, 'own-settings');
  fs.mkdirSync(settings);
  const say = (more) => fs.writeFileSync(path.join(settings, 'lore.json'), JSON.stringify({ measurements: { start: { name: 'Start', card: 'Speed' } }, counts: [{ name: 'Later', files: '\\.js$', words: '^// later', better: 'down', of: 'tests' }], ...more }));
  fs.mkdirSync(path.join(repo, 'docs'));
  fs.writeFileSync(path.join(repo, 'docs/m.tsv'), `2025-06-01\t${git(repo, 'rev-parse', '--short=8', 'HEAD').trim()}\tstart\t2.5\n`);
  say({ files: { 'measurements.tsv': 'docs/m.tsv' } });
  const { measures } = build(repo, { settings }).data;
  assert.deepStrictEqual(measures.find((m) => m.name === 'Later').points, [[0, 2], [1, 3], [3, 1]]);
  assert.deepStrictEqual(measures[0].points, [[3, 2.5, '2025-06-01', '']]);
  assert.deepStrictEqual([measures[0].card, measures.find((m) => m.name === 'Later').of], ['Speed', 'tests'], 'what belongs together is said in the page');
  assert.deepStrictEqual(build(repo, { settings, max: 2 }).data.measures.find((m) => m.name === 'Later').points, [[0, 3], [1, 1]]);
  say({ files: { 'flow.json': 'nowhere.json' } });
  assert.throws(() => build(repo, { settings }), /nowhere\.json is not there/);
  say({ counts: [{ name: 'Bad', files: '(', words: 'x' }] });
  assert.throws(() => build(repo, { settings }), /"counts", Bad/);
});

test('kinds and first lines', () => {
  const kinds = { 'feat(x): add': 0, 'fix: it': 1, 'Tides: fix: the dot': 1, 'Map: no longer blank': 1, 'chore: tidy': 2, 'docs: more': 2, 'Tides: tests: the curve': 3, 'test: y': 3, 'v1.2.0': 4, 'Release 2.0.0: big': 4, 'Fixture for the prefix': 0 };
  for (const [s, k] of Object.entries(kinds)) assert.strictEqual(kind(c(s), false), k, s);
  assert.strictEqual(tidy('feat(map)!: draw the pins.'), 'Draw the pins');
  assert.strictEqual(tidy(':bug: fix it'), 'Fix it');
});

test('rules: lists, their first sentence, and no code blocks', () => {
  const lines = section('# A\n## Rules\n- One.\n  - under it\n```\n- not a rule\n```\n1. Two\n## Next\n- no\n', '## Rules');
  assert.deepStrictEqual(bullets(lines), ['One.\n- under it', 'Two']);
  assert.deepStrictEqual(split('**Short.** This is the second sentence and it is long enough to end here. The rest.'), ['**Short.** This is the second sentence and it is long enough to end here.', 'The rest.']);
});
