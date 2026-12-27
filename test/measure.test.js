'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { git, node, project, text, home } = require('./helpers.js');
const { judge, measure, once, takeTurn } = require('../lib/measure.js');
const { build } = require('../lib/build.js');

/** A made-up computer: the clock is its own, and `at(run)` says how slow and how busy it is in each run. */
function computer(at, takes = 100) {
  let run = 0, clock = 0;
  return {
    run: () => { const v = takes * at(run).slow; run += 1; return v * (at(run - 1).burst || 1); },
    yardstick: () => 50 * at(run).slow,
    tools: { load: async () => at(run).busy || 0, wait: async (ms) => { clock += ms; at.waited?.(clock); }, now: () => clock },
  };
}

test('a slow day, and a burst in one run, do not change the number', async () => {
  const usual = await measure(computer(() => ({ slow: 1 })));
  assert.strictEqual(usual.value, 100);
  assert.strictEqual(usual.runs, 5, 'sure at once');
  const slow = await measure({ ...computer(() => ({ slow: 1.4 })), usual: usual.usual });
  assert.ok(Math.abs(slow.value - 100) < 0.01, `${slow.value}`);
  assert.ok(Math.abs(slow.slow - 1.4) < 0.01);
  const burst = await measure({ ...computer((k) => ({ slow: 1, burst: k === 3 ? 1.8 : 1 })), usual: 50 });
  assert.strictEqual(burst.value, 100);
  // The app itself got slower: that stays.
  assert.strictEqual((await measure({ ...computer(() => ({ slow: 1.4 }), 130), usual: 50 })).value.toFixed(1), '130.0');
});

test('it waits for quiet, throws disturbed runs away, and gives up in the end', async () => {
  let isBusy = true;
  const at = () => ({ slow: 1, busy: isBusy ? 0.8 : 0.05 });
  at.waited = (clock) => { if (clock >= 6000) isBusy = false; };
  assert.strictEqual((await measure(computer(at))).value, 100);
  const never = await measure({ ...computer(() => ({ slow: 1, busy: 0.8 })), patience: 10_000 });
  assert.deepStrictEqual([never.tooBusy, never.busy, never.value], [true, 0.8, undefined]);
  // The yardstick before and after a run differ: something came in between.
  let n = 0;
  const pc = computer(() => ({ slow: 1 }));
  const odd = await measure({ ...pc, yardstick: () => (++n === 4 ? 90 : 50) });
  assert.deepStrictEqual([odd.value, odd.thrown], [100, 1]);
});

test('what moves too much from run to run is not called sure', async () => {
  let k = 0;
  const wild = await measure({ ...computer(() => ({ slow: 1 })), run: () => [60, 100, 170, 80, 140][k++ % 5] });
  assert.deepStrictEqual([wild.isVague, wild.runs], [true, 15]);
  assert.ok(judge([100, 101, 99, 100, 100]).within < 0.03);
});

test('a command: its time, until it says something, and what goes wrong', async () => {
  const say = `node -e "console.log('ready'); setInterval(() => {}, 1000)"`;
  const { ms } = await once(say, { cwd: home.replace(/home$/, ''), until: 'ready', longest: 20_000 });
  assert.ok(ms > 0 && ms < 20_000);
  await assert.rejects(once('node -e "process.exit(3)"', {}), /failed with 3/);
  await assert.rejects(once('node -e 0', { until: 'ready' }), /ended without saying "ready"/);
  await assert.rejects(once('node -e "setInterval(() => {}, 1000)"', { longest: 300 }), /took longer than 0.3 seconds/);
});

test('two measurements take turns, and one that was stopped halfway is not waited for', async () => {
  const at = path.join(home, 'turns'), file = path.join(at, 'measuring');
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(file, String(process.ppid)); // this one is still running
  assert.strictEqual(await takeTurn(at, 60, 20), false);
  setTimeout(() => fs.rmSync(file), 60);
  assert.strictEqual(await takeTurn(at, 5000, 20), true);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), String(process.pid));
  fs.writeFileSync(file, '999999999');
  assert.strictEqual(await takeTurn(at, 60, 20), true);
  fs.writeFileSync(file, String(process.ppid)); // its number went to another program since
  fs.utimesSync(file, new Date(0), new Date(0));
  assert.strictEqual(await takeTurn(at, 60, 20), true);
});

