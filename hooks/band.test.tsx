import { expect, test } from 'claude-code/testing'

const BAND = { plugin: 'lore-dump', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} } } as const
const BUSY = { name: 'tidepool', step: { project: 'Tidepool', title: 'Tides at night', phase: 'Testing', saved: false }, check: { at: 1, failed: ['lint'], passed: 3, old: false }, changed: 4 }
const QUIET = { name: 'tidepool', step: null, check: null, changed: 0 }

/** Stands in for the engine: answers the scripts, and keeps what was run. */
function engine(on: any, now: unknown, list = 'C:/dev/tidepool') {
  const seen = { ran: [] as string[], commands: [] as string[], prompts: [] as string[], toasts: [] as string[] }
  on('session.cwd', () => ({ value: 'C:/dev/tidepool' }))
  on('tool.call', () => ({ result: {} }))
  on('turn.complete', () => ({}))
  on('ui.toast', (_: unknown, e: any) => { seen.toasts.push(e.text); return { value: undefined } })
  on('command.run', (_: unknown, e: any) => { seen.commands.push(`${e.command}|${e.args}`); return {} })
  on('prompt.submit', (_: unknown, e: any) => { seen.prompts.push(e.text); return { text: e.text } })
  on('process.run', (_: unknown, e: any) => {
    const line = e.argv.slice(1).join(' ').replace(/^.*[\\/]scripts[\\/]/, '')
    seen.ran.push(line)
    const stdout = line.startsWith('status.js') ? JSON.stringify(now) : line === 'lore.js list' ? list : 'written'
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return seen
}

/** The answer comes in by itself: draws until the band is there. */
async function band($: any, surface = 'vscode') {
  await $.tool.call({ tool: 'Bash', command: 'node "x/step.js" set --project "Tidepool" --title "a"' })
  for (let k = 0; k < 200; k += 1) {
    const ui = await $.ui.mount({ ...BAND, surface })
    if (await ui.find({ key: 'open' })) return ui
    await ui.unmount()
  }
  throw new Error('the band was never drawn')
}

test('shows step, check and files on every surface', async ($, on) => {
  const seen = engine(on, BUSY)
  for (const surface of ['vscode', 'terminal', 'desktop']) {
    const ui = await band($, surface)
    expect((await ui.find({ type: 'Text', text: /Tides at night/ }))?.text).toBe('Tidepool: Tides at night')
    expect((await ui.find({ type: 'Text', text: /check/ }))?.text).toBe('check failed: lint')
    expect((await ui.find({ type: 'Text', text: /committed/ }))?.text).toBe('4 not committed')
    await ui.unmount()
  }
  expect(seen.ran[0]).toBe('status.js C:/dev/tidepool --project Tidepool')
})

test('without steps and checks: the folder, and no Save when all is committed', async ($, on) => {
  engine(on, QUIET)
  const ui = await band($)
  expect((await ui.find({ type: 'Text', text: /tidepool/ }))?.text).toBe('tidepool')
  expect(await ui.find({ type: 'Text', text: /check/ })).toBeUndefined()
  expect(await ui.find({ key: 'save' })).toBeUndefined()
})

test('Open writes the page; an empty list gets this project', async ($, on) => {
  const seen = engine(on, QUIET, 'The list is empty. Add a project')
  const ui = await band($)
  await ui.press({ key: 'open' })
  expect(seen.ran.at(-1)).toBe('lore.js add C:/dev/tidepool --open')
})

test('Save without a setting asks Claude to commit', async ($, on) => {
  const seen = engine(on, BUSY)
  const ui = await band($)
  await ui.press({ key: 'save' })
  expect(seen.prompts.length).toBe(1)
  expect(seen.prompts[0]).toMatch(/Do not push/)
})

test('Save runs the command of the setting', { options: { saveCommand: '/factory:save now', stateFolder: 'C:/state' } }, async ($, on) => {
  const seen = engine(on, BUSY)
  const ui = await band($)
  expect(seen.ran[0]).toBe('status.js C:/dev/tidepool --state C:/state --project Tidepool')
  await ui.press({ key: 'save' })
  await ui.press({ key: 'save' })
  expect(seen.commands.join()).toBe('factory:save|now')
  expect(seen.prompts.length).toBe(0)
})

test('/lore adds this project or a folder with spaces, and explains itself', async ($, on) => {
  const seen = engine(on, QUIET)
  const lore = (args: string) => $.command.run({ command: 'lore', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  await lore('add')
  await lore('add "C:/my apps/one"')
  await lore('remove one')
  await lore('')
  expect(seen.ran.join(' ; ')).toBe('lore.js add C:/dev/tidepool ; lore.js add C:/my apps/one ; lore.js remove one ; lore.js list ; lore.js all --open')
  expect((await lore('what')).text).toMatch(/\/lore add/)
})
