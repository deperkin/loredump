# Lore Dump

A project's commits as a map, its numbers over time, and its way of working, in one HTML file that needs no network. For any git project. Private until the author publishes it.

```
node bin/lore.js C:\path\to\project --open     # writes .lore/lore.html in the project
node bin/lore.js <folder> --out page.html      # writes nothing in the project
node bin/lore.js one two --out page.html          # several projects in one page, with a Projects tab
node bin/lore.js --list projects.json --out page.html
node bin/lore.js add C:\path\to\another        # puts a project on your own list, ~/.claude/lore/, and writes its page
node bin/lore.js list | all --open | remove <name>
npm run demo                                      # Tidepool, a made-up project, and its page
npm test
```

Needs Node 20 and git, no packages. Names and addresses of people are not read. Commit messages, file names and rules are in the page: look through it before giving it to somebody.

## Without any settings

- **Rows:** the scope of `feat(scope):`, or a name before a colon that is used three times or more, else the folder that most of a commit's files are in. At most 30; the rest is "Other".
- **Columns:** the version tag a commit first came out in; without version tags weeks, months or years, by the length of the history.
- **Numbers:** tests, lines and files of code, counted from git for every commit.
- **Factory tab:** the lists in `CLAUDE.md` and `AGENTS.md`. No tab when there are none.

## Settings, all optional, in the project's `.lore/`

| File | Holds |
|---|---|
| `lore.json` | `name`, `branch`, `features` (`name` with `words`, a pattern for the first line, or `paths`), `app` (folders that are the app itself), `measurements`, `checks`, `rules` (`name`, `about`, `file`, `heading`) |
| `flow.json` | the drawing of how a step is made: 4 to 10 steps and rows of items under it |
| `measurements.tsv` | date, commit, measurement, value, note, with tabs between them |

`demo/tidepool.js` has an example of each. The list of projects is `[{ "folder": "...", "settings": "..." }]`; `settings` is a folder that takes the place of the project's `.lore/`, so that nothing has to be written in it.

## Steps

1. Done: the page on a made-up project, with nothing of a real one inside.
2. Done: the page on two real projects; several projects in one page.
3. Being tried: the band above the chat (current step, last check, files not committed, a button to the page). `bin/status.js` gives what it shows; the band itself is still a trial outside this repo.
4. Setup, the factory commands and first rules.
5. The dashboard, without the parts that fit one person only.
6. The side panel for VS Code: each project's step, the last check, and buttons for the dashboard and the lore. This is a VS Code extension, a second thing to install beside the Claude Code plugin; setup offers to install it. The pages open in the person's default browser.
7. The GitHub page: a search for the name on GitHub, licence, pictures, install lines for both parts. Published only on the author's word.
