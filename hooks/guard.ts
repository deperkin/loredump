import type { Status } from '../types'

// What a project that was set up is guarded against. It reads the words of a
// command, so it is a net under a slip, not a wall against somebody who means it.

type Setup = NonNullable<Status['setup']>
type Verdict = { decision: 'ask' | 'deny'; reason: string } | null

const GIT = String.raw`\bgit(?:\.exe)?(?:\s+(?:-[cC]\s+\S+|--?[\w-]+(?:=\S+)?))*\s+`
const ASK: [RegExp, string][] = [
  [new RegExp(`${GIT}push\\b`, 'i'), 'This pushes commits to where others see them.'],
  [new RegExp(`${GIT}(?:reset\\b[^|;&\\n]*\\s--hard\\b|clean\\b[^|;&\\n]*\\s(?:-[a-z]*f|--force\\b))`, 'i'), 'This throws away work that is not committed.'],
  [/\b(?:npm|pnpm|yarn|bun|cargo)\s+publish\b|\btwine\s+upload\b|\bgem\s+push\b|\bdocker\s+(?:image\s+)?push\b|\bnuget\s+push\b/i, 'This publishes a package.'],
  [/\bgh\s+(?:repo\s+(?:create|delete|edit)|release\s+(?:create|upload|delete)|pr\s+(?:create|merge)|gist\s+create)\b/i, 'This changes something on GitHub.'],
  [/\b(?:wrangler|vercel|netlify|firebase|fly|flyctl|serverless|sls|cdk)\b[^|;&\n]*\s(?:deploy|--prod)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:deploy|release)\b|\bterraform\s+(?:apply|destroy)\b|\bkubectl\s+(?:apply|delete)\b/i, 'This changes something that is live.'],
]

/** One spelling for a path: forward slashes, and c:/ for Git Bash's /c/. On Windows capitals do not count. */
export function plain(text: string, home: string) {
  const isWindows = /^[a-z]:/i.test(home)
  let out = text.replace(/\\+/g, '/')
  if (isWindows) out = out.replace(/(^|[\s"'=(:])\/([a-z])\//gi, '$1$2:/')
  out = out.replace(/(^|[\s"'=(])(?:~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)(?=\/|$)/gi, (_, before: string) => before + home)
  return isWindows ? out.toLowerCase() : out
}

/** The folder of the list that the text names. ".../data" is not ".../database". */
function named(text: string, { never, home, root }: Setup) {
  const words = plain(text, home)
  const top = `${plain(root, home)}/`
  const has = (f: string, isStart: (before: string) => boolean) => {
    for (let at = words.indexOf(f); at >= 0; at = words.indexOf(f, at + 1)) if (!/[\w.-]/.test(words[at + f.length] ?? '') && isStart(words.slice(0, at))) return true
    return false
  }
  return never.find(folder => {
    const full = plain(folder, home).replace(/\/$/, '')
    // One inside the project is mostly written the short way, as seen from there.
    return has(full, () => true) || (full.startsWith(top) && has(full.slice(top.length), before => /(?:^|[\s"'=(])(?:\.\/)?$/.test(before)))
  })
}

/** Setup gives the choices to its own script as text, and they name the folders to keep out of. Only when the whole command is that one call, the text is left out. */
function withoutChoices(command: string, plugin: string) {
  const [head = '', ...rest] = command.replace(/\r\n/g, '\n').split(" <<'EOF'\n")
  const [, script = ''] = /^\s*node "([^"$`\n]+)" (?:show|write) "[^"$`\n]*"$/.exec(head) ?? []
  const isOwn = plugin !== '' && plain(script, plugin) === `${plain(plugin, plugin).replace(/\/$/, '')}/scripts/setup.js`
  return isOwn && rest.length === 1 && /^EOF\s*$/.test((rest[0] ?? '').split(/^(?=EOF$)/m).slice(1).join('')) ? head : command
}

export function judge(setup: Setup, tool: string, input: Record<string, unknown>, plugin = ''): Verdict {
  const whole = typeof input.command === 'string' ? input.command : ''
  const command = tool === 'Bash' ? withoutChoices(whole, plugin) : whole
  const isShell = tool === 'Bash' || tool === 'PowerShell'
  const folder = named(isShell ? command : String(input.file_path ?? input.notebook_path ?? ''), setup)
  if (folder) return { decision: 'deny', reason: `${folder} is on this project's list of folders to keep out of. Use a copy, or ask the person to do it themselves.` }
  const hit = isShell && setup.ask ? ASK.find(([pattern]) => pattern.test(command)) : undefined
  return hit ? { decision: 'ask', reason: hit[1] } : null
}
