import { expect, test } from 'claude-code/testing'

import { judge } from './guard'

const BAND = { plugin: 'loredump', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} } } as const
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
  expect(seen.ran.join(' ; ')).toMatch(/status\.js C:\/dev\/tidepool --project Tidepool/)
})

test('the phase is green when the step is saved and a /clear is fine', async ($, on) => {
  const phase = 'Saved — OK to /clear'
  engine(on, { ...BUSY, step: { ...BUSY.step, phase, saved: true } })
  const ui = await band($)
  expect((await ui.find({ type: 'Text', text: /OK to/ }))?.props.color).toBe('success')
  await ui.unmount()
})

test('the phase is not green while the work goes on', async ($, on) => {
  engine(on, BUSY)
  const ui = await band($)
  expect((await ui.find({ type: 'Text', text: /^Testing$/ }))?.props.color).toBeUndefined()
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
  expect(seen.ran.join(' ; ')).toMatch(/status\.js C:\/dev\/tidepool --state C:\/state --project Tidepool/)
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
  await lore('dash')
  expect(seen.ran.join(' ; ')).toBe('lore.js add C:/dev/tidepool ; lore.js add C:/my apps/one ; lore.js remove one ; lore.js list ; lore.js all --open ; dash.js --open')
  expect((await lore('what')).text).toMatch(/\/lore add/)
})

const ASKED = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] }
const SETUP = { steps: true, ask: true, never: ['C:/dev/tidepool/real-photos', 'C:/Users/ann/Tides'], home: 'C:/Users/ann', root: 'C:/dev/tidepool' }

test('Save in a project that was set up runs its own save', async ($, on) => {
  const seen = engine(on, { ...BUSY, setup: SETUP })
  const ui = await band($)
  await ui.press({ key: 'save' })
  expect(seen.commands.join()).toBe('loredump:save|')
})

test('guards ask before what others see, and keep out of the named folders', async ($, on) => {
  engine(on, { ...QUIET, setup: SETUP })
  on('tool.check', () => ({ decision: 'allow' }))
  const verdict = async (tool: string, input: Record<string, string>) => (await $.tool.check({ tool, input })).decision
  for (const command of ['git push', 'cd x && git -C y push origin main', 'npm publish', 'pnpm run deploy', 'npx wrangler deploy', 'gh release create v1', 'git reset --hard HEAD~1', 'git clean -fd', 'vercel --prod']) expect(`${command}: ${await verdict('Bash', { command })}`).toBe(`${command}: ask`)
  for (const command of ['git status', 'git commit -m "add push button"', 'npm test', 'git reset HEAD a.js', 'git clean -n', 'ls real-photos-copy', 'ls other/real-photos', 'ls /c/Users/ann/Tides2']) expect(`${command}: ${await verdict('Bash', { command })}`).toBe(`${command}: allow`)
  for (const command of ['ls real-photos', 'rm -rf ./real-photos/a.jpg', 'cat ~/Tides/log', 'ls /c/users/ann/tides', 'dir "C:\\Users\\ann\\Tides"']) expect(`${command}: ${await verdict('Bash', { command })}`).toBe(`${command}: deny`)
  expect(await verdict('Edit', { file_path: 'C:\\dev\\tidepool\\real-photos\\a.txt' })).toBe('deny')
  expect(await verdict('Edit', { file_path: 'C:\\dev\\tidepool\\src\\a.txt' })).toBe('allow')
  expect(await verdict('Read', { file_path: 'C:\\dev\\tidepool\\src\\a.txt' })).toBe('allow')
})

test('setup can be run again when its choices name a folder to keep out of', async () => {
  const root = 'C:\\plugins\\loredump', call = 'node "C:/plugins/loredump/scripts/setup.js" show "."', choices = '{"checks":[{"name":"x","run":"npm run deploy"}],"never":["~/Tides"]}'
  const verdict = (command: string) => judge(SETUP, 'Bash', { command }, root)?.decision ?? 'none'
  expect(verdict(`${call} <<'EOF'\n${choices}\nEOF`)).toBe('none')
  expect(verdict(`${call.replace('show', 'write')} <<'EOF'\n${choices}\nEOF\n`)).toBe('none')
  // Anything more than that one call is read whole.
  for (const command of [
    `${call} <<'EOF'\n${choices}\nEOF\nrm -rf ~/Tides`,
    `${call} <<'EOF'\n{}\nEOF\ncat ~/Tides/log <<'EOF'\nx\nEOF`,
    `${call} <<EOF\n$(cat ~/Tides/log)\nEOF`,
    `${call} && cat ~/Tides/log <<'EOF'\n${choices}\nEOF`,
    `node "C:/other/scripts/setup.js" show "." <<'EOF'\n${choices}\nEOF`,
    `node "C:/plugins/loredump/scripts/setup.js" show "~/Tides" <<'EOF'\n{}\nEOF`,
  ]) expect(`${command}: ${verdict(command)}`).toBe(`${command}: deny`)
})

test('a project that was not set up has no guards and no words for Claude', async ($, on) => {
  engine(on, QUIET)
  on('tool.check', () => ({ decision: 'allow' }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'Hi', scope: 'shared' }] }))
  expect((await $.tool.check({ tool: 'Bash', input: { command: 'git push' } })).decision).toBe('allow')
  expect((await $.prompt.compose(ASKED)).sections.length).toBe(1)
})

test('a project that was set up tells Claude how to name the step', { options: { stateFolder: 'C:/state' } }, async ($, on) => {
  engine(on, { ...QUIET, setup: SETUP })
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'Hi', scope: 'shared' }] }))
  const { sections } = await $.prompt.compose(ASKED)
  expect(sections.map((s: { id: string }) => s.id).join()).toBe('intro,loredump:step')
  expect(sections[1]?.text ?? '').toMatch(/scripts\/step\.js" --state "C:\/state" set --project "tidepool"/)
})