test('measure.js saves at the commit, and the page finds the numbers', () => {
  const config = {
    measurements: {
      size: { name: 'Size', unit: 'kB', better: 'down', size: 'dist' },
      star: { name: 'Star', unit: 'bytes', better: 'down', size: 'dist/*.bin' },
      speed: { name: 'Speed', unit: 'points', better: 'up', run: 'node bench.js', read: 'score (\\d+)' },
      hand: { name: 'By hand', unit: 's' },
    },
  };
  const repo = project('measured', { 'dist/a.bin': 'x'.repeat(1500), 'dist/in/b.txt': 'x'.repeat(500), 'bench.js': "console.log('of 9, score 42')", '.lore/lore.json': JSON.stringify(config) });
  const run = (...args) => node('measure.js', [repo, '--home', home, ...args]);
  const shown = run('--anyway');
  assert.strictEqual(shown.code, 0, shown.text);
  assert.match(shown.text, /Size: 2 kB\nStar: 1500 bytes\nSpeed: 42 points {2}\(±1%, the middle of 5 runs\)\nNot saved/);
  assert.ok(!fs.existsSync(path.join(repo, '.lore/measurements.tsv')));
  assert.match(run('--anyway', '--save').text, /are not saved/);

  // The size does not hang on what else the computer does, so this holds on a busy one.
  assert.match(run('--save', '--only', 'size').text, /Saved in .*measurements\.tsv, at commit \w{8}/);
  const commit = git(repo, 'rev-parse', '--short=8', 'HEAD').trim();
  assert.match(text(repo, '.lore/measurements.tsv'), new RegExp(`^# date.*\\n\\d{4}-\\d\\d-\\d\\d\\t${commit}\\tsize\\t2\\n$`));
  assert.deepStrictEqual(build(repo).data.measures.find((m) => m.id === 'size').points.map((p) => p.slice(0, 2)), [[0, 2]]);
  assert.strictEqual(build(repo).data.measures.find((m) => m.id === 'size').stray, 0.01, 'a size does not move by chance');
  assert.match(run('--only', 'size').text, /Size: 2 kB, before 2/);

  fs.writeFileSync(path.join(repo, 'bench.js'), "console.log('nothing')");
  assert.match(run('--save').text, /1 files are changed and not committed/);
  const wrong = run('--only', 'speed', '--anyway');
  assert.deepStrictEqual([wrong.code, /printed no number where "read" looks/.test(wrong.text)], [1, true]);
  assert.match(run('--only', 'nope').text, /no measurement called nope. There are: size, star, speed/);
  const bare = project('unmeasured', { 'a.txt': 'a' }), at = path.join(home, 'other');
  assert.match(node('measure.js', [bare, '--home', at]).text, /has no measurements yet[^]*unmeasured.\.lore.lore\.json/);
  // Settings outside of the project: that is the file to add to, and nothing is written in the project.
  const settings = path.join(at, 'settings');
  fs.mkdirSync(settings, { recursive: true });
  fs.writeFileSync(path.join(at, 'projects.json'), JSON.stringify([{ folder: bare, settings }]));
  assert.ok(node('measure.js', [bare, '--home', at]).text.includes(path.join(settings, 'lore.json')));
  fs.writeFileSync(path.join(settings, 'lore.json'), JSON.stringify({ measurements: { a: { unit: 'bytes', size: 'a.txt' } } }));
  assert.match(node('measure.js', [bare, '--home', at, '--save']).text, /a: 1 bytes\nSaved in .*settings.measurements\.tsv/);
  assert.ok(!fs.existsSync(path.join(bare, '.lore')));
});
