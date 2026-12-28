'use strict';
// Did the changes of some days help? One number before them against the same one
// after them. lib/build.js uses this for the list of projects, and puts it in the
// page as well, so it needs nothing but itself.

const DAY = 86400000;
// Places in time are in days, a minute being the smallest step.
const MINUTE = 1 / 1440;
const dayOf = (date, time = '00:00') => Date.parse(`${date}T${time}:00Z`) / DAY;

/** The place in time of each commit of the main branch, never before the commit it was built on. */
function timesOf(rows) {
  let last = -Infinity;
  return rows.map((c) => (last = Math.max(last, dayOf(c[1], c[11]))));
}

/** The points of a measure, in time. One of an unknown commit stands at its own time, or at noon of its day. */
function pointsOf(m, times) {
  return m.points.map(([i, value, date, note]) => ({ i, value, day: date, note: note || '', at: times[i] ?? (date.length > 10 ? dayOf(...date.split(' ')) : dayOf(date) + 0.5) })).sort((p, q) => p.at - q.at);
}

const CLOSE = 2; // days: measurements so near to each other are taken together
const middle = (values) => { const s = [...values].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
/** The middle one of the first up to five, when they are close together: one odd run does not decide. */
const level = (points) => { const near = points.slice(0, 5).filter((p) => Math.abs(p.at - points[0].at) <= CLOSE); return { value: middle(near.map((p) => p.value)), at: points[0].at, of: near.length }; };

/**
 * The part by which a number moves without a reason. What is counted in the code
 * does not; a measurement says it (`stray`), or it is what three of four steps
 * between measurements close together stay under. Steps over months are real changes.
 */
function limitOf(m) {
  if (m.stray || m.group === 'git') return m.stray || 0;
  const steps = m.points.slice(1).map((p, k) => [p, m.points[k]]).filter(([p, q]) => p.at - q.at <= CLOSE).map(([p, q]) => Math.abs(p.value - q.value) / Math.abs(q.value || 1)).sort((a, b) => a - b);
  return steps.length < 8 ? 0.05 : Math.min(0.15, Math.max(0.01, steps[Math.floor((steps.length - 1) * 0.75)]));
}

/**
 * What happened to a number between two moments. `state`: better, worse, same;
 * moved, for a number that is neither good nor bad; first, when there is nothing
 * to hold it against; old, when it was not measured in these days; none, never.
 */
function effect(m, from, to) {
  const early = m.points.filter((p) => p.at < from), inside = m.points.filter((p) => p.at >= from && p.at <= to), limit = limitOf(m);
  if (!early.length && !inside.length) return { state: 'none', limit };
  let before, now;
  if (m.group === 'git') {
    before = early[early.length - 1] || inside[0];
    now = inside[inside.length - 1] || before;
  } else if (!inside.length) return { state: 'old', limit, now: early[early.length - 1] };
  else if (!early.length && inside.length === 1) return { state: 'first', limit, now: inside[0] };
  else {
    // Without one from before these days, their first half stands for it.
    const half = inside.length >> 1;
    before = early.length ? level([...early].reverse()) : level(inside.slice(0, half));
    now = level([...(early.length ? inside : inside.slice(-half))].reverse());
  }
  const by = now.value - before.value, share = before.value ? by / Math.abs(before.value) : null;
  const isSame = Math.abs(by) <= limit * Math.abs(before.value) + 1e-9;
  return { state: isSame ? 'same' : !m.better ? 'moved' : (by > 0) === (m.better === 'up') ? 'better' : 'worse', limit, before, now, by, share };
}

/**
 * The measurement at which the level of a number moved most, up (`way` 1), down
 * (-1) or either way, so that a single odd run is not taken for it. Null when it
 * never moved.
 */
function leap(m, from, to, way = 0) {
  const list = m.points.filter((p) => p.at <= to);
  let best = null;
  for (let k = 1; k < list.length; k++) {
    if (list[k].at < from) continue;
    const before = level(list.slice(0, k).reverse()).value, by = level(list.slice(k)).value - before, sign = way || Math.sign(by);
    const step = (list[k].value - list[k - 1].value) * sign, size = by * sign;
    if (size > 0 && step > 0 && (!best || size > best.size + 1e-9 || (size > best.size - 1e-9 && step > best.step))) best = { point: list[k], before, by, size, step };
  }
  return best;
}

/** Where a number changed as `effect` says. Null when no place makes up half of the change: it then came little by little. */
function turn(m, e, from, to) {
  const best = e.by ? leap(m, from, to, Math.sign(e.by)) : null;
  return best && best.size * 2 >= Math.abs(e.by) ? best : null;
}

/** How many of the numbers measured in the app went which way in the last `days`; null when none was measured. */
function lately(measures, rows, days) {
  const times = timesOf(rows), all = measures.filter((m) => m.group === 'app').map((m) => ({ ...m, points: pointsOf(m, times) })).filter((m) => m.points.length);
  if (!all.length) return null;
  const to = Math.max(times[times.length - 1], ...all.map((m) => m.points[m.points.length - 1].at)) + MINUTE, out = { days, better: 0, worse: 0, same: 0 };
  for (const m of all) { const { state } = effect(m, to - days, to); if (state in out) out[state] += 1; }
  return out;
}

module.exports = { DAY, MINUTE, dayOf, timesOf, pointsOf, limitOf, effect, leap, turn, lately };
