---
description: Take back what /loredump:setup did in this project - its files, the line in CLAUDE.md, the check before a commit - and keep everything the person changed since.
argument-hint: "[folder]"
disable-model-invocation: true
allowed-tools: Bash(node:*), Bash(git status:*), Bash(git log:*), AskUserQuestion
---

Undo the setup of the project of the current folder, or of the folder in the arguments: $ARGUMENTS

1. **Show.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.js" undo-show "<folder>"`. It changes nothing. If it says there is nothing to undo, pass that on and stop.

2. **Tell the person** in a few lines what goes, what changes and what stays, with the reason it gives. Then ask: take it back, or leave it as it is? Wait for the answer.

3. **Undo** after a yes: `node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.js" undo "<folder>" --state "${user_config.stateFolder}"`. Delete nothing else by hand. If the person also wants a file gone that stayed, ask about that file by its name first.

4. **Look** at `git status --short`. When setup's files had been committed, their going is a change that is not committed yet: say so, and offer to commit it. Do not commit unasked.

5. **Say** what happens to the rules: gone, they leave with the next session, since this one has read them already; when `.lore/rules.md` stays, they stay in force until its line in `CLAUDE.md` is taken out. Say too that the band and `/lore` stay, because they belong to the plugin.
