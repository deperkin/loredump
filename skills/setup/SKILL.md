---
description: Set this project up with Lore Dump - finds its checks, offers first rules and guards, writes them after the person agrees, and puts the project on the lore page. Run again to change the choices.
argument-hint: "[folder]"
disable-model-invocation: true
allowed-tools: Bash(node:*), Read, AskUserQuestion
---

Set up the project of the current folder, or of the folder in the arguments: $ARGUMENTS

Nothing is written before the person has seen it and said yes.

1. **Look.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.js" look "<folder>"`. It changes nothing. If it says the folder is not a git project, tell the person that Lore Dump needs one and stop; do not run `git init` yourself.

2. **Look a little further** where the answer leaves a gap: when `checksFound` holds only the secret scan, look at the README and the build files for how this project is tested. Offer only a command that you saw written there. When `listsAlreadyIn` names a file, read its rules, so that you do not offer one that is there already. When `setUpBefore` is not null, this is a change: start from the choices of now.

3. **Ask**, all in one AskUserQuestion, with what you found in the options. A question holds four options at most. Put what you recommend first, with "(Recommended)" at the end of its label:
   - **Checks** (several can be chosen): each check that was found, with its command. Slow ones only run when asked for; say which. With more than four, make the quick ones together one option.
   - **Rules** (several can be chosen): leave out what the project's or the person's own instructions already say, and name in the question what you left out. When more than two recommended ones remain, make them one option that names each in its description; the other options are single rules that are not in it. No rule stands in two options.
   - **Guards** (several can be chosen): ask before pushes, uploads and wiping work (`ask`); refuse a commit with a key in it (`secrets`; only when `commitCheck` says it is on or can be switched on, else say why not); folders Claude must keep out of, such as real data (`never`): name the folder in the option when you saw one written in the project; the person types any other under Other.
   - **Notes**: where to write what was done and what is left, for the next session: a file from `notesFound`, a new `docs/notes.md`, or none.

   The current step in the band (`steps`) is on, unless the person does not want it.

4. **Show.** Put the choices together as JSON and pass them to `show`:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.js" show "<folder>" <<'EOF'
   {"name":"...","checks":[{"name":"tests","run":"npm run test"},{"name":"secret scan","run":"secrets"}],"rules":["try","small","a rule in the person's own words"],"steps":true,"ask":true,"never":[],"secrets":true,"notes":"docs/notes.md"}
   EOF
   ```

   Tell the person which files are new and which change, and what is in them, in a few lines. If `secrets` is chosen, say that a small check also goes into the project's git hooks on this computer. Then ask: write them, or change something?

5. **Write.** After a yes, the same with `write` in place of `show`. Do not commit; the person may want to read the files first.

6. **Run the checks once**: `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.js" "<folder>" --state "${user_config.stateFolder}"`. A check that fails now was failing before, or its command is wrong: say which, and correct a wrong command in `.lore/lore.json`. Do not repair the project's code.

7. **Offer the side panel**, once. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/panel.js" look`. When `editor` is false, or `installed` is the same as `version`, say nothing of it and go on. Else ask: put the side panel in VS Code, or a newer one in place of theirs? It shows each project's step and last check, with buttons for the dashboard and the lore, and it is a VS Code extension for all their projects, not only this one. After a yes: `node "${CLAUDE_PLUGIN_ROOT}/scripts/panel.js" install --state "${user_config.stateFolder}"`.

8. **Tell the person** in a few lines: what is on, that the rules can be changed in `.lore/rules.md` at any time and are read from the next session on, and the commands: `/lore`, `/loredump:check`, `/loredump:save`, `/loredump:security`.
