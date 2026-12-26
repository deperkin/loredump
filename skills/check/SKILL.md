---
description: Run this project's checks (the ones chosen in /lore-dump:setup) and report them. Add "all" for the slow ones too, or "only tests,lint".
argument-hint: "[all] [only <name,name>]"
allowed-tools: Bash(node:*)
---

Run the checks of the project of the current folder.

1. In the Bash tool, with a timeout of 600000 ms:

   `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.js" --state "${user_config.stateFolder}"`

   The arguments are: $ARGUMENTS. With `all`, add `--all` and run it in the background, since those are slow. With `only <names>`, add `--only "<names>"`.

2. Report what it printed: one line per check, and the output of each that failed. Do not repair anything unless the person asks, and do not run a failed check some other way to make it pass. A check that could not start, because a tool is missing, was not checked; say that instead of "failed".

3. End with one line: all passed, or which failed, and which were not run.
