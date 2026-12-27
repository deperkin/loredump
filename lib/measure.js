'use strict';
// Measuring an app so that what else the computer does stays out of the number.
//
// 1. A run counts only when the other programs left the computer mostly alone
//    just before and just after it; else this waits.
// 2. A yardstick, something that always takes the same work, is timed before and
//    after each run. A computer that is slow today is slow for both, so what counts
//    is how long the run took against it. Where the two differ, something came in
//    between, and the run is thrown away.
// 3. The middle one of the runs counts, not the average: one odd run cannot move it.
// 4. It goes on until the number is sure enough, and says so when it never is.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const BUSY = 0.25; // of all processors, by other programs
const UNEVEN = 0.25; // between the yardstick before and after a run
const LEAST = 5, MOST = 15; // runs that count
const SURE = 0.03, UNSURE = 0.1; // good enough to stop; too vague to keep
const LONGEST = 5 * 60_000; // one run

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const middle = (list) => { const s = [...list].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

/** The middle one, and within which part of it the true number should be. */
function judge(values) {
  const value = middle(values), away = middle(values.map((v) => Math.abs(v - value)));
  return { value, within: value ? (3.7 * away) / Math.sqrt(values.length) / Math.abs(value) : 0, runs: values.length };
}

/**
 * Two measurements at the same time would be each other's noise, so they take turns:
 * waits until no other one runs, at most `patience` ms. False when one still does.
 */
async function takeTurn(home, patience, pause = 2000) {
  const file = path.join(home, 'measuring'), end = performance.now() + patience;
  fs.mkdirSync(home, { recursive: true });
  for (;;) {
    try {
      fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
      process.on('exit', () => fs.rmSync(file, { force: true }));
      setInterval(() => { try { fs.utimesSync(file, new Date(), new Date()); } catch { /* gone */ } }, 10_000).unref();
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let other, age;
    try { [other, age] = [Number(fs.readFileSync(file, 'utf8')), Date.now() - fs.statSync(file).mtimeMs]; } catch { continue; /* it ended just now */ }
    let isThere = age < 15 * 60_000; // it says every 10 seconds that it is there, except while it builds
    if (other) try { process.kill(other, 0); } catch (e) { isThere &&= e.code === 'EPERM'; }
    if (!isThere) fs.rmSync(file, { force: true }); // stopped halfway
    else if (performance.now() >= end) return false;
    else await wait(pause);
  }
}

/** How busy the processors are, 0 to 1, while nothing of ours runs. */
async function load() {
  const now = () => os.cpus().reduce(([idle, all], { times }) => [idle + times.idle, all + Object.values(times).reduce((a, b) => a + b)], [0, 0]);
  const a = now();
  await wait(400);
  const b = now();
  return b[1] > a[1] ? 1 - (b[0] - a[0]) / (b[1] - a[1]) : 0;
}

/** The yardstick of a project without one of its own: starts a program, counts and fills memory. */
function task() {
  const start = performance.now();
  const r = spawnSync(process.execPath, ['-e', 'let x=1;const a=new Float64Array(1<<18);for(let k=0;k<30;k++)for(let i=0;i<a.length;i++){x=(x*16807)%2147483647;a[i]=a[(i*7)&(a.length-1)]*0.5+x}'], { stdio: 'ignore', windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  if (r.status !== 0) throw new Error('The yardstick did not run.');
  return performance.now() - start;
}

function stop(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone already */ }
}

/**
 * Runs a command line once: { ms, text }. With `until` the time ends when it says
 * those words, and it is stopped then; that is for a server or an app that stays open.
 */
function once(command, { cwd, until, longest = LONGEST }) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const child = spawn(command, { cwd, shell: true, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '', ms = null;
    const late = setTimeout(() => { stop(child); fail(`took longer than ${longest / 1000} seconds${until ? ` without saying "${until}"` : ''}`); }, longest);
    const fail = (why) => { clearTimeout(late); reject(new Error(`"${command}" ${why}.${text ? `\n${text.trimEnd().split(/\r?\n/).slice(-8).join('\n')}` : ''}`)); };
    const hear = (d) => {
      text += d;
      if (until && ms === null && text.includes(until)) { ms = performance.now() - start; stop(child); }
    };
    child.stdout.setEncoding('utf8').on('data', hear);
    child.stderr.setEncoding('utf8').on('data', hear);
    child.on('error', (e) => fail(e.message));
    child.on('close', (code) => {
      clearTimeout(late);
      if (until && ms === null) return fail(`ended without saying "${until}"`);
      if (!until && code !== 0) return fail(`failed with ${code}`);
      resolve({ ms: ms ?? performance.now() - start, text });
    });
  });
}

/**
 * Measures until it is sure. `run` gives one value; `yardstick` its own time, or is
 * left out for what does not hang on speed, such as memory. `usual` is what the
 * yardstick took on a quiet day; without it these runs set it. `patience` is how
 * long to wait for quiet, in ms, in all.
 */
async function measure({ run, yardstick, usual, patience = 180_000, isBusyFine = false, tools = { load, wait, now: () => performance.now() } }) {
  const rounds = [];
  let busy = 0, thrown = 0, waited = 0;
  await run(); // the first one reads everything from the disk; it does not count
  const isQuiet = async () => {
    for (;;) {
      if (isBusyFine || (busy = await tools.load()) <= BUSY) return true;
      if (waited >= patience) return false;
      const from = tools.now();
      await tools.wait(2000);
      waited += tools.now() - from;
    }
  };
  const result = () => {
    const quiet = usual ?? middle(rounds.map((r) => r.took));
    return { ...judge(rounds.map((r) => (yardstick ? (r.value * quiet) / r.took : r.value))), usual: quiet, slow: yardstick ? middle(rounds.map((r) => r.took)) / quiet : 1, thrown };
  };
  while (rounds.length < MOST && thrown < 2 * MOST) {
    if (!(await isQuiet())) return { tooBusy: true, busy, thrown };
    const before = yardstick ? await yardstick() : 1, value = await run(), after = yardstick ? await yardstick() : 1;
    if (!isBusyFine && (Math.abs(after - before) > UNEVEN * Math.min(before, after) || (await tools.load()) > BUSY)) { thrown += 1; continue; }
    rounds.push({ value, took: (before + after) / 2 });
    if (rounds.length >= LEAST && result().within <= SURE) break;
  }
  if (rounds.length < LEAST) return { tooBusy: true, busy, thrown };
  const out = result();
  return { ...out, isVague: out.within > UNSURE };
}

/** As many digits as say something. */
const rounded = (v) => Number(v.toFixed(Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0));

module.exports = { judge, measure, takeTurn, once, task, rounded, middle, nameOfPc: () => `${os.cpus()[0]?.model.trim()}, node ${process.versions.node}` };
