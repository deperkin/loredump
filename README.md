# History plugin (working name)

A project's commits as a map, its numbers over time, and its way of working, in one HTML file that needs no network. For any git project. Private until the author publishes it.

```
node bin/history.js C:\path\to\project --open     # writes .factory/history.html in the project
node bin/history.js <folder> --out page.html      # writes nothing in the project
npm run demo                                      # Tidepool, a made-up project, and its page
npm test
```

Needs Node 20 and git, no packages. Names and addresses of people are not read. Commit messages, file names and rules are in the page: look through it before giving it to somebody.

## Without any settings

- **Rows:** the scope of `feat(scope):`, or a name before a colon that is used three times or more, else the folder that most of a commit's files are in. At most 30; the rest is "Other".
- **Columns:** the version tag a commit first came out in; months when there are no version tags.
- **Numbers:** tests, lines and files of code, counted from git for every commit.
- **Factory tab:** the lists in `CLAUDE.md` and `AGENTS.md`. No tab when there are none.

## Settings, all optional, in the project's `.factory/`

| File | Holds |
|---|---|
| `history.json` | `name`, `branch`, `features` (`name` with `words`, a pattern for the first line, or `paths`), `app` (folders that are the app itself), `measurements`, `checks`, `rules` (`name`, `about`, `file`, `heading`) |
| `flow.json` | the drawing of how a step is made: 4 to 10 steps and rows of items under it |
| `measurements.tsv` | date, commit, measurement, value, note, with tabs between them |

`demo/tidepool.js` has an example of each.

## Steps

1. Done: the page on a made-up project, with nothing of a real one inside.
2. The page on two real projects; several projects in one page.
3. The band above the chat: current step, last check, files not committed, a button to the page.
4. Setup, the factory commands and first rules.
5. The GitHub page: name, licence, pictures, install line. Published only on the author's word.
