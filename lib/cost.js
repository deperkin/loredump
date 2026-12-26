'use strict';
// What Claude Code's sessions cost, from the totals it writes in its own
// transcripts (~/.claude/projects). Only numbers and the folder are taken over:
// nothing of what was said. Transcripts go after about a month; the ledger
// keeps the numbers, and saves reading a big file twice.
const fs = require('node:fs');
const path = require('node:path');

const BLOCK = 8 << 20;
const TOTAL = Buffer.from('"type":"cost-state"');
const CWD = /"cwd":("(?:[^"\\]|\\.)*")/;

/** [{ start, folder, usd, minutes, models }] of one transcript; a session that was taken up again has more than one. */
function readTranscript(file) {
  const runs = new Map(), fd = fs.openSync(file, 'r');
  let folder = '', rest = Buffer.alloc(0), at = 0;
  const look = (block) => {
    if (!folder) folder = JSON.parse(CWD.exec(block.toString('utf8'))?.[1] ?? '""');
    for (let hit = block.indexOf(TOTAL); hit >= 0; hit = block.indexOf(TOTAL, hit + 1)) {
      const end = block.indexOf(10, hit);
      let r;
      try {
        r = JSON.parse(block.toString('utf8', block.lastIndexOf(10, hit) + 1, end < 0 ? block.length : end));
      } catch {
        continue; // cut off while it was written
      }
      // The last total of a run is the whole of it.
      if (r.type === 'cost-state' && Number.isFinite(r.startTime) && Number.isFinite(r.totalCostUSD)) runs.set(r.startTime, r);
    }
  };
  try {
    const block = Buffer.alloc(BLOCK);
    for (let n; (n = fs.readSync(fd, block, 0, BLOCK, at)) > 0; at += n) {
      const all = Buffer.concat([rest, block.subarray(0, n)]), cut = all.lastIndexOf(10) + 1;
      if (cut) look(all.subarray(0, cut));
      rest = Buffer.from(all.subarray(cut));
    }
    if (rest.length) look(rest);
  } finally {
    fs.closeSync(fd);
  }
  return [...runs.values()].map((r) => ({
    start: r.startTime, folder, usd: r.totalCostUSD,
    minutes: Math.round(((r.totalAPIDuration || 0) + (r.totalToolDuration || 0)) / 6000) / 10,
    models: Object.fromEntries(Object.entries(r.modelUsage || {}).filter(([, u]) => u.costUSD > 0).map(([m, u]) => [m, u.costUSD])),
  }));
}

function transcripts(dir) {
  let folders = [];
  try {
    folders = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory());
  } catch {
    return []; // no transcripts on this computer
  }
  // Those of helpers lie one folder deeper, and stand in their session's total already.
  return folders.flatMap((e) => fs.readdirSync(path.join(dir, e.name)).filter((f) => f.endsWith('.jsonl')).map((f) => {
    const file = path.join(dir, e.name, f), { size, mtimeMs } = fs.statSync(file);
    return { file, size, time: Math.round(mtimeMs) };
  })).sort((a, b) => b.time - a.time);
}

/** Brings the ledger up to date, the newest first. What does not fit in `most` milliseconds waits for the next time. */
function sessions(ledgerFile, dir, most = 60_000) {
  let ledger = {};
  try {
    ledger = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
  } catch {
    // The first time, or not readable: it is made again from what is there.
  }
  const stop = Date.now() + most;
  let waiting = 0, isNew = false;
  for (const { file, size, time } of transcripts(dir)) {
    const old = ledger[file];
    if (old && old.size === size && old.time === time) continue;
    if (Date.now() > stop) { waiting += 1; continue; }
    let runs;
    try {
      runs = readTranscript(file);
    } catch {
      continue; // gone, or in use
    }
    const now = new Set(runs.map((r) => r.start));
    ledger[file] = { size, time, runs: [...(old?.runs || []).filter((r) => !now.has(r.start)), ...runs] };
    isNew = true;
  }
  if (isNew) {
    fs.mkdirSync(path.dirname(ledgerFile), { recursive: true });
    fs.writeFileSync(`${ledgerFile}.tmp`, JSON.stringify(ledger));
    fs.renameSync(`${ledgerFile}.tmp`, ledgerFile);
  }
  // One session can stand in two files, when it was taken up in another folder.
  const all = new Map(Object.values(ledger).flatMap((f) => f.runs).map((r) => [`${r.start} ${r.folder}`, r]));
  return { runs: [...all.values()].sort((a, b) => a.start - b.start), waiting };
}

module.exports = { readTranscript, sessions };
