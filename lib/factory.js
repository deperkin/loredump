'use strict';
// The Factory tab: the drawing from .lore/flow.json, and the rules as their
// files hold them. Without either there is no tab.
const fs = require('node:fs');
const path = require('node:path');

/** The text under a heading, up to the next one of the same level or higher; all of it without a heading. */
function section(text, heading) {
  const lines = text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/);
  if (!heading) return lines;
  const level = /^#+/.exec(heading)[0].length;
  const from = lines.findIndex((l) => l.trim() === heading);
  if (from < 0) return null;
  const rest = lines.slice(from + 1);
  const end = rest.findIndex((l) => /^#+ /.test(l) && /^#+/.exec(l)[0].length <= level);
  return end < 0 ? rest : rest.slice(0, end);
}

/** The items of a list, each with its indented lines. Code blocks are not lists. */
function bullets(lines) {
  const out = [];
  let code = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) code = !code;
    else if (code) continue;
    else if (/^([-*]|\d+\.) /.test(line)) out.push(line.replace(/^([-*]|\d+\.) /, '').trim());
    else if (out.length && /^\s+\S/.test(line)) out[out.length - 1] += '\n' + line.trim();
  }
  return out;
}

/** [what is always shown, the rest]: the first sentence, or two when it is short. */
function split(rule) {
  const ends = [...rule.matchAll(/(?<!e\.g|i\.e|etc)\.\**(?=\s)|\n/g)].map((m) => m.index + m[0].length);
  const end = ends.find((e) => e >= 60) ?? rule.length;
  return [rule.slice(0, end).trim(), rule.slice(end).trim()];
}

function rulesOf(repo, group) {
  const out = { name: group.name || group.file, about: group.about || '', file: group.file, rules: [], error: '' };
  try {
    const lines = section(fs.readFileSync(path.resolve(repo, group.file), 'utf8'), group.heading);
    if (!lines) out.error = `There is no heading "${group.heading}" in it.`;
    else out.rules = bullets(lines).map(split);
    if (!out.error && !out.rules.length) out.error = 'There is no list of rules in it.';
  } catch {
    out.error = 'This file could not be read.';
  }
  return out;
}

/** Without settings: the files that Claude Code and other agents read, when they hold a list. */
function found(repo) {
  const out = [];
  for (const file of ['.lore/rules.md', 'CLAUDE.md', 'AGENTS.md']) {
    let text;
    try {
      text = fs.readFileSync(path.join(repo, file), 'utf8');
    } catch {
      continue;
    }
    const heading = section(text, '## Rules') ? '## Rules' : undefined;
    const group = rulesOf(repo, { name: file.startsWith('.lore') ? 'The rules' : 'This project', about: 'Read at the start of every session.', file, heading });
    if (group.rules.length) out.push(group);
  }
  return out;
}

function factory(repo, dir, config) {
  let flow = null;
  const file = path.join(dir, 'flow.json');
  if (fs.existsSync(file)) {
    try {
      flow = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(flow.steps) || flow.steps.length < 4 || flow.steps.length > 10) flow = { error: 'flow.json needs 4 to 10 steps.' };
    } catch (e) {
      flow = { error: `flow.json could not be read: ${e.message}` };
    }
  }
  const groups = config.rules ? config.rules.map((g) => rulesOf(repo, g)) : found(repo);
  if (!flow && !groups.length) return null;
  const now = new Date(), two = (n) => String(n).padStart(2, '0');
  const read = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
  return { read, flow, checks: (config.checks || []).map((c) => (typeof c === 'string' ? [c, false] : [c.name, !!c.slow])), groups };
}

module.exports = { factory, section, bullets, split };
