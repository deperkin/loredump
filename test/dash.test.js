'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { collect, costs, write } = require('../scripts/dash.js');
const { readTranscript, sessions } = require('../lib/cost.js');
const { BOX, node, project, put } = require('./helpers.js');

const NOON = new Date(2030, 5, 15, 12).getTime(), DAY = 86_400_000;
const line = (o) => `${JSON.stringify(o)}\n`;
const total = (startTime, totalCostUSD, more = {}) => line({ type: 'cost-state', startTime, totalCostUSD, totalAPIDuration: 60_000, totalToolDuration: 60_000, modelUsage: { 'claude-big': { costUSD: totalCostUSD }, 'claude-free': { costUSD: 0 } }, ...more });

test('a transcript gives its totals and nothing that was said', () => {
  put(BOX, { 't/p/a.jsonl': line({ type: 'user', cwd: 'C:\\work\\tide', message: { content: 'my secret plan "type":"cost-state"' } }) + total(1000, 1) + total(1000, 2.5) + 'x'.repeat(9 << 20) + '\n' + total(5000, 4) + '{"type":"cost-state","startTime":9' });
  const runs = readTranscript(path.join(BOX, 't', 'p', 'a.jsonl'));
  assert.deepStrictEqual(runs, [
    { start: 1000, folder: 'C:\\work\\tide', usd: 2.5, minutes: 2, models: { 'claude-big': 2.5 } },
    { start: 5000, folder: 'C:\\work\\tide', usd: 4, minutes: 2, models: { 'claude-big': 4 } },
  ]);
});

test('the ledger keeps what Claude Code has deleted, and reads a file once', () => {
  const dir = path.join(BOX, 'tr'), ledger = path.join(BOX, 'ledger', 'sessions.json');
  put(dir, { 'p/a.jsonl': total(1000, 1), 'p/b.jsonl': total(2000, 2), 'p/helper/c.jsonl': total(3000, 9) });
  assert.strictEqual(sessions(ledger, dir, -1).waiting, 2, 'without time it reads nothing and says so');
  assert.deepStrictEqual(sessions(ledger, dir).runs.map((r) => r.usd), [1, 2], 'a helper stands in its session already');
  const written = fs.statSync(ledger).mtimeMs;
  sessions(ledger, dir);
  assert.strictEqual(fs.statSync(ledger).mtimeMs, written);
  fs.rmSync(path.join(dir, 'p', 'a.jsonl'));
  put(dir, { 'p/b.jsonl': total(2000, 3) });
  assert.deepStrictEqual(sessions(ledger, dir).runs.map((r) => r.usd), [1, 3]);
  assert.deepStrictEqual(sessions(path.join(BOX, 'none.json'), path.join(BOX, 'nowhere')), { runs: [], waiting: 0 });
});

test('cost per day, folder and model', () => {
  const run = (back, usd, folder, models = { 'claude-a': usd }) => ({ start: NOON - back * DAY, folder, usd, minutes: 30, models });
  const c = costs({ runs: [run(40, 100, 'C:/work/old'), run(29, 1, 'C:/work/tide'), run(30, 7, 'C:/work/tide'), run(1, 2, 'C:/work/tide/src'), run(0, 4, 'C:/work/tide-two', { 'claude-b': 4 })], waiting: 0 }, [{ name: 'Tide', folder: 'C:/work/tide' }], NOON);
  assert.deepStrictEqual(c.tiles.map((t) => t.usd), [4, 6, 7, 114]);
  assert.deepStrictEqual([c.days.length, c.days[0].usd, c.days[28].usd, c.days[29].usd], [30, 1, 2, 4]);
  assert.deepStrictEqual(c.folders.map((f) => [f.name, f.month, f.usd, f.n]), [['tide-two', 4, 4, 1], ['Tide', 3, 10, 3], ['old', 0, 100, 1]]);
  assert.deepStrictEqual(c.models, [{ name: 'b', usd: 4 }, { name: 'a', usd: 3 }]);
  assert.strictEqual(costs({ runs: [], waiting: 0 }, [], NOON), null);
});

test('the dashboard says how each project stands, and changes none', () => {
  const home = path.join(BOX, 'dash-home'), good = project('d-good', { 'a.txt': 'a' }), bad = project('d-bad', { 'a.txt': 'a', '.lore/lore.json': JSON.stringify({ name: 'Bad </script>', checks: [{ name: 'tests', run: 'node -e "process.exit(1)"' }] }) }), gone = project('d-gone', { 'a.txt': 'a' });
  for (const repo of [good, bad, gone]) node('lore.js', ['add', repo, '--home', home]);
  fs.rmSync(gone, { recursive: true, force: true });
  node('check.js', [bad, '--state', home]);
  put(bad, { 'new.txt': 'n' });
  node('step.js', ['set', '--project', 'd-bad', '--title', 'Crabs', '--phase', 'Waiting for you', '--state', home]);
  put(BOX, { 'dt/p/a.jsonl': line({ cwd: good }) + total(Date.now(), 3) });
  const data = collect({ home, transcripts: path.join(BOX, 'dt') });
  assert.deepStrictEqual(data.projects.map((p) => [p.name, p.changed, p.check?.failed, p.step, !!p.gone]), [['d-good', 0, undefined, null, false], ['Bad </script>', 1, ['tests'], 'd-bad', false], ['d-gone', undefined, undefined, undefined, true]]);
  assert.deepStrictEqual([data.steps.length, data.steps[0].phase, data.cost.folders[0].name], [1, 'Waiting for you', 'd-good']);
  const html = fs.readFileSync(write(home, data), 'utf8');
  assert.strictEqual(html.match(/<\/script>/g).length, 1, 'a name cannot end the script');
  assert.strictEqual(collect({ home, cost: false }).cost, null);
  assert.strictEqual(collect({ home, cost: false, now: Date.now() + 30 * DAY }).steps.length, 1, 'an open step stays');
  node('step.js', ['saved', '--project', 'd-bad', '--state', home]);
  assert.strictEqual(collect({ home, cost: false, now: Date.now() + 30 * DAY }).steps.length, 0, 'an old saved one does not');
});
