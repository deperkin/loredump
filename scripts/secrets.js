#!/usr/bin/env node
'use strict';
// Looks for keys and passwords.
//
//   node scripts/secrets.js [folder]   the files of the project, not the git-ignored ones
//   node scripts/secrets.js --staged   what the next commit would hold
//
// Exit 1 when something is found, 2 when it could not look. A value is never
// printed: only the file, the line, the kind and the first four characters. A
// line with the words "gitleaks:allow" is skipped, for a made-up key in a test.
//
// Setup copies this one file into .git/hooks, so it must not need any other.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 2_000_000;

/** Letters and digits both: what a key looks like, and a plain word does not. */
const mixed = (value) => /[A-Za-z]/.test(value) && /\d/.test(value);

const KINDS = [
  { kind: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g },
  { kind: 'AWS key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: 'Google key', re: /\bAIza[A-Za-z0-9_-]{35}/g },
  { kind: 'Slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{20,}/g },
  { kind: 'Stripe key', re: /\b[rs]k_live_[A-Za-z0-9]{20,}/g },
  { kind: 'API key', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/g },
  // Only with key data after the header: a template around a key is not a secret.
  { kind: 'private key', re: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g, sure: (rest, next) => /[A-Za-z0-9+/=]{40,}/.test(`${rest}\n${next}`) },
  // apiKey = "value", "token": "value", SECRET='value'
  { kind: 'assigned secret', re: /[\w.-]*(?:api[_-]?key|secret|token|passw(?:or)?d)[\w.-]*["']?\s*[:=]\s*["']([A-Za-z0-9_\-/+=.]{24,})["']/gi, value: mixed },
  // .env: API_KEY=value
  { kind: 'assigned secret', re: /^\s*(?:export\s+)?[A-Z0-9_]*(?:API_?KEY|SECRET|TOKEN|PASSW(?:OR)?D)[A-Z0-9_]*=([A-Za-z0-9_\-/+=.]{20,})\s*$/g, value: mixed },
];

function scanText(text, file) {
  const found = [], lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.includes('gitleaks:allow')) return;
    const seen = new Set();
    for (const { kind, re, value, sure } of KINDS) {
      for (const m of line.matchAll(re)) {
        const secret = m[1] || m[0];
        if (seen.has(secret) || (value && !value(secret)) || (sure && !sure(line.slice(m.index + m[0].length), lines[i + 1] || ''))) continue;
        seen.add(secret);
        found.push(`${file}:${i + 1}  ${kind}  ${secret.slice(0, 4)}… (${secret.length} characters)`);
      }
    }
  });
  return found;
}

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args[0]} did not work here, so nothing was looked at.`);
  return r.stdout;
}

const names = (buffer) => buffer.toString('utf8').split('\0').filter(Boolean);
const scan = (buffer, name) => (buffer.length > MAX_BYTES || buffer.subarray(0, 8000).includes(0) ? [] : scanText(buffer.toString('utf8'), name));

function staged(cwd = process.cwd()) {
  return names(git(cwd, ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])).flatMap((name) => {
    // A submodule stands in the list too, and has no text of its own.
    const r = spawnSync('git', ['show', `:${name}`], { cwd, maxBuffer: 256 * 1024 * 1024, windowsHide: true });
    return r.status === 0 ? scan(r.stdout, name) : [];
  });
}

function project(folder) {
  const root = git(folder, ['rev-parse', '--show-toplevel']).toString('utf8').trim();
  return names(git(root, ['ls-files', '-co', '--exclude-standard', '-z'])).flatMap((name) => {
    const file = path.join(root, name);
    try {
      return fs.statSync(file).size > MAX_BYTES ? [] : scan(fs.readFileSync(file), name);
    } catch {
      return []; // deleted, a submodule, or not readable
    }
  });
}

if (require.main === module) {
  const arg = process.argv[2] || '.';
  try {
    const found = arg === '--staged' ? staged() : project(path.resolve(arg));
    if (found.length) {
      console.error(`${arg === '--staged' ? 'Commit refused. ' : ''}${found.length} possible secret${found.length > 1 ? 's' : ''}:\n${found.map((f) => `  ${f}`).join('\n')}`);
      if (arg === '--staged') console.error('Take it out of the file. When it is made up, write "gitleaks:allow" on that line.');
      process.exitCode = 1;
    } else if (arg !== '--staged') console.log('No secrets found.');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}

module.exports = { scanText, staged, project };
