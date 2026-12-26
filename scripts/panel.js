#!/usr/bin/env node
'use strict';
// The side panel for VS Code, an extension that is packed here from the plugin's
// own files and handed to VS Code.
//
//   panel.js look                       is VS Code there, and which panel is in it: JSON. Changes nothing.
//   panel.js install [--state <folder>] puts it in, or a newer one in place of an old one
//   panel.js remove                     takes it out
//   panel.js pack <file.vsix>           only writes the file
//
// --code <command> is another editor that takes the same words, such as
// code-insiders. What follows a lone -- goes to the editor as it is.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');
const { zip, contents, version, ID } = require('../lib/vsix.js');

function editor(code, args) {
  // On Windows `code` is a .cmd, which only runs through the shell. In quotes it
  // looks for VS Code in the wrong folder, so only a path with a space gets them.
  const isWindows = process.platform === 'win32';
  const r = spawnSync(isWindows ? [code.includes(' ') ? `"${code}"` : code, ...args.map((a) => `"${a}"`)].join(' ') : code, isWindows ? [] : args, { encoding: 'utf8', shell: isWindows, windowsHide: true, timeout: 60_000 });
  return { isDone: r.status === 0, out: r.stdout || '', text: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`.trim() };
}

function look(code, more) {
  const r = editor(code, ['--list-extensions', '--show-versions', ...more]);
  const line = r.out.split(/\r?\n/).find((l) => l.toLowerCase().startsWith(`${ID}@`));
  return { editor: r.isDone, installed: line ? line.split('@')[1].trim() : null, version: version() };
}

function main() {
  const cut = process.argv.indexOf('--', 2), args = process.argv.slice(2, cut < 0 ? undefined : cut), more = cut < 0 ? [] : process.argv.slice(cut + 1);
  const { values, positionals: [command, file] } = parseArgs({ args, allowPositionals: true, options: { state: { type: 'string', default: '' }, code: { type: 'string', default: 'code' } } });
  if (command === 'look') return console.log(JSON.stringify(look(values.code, more)));
  if (command === 'pack') {
    if (!file) throw new Error('Where to? panel.js pack <file.vsix>');
    fs.writeFileSync(file, zip(contents(values.state)));
    return console.log(path.resolve(file));
  }
  if (command !== 'install' && command !== 'remove') throw new Error('There are look, install, remove and pack.');
  const there = look(values.code, more);
  if (!there.editor) throw new Error(`"${values.code}" does not run in a terminal here, so VS Code was not changed. In VS Code: "Shell Command: Install 'code' command in PATH" (Mac), or install it with the PATH choice on.`);
  if (command === 'remove') {
    if (!there.installed) return console.log('The side panel is not in VS Code.');
    const r = editor(values.code, ['--uninstall-extension', ID, ...more]);
    if (!r.isDone) throw new Error(`VS Code did not take it out: ${r.text}`);
    return console.log('The side panel is out of VS Code. Open windows show it until they are loaded again.');
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loredump-')), vsix = path.join(dir, 'loredump.vsix');
  try {
    fs.writeFileSync(vsix, zip(contents(values.state)));
    const r = editor(values.code, ['--install-extension', vsix, '--force', ...more]);
    if (!r.isDone) throw new Error(`VS Code did not take it: ${r.text}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`The side panel ${there.version} is in VS Code: the open book in the bar at the side.${there.installed ? ' Load the window again to see the new one.' : ''}`);
}

try {
  main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
