# Lore Dump

Your project's whole backstory on one page: its commits as a map, its numbers over time, and its way of working. For any git project. The page is one HTML file that needs no network.

**Watch:** [the whole of it](https://youtu.be/JFEqrNAspKk) (2 min 44 s) · [is my app getting better or worse?](https://youtu.be/Il1uaihR_Zw) (1 min 14 s)

![The map: one row for each feature, one column for each version, and the number of commits in each dot](docs/map.png)

There are three parts. Use the first alone, or all of them:

- **The page**, from the command line, for any git project.
- **A plugin for Claude Code:** a band above the chat with the current step, the last check and the files not committed; a dashboard of all your projects; and rules and guards for a project, if you want them.
- **A side panel for VS Code** with the same for all your projects.

![VS Code with the side panel at the left and the band above the message box](docs/vs-code.png)

The pictures and the videos show Tidepool, a made-up project.

## Install

You need [Node](https://nodejs.org) 20 or newer and git. There are no other packages to install.

**The plugin**, with a recent version of Claude Code, in a terminal:

```
claude plugin marketplace add deperkin/loredump
claude plugin install loredump@loredump
```

Start a new Claude Code session in your project and type `/lore`. To set up checks, rules and guards, type `/loredump:setup`.

**The side panel for VS Code:** `/loredump:setup` offers it. By hand, see [below](#the-side-panel-for-vs-code).

**The page alone**, without Claude Code:

```
git clone https://github.com/deperkin/loredump
cd loredump
node scripts/lore.js path/to/your/project --open
```

## The page

![The Performance tab: measurements of the app, each with a sign that says better, worse or the same](docs/performance.png)

**Performance** has a graph for every number. A measurement is a dot; the line is the middle of the last five, so that one odd run does not bend it, and the band around it is how far the number moves by itself. The last dot is green when the number got better in the time shown, and red when it got worse. Under them stands what git alone can tell: lines of code and tests, the files changed most, commits per week by kind, lines added and removed, how long it takes to a new version, and how long your checks take. Drag over a graph to see a shorter time in all of them; click to open the commit.

![One graph made large: the start falls from 1.7 to 1.2 seconds, and one odd run of 2.46 does not bend the line](docs/graph.png)

![How the work goes: commits per week by kind, lines added and removed, and the days to a new version](docs/work.png)

![The Summary tab: what got better or worse in the last 30 days, with the graphs of it](docs/summary.png)

**Last 90 days, 30 days, 7 days, 24 hours**, or two dates of your own, hold for the Commits, Summary and Performance tabs. The map then has only the commits of that time, with a list of them beside it. In a project at rest they count back from its last commit.

**Summary** says whether the changes of that time helped. It holds each number against its value from before, and calls it better or worse only when it changed by more than it moves by itself. For that the app has to be [measured](#measuring-the-app) now and then; without it you see what can be counted from the code: tests, test code for 100 lines, fixes in 100 commits, and where the work went.

![The Factory tab: a drawing of how a step is made](docs/factory.png)

```
node scripts/lore.js <folder> --open               # writes .lore/lore.html in the project
node scripts/lore.js <folder> --out page.html      # writes nothing in the project
node scripts/lore.js one two --out page.html       # several projects in one page, with a Projects tab
node scripts/lore.js --list projects.json --out page.html
node scripts/lore.js add <folder>                  # puts a project on your own list, ~/.claude/lore/, and writes its page
node scripts/lore.js list | all --open | remove <name>
npm run demo                                       # Tidepool, the made-up project, and its page
npm test
```

Names and addresses of people are not read. **Commit messages, file names and rules are in the page: look through it before giving it to somebody.**

## In Claude Code

![The band: the step, the last check, the files not committed, and two buttons](docs/band.png)

A band stands above the chat: the current step, the last check, how many files are not committed, **Save** and **Open the lore**. Save shows only when there is something to save; it asks Claude to commit the work and never to push. `/lore` opens the page, `/lore add [folder]`, `/lore remove <name>` and `/lore list` keep the list of projects. The first time a long history can take a while; what was read is kept in `~/.claude/lore/cache`, so after that only new commits are read. `/lore dash` opens the dashboard.

| Setting | Holds |
|---|---|
| `saveCommand` | what Save does: a slash command of your own, or words for Claude |
| `stateFolder` | the folder with `current-step.json` and `checks/`; `~/.claude/lore` when empty |

Without a step or a check the band shows the folder's name and the files. It asks again every 20 seconds and after each answer. The step's line turns green when the step is saved.

### The dashboard

![The dashboard: what needs attention, the projects, the steps and what the sessions cost](docs/dashboard.png)

`/lore dash` (or `node scripts/dash.js --open`) writes one page for all projects on the list: what needs attention (files not committed, a failed check, a step that waits for you), the steps with what is left, each project's last commit and check, and what the sessions cost per day, folder and model.

The cost comes from the totals in Claude Code's own transcripts on this computer. Only numbers and folder names are taken over, nothing of what was said; `--no-cost` leaves it out. Claude Code deletes transcripts after about a month, so the numbers are kept in `~/.claude/lore/sessions.json`. That record in the transcripts is not documented and may change; without it the page has no cost part.

### The side panel for VS Code

An open book in the bar at the side: each project's step with what is done and left, its last check, how many files are not committed, and buttons for the dashboard and the lore. The step of the folder that is open stands in the bar at the foot. The pages open in your own browser.

It is an extension beside the plugin, so it is put in separately. `/loredump:setup` offers it; by hand, in the plugin's folder or in a clone of this repository:

```
node scripts/panel.js install     # packs it from these files and gives it to VS Code
node scripts/panel.js remove
```

It needs the `code` command in the terminal (`--code code-insiders` for another editor). With a `stateFolder` of your own, add `--state <folder>`, or set `loredump.stateFolder` in VS Code. After an update of the plugin, install it again.

### Setting a project up

`/loredump:setup` looks at the project, asks what you want, shows the files, and writes them after your yes. Until then the plugin only shows the band: no rules, no guards.

| Part | What it does | Where it is kept |
|---|---|---|
| Checks | found in `package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`, a `Makefile` and the like; a scan for keys goes with them | `checks` in `.lore/lore.json` |
| Rules | ten to choose from, or your own sentences | `.lore/rules.md`, read through one line in `CLAUDE.md` |
| Step | Claude says which step it is on, and the band shows it | `setup.steps` |
| Asking first | before a push, a publish, a deploy, a `reset --hard` | `setup.ask` |
| Keeping out | folders that Claude's commands and edits must not name | `setup.never` |
| No keys in commits | a git hook on this computer; an existing hook is left alone | `.git/hooks/pre-commit` |
| Notes | what was done and what is left, for the next session | the file in `setup.notes` |

Then there are `/loredump:check [all]`, `/loredump:save`, `/loredump:security [all]` and [`/loredump:measure [save]`](#measuring-the-app).

The guards read the words of a command. They catch a slip, not somebody who means it, and they ask once too often when a command only talks about a push. The checks are command lines from the project's own `.lore/lore.json`: read that file before running the checks or the measurements of a project you do not know, as you would its `npm test`.

`/loredump:undo` takes it all back: it shows what goes, and keeps every file that you changed since. Of the check before a commit each computer has its own, so undo works on the one it runs on.

### Taking it off the computer

`/loredump:uninstall` undoes setup in every project where it ran on this computer, takes the side panel out of VS Code, asks whether your list of projects, the page, the steps and the last checks may go too, and then removes the plugin. Your projects' own files and commits stay. By hand, after `/loredump:undo` in each project: `node scripts/panel.js remove`, `claude plugin uninstall loredump@loredump`, `claude plugin marketplace remove loredump`, and delete `~/.claude/lore/`.

## Without any settings

- **Rows:** the scope of `feat(scope):`, or a name before a colon that is used three times or more, else the folder that most of a commit's files are in. At most 30; the rest is "Other".
- **Columns:** the version a commit first came out in: from the version tags, else from the changes of the version in `package.json` when there are more than three, else weeks, months or years, by the length of the history. Tags with a name in front, such as `android-v1.2.0`, are versions of their own: buttons above the map change between them.
- **Numbers:** tests, lines and files of code, test code for 100 lines, and fixes in the last 50 commits, counted from git for every commit. Commits and changed lines for each day, week or month, by how long a time is shown. The ten code files changed most often. With versions, the days from one to the next, and how long a change waited for its version.
- **Factory tab:** the lists in `.lore/rules.md`, `CLAUDE.md` and `AGENTS.md`. No tab when there are none.

## Settings, all optional, in the project's `.lore/`

| File | Holds |
|---|---|
| `lore.json` | `name`, `branch`, `features` (`name` with `words`, a pattern for the first line, or `paths`), `versions` (the buttons above the map: `name`, with `tags`, what the tags begin with, or `commits`, such as `{ "1.0": "a1b2c3d4" }`; with neither, the app's own), `counts` (graphs of your own, counted in every commit: `name`, `files` and `words`, two patterns, and `better`, `up` or `down`; with `"of": "tests"` it is a part of the graph of the tests, at most three), `files` (`measurements.tsv` or `flow.json` kept in another place, such as `{ "measurements.tsv": "docs/measures.tsv" }`), `app` (folders that are the app itself), `measurements` and `beforeMeasuring` ([see there](#measuring-the-app)), `checks` (`name`, `run`, `slow`), `setup`, `rules` (`name`, `about`, `file`, `heading`) |
| `flow.json` | the drawing of how a step is made: 4 to 10 steps and rows of items under it |
| `measurements.tsv` | date, commit, measurement, value, note, with tabs between them |

### Measuring the app

Git cannot know how fast your app is. `/loredump:measure` finds out what can be measured in your project, asks you, and measures it; `/loredump:measure save` keeps the numbers at the last commit. By hand it is `node scripts/measure.js <folder> [--save]`. What to measure stands in `.lore/lore.json`:

```json
{
  "beforeMeasuring": "npm run build",
  "measurements": {
    "start": { "name": "Start until it listens", "unit": "s", "better": "down", "run": "npm start", "until": "listening on" },
    "export": { "name": "Export of a large file", "unit": "s", "better": "down", "run": "node cli.js export test/large.json" },
    "memory": { "name": "Memory at rest", "unit": "MB", "better": "down", "run": "node tools/memory.js", "read": "(\\d+) MB" },
    "size": { "name": "Size of the download", "unit": "MB", "better": "down", "size": "dist" }
  }
}
```

Other programs on the computer would spoil the times, so:

- It waits until they leave the computer mostly alone, for three minutes at most (`--wait`).
- Before and after each run it times a yardstick, a small task that is always the same. On a slow day both are slow, and what counts is the one against the other. An older build of your app is a better yardstick, if you can keep one, always the same one: `"against": "node ../old/cli.js export test/large.json"`.
- A run is thrown away when the two yardsticks around it differ, or when another program woke up.
- Two measurements on the same computer take turns.
- The middle one of 5 to 15 runs counts, so one odd run changes nothing. The first run is never counted.
- A number that is still unsure is not saved. The others are saved with how sure they are, such as "±2%".

It cannot take out everything: a computer that is busy all the time gives no numbers, and that is on purpose. Always measure on the same computer. An app that is measured in a way of its own can add the lines to `.lore/measurements.tsv` itself. Measurements with the same `"card": "Per page"` share one card. `"stray": 0.03` says that a number moves by 3% without a reason; left out, it is worked out from measurements taken close together, and is 5% until there are enough of them, or 1% for a `size`. A smaller change cannot be told from chance.

`demo/tidepool.js` has an example of each. The list of projects is `[{ "folder": "...", "settings": "..." }]`; `settings` is a folder that takes the place of the project's `.lore/`, so that nothing has to be written in it.

## Support

Lore Dump is free. If it is of use to you, you can [give something through PayPal](https://www.paypal.com/qrcodes/managed/a056ac41-dc83-4fa1-b2a3-c94f1d8d84b1), or scan this:

<img src="docs/donate-paypal.png" alt="QR code of the PayPal page" width="180">

## Licence

[MIT](LICENSE)
