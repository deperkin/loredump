---
description: Measure this project's app (start, speed, memory, size) while keeping out what else the computer does, so that the Summary on the lore page can say whether changes helped. The first time it finds out what can be measured.
argument-hint: "[save] [only <name,name>] [setup]"
allowed-tools: Bash(node:*), Read, Grep, Glob, AskUserQuestion
---

Measure the app of the project of the current folder. The arguments are: $ARGUMENTS

**When the project has measurements** (and the arguments do not say `setup`):

1. Do nothing else on the computer meanwhile: no tests, no builds, no other agents. Run it in the Bash tool in the background, since it can wait some minutes for quiet:

   `node "${CLAUDE_PLUGIN_ROOT}/scripts/measure.js"`

   When it says that there are no measurements yet, go on with "The first time". When they are taken in a way of the project's own, say so and stop, unless the person asked for `setup`.

   With `save` add `--save`; it needs everything committed, because each number stands at a commit. With `only <names>` add `--only "<names>"`.

2. Report each number beside the one before. A difference inside the ± says nothing. What was "not measured" or "too unsure" is not a number: say that, and do not use `--anyway` to get one.

3. Something is clearly worse: measure that one once more. Worse again, look for the commit that did it, and tell the person before you repair anything.

**The first time:**

1. Look at what kind of app it is and how it starts and is built: `package.json`, the README, the build files. Choose two to four things that a user of it would notice, such as: how long until it is ready, how long its slowest usual task takes, how much memory it holds, how large the download is. Do not choose what the project cannot show yet.

2. For each, find the simplest way that holds:
   - A command that ends (a command line tool, a build): `"run"`.
   - A server, or an app that says when it is ready: `"run"` with `"until"`, the words that it prints. It is stopped by itself.
   - A file or a folder that is handed out: `"size"`. For a watch or phone app it is often the only one that can be taken on this computer.
   - Anything inside a window, and memory: a small script of the project's own that starts the app with a made-up profile, does the same steps each time, prints one number and ends. `"run"` with `"read"`. Never the person's real data.
   - When an older build can be kept and does the same, give it as `"against"`: that takes out the computer's speed best. Else a small fixed task is used.

3. Show the person the choices with their commands, in one AskUserQuestion, and write nothing before the yes. Then add them to `measurements` in the file that the script named: `.lore/lore.json`, or a `lore.json` in a settings folder outside the project. Keep what is there, and never make a second one: a `.lore/lore.json` in the project hides the one outside, with its features and versions. Give each a `name`, `unit`, `better` and `what`, and set `beforeMeasuring` beside `measurements` when it has to be built first.

4. Run it once without `--save`. A command that fails is wrong here: correct it. Then say that `/loredump:measure save` after a commit that changes the app keeps the numbers, and that the Summary tab of the page judges them from the second time on.
