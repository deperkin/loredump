'use strict';
// Reads several projects at once, each in a thread of its own: git takes nearly all of the time.
const os = require('node:os');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { build } = require('./build.js');

// Half of the computer stays free for the person.
const AT_ONCE = Math.max(1, Math.min(8, Math.floor(os.availableParallelism() / 2)));

function one({ folder, settings }, options) {
  return new Promise((resolve) => {
    const worker = new Worker(__filename, { workerData: { folder, options: { ...options, settings } } });
    worker.once('message', resolve);
    worker.once('error', (e) => resolve({ error: e.message }));
    worker.once('exit', (code) => resolve({ error: `It stopped with ${code}.` }));
  });
}

/** For each project { data, repo } or { error }, in the order they were given. */
async function buildAll(projects, options) {
  const out = [], todo = projects.map((p, i) => [p, i]);
  const next = async () => { for (let t; (t = todo.shift());) out[t[1]] = await one(t[0], options); };
  await Promise.all(Array.from({ length: AT_ONCE }, next));
  return out;
}

if (!isMainThread && workerData?.options) {
  let answer;
  try {
    const { repo, data } = build(workerData.folder, workerData.options);
    answer = { repo, data };
  } catch (e) {
    answer = { error: e.message };
  }
  parentPort.postMessage(answer);
}

module.exports = { buildAll };
