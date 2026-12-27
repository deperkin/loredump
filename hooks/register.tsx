import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Status } from '../types'
import { judge } from './guard'

// The band above the chat, and the /lore command. What they know comes from
// scripts/status.js and scripts/lore.js, which have their own tests. In a project
// that was set up it also asks before a push and the like, and tells Claude to
// say which step it is on; in any other project it does neither.

const EVERY = 20_000
const SAVE = 'Save this step: look at what is not committed and commit what belongs to this work, in small commits with a plain first line. Leave out what holds secrets, and say what you left out. Do not push.'
const HELP = `/lore                 write the page of your projects and open it
/lore add [folder]    put a project on it (this one, when no folder is given)
/lore remove <name>   take a project off it; the project itself is not touched
/lore list            the projects on it
/lore dash            how they all stand now, and what the sessions cost
/loredump:setup       checks, rules and guards for this project; /loredump:undo takes them back
/loredump:check       run the checks; /loredump:save and /loredump:security go with it
/loredump:measure     how fast and how large the app is, with the computer's own noise kept out
/loredump:uninstall   take everything back, in all projects, and remove the plugin`

const status = atom({ plugin: 'loredump', key: 'status' } as const, null)
const project = atom({ plugin: 'loredump', key: 'project' } as const, null)
const isOpening = atom({ plugin: 'loredump', key: 'isOpening' } as const, false)
const isSaving = atom({ plugin: 'loredump', key: 'isSaving' } as const, false)

/** Runs one of the plugin's own scripts. Never rejects: what went wrong is in `text`. */
async function script($: EngineInterface, name: string, args: string[], timeoutMs: number) {
  try {
    const { exitCode, stdout, stderr } = await $.process.run(['node', `${$.plugin.root}/scripts/${name}`, ...args], { timeoutMs })
    return { isDone: exitCode === 0, text: `${stdout}${stderr}`.trim() }
  } catch {
    return { isDone: false, text: 'The script did not run. Lore Dump needs Node 20 or newer, and git.' }
  }
}

/** Writes the page and opens it. With nothing on the list yet, this project is put on it. */
async function open($: EngineInterface) {
  const list = await script($, 'lore.js', ['list'], 10_000)
  const isEmpty = list.isDone && list.text.startsWith('The list is empty')
  return script($, 'lore.js', isEmpty ? ['add', await $.session.cwd(), '--open'] : ['all', '--open'], 120_000)
}

function checkLine(check: NonNullable<Status['check']>) {
  const old = check.old ? ', before the last commit' : ''
  if (check.failed.length) return { text: `check failed: ${check.failed.join(', ')}${old}`, color: 'error' }
  return { text: `check passed${old}`, color: check.old ? 'warning' : 'success' }
}

/** Green once the work is safe: the step is saved, or its words say that a /clear is fine. */
const isSafe = (step: NonNullable<Status['step']>) => step.saved || /\bok to (?:do a )?\/?clear\b/i.test(step.phase)

const GUARDED = new Set(['Bash', 'PowerShell', 'Edit', 'Write', 'NotebookEdit'])

let asking: Promise<void> | null = null

/** Asks what stands now; the band is drawn again only when that changed. */
function refresh($: EngineInterface, state: string) {
  // One question at a time; who comes meanwhile waits for the same answer.
  asking ??= ask($, state).finally(() => { asking = null })
  return asking
}

/** An answer on its way does not know yet what has just changed, so this waits for it and asks anew. */
async function askAnew($: EngineInterface, state: string) {
  await asking
  await refresh($, state)
}

async function ask($: EngineInterface, state: string) {
  try {
    const name = await read($, project)
    const { isDone, text } = await script($, 'status.js', [await $.session.cwd(), ...(state ? ['--state', state] : []), ...(name ? ['--project', name] : [])], 10_000)
    if (!isDone) return
    const now = JSON.parse(text) as Status
    if (JSON.stringify(now) !== JSON.stringify(await read($, status))) await update($, status, () => now)
  } catch {
    // The band keeps what it showed; the next time may go better.
  }
}

/** What the project was set up with. The first call may come before the band knows. */
async function setupOf($: EngineInterface, state: string) {
  if (!(await read($, status))) await refresh($, state)
  return (await read($, status))?.setup ?? null
}

const stepRules = (call: string, name: string) => `# The current step

The person sees the step you are on in a band above the chat. Keep it right with the Bash tool, a few plain words per item:

- A new step begins: \`${call} set --project "${name}" --title "<the step>" --phase "<what you are doing>" --left "<item>" --left "<item>"\`
- You go on to something else (testing, waiting for the person): \`${call} phase --project "${name}" --phase "<now>" --done "<what is finished>"\`

A question or a small repair is not a step. Say nothing about these updates in the chat.`

async function pressOpen($: EngineInterface) {
  if (await read($, isOpening)) return
  await update($, isOpening, () => true)
  try {
    const { isDone, text } = await open($)
    if (!isDone) $.ui.toast(text.split('\n').find(l => l.startsWith('LEFT OUT')) ?? text.split('\n')[0] ?? 'The page could not be written.')
  } finally {
    await update($, isOpening, () => false)
  }
}

