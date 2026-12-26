import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Status } from '../types'

// The band above the chat, and the /lore command. What they know comes from
// scripts/status.js and scripts/lore.js, which have their own tests.

const EVERY = 20_000
const SAVE = 'Save this step: look at what is not committed and commit what belongs to this work, in small commits with a plain first line. Leave out what holds secrets, and say what you left out. Do not push.'
const HELP = `/lore                 write the page of your projects and open it
/lore add [folder]    put a project on it (this one, when no folder is given)
/lore remove <name>   take a project off it; the project itself is not touched
/lore list            the projects on it`

const status = atom({ plugin: 'lore-dump', key: 'status' } as const, null)
const project = atom({ plugin: 'lore-dump', key: 'project' } as const, null)
const isOpening = atom({ plugin: 'lore-dump', key: 'isOpening' } as const, false)
const isSaving = atom({ plugin: 'lore-dump', key: 'isSaving' } as const, false)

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

let isAsking = false

/** Asks what stands now; the band is drawn again only when that changed. */
async function refresh($: EngineInterface, state: string) {
  if (isAsking) return
  isAsking = true
  try {
    const name = await read($, project)
    const { isDone, text } = await script($, 'status.js', [await $.session.cwd(), ...(state ? ['--state', state] : []), ...(name ? ['--project', name] : [])], 10_000)
    if (!isDone) return
    const now = JSON.parse(text) as Status
    if (JSON.stringify(now) !== JSON.stringify(await read($, status))) await update($, status, () => now)
  } catch {
    // The band keeps what it showed; the next time may go better.
  } finally {
    isAsking = false
  }
}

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
    const command = /^\/(\S+)\s*(.*)$/s.exec(save)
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
    await $.command.register({ name: 'lore', description: 'Your projects’ history on one page: open it, add or remove a project', argumentHint: '[add [folder] | remove <name> | list]' })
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
    if (verb === 'add') return { text: (await script($, 'lore.js', ['add', what || (await $.session.cwd())], 120_000)).text }
    if (verb === 'remove' && what) return { text: (await script($, 'lore.js', ['remove', what], 120_000)).text }
    return { text: HELP }
  })

  // The step this chat works on is the one it names itself.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const named = /step\.js"?\s+(?:set|phase|saved)\b[^\n]*?--project\s+(?:"([^"]+)"|(\S+))/.exec(String(e.command ?? ''))
    const result = await next(e)
    const name = named?.[1] ?? named?.[2]
    if (name) {
      await update($, project, () => name)
      void refresh($, state)
    }
    return result
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    await update($, isSaving, () => false)
    void refresh($, state)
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

    return (
      <Box gap={2} alignItems="center" justifyContent="space-between">
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Text bold>{step ? `${step.project}: ${step.title}` : now.name}</Text>
          <Box gap={2}>
            {step?.phase ? <Text dimColor>{step.phase}</Text> : null}
            {check ? <Text color={check.color}>{check.text}</Text> : null}
            <Text color={changed ? 'warning' : undefined}>{files}</Text>
          </Box>
        </Box>
        <Box gap={1} flexShrink={0}>
          {isUnsaved ? <Button key="save" label={saving ? 'Saving…' : 'Save'} onPress={() => pressSave($, save)} /> : null}
          <Button key="open" label={opening ? 'Writing…' : 'Open the lore'} onPress={() => pressOpen($)} />
        </Box>
      </Box>
    )
  })
}
