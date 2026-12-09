// Runs under `claude plugin test .` (the 'claude-code/testing' kit), not `node --test`.
// Hooks registered with the test's `on` sit beneath the plugin and stand in for the engine.
import { describe, expect, mock, test } from 'claude-code/testing'

describe('auto-model-effort', () => {
  test('shows the on notice right of the prompt at startup and hides it after 4 s', async ($, on) => {
    const clock = mock.clock(on)
    on('session.start', ($, e) => ({ cwd: e.cwd }))
    // A $ call the plugin makes is answered with { value } (or { deny }).
    on('command.register', ($, e) => ({ value: { command: e.name } }))
    on('ui.status', () => ({ value: undefined }))
    on('store.get', () => ({ value: undefined })) // the learned model ids are read at startup
    // The engine would draw the SessionMode labels; here they are drawn as one plain text.
    on('ui.render', { component: 'SessionMode' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return h(Text, null, e.props.modes.join(' & ') || '-')
    })

    await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
    const ui = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'terminal', component: 'SessionMode', props: { modes: [] } })
    expect(await ui.find({ text: /auto on · \/auto to turn off/ })).toBeDefined()

    await clock.advance(4000)
    expect(await ui.find({ text: /auto on/ })).toBeUndefined()
    await ui.unmount()
  })
  test('a +name in the draft: a request line above the prompt, beside other bands; a plain name draws none', async ($, on) => {
    mock.clock(on)
    on('session.start', ($, e) => ({ cwd: e.cwd }))
    on('command.register', ($, e) => ({ value: { command: e.name } }))
    on('ui.status', () => ({ value: undefined }))
    on('store.get', () => ({ value: undefined }))
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return h(Text, null, 'other band')
    })
    on('prompt.change', ($, e) => ({ text: e.text })) // stands in for core, which echoes the box
    await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
    await $.prompt.change({ text: '+fable ile çöz', cursor: 14, origin: { kind: 'history' } })
    const props = { hasSurvey: false, isWorking: false, bodyColumns: 160 }
    const band = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'terminal', component: 'AbovePrompt', props })
    expect(await band.find({ text: /Fable 5\.2 requested for this turn/ })).toBeDefined()
    expect(await band.find({ text: /other band/ })).toBeDefined()
    await band.unmount()

    await $.prompt.change({ text: 'fable ile çöz', cursor: 13, origin: { kind: 'history' } })
    const plain = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'terminal', component: 'AbovePrompt', props })
    expect(await plain.find({ text: /requested for this turn/ })).toBeUndefined()
    await plain.unmount()
  })
  test('desktop: the label goes into the AbovePrompt band beside other bands, not SessionMode; terminal keeps SessionMode', async ($, on) => {
    mock.clock(on)
    on('session.start', ($, e) => ({ cwd: e.cwd }))
    on('command.register', ($, e) => ({ value: { command: e.name } }))
    on('ui.status', () => ({ value: undefined }))
    on('store.get', () => ({ value: undefined }))
    // Stands in for another plugin's band (token-weather): a Box row of Texts, like the real one.
    on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
      const { Box, Text } = $.ui.resolve(e)
      return h(Box, { flexDirection: 'row', paddingX: 1 }, h(Text, null, 'other band'), h(Text, null, ' more'))
    })
    const bandProps = { hasSurvey: false, isWorking: false, bodyColumns: 160 }

    await $.session.start({ surface: null, isInteractive: false, cwd: '/work' })
    const band = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'desktop', component: 'AbovePrompt', props: bandProps })
    expect(await band.find({ text: /auto on/ })).toBeDefined()
    expect(await band.find({ text: /other band/ })).toBeDefined()
    await band.unmount()
    const mode = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'desktop', component: 'SessionMode', props: { modes: [] } })
    expect(await mode.find({ text: /auto on/ })).toBeUndefined()
    await mode.unmount()

    await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
    const terminalBand = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'terminal', component: 'AbovePrompt', props: bandProps })
    expect(await terminalBand.find({ text: /auto on/ })).toBeUndefined()
    await terminalBand.unmount()
  })
  test('desktop: token-weather turned off in the settings, its stale readings do not hide the label', async ($, on) => {
    mock.clock(on)
    on('session.start', ($, e) => ({ cwd: e.cwd }))
    on('command.register', ($, e) => ({ value: { command: e.name } }))
    on('ui.status', () => ({ value: undefined }))
    on('store.get', () => ({ value: undefined }))
    let weatherEnabled = true
    on('settings.read', () => ({ value: { enabledPlugins: { 'token-weather@anqarium': weatherEnabled } } }))
    // The readings token-weather wrote before it was turned off stay in the session state.
    on('state.get', ($, e, next) =>
      e.plugin === 'token-weather' ? { value: { value: [{ tokens: 1, window: 10, percent: 10 }], version: 1 } } : next(e))
    const bandProps = { hasSurvey: false, isWorking: false, bodyColumns: 160 }

    await $.session.start({ surface: null, isInteractive: false, cwd: '/work' })
    const drawn = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'desktop', component: 'AbovePrompt', props: bandProps })
    expect(await drawn.find({ text: /auto on/ })).toBeUndefined() // token-weather draws it
    await drawn.unmount()

    weatherEnabled = false
    await $.session.start({ surface: null, isInteractive: false, cwd: '/work' })
    const band = await $.ui.mount({ plugin: 'auto-model-effort', surface: 'desktop', component: 'AbovePrompt', props: bandProps })
    expect(await band.find({ text: /auto on/ })).toBeDefined()
    await band.unmount()
  })
})
