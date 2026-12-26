---
description: Security check of what changed since the last commit - keys in the project, known holes in its packages, and the changed code against a short list. Add "all" for the whole project.
argument-hint: "[all]"
allowed-tools: Bash(node:*), Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git ls-files:*), Bash(npm audit:*), Read, Grep, Glob
---

Look at the security of the project of the current folder. This reads only: change nothing unless the person asks.

Never print a key or a password. Give the file, the line and the kind.

1. `node "${CLAUDE_PLUGIN_ROOT}/scripts/secrets.js"` looks through the project's files.
2. Known holes in packages, with the project's own tool when it has one: `npm audit --omit=dev` when there is a `package-lock.json`. For another kind of project say that the packages were not checked, and name the tool that would.
3. The code: the changes that are not committed, or the last commit when there are none. With `all` in the arguments ($ARGUMENTS), the whole project: list the places where something comes in from outside, and read each one. Against each, ask:
   - Can text from outside become a command, a query, a path or a page?
   - Is a person's right to do this checked where it happens, and not only in the page they see?
   - Does it open a file or an address that somebody else chose?
   - Does something private go into a log, an address or an error message?
   - Is what comes back from the network checked before it is trusted?
   - Is a random value or a cipher of the project's own making used where a proven one belongs?
4. Report the worst first: the file and line, what somebody could do with it, and whether you tried it or worked it out. Then what was sound, and what you did not read. With nothing found, say "nothing found in" and name what you read; do not say that the project is safe.
