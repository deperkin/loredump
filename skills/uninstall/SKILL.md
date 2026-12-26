---
description: Remove Lore Dump from this computer - undo its setup in every project, ask about its own files, then uninstall the plugin.
disable-model-invocation: true
allowed-tools: Bash(node:*), AskUserQuestion
---

Remove Lore Dump. Nothing is taken away before the person has seen it and said yes.

1. **Show.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.js" uninstall-show`, and `node "${CLAUDE_PLUGIN_ROOT}/scripts/panel.js" look`. They change nothing.

2. **Tell the person** what goes in each project, what stays and why, and where the plugin keeps its own files: the list of projects, the page, the steps and the last checks. When `installed` is not null, the side panel in VS Code goes too. Say that their projects, commits and notes with something in them stay. Then ask, in one question: remove everything; remove it, but keep the plugin's own files for later; or stop.

3. **Undo**, after a yes: `node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.js" uninstall --state "${user_config.stateFolder}"`, with `--forget` when its own files may go too. If one project fails, say which, and stop here: without the plugin it could not be undone any more.

4. **Take the side panel out**, when it was there: `node "${CLAUDE_PLUGIN_ROOT}/scripts/panel.js" remove`. If that fails, the person can do it in VS Code, under Extensions, Lore Dump.

5. **Remove the plugin** last: `claude plugin uninstall loredump@loredump`, then `claude plugin marketplace remove loredump`. When `claude` is not found, as in VS Code without the terminal program, give the person these two lines to type in the chat: `/plugin uninstall loredump@loredump` and `/plugin marketplace remove loredump`.

6. **Say** that the band goes with the next session or a reload of the window, and name the projects where files are gone that had been committed: that change is theirs to commit.
