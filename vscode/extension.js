'use strict';
// The side panel for VS Code: each project's step and last check, and buttons for
// the dashboard and the lore. The plugin's own scripts do the work: scripts/panel.js
// packs them with it. In the projects it only reads.
const vscode = require('vscode');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { statusText, panelHtml, bodyHtml } = require('./view.js');

const SCRIPTS = [path.join(__dirname, 'scripts'), path.join(__dirname, '..', 'scripts')].find((p) => fs.existsSync(p));
const HOME = path.join(os.homedir(), '.claude', 'lore');
const EVERY = 60_000;

const stateFolder = () => (vscode.workspace.getConfiguration('loredump').get('stateFolder') || '').trim().replace(/^~(?=$|[\\/])/, () => os.homedir());
const withState = () => (stateFolder() ? ['--state', stateFolder()] : []);
const foldersHere = () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath);

/** Runs one of the scripts in VS Code's own Node, so that none has to be found. Never rejects. */
function script(name, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(SCRIPTS, name), ...args], { windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
    child.on('error', (e) => resolve({ isDone: false, out: '', text: e.message }));
    child.on('close', (code) => resolve({ isDone: code === 0, out, text: `${out}${err}`.trim() }));
  });
}

/** Writes a page and opens it in the browser. Answers with a line for the person. */
async function open(what) {
  let r;
  if (what === 'dashboard') r = await script('dash.js', ['--open', ...withState()]);
  else {
    const list = await script('lore.js', ['list']), here = foldersHere()[0];
    const isEmpty = list.isDone && list.text.startsWith('The list is empty');
    if (isEmpty && !here) return 'Your list is empty. Open a project first.';
    r = await script('lore.js', isEmpty ? ['add', here, '--open'] : ['all', '--open']);
  }
  if (r.isDone) return 'Opened in your browser.';
  return r.text.split('\n').find((l) => l.startsWith('LEFT OUT')) || r.text.split('\n')[0] || 'The page could not be written.';
}

function activate(context) {
  const bar = vscode.window.createStatusBarItem('loredump.step', vscode.StatusBarAlignment.Left, 0);
  bar.name = 'Lore Dump';
  bar.command = 'loredump.show';
  let view = null, data = null, problem = '', isAsking = false, isAgain = false, timer = null;
  const watched = new Map();

  function draw() {
    const { text, tip } = statusText(data, foldersHere());
    bar.text = text;
    bar.tooltip = tip;
    bar.show();
    view?.webview.postMessage({ body: bodyHtml(data, { problem }) });
  }

  /** The folders may come later than VS Code, so this is tried again with each refresh. */
  function watch() {
    const state = stateFolder() || HOME, wanted = new Set([HOME, state, path.join(state, 'checks')]);
    for (const [dir, w] of watched) if (!wanted.has(dir)) { w.close(); watched.delete(dir); }
    for (const dir of wanted) {
      if (watched.has(dir)) continue;
      try {
        const w = fs.watch(dir, soon);
        w.on('error', () => { w.close(); watched.delete(dir); });
        watched.set(dir, w);
      } catch {
        // Not there yet.
      }
    }
  }

  async function refresh() {
    // One question at a time; what changed meanwhile is asked once more after it.
    if (isAsking) { isAgain = true; return; }
    isAsking = true;
    watch();
    const { isDone, out, text } = await script('dash.js', ['--json', ...withState()]);
    try {
      if (!isDone) throw new Error(text.split('\n')[0]);
      data = JSON.parse(out);
      problem = '';
    } catch (e) {
      problem = `Could not look: ${e.message}`;
    }
    isAsking = false;
    draw();
    if (isAgain) { isAgain = false; soon(); }
  }
  function soon() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 400);
  }

  // The rest is told by the watchers; this is for files changed in the projects.
  const tick = setInterval(() => { if (view?.visible && vscode.window.state.focused) refresh(); }, EVERY);
  const press = async (what) => vscode.window.setStatusBarMessage(await open(what), 6000);

  context.subscriptions.push(
    bar,
    vscode.window.registerWebviewViewProvider('loredump.panel', {
      resolveWebviewView(v) {
        view = v;
        v.webview.options = { enableScripts: true, localResourceRoots: [] };
        v.webview.onDidReceiveMessage(async (what) => {
          if (what === 'dashboard' || what === 'lore') v.webview.postMessage({ opened: what, text: await open(what) });
        });
        v.webview.html = panelHtml(data, { nonce: crypto.randomBytes(16).toString('hex'), problem });
        v.onDidChangeVisibility(() => {
          if (!v.visible) return;
          v.webview.html = panelHtml(data, { nonce: crypto.randomBytes(16).toString('hex'), problem });
          refresh();
        });
        v.onDidDispose(() => { if (view === v) view = null; });
      },
    }),
    vscode.commands.registerCommand('loredump.show', () => vscode.commands.executeCommand('loredump.panel.focus')),
    vscode.commands.registerCommand('loredump.dashboard', () => press('dashboard')),
    vscode.commands.registerCommand('loredump.lore', () => press('lore')),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('loredump')) refresh(); }),
    vscode.workspace.onDidChangeWorkspaceFolders(draw),
    { dispose() { clearInterval(tick); clearTimeout(timer); for (const w of watched.values()) w.close(); } },
  );
  draw();
  refresh();
}

module.exports = { activate };
