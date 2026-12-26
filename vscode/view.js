'use strict';
// What the side panel and the status bar show, without VS Code, from the answer
// of scripts/dash.js --json.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function ago(at, now) {
  const s = Math.max(0, (now - at) / 1000);
  if (!at) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

const plain = (p) => p.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();

/** The step of a folder that is open here, else the one changed last. */
function stepHere({ steps, projects }, folders) {
  const names = new Set();
  for (const folder of folders.map(plain)) {
    names.add(folder.split('/').at(-1));
    for (const p of projects) if (p.step && `${folder}/`.startsWith(`${plain(p.folder)}/`)) names.add(p.step.toLowerCase());
  }
  return steps.find((s) => names.has(s.project.toLowerCase())) || steps[0] || null;
}

function statusText(data, folders) {
  const s = data && stepHere(data, folders);
  if (!s) return { text: '$(book) Lore Dump', tip: 'No step yet. Click for the side panel.' };
  return {
    text: `$(${s.saved ? 'check' : 'book'}) ${short(s.project, 30)}: ${short(s.title, 40)}${s.phase ? `, ${short(s.phase, 40)}` : ''}`,
    tip: [`${s.project}: ${s.title}`, s.phase, s.next && `Next: ${s.next}`].filter(Boolean).join('\n'),
  };
}

const list = (title, items) => (items.length ? `<h3>${title}</h3><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '');

const stepHtml = (now) => (s) => `<section class="step${s.saved ? ' saved' : ''}">
  <div class="head"><b>${esc(s.project)}</b><span class="muted">${ago(s.at, now)}</span></div>
  <h2>${esc(s.title)}</h2>
  <p>${esc(s.phase)}</p>
  ${list('Done', s.done)}${list('Left', s.left)}${s.next ? list('Next', [s.next]) : ''}
</section>`;

function projectHtml(p, now) {
  if (p.gone) return `<li><b>${esc(p.name)}</b> <span class="bad">the folder is not there</span></li>`;
  const c = p.check;
  const check = !c ? '<span class="muted">not checked yet</span>' : c.failed.length ? `<span class="bad">check failed: ${esc(c.failed.join(', '))}</span>` : `<span class="${c.old ? 'muted' : 'good'}">check passed</span>`;
  const when = c ? ` <span class="muted">${ago(c.at, now)}${c.old ? ', before the last commit' : ''}</span>` : '';
  return `<li><b>${esc(p.name)}</b><br>${check}${when}<br><span class="${p.changed ? 'warn' : 'muted'}">${p.changed ? `${p.changed} not committed` : 'all committed'}</span>${p.wrong ? `<br><span class="bad">${esc(p.wrong)}</span>` : ''}</li>`;
}

/** `data` is null until the first answer; `problem` says why there is none. */
function panelHtml(data, { nonce, problem = '', now = Date.now() }) {
  const body = !data
    ? `<p class="${problem ? 'bad' : 'muted'}">${esc(problem || 'Looking…')}</p>`
    : `${problem ? `<p class="bad">${esc(problem)}</p>` : ''}
<h3>Steps</h3>${data.steps.map(stepHtml(now)).join('') || '<p class="muted">No step yet. Claude names it in a project that was set up with /loredump:setup.</p>'}
<h3>Projects</h3>${data.projects.length ? `<ul class="projects">${data.projects.map((p) => projectHtml(p, now)).join('')}</ul>` : '<p class="muted">None on your list yet. Type /lore add in Claude Code, or press Open the lore: that puts the folder open here on it.</p>'}`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
  body { padding: 4px 12px 16px; overflow-wrap: anywhere; }
  button { width: 100%; padding: 6px; margin: 4px 0; border: 1px solid var(--vscode-button-border, transparent); border-radius: 2px; cursor: pointer; font: inherit; background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
  button:disabled { opacity: .6; cursor: default; }
  h2 { font-size: 1.1em; margin: 2px 0; }
  h3 { font-size: .9em; margin: 12px 0 4px; }
  p { margin: 2px 0; }
  ul { margin: 0; padding-left: 18px; }
  .head { display: flex; justify-content: space-between; gap: 8px; }
  .step { border-left: 3px solid var(--vscode-progressBar-background); padding-left: 8px; margin-bottom: 14px; }
  .step.saved { border-left-color: var(--vscode-testing-iconPassed); }
  .step h3 { margin-top: 6px; }
  .projects { list-style: none; padding: 0; }
  .projects li { margin-bottom: 10px; }
  .muted { color: var(--vscode-descriptionForeground); }
  .good { color: var(--vscode-testing-iconPassed); }
  .warn { color: var(--vscode-editorWarning-foreground); }
  .bad { color: var(--vscode-errorForeground); }
</style></head>
<body>
<button data-open="dashboard">Open the dashboard</button>
<button data-open="lore">Open the lore</button>
<p id="said" class="muted" role="status"></p>
<div id="body">${body}</div>
<script nonce="${nonce}">
  const code = acquireVsCodeApi(), said = document.getElementById('said'), buttons = [...document.querySelectorAll('[data-open]')];
  for (const b of buttons) b.addEventListener('click', () => { b.disabled = true; said.textContent = 'Writing the page…'; code.postMessage(b.dataset.open); });
  addEventListener('message', ({ data }) => {
    if (data.body !== undefined) document.getElementById('body').innerHTML = data.body;
    const b = buttons.find((x) => x.dataset.open === data.opened);
    if (b) { b.disabled = false; said.textContent = data.text; }
  });
</script>
</body></html>`;
}

/** Only what changes, so that a refresh leaves the buttons and the scroll as they are. */
const bodyHtml = (data, options) => /<div id="body">([\s\S]*)<\/div>\n<script/.exec(panelHtml(data, { nonce: '', ...options }))[1];

module.exports = { ago, stepHere, statusText, panelHtml, bodyHtml };
