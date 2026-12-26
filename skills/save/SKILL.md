---
description: Save this step - commit the work, write the notes, prove that nothing is left, and write the lore page again - so that the session can be cleared.
argument-hint: "[what comes next]"
disable-model-invocation: true
allowed-tools: Bash(node:*), Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git add:*), Bash(git commit:*), Read, Edit, Write
---

Save the work of this step. What comes next, when the person said it: $ARGUMENTS

1. **Look** at `git status --short`, the diff, and the last ten first lines of `git log`.

2. **Commit** what belongs to this step, one thing per commit, in the style of the log. Name the files; no `git add -A`. A file you did not make and cannot place: leave it, and ask. A file with a key in it is never committed; say where the key is, never what it is. If a hook refuses the commit, repair the cause; never pass `--no-verify`. Do not push.

3. **Notes.** When `.lore/lore.json` names a file under `setup.notes`, add this step at its top in a few lines: the date, what was done, what was checked and what was not, what was decided and why, what is left. Commit it.

4. **Prove it:** `node "${CLAUDE_PLUGIN_ROOT}/scripts/save.js" --next "<what comes next>" --state "${user_config.stateFolder}"`. For each line with NOT SAVED: save that too, or say why it stays. Never delete, stash or ignore a file to get rid of a line.

5. **Report.** When it printed "Saved.", begin with: **Saved. You can clear this session.** Otherwise begin with what is not saved. Then the commits, what was not checked, and what comes next.
