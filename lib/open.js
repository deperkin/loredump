'use strict';
const { spawn } = require('node:child_process');

/** Opens a page in the person's own browser. */
function open(file) {
  const cmd = { win32: 'explorer.exe', darwin: 'open' }[process.platform] || 'xdg-open';
  const child = spawn(cmd, [file], { detached: true, stdio: 'ignore' });
  child.on('error', () => console.log('Open it in a browser yourself.'));
  child.unref();
}

module.exports = { open };
