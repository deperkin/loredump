'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { stepHere, statusText, panelHtml, bodyHtml, ago } = require('../vscode/view.js');
const { contents, version, zip } = require('../lib/vsix.js');
const { BOX, node, project, put, run } = require('./helpers.js');

const NOW = 1_900_000_000_000;
const step = (name, more) => ({ project: name, title: `${name} work`, phase: 'Testing', done: [], left: [], next: '', saved: false, at: NOW - 300_000, ...more });
const DATA = {
  steps: [step('Tide <b>', { left: ['one & two'] }), step('crabs', { saved: true })],
  projects: [
    { name: 'Tide', folder: 'C:\\work\\tide', changed: 2, step: null, check: { at: NOW - 7_200_000, failed: ['tests'], passed: 1, old: false } },
    { name: 'Crab book', folder: 'C:\\work\\crabs', changed: 0, step: 'crabs', check: null },
    { name: 'Gone', folder: 'C:\\work\\gone', gone: true },
  ],
};

test('the bar at the foot shows the step of the open folder, else the last one', () => {
  assert.strictEqual(stepHere(DATA, ['c:\\work\\crabs\\src']).project, 'crabs', 'a folder inside a project');
  assert.strictEqual(stepHere(DATA, ['D:/else/Crabs/']).project, 'crabs', 'a folder of that name, not on the list');
  assert.strictEqual(stepHere(DATA, ['C:/work/crabs-two']).project, 'Tide <b>');
  assert.strictEqual(statusText(DATA, ['C:/work/crabs']).text, '$(check) crabs: crabs work, Testing');
  assert.match(statusText({ steps: [], projects: [] }, []).text, /Lore Dump$/);
  assert.match(statusText(null, []).text, /Lore Dump$/);
});

test('the panel shows steps, checks and files, and no text becomes HTML', () => {
  const html = panelHtml(DATA, { nonce: 'N1', now: NOW });
  assert.ok(html.includes('Tide &lt;b&gt;') && !html.includes('Tide <b>') && html.includes('one &amp; two'));
  for (const s of ['5 min ago', 'check failed: tests', '2 h ago', '2 not committed', 'not checked yet', 'the folder is not there', "'nonce-N1'"]) assert.ok(html.includes(s), s);
  assert.ok(html.includes(`<div id="body">${bodyHtml(DATA, { now: NOW })}</div>`));
  assert.match(panelHtml(null, { nonce: 'N' }), /Looking…/);
  assert.match(panelHtml(null, { nonce: 'N', problem: 'No <git>' }), /No &lt;git&gt;/);
  assert.match(bodyHtml({ steps: [], projects: [] }, {}), /\/loredump:setup[\s\S]*\/lore add/);
  assert.deepStrictEqual([ago(NOW, NOW), ago(0, NOW), ago(NOW - 3 * 86_400_000, NOW)], ['just now', '', '3 d ago']);
});

/** Reads a zip by its table of contents, as an unzip program does. */
function unzip(data) {
  const out = {}, end = data.length - 22;
  assert.strictEqual(data.toString('latin1', end, end + 4), 'PK\x05\x06');
  let at = data.readUInt32LE(end + 16);
  for (let n = data.readUInt16LE(end + 10); n > 0; n -= 1) {
    const size = data.readUInt32LE(at + 20), id = data.readUInt16LE(at + 28), start = data.readUInt32LE(at + 42), name = data.toString('utf8', at + 46, at + 46 + id);
    assert.strictEqual(data.toString('utf8', start + 30, start + 30 + id), name);
    out[name] = zlib.inflateRawSync(data.subarray(start + 30 + id, start + 30 + id + size));
    if (zlib.crc32) assert.strictEqual(data.readUInt32LE(at + 16), zlib.crc32(out[name]), name);
    at += 46 + id;
  }
  assert.strictEqual(at, end);
  return out;
}

test('the package holds all the panel needs, and runs from there', () => {
  const files = unzip(zip(contents('D:/state'))), info = JSON.parse(files['extension/package.json']);
  assert.strictEqual(info.version, version());
  assert.strictEqual(info.contributes.configuration.properties['loredump.stateFolder'].default, 'D:/state');
  const dir = path.join(BOX, 'unpacked'), home = path.join(BOX, 'panel-home'), repo = project('p-one', { 'a.txt': 'a' });
  put(dir, files);
  node('lore.js', ['add', repo, '--home', home]);
  const before = fs.readdirSync(home);
  const call = (name, ...args) => run(process.execPath, [path.join(dir, 'extension', 'scripts', name), ...args, '--home', home], BOX);
  const data = JSON.parse(call('dash.js', '--json').text);
  assert.deepStrictEqual([data.projects[0].name, data.cost], ['p-one', null]);
  assert.deepStrictEqual(fs.readdirSync(home), before, 'looking writes nothing');
  assert.strictEqual(call('lore.js', 'all').code, 0);
});

test('install and remove go through the editor’s own command', () => {
  // A stand-in for `code`, in a folder with a space in its name.
  const dir = path.join(BOX, 'an editor'), log = path.join(dir, 'log.txt'), has = path.join(dir, 'has');
  const isWindows = process.platform === 'win32', name = isWindows ? 'code.cmd' : 'code', code = path.join(dir, name);
  put(dir, {
    'code.js': `const fs = require('fs'), a = process.argv.slice(2), has = ${JSON.stringify(has)};
fs.appendFileSync(${JSON.stringify(log)}, a.join('|') + '\\n');
if (a[0] === '--list-extensions') console.log('other.thing@1.0.0' + (fs.existsSync(has) ? '\\ndeperkin.loredump@0.0.1' : ''));
if (a[0] === '--install-extension') { if (fs.readFileSync(a[1]).toString('latin1', 0, 2) !== 'PK') process.exit(1); fs.writeFileSync(has, ''); }
if (a[0] === '--uninstall-extension') fs.rmSync(has);
`,
    [name]: isWindows ? `@"${process.execPath}" "%~dp0code.js" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${dir}/code.js" "$@"\n`,
  });
  fs.chmodSync(code, 0o755);
  const panel = (command, ...more) => node('panel.js', [command, '--code', code, ...more]);
  assert.deepStrictEqual(JSON.parse(panel('look').text), { editor: true, installed: null, version: version() });
  assert.match(panel('remove').text, /is not in VS Code/);
  assert.match(panel('install', '--', '--profile', 'My own').text, /is in VS Code/);
  assert.match(fs.readFileSync(log, 'utf8'), /--install-extension\|[^|]+loredump\.vsix\|--force\|--profile\|My own/);
  assert.strictEqual(JSON.parse(panel('look').text).installed, '0.0.1');
  assert.match(panel('install').text, /Load the window again/);
  assert.match(panel('remove').text, /is out of VS Code/);
  const none = node('panel.js', ['install', '--code', 'no-such-editor']);
  assert.ok(none.code === 1 && /was not changed/.test(none.text), none.text);
  assert.strictEqual(JSON.parse(node('panel.js', ['look', '--code', 'no-such-editor']).text).editor, false);
});