async function pressSave($: EngineInterface, save: string) {
  if (await read($, isSaving)) return
  await update($, isSaving, () => true)
  try {
    const command = /^\/(\S+)\s*(.*)$/s.exec(save || ((await read($, status))?.setup ? '/loredump:save' : ''))
    if (command?.[1]) await $.command.run({ command: command[1], args: command[2] ?? '' })
    else await $.prompt.submit({ text: save || SAVE, asUser: true, consent: 'Pressed Save on the band' })
  } catch {
    $.ui.toast(`Save did not start${save ? `: ${save}` : ''}`)
    await update($, isSaving, () => false)
  }
}

export const register: Register = (on, options) => {
  const state = String(options.stateFolder ?? '').trim()
  const save = String(options.saveCommand ?? '').trim()

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({ name: 'lore', description: 'Your projects’ history on one page: open it, add or remove a project, or see how they all stand', argumentHint: '[add [folder] | remove <name> | list | dash]' })
    void refresh($, state)
    $.clock.every(EVERY, () => void refresh($, state))
    return result
  })

  on('command.run', { command: 'lore' }, async ($, e) => {
    const [, verb = '', rest = ''] = /^\s*(\S*)\s*(.*?)\s*$/s.exec(e.args) ?? []
    // The whole rest is one folder, so a name with spaces needs no quotes.
    const what = rest.replace(/^(["'])(.*)\1$/, '$2')
    if (!verb) return { text: (await open($)).text }
    if (verb === 'list') return { text: (await script($, 'lore.js', ['list'], 10_000)).text }
    if (verb === 'dash') return { text: (await script($, 'dash.js', ['--open', ...(state ? ['--state', state] : [])], 120_000)).text }
    if (verb === 'add') return { text: (await script($, 'lore.js', ['add', what || (await $.session.cwd())], 120_000)).text }
    if (verb === 'remove' && what) return { text: (await script($, 'lore.js', ['remove', what], 120_000)).text }
    return { text: HELP }
  })

  // Guards: a verdict of the engine that is stricter stays.
  on('tool.check', async ($, e, next) => {
    const verdict = await next(e)
    if (verdict.decision === 'deny' || !GUARDED.has(e.tool)) return verdict
    const setup = await setupOf($, state)
    return (setup && judge(setup, e.tool, e.input as Record<string, unknown>, $.plugin.root)) ?? verdict
  }).catch(($, e, next) => (next.called ? next(e) : { decision: 'ask', reason: 'The guard of Lore Dump failed, so it asks.' }))

  on('prompt.compose', async ($, e, next) => {
    const { sections } = await next(e)
    const setup = await setupOf($, state)
    if (!setup?.steps) return { sections }
    const call = `node "${$.plugin.root.replace(/\\/g, '/')}/scripts/step.js"${state ? ` --state "${state}"` : ''}`
    return { sections: [...sections, { id: 'loredump:step', text: stepRules(call, setup.root.split('/').at(-1) ?? ''), scope: 'session' as const }] }
  })

  // The step this chat works on is the one it names itself.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const named = /step\.js"?\s(?:[^\n]*?\s)?(?:set|phase|saved)\b[^\n]*?--project\s+(?:"([^"]+)"|(\S+))/.exec(String(e.command ?? ''))
    const result = await next(e)
    const name = named?.[1] ?? named?.[2]
    if (name) {
      await update($, project, () => name)
      void askAnew($, state)
    }
    return result
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    await update($, isSaving, () => false)
    void askAnew($, state)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, status)
    if (e.props.hasSurvey || !now) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const { step, changed } = now
    const check = now.check ? checkLine(now.check) : step ? { text: 'not checked yet', color: undefined } : null
    const files = changed === null ? 'no git here' : changed ? `${changed} not committed` : 'all committed'
    const isUnsaved = !!changed || (step !== null && !step.saved)
    const opening = await read($, isOpening)
    const saving = await read($, isSaving)

    // Two lines, however long the words: only the phase is cut when they do not fit.
    return (
      <Box columnGap={2} flexWrap="nowrap" alignItems="center" justifyContent="space-between">
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          <Text bold wrap="truncate-end">{step ? `${step.project}: ${step.title}` : now.name}</Text>
          <Box columnGap={2} flexWrap="nowrap" overflow="hidden">
            {step?.phase ? <Box flexShrink={1} minWidth={0}><Text color={isSafe(step) ? 'success' : undefined} dimColor={!isSafe(step)} wrap="truncate-end">{step.phase}</Text></Box> : null}
            {check ? <Box flexShrink={0}><Text color={check.color}>{check.text}</Text></Box> : null}
            <Box flexShrink={0}><Text color={changed ? 'warning' : undefined}>{files}</Text></Box>
          </Box>
        </Box>
        <Box columnGap={1} flexWrap="nowrap" flexShrink={0}>
          {isUnsaved ? <Button key="save" label={saving ? 'Saving…' : 'Save'} onPress={() => pressSave($, save)} /> : null}
          <Button key="open" label={opening ? 'Writing…' : 'Open the lore'} onPress={() => pressOpen($)} />
        </Box>
      </Box>
    )
  })
}
