// Runs src/worker.ts's activate(orca) over a mock host that answers the appearance calls.
import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import { DEFAULT_FAVORITES, PRESETS, adjustLightness, contrast, lightFrameColor, mix, oklabDistance } from './colors'
import { CALM_APPLIED, V1_APPLIED, appearanceOf, fullName, lightFrameOf, windowLibrary } from './palettes'
import {
  INITIAL,
  MODE_WATCH,
  answered,
  modeAnswered,
  modeSent,
  modeToSend,
  press,
  themeSeen,
  withTint,
  type ModeWatch,
  type ViewState
} from './panel-view'
import type { TintState } from './protocol'
import { TAB_BAR_MIN_STEP, blendAppearance, buildAppearance, type Mode } from './theme'
import * as main from './worker'

type Host = ReturnType<typeof mockHost>
type ApplyParams = { expectedRevision: string; app: string; terminal: string }
type ListedWorkspace = { id: string; kind: 'worktree'; name: string; path: string; branch: string; hostId: null }
type StatusParams = { id: string; text?: string; tone?: string; tooltip?: string; visible?: boolean }
type Context = { workspaceId?: string; branch: string; displayName: string; terminals: [] }

const BASE_APP = buildAppearance(null).app

/** Orca's appearance revisions are 64 hex digits. */
const rev = (n: number): string => n.toString(16).padStart(64, '0')

function workspace(workspaceId?: string, displayName = 'orca-plugin-root'): Context {
  return { ...(workspaceId ? { workspaceId } : {}), branch: 'main', displayName, terminals: [] }
}

/**
 * A host whose appearance revision rises with each apply. `failApply` may throw before an
 * apply (attempts count from 1, after the mount). Orca hands a new subscriber the current
 * context, which this host answers with `initial`.
 */
function setup(options: {
  /** The worker module; a wrapper of src/worker.ts changes what the worker sees of Orca. */
  module?: typeof main
  /** As `module`, on host API 1.10: the mount applies once. */
  wrapped?: typeof main
  colors?: Record<string, string>
  favorites?: unknown[]
  /** Other storage keys, for example the move keys `deepColors`, `calmColors` and `officialColors`. */
  keys?: Record<string, unknown>
  initial?: Context | null
  failApply?: (attempt: number) => void
  /** What `workspace.list` answers (D44); with no value the host does not have the method. */
  list?: () => { workspaces: ListedWorkspace[]; truncated: boolean }
  /** Milliseconds each `appearance.apply` takes before Orca answers; 0 answers at once. */
  applyDelay?: number
  /** Milliseconds each `storage.get` of the worker takes after the mount; 0 answers at once. */
  readDelay?: number
  /**
   * The themes of a fade (D36) for the default module: 1 (no fade) unless a test of the fade
   * asks for `main.FADE_STEPS`, so the older tests count one apply per paint.
   */
  fadeSteps?: number
}) {
  let revision = 1
  let attempt = 0
  let mounted = false
  const base = options.module ?? options.wrapped ?? fading(options.fadeSteps ?? 1)
  const module = options.readDelay ? slowReads(base, () => (mounted ? (options.readDelay ?? 0) : 0)) : base
  const host = mockHost({
    storage: Object.fromEntries(
      Object.entries({ ...options.keys, colors: options.colors, favorites: options.favorites }).filter(
        ([, value]) => value
      )
    ) as Record<string, never>,
    results: {
      'workspace.readContext': () => options.initial ?? null,
      'commands.run': () => ({ ran: true }),
      ...(options.list ? { 'workspace.list': options.list } : {}),
      'appearance.read': () => ({ revision: rev(revision) }),
      'appearance.apply': () => {
        if (mounted) {
          attempt += 1
          options.failApply?.(attempt)
        }
        revision += 1
        const answer = { revision: rev(revision), themeId: 'plugin:tint', mode: 'dark', delivery: 'published' }
        return options.applyDelay ? new Promise((resolve) => setTimeout(() => resolve(answer), options.applyDelay)) : answer
      }
    }
  })
  return {
    host,
    /** A change of Orca's appearance settings outside Tint, as the user's light or dark pick. */
    outside() {
      revision += 1
    },
    async mount() {
      const worker = await mountWorker(module, { host })
      // Settles the first delivery of the current context; the same context again applies nothing.
      await worker.emit('workspace.changed', { context: options.initial ?? null })
      // With `selectMode` (a wrapper module here) Tint publishes both modes, else only the stored mode (D34).
      assert.equal(host.callsOf('appearance.apply').length, options.module ? 2 : 1, 'the mount applies once per mode it publishes')
      // A command waits for the start work (first favorites, the D16 move); tint.copy changes nothing.
      await worker.command('tint.copy')
      mounted = true
      const start = host.calls.length
      return { worker, after: () => host.calls.slice(start) }
    }
  }
}

const API_1_10 = { major: 1, minor: 10 }

/**
 * The worker module on host API 1.10 (or `api()`) with `steps` themes per fade (D36); 1 turns the fade off. The
 * version is pinned, because the test host reports the one of the installed Orca (1.11 since Orca
 * 1.4.328), where Tint tries `selectMode` first, which no Orca release takes yet; `onOrca` tests that.
 */
function fading(steps: number, api: () => unknown = () => API_1_10): typeof main {
  return {
    ...main,
    default: (orca: Parameters<typeof main.default>[0]) =>
      main.start(Object.create(orca, { api: { value: api() } }) as typeof orca, steps)
  } as typeof main
}

/** `module` with each `storage.get` of the worker answered after `delay()` milliseconds. */
function slowReads(module: typeof main, delay: () => number): typeof main {
  return {
    ...module,
    default(orca: Parameters<typeof main.default>[0]) {
      const storage = Object.create(orca.storage) as typeof orca.storage
      const get = orca.storage.get.bind(orca.storage)
      Object.defineProperty(storage, 'get', {
        value: async (key: string) => {
          const ms = delay()
          if (ms > 0) {
            await new Promise((resolve) => setTimeout(resolve, ms))
          }
          return get(key)
        }
      })
      return module.default(Object.create(orca, { storage: { value: storage } }) as typeof orca)
    }
  } as typeof main
}

/** The worker module with no fade and `list` as Orca's answer to `workspace.list`, past the mock host. */
function listing(list: () => Promise<unknown>, api?: () => unknown): typeof main {
  const base = fading(1, api)
  return {
    ...base,
    default(orca: Parameters<typeof main.default>[0]) {
      const host = Object.create(orca.host) as typeof orca.host
      const call = orca.host.call.bind(orca.host) as (method: string, params?: unknown) => Promise<unknown>
      Object.defineProperty(host, 'call', {
        value: (method: string, params?: unknown) => (method === 'workspace.list' ? list() : call(method, params))
      })
      return base.default(Object.create(orca, { host: { value: host } }) as typeof orca)
    }
  } as typeof main
}

/** Runs `work` while `Math.random` gives `values` one after the other, the last one again at the end. */
async function withRandom<T>(values: readonly number[], work: () => Promise<T>): Promise<T> {
  const original = Math.random
  let index = 0
  Math.random = () => values[Math.min(index++, values.length - 1)]
  try {
    return await work()
  } finally {
    Math.random = original
  }
}

function only<T>(calls: readonly { method: string; params: unknown }[], method: string): T[] {
  return calls.filter((call) => call.method === method).map((call) => call.params as T)
}

/** The `base` of an apply's app theme: `light` or `dark`. */
function baseOf(params: ApplyParams): string {
  return (JSON.parse(params.app) as { base: string }).base
}

/**
 * The dark applies among `calls`. On host API 1.10 each paint applies only the theme of the stored
 * mode (`dark` by default, D34), so these are the applies of the stored mode.
 */
function darkApplies(calls: readonly { method: string; params: unknown }[]): ApplyParams[] {
  return only<ApplyParams>(calls, 'appearance.apply').filter((params) => baseOf(params) === 'dark')
}

function tokensOf(params: ApplyParams): Record<string, string> {
  return (JSON.parse(params.app) as { tokens: Record<string, string> }).tokens
}

/** The log lines of `worker` but the one line of each apply Orca took (D34). */
function problems(worker: { logs: readonly unknown[] }): unknown[] {
  return worker.logs.filter((line) => !String(line).startsWith(main.APPLY_LOG) && !String(line).startsWith(main.PAINT_LOG))
}

/** The mock host records no refused call; then the worker stops. */
async function finish(worker: { refusals: readonly unknown[]; deactivate(): Promise<void> }): Promise<void> {
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
}

/** The status bar item of a workspace with no color, or with no active workspace (D14). */
const NO_COLOR_STATUS: StatusParams = {
  id: 'color',
  text: '● Tint',
  tone: 'neutral',
  tooltip: 'Tint: no color. Click to open the Tint panel.',
  visible: true
}

function lastStatus(host: Host): StatusParams {
  const calls = host.callsOf('statusBar.update') as StatusParams[]
  return calls[calls.length - 1]
}

test('host API 1.10: a workspace with a saved color gets only the stored mode, one apply at a fresh read revision (D34)', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' } })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  const appearanceCalls = after().filter((call) => call.method.startsWith('appearance.'))
  assert.deepEqual(
    appearanceCalls.map((call) => call.method),
    ['appearance.read', 'appearance.apply']
  )
  const [dark] = only<ApplyParams>(appearanceCalls, 'appearance.apply')
  assert.equal(baseOf(dark), 'dark')
  assert.equal(dark.expectedRevision, rev(2))
  assert.equal(dark.app, appearanceOf('#44419a', 'dark').app)
  assert.equal(dark.terminal, appearanceOf('#44419a', 'dark').terminal)
  assert.equal(tokensOf(dark)['--tab-bar'], '#44419a')
  assert.ok(!('selectMode' in dark), 'host API 1.10 gets no selectMode')
  assert.deepEqual(lastStatus(host), {
    id: 'color',
    text: '● Indigo',
    tone: 'accent',
    tooltip: 'Tint: Indigo. Click to open the Tint panel.',
    visible: true
  })
  await finish(worker)
})

test('no saved color, a null context and no workspace id get the base theme', async () => {
  for (const context of [workspace('ws-b'), null, workspace()]) {
    const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
    const { worker, after } = await mount()
    await worker.emit('workspace.changed', { context })
    const applies = darkApplies(after())
    assert.equal(applies.length, 1)
    assert.equal(applies[0].app, BASE_APP)
    assert.deepEqual(lastStatus(host), NO_COLOR_STATUS)
    await finish(worker)
  }
})

test('the same appearance twice is applied once', async () => {
  const { mount } = setup({ colors: { 'ws-a': '#44419a' } })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(darkApplies(after()).length, 1)
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(darkApplies(after()).length, 3)
  await finish(worker)
})

test('a conflict reads the revision again and applies once more', async () => {
  const { mount } = setup({
    colors: { 'ws-a': '#44419a' },
    failApply: (attempt) => {
      if (attempt === 1) throw hostError('conflict', 'stale revision')
    }
  })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(
    after()
      .filter((call) => call.method.startsWith('appearance.'))
      .map((call) => call.method),
    ['appearance.read', 'appearance.apply', 'appearance.read', 'appearance.apply']
  )
  assert.equal(darkApplies(after()).length, 2, 'the refused apply and the one Orca took')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('another error writes one log line, the apply is tried once more, and the next event still works', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
    failApply: (attempt) => {
      if (attempt === 1) throw hostError('action_failed', 'renderer gone')
    }
  })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(problems(worker).length, 1)
  let applies = darkApplies(after())
  assert.equal(applies.length, 2, 'the failed apply and its second try')
  assert.equal(tokensOf(applies[1])['--tab-bar'], '#44419a')
  assert.equal(lastStatus(host).text, '● Indigo')
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  applies = darkApplies(after())
  assert.equal(applies.length, 3)
  assert.equal(tokensOf(applies[2])['--tab-bar'], '#ff6600')
  assert.equal(problems(worker).length, 1)
  await finish(worker)
})

test('a color that is no preset shows its hex value in the status bar', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#123456' } })
  const { worker } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(lastStatus(host).text, '● #123456')
  assert.equal(lastStatus(host).tooltip, 'Tint: #123456. Click to open the Tint panel.')
  assert.equal(lastStatus(host).visible, true)
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.deepEqual(lastStatus(host), NO_COLOR_STATUS)
  await finish(worker)
})

test('on first start the favorites hold the 8 presets', async () => {
  const { host, mount } = setup({ initial: workspace('ws-a') })
  const { worker } = await mount()
  assert.deepEqual(host.data().storage.favorites, DEFAULT_FAVORITES)
  assert.deepEqual(
    DEFAULT_FAVORITES,
    PRESETS.map(({ name, hex }) => ({ name, hex }))
  )
  await finish(worker)

  // Favorites the owner already has stay as they are.
  const mine = [{ name: 'Mine', hex: '#ff6600' }, null, null, null, null, null, null, null]
  const kept = setup({ initial: workspace('ws-a'), favorites: mine })
  const other = await kept.mount()
  assert.deepEqual(kept.host.data().storage.favorites, mine)
  await finish(other.worker)
})

test('tint.favorite.3 stores Forest for the active workspace and applies it', async () => {
  const active = workspace('ws-a', 'orca-plugin-root')
  const { host, mount } = setup({ initial: active })
  const { worker, after } = await mount()
  const line = await worker.command('tint.favorite.3')
  assert.equal(line, 'Tint: orca-plugin-root is now Forest.')
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#2b6a3a' })
  const applies = darkApplies(after())
  assert.equal(applies.length, 1)
  assert.equal(tokensOf(applies[0])['--tab-bar'], '#2b6a3a')
  assert.equal(lastStatus(host).text, '● Forest')
  await finish(worker)
})

test('every favorite command stores the color of its slot', async () => {
  const favorites = [...DEFAULT_FAVORITES]
  favorites[7] = { name: 'Orange', hex: '#ff6600' }
  const { host, mount } = setup({ initial: workspace('ws-a'), favorites })
  const { worker } = await mount()
  for (let slot = 1; slot <= 8; slot += 1) {
    const line = await worker.command(`tint.favorite.${slot}`)
    assert.equal(line, `Tint: orca-plugin-root is now ${favorites[slot - 1]?.name}.`)
    assert.deepEqual(host.data().storage.colors, { 'ws-a': favorites[slot - 1]?.hex ?? '' })
  }
  assert.equal(lastStatus(host).text, '● Orange')
  await finish(worker)
})

test('an empty favorite slot changes nothing and says so', async () => {
  const favorites = [...DEFAULT_FAVORITES]
  favorites[3] = null
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a'), favorites })
  const { worker, after } = await mount()
  const before = worker.posts.length
  assert.equal(await worker.command('tint.favorite.4'), 'Tint: favorite 4 is empty.')
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#44419a' })
  assert.equal(darkApplies(after()).length, 0)
  assert.equal(worker.posts.length, before)
  await finish(worker)
})

test('tint.random stores a library color or any other color, never the present one, that Orca keeps (D39)', async () => {
  const pairs = [
    ['--tab-inactive', '--tab-inactive-foreground'],
    ['--tab-inactive', '--tab-active-foreground'],
    ['--tab-active', '--tab-active-foreground'],
    ['--worktree-sidebar', '--worktree-sidebar-foreground'],
    ['--worktree-sidebar-active', '--worktree-sidebar-foreground'],
    ['--worktree-sidebar-accent', '--worktree-sidebar-accent-foreground']
  ]
  const library = new Map(windowLibrary().map((color) => [color.applied, fullName(color)]))
  const seen = new Set<string>()
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  let present = '#44419a'
  let named = 0
  for (let i = 0; i < 200; i += 1) {
    const line = await worker.command('tint.random')
    const stored = (host.data().storage.colors as Record<string, string>)['ws-a']
    assert.match(stored, /^#[0-9a-f]{6}$/)
    assert.notEqual(stored, present)
    // A library color shows its name, any other color its hex value.
    const label = library.get(stored) ?? stored
    assert.equal(line, `Tint: orca-plugin-root is now ${label}.`)
    assert.equal(lastStatus(host).text, `● ${label}`)
    named += library.has(stored) ? 1 : 0
    seen.add(stored)
    const applies = darkApplies(after())
    const tokens = tokensOf(applies[applies.length - 1])
    // The tab bar stays the color, the inactive tabs are clear of it (D42), and every pair Orca
    // checks reaches 4.5 (D3).
    assert.equal(tokens['--tab-bar'], stored)
    const inactive = tokens['--tab-inactive']
    assert.ok(oklabDistance(stored, inactive) >= TAB_BAR_MIN_STEP, `${stored} inactive tab ${inactive}`)
    for (const [surface, text] of pairs) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${stored} ${surface} ${text}`)
    }
    assert.ok(
      contrast(tokens['--tab-inactive-foreground'], mix(inactive, '#ffffff', 0.7)) < 1.6,
      `${stored} tab text near its start mix`
    )
    // The frame surface keeps its full 30% (D4), or less where the muted text needs it (D42).
    const full = mix('#2a2a2a', stored, 0.3)
    if (contrast(full, tokens['--muted-foreground']) >= 4.5) {
      assert.equal(tokens['--worktree-sidebar'], full, `${stored} frame`)
    }
    assert.ok(contrast(tokens['--worktree-sidebar'], tokens['--muted-foreground']) >= 4.5, `${stored} muted text`)
    present = stored
  }
  assert.ok(seen.size > 30, `${seen.size} different colors in 200 picks`)
  assert.ok(named > 50 && named < 150, `${named} library colors in 200 picks`)
  await finish(worker)
})

test('tint.randomFavorite stores a filled slot that differs from the present color', async () => {
  const favorites = [
    { name: 'Indigo', hex: '#44419a' },
    null,
    { name: 'Orange', hex: '#ff6600' },
    null,
    { name: 'Teal', hex: '#0b6e6e' },
    null,
    null,
    null
  ]
  for (let i = 0; i < 20; i += 1) {
    const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a'), favorites })
    const { worker } = await mount()
    const line = await worker.command('tint.randomFavorite')
    const stored = (host.data().storage.colors as Record<string, string>)['ws-a']
    assert.ok(['#ff6600', '#0b6e6e'].includes(stored), stored)
    assert.match(String(line), /^Tint: orca-plugin-root is now (Orange|Teal)\.$/)
    await finish(worker)
  }

  const only1 = setup({
    colors: { 'ws-a': '#44419a' },
    initial: workspace('ws-a'),
    favorites: [{ name: 'Indigo', hex: '#44419a' }, null, null, null, null, null, null, null]
  })
  const { worker, after } = await only1.mount()
  assert.equal(await worker.command('tint.randomFavorite'), 'Tint: no favorite differs from the present color.')
  assert.deepEqual(only1.host.data().storage.colors, { 'ws-a': '#44419a' })
  assert.equal(darkApplies(after()).length, 0)
  await finish(worker)
})

test('tint.saveFavorite fills the first empty slot, else slot 8', async () => {
  const seven = [...DEFAULT_FAVORITES.slice(0, 7), null]
  const { host, mount } = setup({ colors: { 'ws-a': '#ff6600' }, initial: workspace('ws-a'), favorites: seven })
  const { worker } = await mount()
  const before = worker.posts.length
  assert.equal(await worker.command('tint.saveFavorite'), 'Tint: saved #ff6600 as favorite 8.')
  assert.deepEqual(host.data().storage.favorites, [...DEFAULT_FAVORITES.slice(0, 7), { name: '#ff6600', hex: '#ff6600' }])
  assert.equal(worker.posts.length, before + 1)
  await finish(worker)

  const full = setup({ colors: { 'ws-a': '#ff6600' }, initial: workspace('ws-a') })
  const second = await full.mount()
  assert.equal(await second.worker.command('tint.saveFavorite'), 'Tint: saved #ff6600 as favorite 8.')
  assert.deepEqual(full.host.data().storage.favorites, [
    ...DEFAULT_FAVORITES.slice(0, 7),
    { name: '#ff6600', hex: '#ff6600' }
  ])
  await finish(second.worker)

  const gap = [...DEFAULT_FAVORITES]
  gap[2] = null
  const preset = setup({ colors: { 'ws-a': '#8b2b42' }, initial: workspace('ws-a'), favorites: gap })
  const third = await preset.mount()
  assert.equal(await third.worker.command('tint.saveFavorite'), 'Tint: saved Crimson as favorite 3.')
  assert.deepEqual((preset.host.data().storage.favorites as unknown[])[2], { name: 'Crimson', hex: '#8b2b42' })
  await finish(third.worker)

  const none = setup({ initial: workspace('ws-a') })
  const fourth = await none.mount()
  assert.equal(await fourth.worker.command('tint.saveFavorite'), 'Tint: orca-plugin-root has no color to save.')
  assert.deepEqual(none.host.data().storage.favorites, DEFAULT_FAVORITES)
  await finish(fourth.worker)

  // A library color is saved with its library name.
  const mauve = windowLibrary()[0]
  const library = setup({ colors: { 'ws-a': mauve.applied }, initial: workspace('ws-a'), favorites: gap })
  const fifth = await library.mount()
  assert.equal(await fifth.worker.command('tint.saveFavorite'), 'Tint: saved Catppuccin Mauve as favorite 3.')
  assert.deepEqual((library.host.data().storage.favorites as unknown[])[2], {
    name: 'Catppuccin Mauve',
    hex: mauve.applied
  })
  await finish(fifth.worker)
})

test('tint.darken and tint.lighten move the color by 10% and apply it', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#808080' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  assert.equal(await worker.command('tint.darken'), 'Tint: orca-plugin-root is now #676767.')
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#676767' })
  let applies = darkApplies(after())
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#676767')
  // 10 points of lightness up from #676767, then again (HSL rounding gives #818181, not #808080).
  assert.equal(await worker.command('tint.lighten'), 'Tint: orca-plugin-root is now #818181.')
  assert.equal(await worker.command('tint.lighten'), `Tint: orca-plugin-root is now ${adjustLightness('#818181', 0.1)}.`)
  applies = darkApplies(after())
  assert.equal(applies.length, 3)
  assert.equal(tokensOf(applies[2])['--tab-bar'], adjustLightness('#818181', 0.1))
  await finish(worker)

  const plain = setup({ initial: workspace('ws-a') })
  const other = await plain.mount()
  assert.equal(await other.worker.command('tint.darken'), 'Tint: orca-plugin-root has no color to darken.')
  assert.equal(await other.worker.command('tint.lighten'), 'Tint: orca-plugin-root has no color to lighten.')
  assert.equal(darkApplies(other.after()).length, 0)
  assert.equal(plain.host.data().storage.colors, undefined)
  await finish(other.worker)
})

test('tint.copy answers the hex and changes nothing', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#ff6600' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  assert.equal(await worker.command('tint.copy'), 'Tint: the color of orca-plugin-root is #ff6600.')
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#ff6600' })
  assert.equal(darkApplies(after()).length, 0)
  await worker.command('tint.clear')
  assert.equal(await worker.command('tint.copy'), 'Tint: orca-plugin-root has no color.')
  await finish(worker)
})

test('tint.clearAll empties colors and applies the base theme', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#0b6e6e' },
    initial: workspace('ws-a')
  })
  const { worker, after } = await mount()
  assert.equal(await worker.command('tint.clearAll'), 'Tint: every workspace has no color now.')
  assert.deepEqual(host.data().storage.colors, {})
  const applies = darkApplies(after())
  assert.equal(applies.length, 1)
  assert.equal(applies[0].app, BASE_APP)
  assert.deepEqual(lastStatus(host), NO_COLOR_STATUS)
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.equal(darkApplies(after()).length, 1)
  await finish(worker)
})

test('tint.clearAll empties colors with no active workspace', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: null })
  const { worker } = await mount()
  assert.equal(await worker.command('tint.clearAll'), 'Tint: every workspace has no color now.')
  assert.deepEqual(host.data().storage.colors, {})
  await finish(worker)
})

test('tint.clear removes the color and applies the base theme', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#0b6e6e' },
    initial: workspace('ws-a')
  })
  const { worker, after } = await mount()
  const line = await worker.command('tint.clear')
  assert.equal(line, 'Tint: orca-plugin-root has no color now.')
  assert.deepEqual(host.data().storage.colors, { 'ws-b': '#0b6e6e' })
  const applies = darkApplies(after())
  assert.equal(applies.length, 1)
  assert.equal(applies[0].app, BASE_APP)
  assert.deepEqual(lastStatus(host), NO_COLOR_STATUS)
  await finish(worker)
})

test('with no active workspace each command changes nothing', async () => {
  const ids = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `tint.favorite.${slot}`),
    'tint.random',
    'tint.randomFavorite',
    'tint.saveFavorite',
    'tint.darken',
    'tint.lighten',
    'tint.copy',
    'tint.clear'
  ]
  for (const initial of [null, workspace()]) {
    const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial })
    const { worker, after } = await mount()
    for (const id of ids) {
      assert.equal(await worker.command(id), 'Tint: no workspace is active.')
    }
    assert.deepEqual(host.data().storage.colors, { 'ws-a': '#44419a' })
    assert.equal(darkApplies(after()).length, 0)
    await finish(worker)
  }
})

test('two conflicts in a row stop a try with one log line; the stored mode gets one more try', async () => {
  const { mount } = setup({
    colors: { 'ws-a': '#44419a' },
    failApply: () => {
      throw hostError('conflict', 'stale revision')
    }
  })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(only(after(), 'appearance.apply').length, 4)
  assert.equal(problems(worker).length, 2)
  await finish(worker)
})

test('a failed apply leaves the status bar as it was', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a' },
    failApply: () => {
      throw hostError('action_failed', 'renderer gone')
    }
  })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(only(after(), 'statusBar.update').length, 0)
  assert.deepEqual(lastStatus(host), NO_COLOR_STATUS, 'the mount shows the no color item')
  await finish(worker)
})

test('an event with the same color updates neither the window nor the status bar', async () => {
  const { mount } = setup({ colors: { 'ws-a': '#44419a' } })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(darkApplies(after()).length, 1)
  assert.equal(only(after(), 'statusBar.update').length, 1)
  await finish(worker)
})

test('a saved value that is not a hex color gets the base theme and no error', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': 'blue', 'ws-b': '#0B6E6E' }, initial: workspace('ws-c') })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(darkApplies(after()).length, 0)
  assert.deepEqual(lastStatus(host), NO_COLOR_STATUS)
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  const applies = darkApplies(after())
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#0b6e6e')
  assert.equal(lastStatus(host).text, '● Teal')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('a command that ends after a switch paints the workspace that is active now', async () => {
  const { host, mount } = setup({ colors: { 'ws-b': '#0b6e6e' }, initial: workspace('ws-a') })
  const { worker } = await mount()
  const command = worker.command('tint.favorite.1')
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.equal(await command, 'Tint: orca-plugin-root is now Indigo.')
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#44419a', 'ws-b': '#0b6e6e' })
  const applies = darkApplies(host.calls)
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#0b6e6e')
  assert.equal(lastStatus(host).text, '● Teal')
  await finish(worker)
})

// The status bar item opens and closes the right sidebar (milestone Status bar click opens the
// sidebar, D14). The manifest item `color` names this command; the mock host has no click.

test('tint.showPanel toggles the right sidebar with one commands.run call', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  assert.equal(await worker.command('tint.showPanel'), undefined)
  assert.deepEqual(only(after(), 'commands.run'), [{ action: 'sidebar.right.toggle' }])
  assert.deepEqual(
    after().map((call) => call.method),
    ['commands.run'],
    'it changes no color and no status'
  )
  assert.equal(host.callsOf('commands.run').length, 1)
  await finish(worker)
})

test('tint.showPanel logs a refused toggle and answers one line', async () => {
  const { host, mount } = setup({ initial: workspace('ws-a') })
  const { worker } = await mount()
  host.respond('commands.run', () => {
    throw hostError('action_failed', 'window gone')
  })
  assert.equal(await worker.command('tint.showPanel'), 'Tint: could not open the right sidebar.')
  assert.equal(problems(worker).length, 1)
  await finish(worker)
})

test('the status bar item stays visible with no color and with no active workspace', async () => {
  for (const initial of [workspace('ws-b'), null]) {
    const { host, mount } = setup({ initial })
    const { worker } = await mount()
    assert.deepEqual(lastStatus(host), NO_COLOR_STATUS)
    await finish(worker)
  }
})

// The panel requests and the tint.changed posts (milestone Custom hex panel).

type Post = { event: string; payload?: unknown; panel?: string }

function changes(posts: readonly Post[]): unknown[] {
  return posts.filter((post) => post.event === 'tint.changed').map((post) => post.payload)
}

const INDIGO_A = {
  workspaceId: 'ws-a',
  workspaceName: 'orca-plugin-root',
  color: '#44419a',
  colorName: 'Indigo',
  favorites: DEFAULT_FAVORITES,
  mode: 'dark' as const
}
const NONE = {
  workspaceId: null,
  workspaceName: null,
  color: null,
  colorName: null,
  favorites: DEFAULT_FAVORITES,
  mode: 'dark' as const
}

test('tint.state answers the color of the active workspace, or no workspace', async () => {
  const colored = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const a = await colored.mount()
  assert.deepEqual(await a.worker.request('tint.state'), INDIGO_A)
  await finish(a.worker)

  const plain = setup({ initial: workspace('ws-b', 'other') })
  const b = await plain.mount()
  assert.deepEqual(await b.worker.request('tint.state'), {
    workspaceId: 'ws-b',
    workspaceName: 'other',
    color: null,
    colorName: null,
    favorites: DEFAULT_FAVORITES,
    mode: 'dark'
  })
  await finish(b.worker)

  for (const initial of [null, workspace()]) {
    const empty = setup({ colors: { 'ws-a': '#44419a' }, initial })
    const c = await empty.mount()
    assert.deepEqual(await c.worker.request('tint.state'), NONE)
    await finish(c.worker)
  }
})

test('tint.set stores the typed hex value, applies it and posts the new state', async () => {
  const { host, mount } = setup({ initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const before = worker.posts.length
  for (const [input, hex] of [
    ['1a6e9c', '#1a6e9c'],
    ['FF6600', '#ff6600'],
    ['#abc', '#aabbcc']
  ]) {
    const state = await worker.request('tint.set', { hex: input })
    assert.equal(state.color, hex)
    assert.deepEqual(host.data().storage.colors, { 'ws-a': hex })
  }
  const applies = darkApplies(after())
  assert.equal(applies.length, 3)
  assert.equal(tokensOf(applies[1])['--tab-bar'], '#ff6600')
  assert.deepEqual(changes(worker.posts.slice(before)), [
    { ...INDIGO_A, color: '#1a6e9c', colorName: 'Ocean' },
    { ...INDIGO_A, color: '#ff6600', colorName: null },
    { ...INDIGO_A, color: '#aabbcc', colorName: null }
  ])
  assert.equal(lastStatus(host).text, '● #aabbcc')
  await finish(worker)
})

test('a library swatch applies the official palette color; a favorite, a custom hex and Lighten apply as they are (D15, D38)', async () => {
  const mauve = '#8839ef'
  const favorites = [...DEFAULT_FAVORITES]
  favorites[0] = { name: 'Pale', hex: '#cba6f7' }
  const { host, mount } = setup({ initial: workspace('ws-a'), favorites })
  const { worker, after } = await mount()
  // The panel sends the applied color of Catppuccin Mauve: its official deep value, named by the library.
  const library = await worker.request('tint.set', { hex: mauve })
  assert.equal(library.color, mauve)
  assert.equal(library.colorName, 'Catppuccin Mauve')
  let applies = darkApplies(after())
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], mauve)
  assert.equal(lastStatus(host).text, '● Catppuccin Mauve')
  // A favorite with a pale color is applied unchanged.
  assert.equal(await worker.command('tint.favorite.1'), 'Tint: orca-plugin-root is now Pale.')
  applies = darkApplies(after())
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#cba6f7')
  // A very pale custom hex is applied unchanged.
  const custom = await worker.request('tint.set', { hex: '#ffd0e0' })
  assert.equal(custom.color, '#ffd0e0')
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#ffd0e0' })
  // Lighten gives a color that is no library color, applied unchanged.
  await worker.request('tint.set', { hex: mauve })
  const lighter = await worker.request('tint.lighten')
  assert.equal(lighter.color, adjustLightness(mauve, 0.1))
  assert.equal(lighter.colorName, null)
  applies = darkApplies(after())
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], lighter.color)
  await finish(worker)
})

test('a library light color saved before D15 moves to its official color, saved once (D16, D38)', async () => {
  const mauve = windowLibrary().find((color) => fullName(color) === 'Catppuccin Mauve')!
  assert.equal(mauve.light, '#cba6f7')
  assert.ok(mauve.applied !== mauve.light)
  const { host, mount } = setup({ colors: { 'ws-a': '#cba6f7', 'ws-b': '#ff6600' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  assert.deepEqual(host.data().storage.colors, { 'ws-a': mauve.applied, 'ws-b': '#ff6600' })
  const applies = darkApplies(host.calls)
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], mauve.applied)
  assert.equal(lastStatus(host).text, '● Catppuccin Mauve')
  const sets = host.calls.filter(
    (call) => call.method === 'storage.set' && (call.params as { key?: string } | undefined)?.key === 'colors'
  )
  assert.equal(sets.length, 1, 'the new map is saved once')
  // After the move, a hex set later with a library light value is applied and stored as it is (D15).
  await worker.request('tint.set', { hex: '#cba6f7' })
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#cba6f7', 'ws-b': '#ff6600' })
  const last = darkApplies(after())
  assert.equal(tokensOf(last[last.length - 1])['--tab-bar'], '#cba6f7')
  await finish(worker)
})

test('a saved favorite, preset, custom hex, applied or deep color is applied and stored unchanged (D16)', async () => {
  const favorites = [...DEFAULT_FAVORITES]
  favorites[0] = { name: 'Mine', hex: '#123456' }
  const deep = windowLibrary()[0]
  const colors = { 'ws-a': '#123456', 'ws-b': '#44419a', 'ws-c': '#ff6600', 'ws-d': deep.applied, 'ws-e': deep.deep }
  const { host, mount } = setup({ colors, favorites, initial: workspace('ws-a') })
  const { worker } = await mount()
  assert.deepEqual(host.data().storage.colors, colors)
  assert.deepEqual(host.data().storage.favorites, favorites)
  for (const [id, hex] of Object.entries(colors)) {
    await worker.emit('workspace.changed', { context: workspace(id) })
    const applies = darkApplies(host.calls)
    assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], hex, id)
  }
  assert.equal(lastStatus(host).text, `● ${fullName(deep)}`)
  await finish(worker)
})

test('a color saved by Tint 1.0.0 moves once to its official color and keeps its name (D20, D38)', async () => {
  const mauve = windowLibrary().find((color) => fullName(color) === 'Catppuccin Mauve')!
  const gold = windowLibrary().find((color) => fullName(color) === 'Rosé Pine Gold')!
  assert.equal(V1_APPLIED.get('Catppuccin Mauve'), '#8737ed')
  assert.equal(V1_APPLIED.get('Rosé Pine Gold'), '#9c6200')
  // An install that made the D16 move already: the calm move has a key of its own.
  const colors = { 'ws-a': '#8737ed', 'ws-b': '#9c6200', 'ws-c': '#320d9e', 'ws-d': '#9b1c31', 'ws-e': '#ff6600' }
  const { host, mount } = setup({ colors, keys: { deepColors: true }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const moved = { 'ws-a': mauve.applied, 'ws-b': gold.applied, 'ws-c': '#44419a', 'ws-d': '#8b2b42', 'ws-e': '#ff6600' }
  assert.deepEqual(host.data().storage.colors, moved)
  assert.equal(host.data().storage.calmColors, true)
  assert.equal(host.data().storage.officialColors, true)
  const applies = darkApplies(host.calls)
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], mauve.applied)
  assert.equal(lastStatus(host).text, '● Catppuccin Mauve')
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.equal(lastStatus(host).text, '● Rosé Pine Gold')
  await worker.emit('workspace.changed', { context: workspace('ws-c') })
  assert.equal(lastStatus(host).text, '● Indigo')
  const sets = host.calls.filter(
    (call) => call.method === 'storage.set' && (call.params as { key?: string } | undefined)?.key === 'colors'
  )
  assert.equal(sets.length, 1, 'the new map is saved once')
  // After the move, an old value set later is applied and stored as it is.
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  await worker.request('tint.set', { hex: '#8737ed' })
  assert.equal((host.data().storage.colors as Record<string, string>)['ws-a'], '#8737ed')
  const last = darkApplies(after())
  assert.equal(tokensOf(last[last.length - 1])['--tab-bar'], '#8737ed')
  await finish(worker)
})

test('a library color of Tint 1.0.0 or 1.3.0 moves once to the official color; a color that left and a favorite stay (D38)', async () => {
  // Calm colors of Tint 1.1.0 to 1.3.0: Catppuccin Mauve, and Nord Red, which left the library.
  assert.equal(CALM_APPLIED.get('Catppuccin Mauve'), '#6c50a3')
  assert.equal(CALM_APPLIED.get('Nord Red'), '#9b414c')
  // Colors of Tint 1.0.0: Rosé Pine Gold, and Rosé Pine Pine, which left the library.
  assert.equal(V1_APPLIED.get('Rosé Pine Gold'), '#9c6200')
  assert.equal(V1_APPLIED.get('Rosé Pine Pine'), '#286983')
  const colors = {
    'ws-a': '#6c50a3',
    'ws-b': '#9b414c',
    'ws-c': '#9c6200',
    'ws-d': '#286983',
    'ws-e': '#ff6600',
    'ws-f': '#44419a',
    'ws-g': '#624c83'
  }
  const moved = { ...colors, 'ws-a': '#8839ef', 'ws-c': '#ea9d34' }
  const favorites = [...DEFAULT_FAVORITES]
  favorites[0] = { name: 'Catppuccin Mauve', hex: '#6c50a3' }
  favorites[1] = { name: 'Rosé Pine Gold', hex: '#9c6200' }
  const colorSets = (calls: readonly { method: string; params: unknown }[]): number =>
    calls.filter((call) => call.method === 'storage.set' && (call.params as { key?: string }).key === 'colors').length

  const first = setup({ colors, favorites, initial: workspace('ws-a') })
  const { worker, after } = await first.mount()
  assert.deepEqual(first.host.data().storage.colors, moved)
  assert.deepEqual(first.host.data().storage.favorites, favorites, 'the favorites stay (D25)')
  assert.equal(first.host.data().storage.officialColors, true)
  assert.equal(colorSets(first.host.calls), 1, 'the new map is saved once')
  const applies = darkApplies(first.host.calls)
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#8839ef')
  assert.equal(lastStatus(first.host).text, '● Catppuccin Mauve')
  // After the move, an old calm color set by hand is applied and stored as it is.
  await worker.request('tint.set', { hex: '#6c50a3' })
  const last = darkApplies(after())
  assert.equal(tokensOf(last[last.length - 1])['--tab-bar'], '#6c50a3')
  const { colors: kept, favorites: keptFavorites, ...keys } = first.host.data().storage as Record<string, unknown>
  assert.deepEqual(kept, { ...moved, 'ws-a': '#6c50a3' })
  await finish(worker)

  // A second start with the storage of the first moves nothing.
  const second = setup({
    colors: kept as Record<string, string>,
    favorites: keptFavorites as unknown[],
    keys,
    initial: workspace('ws-a')
  })
  const other = await second.mount()
  assert.deepEqual(second.host.data().storage.colors, kept)
  assert.deepEqual(second.host.data().storage.favorites, favorites)
  assert.equal(colorSets(second.host.calls), 0, 'the second start saves no colors')
  const again = darkApplies(second.host.calls)
  assert.equal(tokensOf(again[again.length - 1])['--tab-bar'], '#6c50a3')
  await finish(other.worker)

  // An install of 1.3.0 made the D16 and D20 moves already: the official move has a key of its own.
  const calm = setup({ colors: { 'ws-a': '#6c50a3' }, keys: { deepColors: true, calmColors: true }, initial: workspace('ws-a') })
  const third = await calm.mount()
  assert.deepEqual(calm.host.data().storage.colors, { 'ws-a': '#8839ef' })
  await finish(third.worker)
})

test('the first paint after an upgrade shows the official color, however the start-up move and the paint interleave (D38)', async () => {
  const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
  const turns = async (count: number): Promise<void> => {
    for (let i = 0; i < count; i += 1) {
      await turn()
    }
  }
  // Each storage call takes one turn, so the paint and the move take their steps side by side.
  const base = fading(1)
  const stepped = {
    ...base,
    default(orca: Parameters<typeof main.default>[0]) {
      const storage = Object.create(orca.storage) as typeof orca.storage
      const get = orca.storage.get.bind(orca.storage)
      const set = orca.storage.set.bind(orca.storage)
      Object.defineProperty(storage, 'get', { value: async (key: string) => (await turn(), get(key)) })
      Object.defineProperty(storage, 'set', { value: async (key: string, value: never) => (await turn(), set(key, value)) })
      return base.default(Object.create(orca, { storage: { value: storage } }) as typeof orca)
    }
  } as typeof main
  // Orca hands the subscriber the context after `delay` turns; the start-up work takes about 20.
  for (let delay = 0; delay <= 24; delay += 1) {
    let revision = 1
    const host = mockHost({
      storage: { colors: { 'ws-a': '#6c50a3' }, deepColors: true, calmColors: true } as unknown as Record<string, never>,
      results: {
        'workspace.readContext': async () => (await turns(delay), workspace('ws-a')),
        'appearance.read': () => ({ revision: rev(revision) }),
        'appearance.apply': () => {
          revision += 1
          return { revision: rev(revision), themeId: 'plugin:tint', mode: 'dark', delivery: 'published' }
        }
      }
    })
    const worker = await mountWorker(stepped, { host })
    await turns(delay + 40)
    const applies = darkApplies(host.calls)
    assert.ok(applies.length > 0, `delay ${delay}: the first paint ran`)
    assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#8839ef', `delay ${delay}`)
    assert.equal(lastStatus(host).text, '● Catppuccin Mauve', `delay ${delay}`)
    assert.deepEqual(host.data().storage.colors, { 'ws-a': '#8839ef' }, `delay ${delay}`)
    await finish(worker)
  }
})

test('an unedited old preset favorite slot moves to the new preset hex; an edited slot keeps its value (D20)', async () => {
  const favorites = [
    { name: 'Indigo', hex: '#320d9e' },
    { name: 'Ocean', hex: '#1a6e9c' },
    { name: 'Forest', hex: '#2b6a3a' },
    { name: 'Plum', hex: '#7b2fa8' },
    { name: 'Rust', hex: '#a3431b' },
    { name: 'My red', hex: '#9b1c31' },
    null,
    { name: 'Indigo', hex: '#123456' }
  ]
  const { host, mount } = setup({ favorites, initial: workspace('ws-a') })
  const { worker } = await mount()
  assert.deepEqual(host.data().storage.favorites, [
    { name: 'Indigo', hex: '#44419a' },
    { name: 'Ocean', hex: '#1a6e9c' },
    { name: 'Forest', hex: '#2b6a3a' },
    { name: 'Plum', hex: '#753c86' },
    { name: 'Rust', hex: '#a3431b' },
    { name: 'My red', hex: '#9b1c31' },
    null,
    { name: 'Indigo', hex: '#123456' }
  ])
  await finish(worker)

  // Once moved, the favorites are not changed again.
  const later = setup({ favorites, keys: { calmColors: true }, initial: workspace('ws-a') })
  const other = await later.mount()
  assert.deepEqual(later.host.data().storage.favorites, favorites)
  await finish(other.worker)
})

test('a saved color that left the library with D43 stays, also in the one-time move, and shows its hex value', async () => {
  // Catppuccin Red left: the official color, and the colors Tint 1.0.0 and 1.3.0 saved for it.
  assert.ok(!windowLibrary().some((color) => fullName(color) === 'Catppuccin Red'))
  assert.equal(V1_APPLIED.get('Catppuccin Red'), '#d10e39')
  assert.equal(CALM_APPLIED.get('Catppuccin Red'), '#9f3e44')
  const colors = { 'ws-a': '#d20f39', 'ws-b': '#d10e39', 'ws-c': '#9f3e44', 'ws-d': '#6c50a3' }
  // No move key: every one-time move runs, and only the calm Catppuccin Mauve moves.
  const { host, mount } = setup({ colors, initial: workspace('ws-a') })
  const { worker } = await mount()
  assert.deepEqual(host.data().storage.colors, { ...colors, 'ws-d': '#8839ef' })
  assert.equal(host.data().storage.officialColors, true)
  const applies = darkApplies(host.calls)
  assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#d20f39')
  assert.equal(lastStatus(host).text, '● #d20f39')
  await finish(worker)
})

test('tint.random and tint.randomFavorite avoid the colors of the other workspaces Orca lists (D44)', async () => {
  const [mauve, sky, lavender] = windowLibrary().map((color) => color.applied)
  const orange = '#ff6600'
  const favorites = [{ name: 'Near orange', hex: '#fb6a08' }, { name: 'Teal', hex: '#0b6e6e' }, null, null, null, null, null, null]
  assert.ok(oklabDistance(orange, '#fb6a08') < 0.06)
  // ws-b has Mauve and ws-c orange; ws-gone has Sky and near teal, but was removed.
  const colors = { 'ws-a': '#44419a', 'ws-b': mauve, 'ws-c': orange, 'ws-gone': sky, 'ws-gone2': '#0c7070' }
  const rows = (ids: string[], truncated = false) => ({
    workspaces: ids.map(
      (id): ListedWorkspace => ({ id, kind: 'worktree', name: id, path: `/repos/${id}`, branch: 'main', hostId: null })
    ),
    truncated
  })
  const all = Object.keys(colors)
  const cases: [string, (() => ReturnType<typeof rows>) | undefined, boolean][] = [
    ['a removed workspace does not count', () => rows(['ws-a', 'ws-b', 'ws-c', 'ws-new']), false],
    ['a call that fails', () => { throw new Error('no list') }, true],
    ['an Orca without the call', undefined, true],
    ['a list that is cut', () => rows(['ws-a', 'ws-b', 'ws-c'], true), true],
    ['every workspace is listed', () => rows(all), true]
  ]
  for (const [name, list, goneCounts] of cases) {
    const { host, mount } = setup({ colors, favorites, list, initial: workspace('ws-a') })
    const { worker } = await mount()
    const stored = () => (host.data().storage.colors as Record<string, string>)['ws-a']
    // The first library color that is free: Mauve is always used, Sky only when ws-gone counts.
    await withRandom([0.2, 0], () => worker.command('tint.random'))
    assert.equal(stored(), goneCounts ? lavender : sky, name)
    // The any-color half skips the orange of ws-c and takes the next value.
    await withRandom([0.5, 0xff6600 / 0x1000000, 0x242352 / 0x1000000], () => worker.request('tint.random'))
    assert.equal(stored(), '#242352', name)
    // Near orange looks like ws-c. When the near teal of ws-gone2 counts too, both favorites are too
    // close, and the pick is the one that is farther from its used color.
    const farther = oklabDistance('#fb6a08', orange) > oklabDistance('#0b6e6e', '#0c7070') ? 'Near orange' : 'Teal'
    const line = await withRandom([0], () => worker.command('tint.randomFavorite'))
    assert.equal(line, `Tint: orca-plugin-root is now ${goneCounts ? farther : 'Teal'}.`, name)
    // The saved colors of the others stay, also the ones of a removed workspace.
    assert.deepEqual(host.data().storage.colors, { ...colors, 'ws-a': stored() }, name)
    assert.deepEqual(problems(worker), [], name)
    await finish(worker)
  }
})

test('a workspace list that never answers, or fails late, does not stop Random or the commands after it (D44)', async () => {
  const [mauve, sky, lavender] = windowLibrary().map((color) => color.applied)
  const late = (): Promise<unknown> =>
    new Promise((_, reject) => setTimeout(() => reject(new Error('too late')), 1200))
  for (const [name, list] of [['never answers', () => new Promise(() => undefined)], ['fails late', late]] as const) {
    const { host, mount } = setup({
      wrapped: listing(list),
      colors: { 'ws-a': '#44419a', 'ws-b': mauve, 'ws-gone': sky },
      initial: workspace('ws-a')
    })
    const { worker } = await mount()
    const start = Date.now()
    const random = withRandom([0.2, 0], () => worker.command('tint.random'))
    const state = worker.request('tint.state')
    const limit = new Promise((_, reject) => setTimeout(() => reject(new Error(`${name}: Tint hangs`)), 3000))
    await Promise.race([Promise.all([random, state]), limit])
    assert.ok(Date.now() - start < 2000, `${name}: about 1 second`)
    // Every saved color counts, as with a list that fails: Mauve and Sky are used.
    assert.equal((host.data().storage.colors as Record<string, string>)['ws-a'], lavender, name)
    assert.equal((await state as TintState).color, lavender, name)
    // The late failure comes now; one that nobody handles would fail this test.
    await new Promise((resolve) => setTimeout(resolve, 400))
    assert.deepEqual(problems(worker), [], name)
    await finish(worker)
  }
})

test('a switch while a command runs: the last post and the answer are the state of the workspace that is active then', async () => {
  const rows = { workspaces: ['ws-a', 'ws-b'].map((id) => ({ id })), truncated: false }
  const slowList = (): Promise<unknown> => new Promise((resolve) => setTimeout(() => resolve(rows), 300))
  const cases: [string, Partial<Parameters<typeof setup>[0]>, number, string, unknown?][] = [
    ['Random waits for the list', { wrapped: listing(slowList) }, 100, 'tint.random'],
    ['a slow apply', { applyDelay: 80 }, 30, 'tint.set', { hex: '#ff6600' }],
    ['slow reads', { readDelay: 10 }, 75, 'tint.darken']
  ]
  for (const [name, more, wait, request, input] of cases) {
    const options = { ...more, colors: { 'ws-a': '#44419a', 'ws-b': '#0b6e6e' }, initial: workspace('ws-a') }
    const { host, mount } = setup(options)
    const { worker } = await mount()
    const answer = worker.request(request as 'tint.random', input as never)
    await new Promise((resolve) => setTimeout(resolve, wait))
    options.initial = workspace('ws-b', 'other')
    await Promise.all([answer, worker.emit('workspace.changed', { context: options.initial })])
    const state = (await answer) as TintState
    const teal = { ...INDIGO_A, workspaceId: 'ws-b', workspaceName: 'other', color: '#0b6e6e', colorName: 'Teal' }
    assert.deepEqual(state, teal, `${name}: the answer`)
    assert.deepEqual(changes(worker.posts).at(-1), teal, `${name}: the last post`)
    // The window shows ws-b, and the change stays with ws-a.
    const applies = darkApplies(host.calls)
    assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], '#0b6e6e', `${name}: the window`)
    assert.equal(lastStatus(host).text, '● Teal', name)
    const colors = host.data().storage.colors as Record<string, string>
    assert.notEqual(colors['ws-a'], '#44419a', `${name}: ws-a has the new color`)
    assert.equal(colors['ws-b'], '#0b6e6e', name)
    await finish(worker)
  }
})

test('every library color applied by tint.random shows its official color as --tab-bar (D38)', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  for (let i = 0; i < 100; i += 1) {
    // Below 0.5: a library color (D39).
    await withRandom([0.2, (i + 0.5) / 100], () => worker.command('tint.random'))
    const stored = (host.data().storage.colors as Record<string, string>)['ws-a']
    const picked = windowLibrary().find((color) => color.applied === stored)
    assert.ok(picked, stored)
    // The official light theme value (D38); only Nord Yellow is darkened.
    assert.equal(stored, fullName(picked) === 'Nord Yellow' ? '#e9c783' : picked.deep)
    const applies = darkApplies(after())
    assert.equal(tokensOf(applies[applies.length - 1])['--tab-bar'], stored)
    assert.equal(lastStatus(host).text, `● ${fullName(picked)}`)
  }
  await finish(worker)
})

test('tint.set with blue fails with invalid_params and changes nothing', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const before = worker.posts.length
  for (const hex of ['blue', '', '#12345']) {
    await assert.rejects(worker.request('tint.set', { hex }), (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'invalid_params')
      return true
    })
  }
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#44419a' })
  assert.equal(after().length, 0)
  assert.equal(worker.posts.length, before)
  await finish(worker)
})

test('tint.random and tint.clear requests do what the commands do', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  // Below 0.5: a library color, shown with its name (D39).
  const random = await withRandom([0.2, 0], () => worker.request('tint.random'))
  const picked = windowLibrary()[0]
  assert.equal(random.color, picked.applied)
  assert.equal(random.colorName, fullName(picked))
  assert.equal(lastStatus(host).text, `● ${fullName(picked)}`)
  assert.deepEqual(host.data().storage.colors, { 'ws-a': random.color })
  // From 0.5 up: any color, shown with its hex value.
  const unnamed = { value: 0x123456 / 0x1000000, line: 'Tint: orca-plugin-root is now #123456.' }
  assert.equal(await withRandom([0.5, unnamed.value], () => worker.command('tint.random')), unnamed.line)
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#123456' })
  assert.equal(lastStatus(host).text, '● #123456')
  await worker.request('tint.clear')
  const other = await withRandom([0.5, unnamed.value], () => worker.request('tint.random'))
  assert.deepEqual(other, { ...INDIGO_A, color: '#123456', colorName: null })
  // A random color that is a preset shows the preset name.
  const preset = await withRandom([0.5, 0x1a6e9c / 0x1000000], () => worker.request('tint.random'))
  assert.equal(preset.color, '#1a6e9c')
  assert.equal(preset.colorName, 'Ocean')
  assert.equal(lastStatus(host).text, '● Ocean')

  const cleared = await worker.request('tint.clear')
  assert.deepEqual(cleared, { ...INDIGO_A, color: null, colorName: null })
  assert.deepEqual(host.data().storage.colors, {})
  const applies = darkApplies(after())
  assert.equal(applies[applies.length - 1].app, BASE_APP)
  await finish(worker)
})

test('tint.darken and tint.lighten requests move the color by 10 points, apply it and answer the state', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#808080' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const before = worker.posts.length
  const darker = await worker.request('tint.darken')
  assert.deepEqual(darker, { ...INDIGO_A, color: '#676767', colorName: null })
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#676767' })
  const lighter = await worker.request('tint.lighten')
  assert.deepEqual(lighter, { ...INDIGO_A, color: '#818181', colorName: null })
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#818181' })
  const applies = darkApplies(after())
  assert.equal(applies.length, 2)
  assert.equal(tokensOf(applies[0])['--tab-bar'], '#676767')
  assert.equal(tokensOf(applies[1])['--tab-bar'], '#818181')
  assert.deepEqual(changes(worker.posts.slice(before)), [darker, lighter])
  await finish(worker)

  const plain = setup({ initial: workspace('ws-a') })
  const other = await plain.mount()
  const none = { ...INDIGO_A, color: null, colorName: null }
  const posted = other.worker.posts.length
  assert.deepEqual(await other.worker.request('tint.darken'), none)
  assert.deepEqual(await other.worker.request('tint.lighten'), none)
  assert.equal(plain.host.data().storage.colors, undefined)
  assert.equal(darkApplies(other.after()).length, 0)
  assert.equal(other.worker.posts.length, posted)
  await finish(other.worker)
})

test('with no active workspace the requests change nothing', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: null })
  const { worker, after } = await mount()
  assert.deepEqual(await worker.request('tint.set', { hex: '#ff6600' }), NONE)
  assert.deepEqual(await worker.request('tint.random'), NONE)
  assert.deepEqual(await worker.request('tint.clear'), NONE)
  assert.deepEqual(await worker.request('tint.darken'), NONE)
  assert.deepEqual(await worker.request('tint.lighten'), NONE)
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#44419a' })
  assert.equal(darkApplies(after()).length, 0)
  await finish(worker)
})

test('the command tint.clear posts tint.changed with color null', async () => {
  const { mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker } = await mount()
  const before = worker.posts.length
  await worker.command('tint.clear')
  assert.deepEqual(changes(worker.posts.slice(before)), [{ ...INDIGO_A, color: null, colorName: null }])
  await worker.command('tint.favorite.1')
  assert.deepEqual(changes(worker.posts.slice(before))[1], INDIGO_A)
  await finish(worker)
})

test('workspace.changed posts the state of the new workspace once', async () => {
  const { mount } = setup({ colors: { 'ws-a': '#44419a' } })
  const { worker } = await mount()
  const before = worker.posts.length
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  // A terminal opens: the same context again posts nothing.
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  await worker.emit('workspace.changed', { context: null })
  assert.deepEqual(changes(worker.posts.slice(before)), [INDIGO_A, NONE])
  await finish(worker)
})

test('tint.editFavorite, tint.emptyFavorite and tint.resetFavorites change the slots and post the state', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#ff6600' }, initial: workspace('ws-a') })
  const { worker } = await mount()
  const before = worker.posts.length
  const edited = await worker.request('tint.editFavorite', { slot: 2, name: ' Orange ', hex: 'FF6600' })
  const expected = [...DEFAULT_FAVORITES]
  expected[1] = { name: 'Orange', hex: '#ff6600' }
  assert.deepEqual(edited.favorites, expected)
  assert.equal(edited.colorName, 'Orange')
  assert.deepEqual(host.data().storage.favorites, expected)
  // The status bar names the color by its new favorite name.
  assert.equal(lastStatus(host).text, '● Orange')

  const emptied = await worker.request('tint.emptyFavorite', { slot: 2 })
  expected[1] = null
  assert.deepEqual(emptied.favorites, expected)
  assert.equal(emptied.colorName, null)
  assert.equal(lastStatus(host).text, '● #ff6600')

  const reset = await worker.request('tint.resetFavorites')
  assert.deepEqual(reset.favorites, DEFAULT_FAVORITES)
  assert.deepEqual(host.data().storage.favorites, DEFAULT_FAVORITES)
  assert.deepEqual(
    changes(worker.posts.slice(before)).map((state) => (state as { favorites: unknown }).favorites),
    [
      [...DEFAULT_FAVORITES.slice(0, 1), { name: 'Orange', hex: '#ff6600' }, ...DEFAULT_FAVORITES.slice(2)],
      [...DEFAULT_FAVORITES.slice(0, 1), null, ...DEFAULT_FAVORITES.slice(2)],
      DEFAULT_FAVORITES
    ]
  )
  assert.deepEqual(host.data().storage.colors, { 'ws-a': '#ff6600' })
  await finish(worker)
})

test('tint.editFavorite refuses a bad hex or slot with invalid_params and changes nothing', async () => {
  const { host, mount } = setup({ initial: workspace('ws-a') })
  const { worker } = await mount()
  for (const input of [
    { slot: 2, name: 'x', hex: 'blue' },
    { slot: 0, name: 'x', hex: '#ffffff' },
    { slot: 9, name: 'x', hex: '#ffffff' },
    { slot: 1.5, name: 'x', hex: '#ffffff' }
  ]) {
    await assert.rejects(worker.request('tint.editFavorite', input), (error: unknown) => {
      assert.equal((error as { code?: string }).code, 'invalid_params')
      return true
    })
  }
  await assert.rejects(worker.request('tint.emptyFavorite', { slot: 9 }))
  assert.deepEqual(host.data().storage.favorites, DEFAULT_FAVORITES)
  await finish(worker)
})

// Follow Orca's mode (D27): both themes on each paint, the stored mode last, `selectMode` when
// Orca takes it.

/** The bases of the applies among `calls`, in order. */
const basesOf = (calls: readonly { method: string; params: unknown }[]): string[] =>
  only<ApplyParams>(calls, 'appearance.apply').map(baseOf)

/**
 * src/worker.ts on an Orca of host API `api` (undefined: no version to read). With `accepts`, Orca
 * takes `selectMode`, as no release does yet (PR stablyai/orca#68880): the wrapper records it and
 * hands the mock host, which refuses the key, the call without it.
 */
function onOrca(api: { major: number; minor: number } | undefined, seen?: unknown[], fadeSteps = 1): typeof main {
  return {
    default(orca: Parameters<typeof main.default>[0]) {
      const host = Object.create(orca.host) as typeof orca.host
      const call = orca.host.call.bind(orca.host) as (method: string, params?: unknown) => Promise<unknown>
      Object.defineProperty(host, 'call', {
        value: (method: string, params?: unknown) => {
          if (seen && method === 'appearance.apply') {
            const { selectMode, ...rest } = params as ApplyParams & { selectMode?: boolean }
            seen.push(selectMode)
            return call(method, rest)
          }
          return call(method, params)
        }
      })
      const wrapped = Object.create(orca, { api: { value: api }, host: { value: host } }) as typeof orca
      return main.start(wrapped, fadeSteps)
    }
  } as typeof main
}

test('host API 1.10: the stored mode light is the only mode applied; storage key mode, dark when unset or not a mode', async () => {
  const lit = setup({ colors: { 'ws-a': '#44419a' }, keys: { mode: 'light' }, initial: workspace('ws-a') })
  const a = await lit.mount()
  assert.deepEqual(basesOf(lit.host.calls), ['light'], 'the mount: light only')
  const [light] = only<ApplyParams>(lit.host.calls, 'appearance.apply')
  assert.equal(light.app, appearanceOf('#44419a', 'light').app)
  assert.deepEqual(await a.worker.request('tint.state'), { ...INDIGO_A, mode: 'light' })
  await a.worker.command('tint.favorite.2')
  assert.deepEqual(basesOf(a.after()), ['light'])
  await finish(a.worker)

  for (const mode of [undefined, 'blue']) {
    const plain = setup({ keys: mode ? { mode } : {}, initial: null })
    const b = await plain.mount()
    assert.deepEqual(basesOf(plain.host.calls), ['dark'])
    assert.equal(only<ApplyParams>(plain.host.calls, 'appearance.apply')[0].app, appearanceOf(null, 'dark').app)
    assert.equal((await b.worker.request('tint.state')).mode, 'dark')
    await finish(b.worker)
  }
})

test('a tuned light frame of a library color reaches the light apply (appearanceOf)', async () => {
  const tuned = windowLibrary().find((color) => color.lightFrame)
  assert.ok(tuned, 'a library color with a tuned lightFrame')
  const { host, mount } = setup({ colors: { 'ws-a': tuned.applied }, keys: { mode: 'light' }, initial: workspace('ws-a') })
  const { worker } = await mount()
  const [light] = only<ApplyParams>(host.calls, 'appearance.apply')
  assert.equal(tokensOf(light)['--tab-bar'], tuned.lightFrame)
  await finish(worker)
})

test('an Orca with host API 1.11 gets selectMode false on both applies, each at a fresh revision', async () => {
  const seen: unknown[] = []
  const { mount } = setup({ module: onOrca({ major: 1, minor: 11 }, seen), colors: { 'ws-a': '#44419a' } })
  const { worker, after } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(
    after()
      .filter((call) => call.method.startsWith('appearance.'))
      .map((call) => call.method),
    ['appearance.read', 'appearance.apply', 'appearance.read', 'appearance.apply']
  )
  assert.deepEqual(basesOf(after()), ['light', 'dark'])
  assert.deepEqual(seen, [false, false, false, false], 'the mount and the switch')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('an Orca that refuses selectMode with invalid_params gets it once, then never again in the session', async () => {
  for (const api of [{ major: 1, minor: 11 }, undefined]) {
    const { host } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
    const worker = await mountWorker(onOrca(api), { host })
    await worker.emit('workspace.changed', { context: workspace('ws-a') })
    const applies = only<ApplyParams & { selectMode?: boolean }>(host.calls, 'appearance.apply')
    // The refused light call is not sent again without selectMode, so light never flashes (D34):
    // only the stored dark mode is applied without it.
    assert.deepEqual(
      applies.map((params) => [baseOf(params), params.selectMode]),
      [
        ['light', false],
        ['dark', undefined]
      ]
    )
    assert.deepEqual(
      worker.refusals.map((refusal) => (refusal as { code: string }).code),
      ['invalid_params']
    )
    assert.equal(problems(worker).length, 1)
    await worker.command('tint.favorite.2')
    const later = only<ApplyParams & { selectMode?: boolean }>(host.calls, 'appearance.apply').slice(applies.length)
    assert.deepEqual(later.map((params) => [baseOf(params), params.selectMode]), [['dark', undefined]])
    assert.equal(worker.refusals.length, 1)
    await worker.deactivate()
  }
})

test('tint.setMode with a new mode stores it, applies only its theme once and posts the state', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const before = worker.posts.length
  const state = await worker.request('tint.setMode', { mode: 'light' })
  assert.deepEqual(state, { ...INDIGO_A, mode: 'light' })
  assert.equal(host.data().storage.mode, 'light')
  assert.deepEqual(
    after()
      .filter((call) => call.method.startsWith('appearance.'))
      .map((call) => call.method),
    ['appearance.read', 'appearance.apply'],
    'one apply at a fresh revision'
  )
  const [light] = only<ApplyParams>(after(), 'appearance.apply')
  assert.equal(light.app, appearanceOf('#44419a', 'light').app)
  assert.equal(light.expectedRevision, rev(2))
  assert.deepEqual(changes(worker.posts.slice(before)), [state])
  // A new color after the mode change applies light only (D34).
  await worker.command('tint.favorite.2')
  assert.deepEqual(basesOf(after()), ['light', 'light'])
  await finish(worker)
})

test("tint.setMode with the stored mode (Tint's own apply) changes nothing; another value is refused", async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const before = worker.posts.length
  assert.deepEqual(await worker.request('tint.setMode', { mode: 'dark' }), INDIGO_A)
  assert.equal(host.data().storage.mode, undefined)
  for (const input of [{ mode: 'blue' }, {}, undefined]) {
    await assert.rejects(
      worker.request('tint.setMode', input as never),
      (error: unknown) => (error as { code?: string }).code === 'invalid_params'
    )
  }
  assert.equal(host.data().storage.mode, undefined)
  assert.deepEqual(only(after(), 'appearance.apply'), [])
  assert.equal(worker.posts.length, before)
  await finish(worker)
})

test('Tint: Toggle light and dark flips the stored mode and applies, also with no workspace', async () => {
  const { host, mount } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  assert.equal(await worker.command('tint.toggleMode'), 'Tint: light mode.')
  assert.equal(host.data().storage.mode, 'light')
  assert.deepEqual(basesOf(after()), ['light'])
  assert.equal(await worker.command('tint.toggleMode'), 'Tint: dark mode.')
  assert.equal(host.data().storage.mode, 'dark')
  assert.deepEqual(basesOf(after()), ['light', 'dark'])
  await finish(worker)

  const none = setup({ initial: null })
  const other = await none.mount()
  assert.equal(await other.worker.command('tint.toggleMode'), 'Tint: light mode.')
  assert.deepEqual(basesOf(other.after()), ['light'])
  assert.equal(only<ApplyParams>(other.after(), 'appearance.apply')[0].app, appearanceOf(null, 'light').app)
  await finish(other.worker)
})

test('on an Orca with host API 1.11 the toggle selects the stored mode; paints and tint.setMode never do', async () => {
  const seen: unknown[] = []
  const { mount } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen),
    colors: { 'ws-a': '#44419a' },
    initial: workspace('ws-a')
  })
  const { worker, after } = await mount()
  assert.deepEqual(seen, [false, false], 'the mount publishes both modes')
  await worker.command('tint.toggleMode')
  assert.deepEqual(basesOf(after()), ['light'])
  assert.deepEqual(seen.slice(2), [undefined], 'the toggle selects light')
  await worker.request('tint.setMode', { mode: 'dark' })
  assert.deepEqual(seen.slice(3), [false], 'tint.setMode publishes dark only')
  await worker.command('tint.favorite.2')
  assert.deepEqual(seen.slice(4), [false, false], 'a color change publishes both modes')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('on host API 1.11 a toggle after a failed paint publishes the other mode, then selects the stored mode', async () => {
  const seen: unknown[] = []
  const { mount } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen),
    colors: { 'ws-a': '#44419a' },
    initial: workspace('ws-a'),
    failApply: (attempt) => {
      if (attempt === 2 || attempt === 3) throw hostError('action_failed', 'renderer gone')
    }
  })
  const { worker, after } = await mount()
  // Light, then dark twice: both dark applies fail, so neither theme counts as published.
  await worker.command('tint.favorite.2')
  assert.deepEqual(seen.slice(2), [false, false, false])
  assert.equal(await worker.command('tint.toggleMode'), 'Tint: light mode.')
  assert.deepEqual(basesOf(after()).slice(3), ['dark', 'light'])
  assert.deepEqual(seen.slice(5), [false, undefined], 'dark published, light selected')
  await finish(worker)
})

test('a toggle on an Orca with no API version sends no selectMode, so nothing is refused', async () => {
  const { host } = setup({ colors: { 'ws-a': '#44419a' }, keys: { mode: 'light' }, initial: workspace('ws-a') })
  const worker = await mountWorker(onOrca(undefined), { host })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  await worker.command('tint.copy')
  const start = only(host.calls, 'appearance.apply').length
  await worker.command('tint.toggleMode')
  const applies = only<ApplyParams & { selectMode?: boolean }>(host.calls, 'appearance.apply').slice(start)
  assert.deepEqual(applies.map((params) => [baseOf(params), params.selectMode]), [['dark', undefined]])
  await worker.deactivate()
})

test('on host API 1.11 an invalid_params that does not name selectMode keeps selectMode', async () => {
  const seen: unknown[] = []
  const { mount } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen),
    colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
    failApply: (attempt) => {
      if (attempt === 1) throw hostError('invalid_params', 'app: theme text is too long')
    }
  })
  const { worker } = await mount()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(problems(worker).length, 1)
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.deepEqual(seen.slice(-2), [false, false], 'the next paint still sends selectMode false')
  assert.equal(problems(worker).length, 1)
  await finish(worker)
})

test('a failed apply of the stored mode is tried once more; two fail with a log line each, and the next paint applies it', async () => {
  const once = setup({
    colors: { 'ws-a': '#44419a' },
    failApply: (attempt) => {
      if (attempt === 1) throw hostError('action_failed', 'renderer gone')
    }
  })
  const a = await once.mount()
  await a.worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(basesOf(a.after()), ['dark', 'dark'])
  assert.equal(lastStatus(once.host).text, '● Indigo')
  await finish(a.worker)

  const twice = setup({
    colors: { 'ws-a': '#44419a' },
    failApply: (attempt) => {
      if (attempt === 1 || attempt === 2) throw hostError('action_failed', 'renderer gone')
    }
  })
  const b = await twice.mount()
  await b.worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(basesOf(b.after()), ['dark', 'dark'])
  assert.deepEqual(lastStatus(twice.host), NO_COLOR_STATUS, 'the status bar keeps its old text')
  assert.equal(problems(b.worker).length, 2, 'two failed applies')
  await b.worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(basesOf(b.after()).slice(2), ['dark'])
  assert.equal(lastStatus(twice.host).text, '● Indigo')
  await finish(b.worker)
})

/** The light applies among `calls`. */
function lightApplies(calls: readonly { method: string; params: unknown }[]): ApplyParams[] {
  return only<ApplyParams>(calls, 'appearance.apply').filter((params) => baseOf(params) === 'light')
}

const BLUE = windowLibrary().find((color) => fullName(color) === 'One Dark Blue')

test('Lighten and Darken of a tuned library color keep its origin, and the light frame keeps its hue (D31)', async () => {
  assert.ok(BLUE?.lightFrame)
  const { host, mount } = setup({ colors: { 'ws-a': BLUE.applied }, keys: { mode: 'light' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const lighter = adjustLightness(BLUE.applied, 0.1)
  assert.equal(await worker.command('tint.lighten'), `Tint: orca-plugin-root is now ${lighter}.`)
  assert.deepEqual(host.data().storage.origins, { 'ws-a': { hex: lighter, origin: BLUE.applied } })
  let light = lightApplies(after())
  assert.equal(tokensOf(light[light.length - 1])['--tab-bar'], lightFrameOf(lighter, BLUE.applied))
  assert.notEqual(lightFrameOf(lighter, BLUE.applied), lightFrameColor(lighter))
  // The dark theme is the same as with no origin.
  assert.equal(appearanceOf(lighter, 'dark', BLUE.applied).app, appearanceOf(lighter, 'dark').app)
  // A second step keeps the first origin.
  const back = adjustLightness(lighter, -0.1)
  await worker.command('tint.darken')
  assert.deepEqual(host.data().storage.origins, { 'ws-a': { hex: back, origin: BLUE.applied } })
  light = lightApplies(after())
  assert.equal(tokensOf(light[light.length - 1])['--tab-bar'], lightFrameOf(back, BLUE.applied))
  // The origin also reaches the paint of a workspace switch.
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  light = lightApplies(after())
  assert.equal(tokensOf(light[light.length - 1])['--tab-bar'], lightFrameOf(back, BLUE.applied))
  await finish(worker)
})

test('a saved color with no origin (saved before D31) loads and gets the computed light frame', async () => {
  assert.ok(BLUE)
  const lighter = adjustLightness(BLUE.applied, 0.1)
  for (const keys of [undefined, { origins: { 'ws-a': { hex: '#123456', origin: BLUE.applied } } }]) {
    const { host, mount } = setup({ colors: { 'ws-a': lighter }, keys: { ...keys, mode: 'light' }, initial: workspace('ws-a') })
    const { worker } = await mount()
    const [light] = only<ApplyParams>(host.calls, 'appearance.apply')
    assert.equal(tokensOf(light)['--tab-bar'], lightFrameColor(lighter))
    assert.equal(light.app, appearanceOf(lighter, 'light').app)
    assert.deepEqual(host.data().storage.colors, { 'ws-a': lighter })
    assert.deepEqual(problems(worker), [])
    await finish(worker)
  }
})

test('a new hex, a preset, a random color or Clear after a stepped library color clears the origin (D31)', async () => {
  assert.ok(BLUE)
  const changes: [string, (worker: Awaited<ReturnType<ReturnType<typeof setup>['mount']>>['worker']) => Promise<unknown>][] = [
    ['tint.set', (worker) => worker.request('tint.set', { hex: '#ff6600' })],
    ['tint.favorite.1', (worker) => worker.command('tint.favorite.1')],
    ['tint.random', (worker) => worker.command('tint.random')],
    ['tint.clear', (worker) => worker.command('tint.clear')],
    ['tint.clearAll', (worker) => worker.command('tint.clearAll')]
  ]
  for (const [name, change] of changes) {
    const { host, mount } = setup({ colors: { 'ws-a': BLUE.applied }, keys: { mode: 'light' }, initial: workspace('ws-a') })
    const { worker, after } = await mount()
    await worker.command('tint.lighten')
    assert.ok((host.data().storage.origins as Record<string, unknown>)['ws-a'], `${name} origin before`)
    await change(worker)
    assert.deepEqual(host.data().storage.origins, {}, `${name} clears the origin`)
    const color = (host.data().storage.colors as Record<string, string>)['ws-a']
    if (color) {
      const light = lightApplies(after())
      assert.equal(tokensOf(light[light.length - 1])['--tab-bar'], lightFrameOf(color), `${name} light frame`)
    }
    await finish(worker)
  }
})

/** Waits past the worker's REVISION_SETTLE_MS (1500), so it keeps the revision of its last apply. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 1700))

test('D33: with host API 1.10 a revision changed outside Tint flips the stored dark mode to light before the next apply', async () => {
  const { host, mount, outside } = setup({ colors: { 'ws-a': '#44419a', 'ws-b': '#2e7d32' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  await settled()
  outside()
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.equal(host.data().storage.mode, 'light')
  assert.deepEqual(basesOf(after()), ['light'], 'light only, once (D34)')
  assert.equal((await worker.request('tint.state')).mode, 'light')
  await finish(worker)
})

test("D33: an unchanged revision or Tint's own apply never flips the mode; two switches after one outside change flip once", async () => {
  const { host, mount, outside } = setup({ colors: { 'ws-a': '#44419a', 'ws-b': '#2e7d32' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  await settled()
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  await settled()
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(host.data().storage.mode, undefined, 'no outside change, no flip after own applies')
  assert.deepEqual(basesOf(after()), ['dark', 'dark'])
  await settled()
  outside()
  const start = after().length
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  await settled()
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.equal(host.data().storage.mode, 'light', 'flipped once, to light')
  assert.deepEqual(basesOf(after().slice(start)), ['light', 'light', 'light'])
  await finish(worker)
})

test("D33: the panel's exact mode wins over the revision guess", async () => {
  const { host, mount, outside } = setup({ colors: { 'ws-a': '#44419a' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  await settled()
  outside()
  await worker.request('tint.setMode', { mode: 'light' })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.equal(host.data().storage.mode, 'light')
  assert.deepEqual(basesOf(after()), ['light'])
  await finish(worker)
})

test('D33: with host API 1.11 the revision is never used for the mode', async () => {
  const seen: unknown[] = []
  const { host, mount, outside } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen),
    colors: { 'ws-a': '#44419a', 'ws-b': '#2e7d32' },
    initial: workspace('ws-a')
  })
  const { worker, after } = await mount()
  await settled()
  outside()
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.equal(host.data().storage.mode, undefined)
  assert.deepEqual(
    after()
      .filter((call) => call.method.startsWith('appearance.'))
      .map((call) => call.method),
    ['appearance.read', 'appearance.apply', 'appearance.read', 'appearance.apply'],
    'no extra revision read'
  )
  assert.deepEqual(basesOf(after()), ['light', 'dark'])
  await finish(worker)
})

// ---------------------------------------------------------------------------------------------
// D34: no flash on a workspace switch. On host API 1.10 each apply selects its theme's mode, so a
// paint applies only the theme of the stored mode; on host API 1.11 both go out with selectMode false.

type Worker = Awaited<ReturnType<ReturnType<typeof setup>['mount']>>['worker']

/** The user actions of task 30 that change the window's colors but not the mode. */
const NO_MODE_ACTIONS: [string, (worker: Worker) => Promise<unknown>][] = [
  ['workspace.changed', (worker) => worker.emit('workspace.changed', { context: workspace('ws-b') })],
  ['workspace.changed back', (worker) => worker.emit('workspace.changed', { context: workspace('ws-a') })],
  ['tint.set', (worker) => worker.request('tint.set', { hex: '#123456' })],
  ['tint.random command', (worker) => worker.command('tint.random')],
  ['tint.random request', (worker) => worker.request('tint.random')],
  // A fixed color, mid lightness and not a library color: a random library color may sit at the top
  // of the light frame band, where Lighten changes nothing that the light theme shows.
  ['tint.set before Lighten', (worker) => worker.request('tint.set', { hex: '#3a6b8c' })],
  ['tint.lighten command', (worker) => worker.command('tint.lighten')],
  ['tint.darken command', (worker) => worker.command('tint.darken')],
  ['tint.lighten request', (worker) => worker.request('tint.lighten')],
  ['tint.darken request', (worker) => worker.request('tint.darken')],
  ['tint.favorite.2', (worker) => worker.command('tint.favorite.2')]
]

/** The apply log lines among `logs` (one per apply Orca took). */
const applyLogs = (logs: readonly unknown[]): string[] =>
  logs.map(String).filter((line) => line.startsWith(main.APPLY_LOG))

test('D34: host API 1.10, a switch, tint.set, Random, Lighten and Darken each make exactly one apply, of the stored mode', async () => {
  for (const mode of ['dark', 'light'] as const) {
    const { host, mount } = setup({
      colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
      keys: { mode },
      initial: workspace('ws-a')
    })
    const { worker } = await mount()
    for (const [name, action] of NO_MODE_ACTIONS) {
      const start = host.calls.length
      const logs = worker.logs.length
      await action(worker)
      const calls = host.calls.slice(start)
      assert.deepEqual(basesOf(calls), [mode], `${mode}: ${name} applies the stored mode once`)
      const [params] = only<ApplyParams & { selectMode?: boolean }>(calls, 'appearance.apply')
      assert.ok(!('selectMode' in params), `${mode}: ${name} sends no selectMode`)
      // One log line per apply: the mode, the revision and selectMode.
      assert.deepEqual(applyLogs(worker.logs.slice(logs)), [
        `${main.APPLY_LOG} ${mode} theme (revision ${params.expectedRevision.slice(0, 12)}, selectMode not sent).`
      ])
    }
    assert.equal(host.data().storage.mode, mode, 'no action changed the mode')
    assert.deepEqual(problems(worker), [])
    await finish(worker)
  }
})

test('D34: host API 1.10, tint.setMode, Toggle light and dark and a change D33 notices apply the new mode only, once', async () => {
  const { host, mount, outside } = setup({ colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' }, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const steps: [string, () => Promise<unknown>, Mode][] = [
    ['tint.setMode light', () => worker.request('tint.setMode', { mode: 'light' }), 'light'],
    ['toggle to dark', () => worker.command('tint.toggleMode'), 'dark'],
    ['toggle to light', () => worker.command('tint.toggleMode'), 'light'],
    ['tint.setMode dark', () => worker.request('tint.setMode', { mode: 'dark' }), 'dark'],
    [
      'a change in Orca noticed at the next switch (D33)',
      async () => {
        await settled()
        outside()
        await worker.emit('workspace.changed', { context: workspace('ws-b') })
      },
      'light'
    ]
  ]
  for (const [name, step, mode] of steps) {
    const start = after().length
    await step()
    assert.deepEqual(basesOf(after().slice(start)), [mode], `${name}: the new mode only, once`)
    assert.equal(host.data().storage.mode, mode, `${name}: stored`)
  }
  // The next switch after the noticed change stays in that mode, once.
  const start = after().length
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(basesOf(after().slice(start)), ['light'])
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('D34: host API 1.10, a settle read due during a paint is dropped, so the next switches keep the stored mode', async () => {
  // Each apply takes 300 ms, so the settle timer of the mount's apply (1500 ms) is due during the
  // paint of the switch to ws-b; paintStored cancels it before the apply, so it never reads.
  const { host, mount, outside } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#2e7d32', 'ws-c': '#ff6600' },
    initial: workspace('ws-a'),
    applyDelay: 300
  })
  const { worker, after } = await mount()
  await new Promise((resolve) => setTimeout(resolve, 1350))
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  // Orca's own write after Tint's apply (its renderer palette) moves the revision once more.
  outside()
  await worker.emit('workspace.changed', { context: workspace('ws-c') })
  assert.deepEqual(basesOf(after()), ['dark', 'dark'], 'the stored mode only, one apply per switch')
  assert.equal(host.data().storage.mode, undefined, 'the stored mode is not flipped')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('D34: host API 1.10, a settle read that fires during the storage reads of a paint is dropped', async () => {
  // Each storage read takes 100 ms, so the settle timer of the mount's apply (1500 ms) fires after
  // the paint of the switch to ws-b is queued and before paintStored starts its apply: its read
  // waits in the paint queue behind that apply, and the settle counter drops it.
  const { host, mount, outside } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#2e7d32', 'ws-c': '#ff6600' },
    initial: workspace('ws-a'),
    readDelay: 100
  })
  const { worker, after } = await mount()
  await new Promise((resolve) => setTimeout(resolve, 1300))
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  // Orca's own write after Tint's apply (its renderer palette) moves the revision once more.
  outside()
  await worker.emit('workspace.changed', { context: workspace('ws-c') })
  assert.deepEqual(basesOf(after()), ['dark', 'dark'], 'the stored mode only, one apply per switch')
  assert.equal(host.data().storage.mode, undefined, 'the stored mode is not flipped')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('D34: host API 1.10, switches sent together apply only the newest workspace, once, in the stored mode', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#2e7d32', 'ws-c': '#ff6600', 'ws-d': '#123456' },
    initial: workspace('ws-a')
  })
  const { worker, after } = await mount()
  await Promise.all(
    ['ws-b', 'ws-c', 'ws-a', 'ws-d'].map((id) => worker.emit('workspace.changed', { context: workspace(id) }))
  )
  const applies = only<ApplyParams>(after(), 'appearance.apply')
  assert.equal(applies.length, 1, 'one apply')
  assert.equal(baseOf(applies[0]), 'dark', 'the stored mode')
  assert.equal(applies[0].app, appearanceOf('#123456', 'dark', null).app, 'the color of the newest workspace')
  assert.equal(host.data().storage.mode, undefined)
  await finish(worker)
})

test('D34: host API 1.11, a switch, tint.set, Random, Lighten and Darken still publish both themes with selectMode false', async () => {
  const seen: unknown[] = []
  const { host, mount } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen),
    colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
    initial: workspace('ws-a')
  })
  const { worker } = await mount()
  for (const [name, action] of NO_MODE_ACTIONS) {
    const start = host.calls.length
    const from = seen.length
    const logs = worker.logs.length
    await action(worker)
    assert.deepEqual(basesOf(host.calls.slice(start)), ['light', 'dark'], `${name}: both modes, the stored one last`)
    assert.deepEqual(seen.slice(from), [false, false], `${name}: selectMode false on both`)
    const lines = applyLogs(worker.logs.slice(logs))
    assert.equal(lines.length, 2, `${name}: one log line per apply`)
    assert.ok(lines.every((line) => line.endsWith('selectMode false).')), `${name}: the log names selectMode false`)
  }
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

// ---------------------------------------------------------------------------------------------
// Task 28: a mode switch never changes the color. A replay of Orca 1.4.310 (host API 1.10, no
// selectMode) with the Tint panel open: Orca's `theme` events in the panel, `tint.setMode`, the
// applies of both modes, the state the worker posts and the picker of the custom row.

/**
 * What macOS's shared color panel gives back after Orca changes the app appearance
 * (`nativeTheme.themeSource`, set on each mode switch and each apply): the same color after a
 * round trip through another color space, a little darker.
 */
const drifted = (hex: string): string => mix(hex, '#000000', 0.04)

/** An Orca window on host API 1.10: each apply selects its theme's mode, as Orca 1.4.310 does. */
function orcaWindow(colors: Record<string, string>, keys: Record<string, unknown> = {}) {
  const window = { mode: 'dark' as Mode, revision: 1, events: [] as Mode[] }
  const host = mockHost({
    storage: { favorites: [...DEFAULT_FAVORITES], deepColors: true, calmColors: true, officialColors: true, ...keys, colors } as unknown as Record<string, never>,
    results: {
      'workspace.readContext': () => workspace('ws-a'),
      'commands.run': () => ({ ran: true }),
      'appearance.read': () => ({ revision: rev(window.revision) }),
      'appearance.apply': (params: ApplyParams) => {
        // Orca sets its light or dark setting to the theme's base; the panel hears a `theme` event.
        window.mode = baseOf(params) as Mode
        window.revision += 1
        window.events.push(window.mode)
        return { revision: rev(window.revision), themeId: 'plugin:tint', mode: window.mode, delivery: 'published' }
      }
    }
  })
  return {
    host,
    window,
    /** The user picks the other mode in Orca's settings. */
    switchMode() {
      window.mode = window.mode === 'dark' ? 'light' : 'dark'
      window.revision += 1
      window.events.push(window.mode)
    }
  }
}

/** The Tint panel as src/panel.ts runs it, over the view of src/panel-view.ts. */
function panelOf(worker: Awaited<ReturnType<typeof mountWorker>>, window: { mode: Mode; events: Mode[] }) {
  let view: ViewState = INITIAL
  let watch: ModeWatch = themeSeen(MODE_WATCH, window.mode)
  let posts = worker.posts.length
  const sent: string[] = []
  const ask = async (name: string, input?: unknown): Promise<TintState> => {
    sent.push(name)
    return (await worker.request(name as never, input as never)) as TintState
  }
  /** The page draws a new state: macOS's color panel, still open on the picker, sends its color. */
  const drawn = async (): Promise<void> => {
    const color = view.tint?.color
    if (!color) {
      return
    }
    const outcome = press(view, { type: 'pickerChange', value: drifted(color) })
    view = outcome.state
    if (outcome.request) {
      view = answered(view, await ask(outcome.request.name, outcome.request.input), outcome.after)
    }
  }
  return {
    sent,
    get view() {
      return view
    },
    /** A press on the custom picker: macOS's color panel opens and stays open. */
    openPicker() {
      view = press(view, { type: 'pickerOpen' }).state
    },
    async open() {
      view = withTint(view, await ask('tint.state'))
    },
    /**
     * Hears the posts and the theme events so far, waits until they settle and sends what the panel
     * sends, until nothing is left to send. Answers the number of rounds that sent a request.
     */
    async settle(): Promise<number> {
      let rounds = 0
      for (let guard = 0; guard < 20; guard += 1) {
        const before = sent.length
        for (const post of worker.posts.slice(posts)) {
          if (post.event === 'tint.changed') {
            view = withTint(view, post.payload as TintState)
            await drawn()
          }
        }
        posts = worker.posts.length
        for (const scheme of window.events.splice(0)) {
          watch = themeSeen(watch, scheme)
        }
        const mode = modeToSend(watch, view.tint)
        if (mode) {
          watch = modeSent(watch, mode)
          view = withTint(view, await ask('tint.setMode', { mode }))
          await drawn()
          watch = modeAnswered(watch)
        }
        if (sent.length === before && worker.posts.length === posts && window.events.length === 0) {
          return rounds
        }
        rounds += sent.length > before ? 1 : 0
      }
      throw new Error('the panel and the worker never settle')
    }
  }
}

/** The `storage.set` calls of the key `colors` (or `origins`) among `calls`. */
function colorWrites(calls: readonly { method: string; params: unknown }[]): unknown[] {
  return calls.filter(
    (call) =>
      call.method === 'storage.set' && ['colors', 'origins'].includes((call.params as { key?: string }).key ?? '')
  )
}

const TUNED = windowLibrary().find((color) => color.lightFrame !== undefined)
const PLAIN = windowLibrary().find((color) => color.lightFrame === undefined)

test('task 28: with the panel open, 10 switches dark to light and back keep the saved color byte for byte', async () => {
  assert.ok(TUNED && PLAIN)
  const stepped = adjustLightness(TUNED.applied, -0.1)
  const cases: { name: string; color: string; keys?: Record<string, unknown> }[] = [
    { name: 'a preset', color: PRESETS[0].hex },
    { name: 'a library color', color: PLAIN.applied },
    { name: 'a tuned library color', color: TUNED.applied },
    { name: 'a darkened tuned library color', color: stepped, keys: { origins: { 'ws-a': { hex: stepped, origin: TUNED.applied } } } },
    { name: 'a custom hex', color: '#242352' }
  ]
  for (const { name, color, keys } of cases) {
    const { host, window, switchMode } = orcaWindow({ 'ws-a': color }, keys)
    const worker = await mountWorker(fading(main.FADE_STEPS), { host })
    await worker.emit('workspace.changed', { context: workspace('ws-a') })
    const panel = panelOf(worker, window)
    await panel.open()
    assert.equal(await panel.settle(), 0, `${name}: opening the panel sends nothing`)
    const start = host.calls.length
    for (let step = 0; step < 20; step += 1) {
      // The worst case: the person pressed the picker, and its color panel is still open.
      panel.openPicker()
      switchMode()
      const sent = panel.sent.length
      assert.equal(await panel.settle(), 1, `${name}, switch ${step + 1}: one round of events`)
      assert.deepEqual(panel.sent.slice(sent), ['tint.setMode'], `${name}, switch ${step + 1}: only tint.setMode`)
      assert.equal(host.data().storage.mode, window.mode, `${name}, switch ${step + 1}: the stored mode is Orca's`)
      assert.equal((host.data().storage.colors as Record<string, string>)['ws-a'], color, `${name}, switch ${step + 1}: same color`)
      assert.equal(panel.view.tint?.color, color)
    }
    assert.deepEqual(colorWrites(host.calls.slice(start)), [], `${name}: no write of the colors`)
    assert.deepEqual(host.data().storage.origins, keys?.origins, `${name}: the origin is kept`)
    await finish(worker)
  }
})

test('task 28: a theme event, tint.setMode and Toggle light and dark never write the colors; Darken does', async () => {
  const stepped = adjustLightness(BLUE?.applied ?? '#44419a', 0.1)
  const origins = { 'ws-a': { hex: stepped, origin: BLUE?.applied ?? '#44419a' } }
  const { host, window, switchMode } = orcaWindow({ 'ws-a': stepped, 'ws-b': '#242352' }, { origins })
  const worker = await mountWorker(fading(main.FADE_STEPS), { host })
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  const start = host.calls.length
  for (let step = 0; step < 10; step += 1) {
    // Orca's theme event reaches the worker as the panel's tint.setMode.
    switchMode()
    await worker.request('tint.setMode', { mode: window.mode })
    await worker.request('tint.setMode', { mode: window.mode })
    await worker.command('tint.toggleMode')
    await worker.command('tint.toggleMode')
  }
  // D33: a mode change made in Orca with no panel, noticed at the next workspace switch.
  await new Promise((resolve) => setTimeout(resolve, 1700))
  switchMode()
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.equal(host.data().storage.mode, window.mode, 'the switch was noticed')
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(colorWrites(host.calls.slice(start)), [])
  assert.deepEqual(host.data().storage.colors, { 'ws-a': stepped, 'ws-b': '#242352' })
  assert.deepEqual(host.data().storage.origins, origins)
  // The check sees a write: Darken, a user action, writes the colors.
  await worker.command('tint.darken')
  assert.equal(colorWrites(host.calls.slice(start)).length > 0, true)
  await finish(worker)
})

test('D35: the panel request tint.toggleMode flips the mode, applies it once, posts the state with it and never writes a color', async () => {
  const colors = { 'ws-a': '#44419a' }
  const { host, mount } = setup({ colors, initial: workspace('ws-a') })
  const { worker, after } = await mount()
  const posts = changes(worker.posts as readonly Post[]).length
  const start = host.calls.length
  for (const mode of ['light', 'dark', 'light'] as const) {
    const begin = after().length
    const state = await worker.request('tint.toggleMode')
    assert.deepEqual(state, { ...INDIGO_A, mode }, `answers the state with ${mode}`)
    assert.equal(host.data().storage.mode, mode, `stores ${mode}`)
    // Host API 1.10, no selectMode: one apply, of the new mode only (D34).
    assert.deepEqual(basesOf(after().slice(begin)), [mode], `${mode}: one apply`)
    assert.deepEqual(changes(worker.posts as readonly Post[]).slice(-1), [{ ...INDIGO_A, mode }], `${mode}: posted`)
  }
  assert.equal(changes(worker.posts as readonly Post[]).length, posts + 3)
  assert.deepEqual(colorWrites(host.calls.slice(start)), [], 'no write of the colors')
  assert.deepEqual(host.data().storage.colors, colors)
  assert.deepEqual(problems(worker), [])
  await finish(worker)

  // No active workspace: the toggle still works and answers the state with the mode.
  const none = setup({ initial: null })
  const other = await none.mount()
  assert.deepEqual(await other.worker.request('tint.toggleMode'), { ...NONE, mode: 'light' })
  assert.equal(none.host.data().storage.mode, 'light')
  assert.deepEqual(basesOf(other.after()), ['light'])
  assert.deepEqual(colorWrites(other.after()), [])
  await finish(other.worker)
})

test('D35: tint.toggleMode does what Tint: Toggle light and dark does, on host API 1.11 too', async () => {
  const seen: unknown[] = []
  const { host, mount } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen),
    colors: { 'ws-a': '#44419a' },
    initial: workspace('ws-a')
  })
  const { worker, after } = await mount()
  const start = host.calls.length
  assert.equal((await worker.request('tint.toggleMode')).mode, 'light')
  assert.deepEqual(basesOf(after()), ['light'])
  assert.deepEqual(seen.slice(2), [undefined], 'the toggle selects light, as the command does')
  assert.equal(await worker.command('tint.toggleMode'), 'Tint: dark mode.')
  assert.equal((await worker.request('tint.state')).mode, 'dark')
  assert.deepEqual(colorWrites(host.calls.slice(start)), [])
  await finish(worker)
})

// ---------------------------------------------------------------------------------------------
// D36: a workspace switch or a color change fades the window color in a few quick steps. These
// tests run the fade with FADE (8) steps, whatever `main.FADE_STEPS` is set to after the measurement.

const FADE = 8

/** The paint log line of a paint of `n` applies (D36). */
const PAINT_LINE = (n: number): RegExp =>
  new RegExp(`^${main.PAINT_LOG} ${n} steps in \\d+ ms \\(read\\+apply \\d+ ms each\\)$`)

test('D36: host API 1.10, a switch fades in 8 applies of the stored mode, frame tokens moving in OKLCH, the last one exact', async () => {
  for (const mode of ['dark', 'light'] as const) {
    const { host, mount } = setup({
      colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
      keys: { mode },
      initial: workspace('ws-a'),
      fadeSteps: FADE
    })
    const { worker, after } = await mount()
    const logs = worker.logs.length
    const began = Date.now()
    await worker.emit('workspace.changed', { context: workspace('ws-b') })
    const took = Date.now() - began
    const applies = only<ApplyParams & { selectMode?: boolean }>(after(), 'appearance.apply')
    assert.equal(applies.length, FADE, `${mode}: 8 applies`)
    assert.deepEqual(applies.map(baseOf), Array(FADE).fill(mode), `${mode}: each step the stored mode only (D34)`)
    assert.ok(applies.every((params) => !('selectMode' in params)), `${mode}: no selectMode`)
    const from = appearanceOf('#44419a', mode, null)
    const to = appearanceOf('#ff6600', mode, null)
    applies.forEach((params, index) => {
      assert.equal(params.app, blendAppearance(from, to, (index + 1) / FADE).app, `${mode}: step ${index + 1} mixed in OKLCH`)
      assert.equal(params.terminal, to.terminal)
    })
    assert.equal(applies[FADE - 1].app, to.app, `${mode}: the last apply is the exact new theme`)
    // The frame token moves from the old value toward the new one at each step.
    const frame = (app: string): string => (JSON.parse(app) as { tokens: Record<string, string> }).tokens['--tab-bar']
    const values = [from.app, ...applies.map((params) => params.app)].map(frame)
    assert.equal(new Set(values).size, FADE + 1, `${mode}: every step shows a new frame color`)
    const distances = values.map((value) => oklabDistance(value, frame(to.app)))
    for (let index = 1; index < distances.length; index += 1) {
      assert.ok(distances[index] < distances[index - 1], `${mode}: step ${index} is nearer the new color`)
    }
    assert.ok(took >= main.FADE_MS * 0.7, `${mode}: the fade takes about ${main.FADE_MS} ms (took ${took} ms)`)
    const lines = worker.logs.slice(logs).map(String).filter((line) => line.startsWith(main.PAINT_LOG))
    assert.equal(lines.length, 1, `${mode}: one paint log line`)
    assert.match(lines[0], PAINT_LINE(FADE))
    assert.equal(lastStatus(host).text, '● #ff6600', 'the status bar names ws-b')
    assert.equal(host.data().storage.mode, mode, 'the mode is not changed')
    assert.deepEqual(problems(worker), [])
    await finish(worker)
  }
})

test('D36: host API 1.10, every switch, tint.set, Random, Lighten and Darken fades in the stored mode only', async () => {
  for (const mode of ['dark', 'light'] as const) {
    const { host, mount } = setup({
      colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
      keys: { mode },
      initial: workspace('ws-a'),
      fadeSteps: FADE
    })
    const { worker } = await mount()
    for (const [name, action] of NO_MODE_ACTIONS) {
      const start = host.calls.length
      const logs = worker.logs.length
      await action(worker)
      const calls = host.calls.slice(start)
      assert.deepEqual(basesOf(calls), Array(FADE).fill(mode), `${mode}: ${name} fades in the stored mode only`)
      const applies = only<ApplyParams & { selectMode?: boolean }>(calls, 'appearance.apply')
      assert.ok(applies.every((params) => !('selectMode' in params)), `${mode}: ${name} sends no selectMode`)
      assert.equal(applyLogs(worker.logs.slice(logs)).length, FADE, `${mode}: ${name} one log line per apply`)
    }
    assert.equal(host.data().storage.mode, mode, 'no action changed the mode')
    assert.deepEqual(problems(worker), [])
    await finish(worker)
  }
})

test('D36: a second switch during a fade stops it and ends on the newest workspace exact theme', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600', 'ws-c': '#2e7d32' },
    initial: workspace('ws-a'),
    fadeSteps: FADE
  })
  const { worker, after } = await mount()
  const first = worker.emit('workspace.changed', { context: workspace('ws-b') })
  await new Promise((resolve) => setTimeout(resolve, 100))
  const midway = only<ApplyParams>(after(), 'appearance.apply').length
  assert.ok(midway > 0 && midway < FADE, `the fade to ws-b is running (${midway} applies)`)
  await Promise.all([first, worker.emit('workspace.changed', { context: workspace('ws-c') })])
  const applies = only<ApplyParams>(after(), 'appearance.apply')
  const toB = appearanceOf('#ff6600', 'dark', null).app
  const toC = appearanceOf('#2e7d32', 'dark', null).app
  assert.ok(!applies.some((params) => params.app === toB), 'the fade to ws-b never reaches its end')
  assert.equal(applies[applies.length - 1].app, toC, 'the last apply is the exact theme of ws-c')
  assert.ok(applies.length < 2 * FADE, 'the fade to ws-b stopped')
  assert.deepEqual(basesOf(after()), Array(applies.length).fill('dark'), 'the stored mode only (D34)')
  assert.equal(lastStatus(host).text, '● #2e7d32', 'the status bar names ws-c')
  // Nothing is left to apply: the same workspace again changes nothing.
  const start = after().length
  await worker.emit('workspace.changed', { context: workspace('ws-c') })
  assert.equal(only<ApplyParams>(after().slice(start), 'appearance.apply').length, 0)
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('D36: switches sent together fade only to the newest workspace, in the stored mode', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#2e7d32', 'ws-c': '#ff6600', 'ws-d': '#123456' },
    initial: workspace('ws-a'),
    fadeSteps: FADE
  })
  const { worker, after } = await mount()
  await Promise.all(
    ['ws-b', 'ws-c', 'ws-a', 'ws-d'].map((id) => worker.emit('workspace.changed', { context: workspace(id) }))
  )
  const applies = only<ApplyParams>(after(), 'appearance.apply')
  assert.equal(applies.length, FADE, 'one fade')
  assert.deepEqual(applies.map(baseOf), Array(FADE).fill('dark'), 'the stored mode')
  const from = appearanceOf('#44419a', 'dark', null)
  const to = appearanceOf('#123456', 'dark', null)
  applies.forEach((params, index) => assert.equal(params.app, blendAppearance(from, to, (index + 1) / FADE).app))
  assert.equal(host.data().storage.mode, undefined)
  await finish(worker)
})

test('D36: no fade for the base theme, the first paint, a mode change or the toggle', async () => {
  const { host, mount } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
    initial: workspace('ws-a'),
    fadeSteps: FADE
  })
  // The mount's first paint is checked in setup: one apply.
  const { worker, after } = await mount()
  const steps: [string, () => Promise<unknown>, string[]][] = [
    ['to a workspace with no color', () => worker.emit('workspace.changed', { context: workspace('ws-none') }), ['dark']],
    ['from the base theme to a color', () => worker.emit('workspace.changed', { context: workspace('ws-a') }), ['dark']],
    ['tint.clear', () => worker.command('tint.clear'), ['dark']],
    ['a color on the base theme', () => worker.request('tint.set', { hex: '#44419a' }), ['dark']],
    ['tint.setMode light', () => worker.request('tint.setMode', { mode: 'light' }), ['light']],
    ['toggle to dark', () => worker.command('tint.toggleMode'), ['dark']],
    ['toggle to light', () => worker.command('tint.toggleMode'), ['light']]
  ]
  for (const [name, step, bases] of steps) {
    const start = after().length
    const logs = worker.logs.length
    await step()
    assert.deepEqual(basesOf(after().slice(start)), bases, `${name}: one apply, no fade`)
    const lines = worker.logs.slice(logs).map(String).filter((line) => line.startsWith(main.PAINT_LOG))
    assert.equal(lines.length, 1, `${name}: one paint log line`)
    assert.match(lines[0], PAINT_LINE(1))
  }
  assert.equal(host.data().storage.mode, 'light')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('D36: D33 keeps the revision after the last step of a fade, so a fade never reads as a mode change', async () => {
  const { host, mount, outside } = setup({
    colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600', 'ws-c': '#2e7d32' },
    initial: workspace('ws-a'),
    fadeSteps: FADE
  })
  const { worker, after } = await mount()
  await settled()
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  await settled()
  await worker.emit('workspace.changed', { context: workspace('ws-c') })
  assert.deepEqual(basesOf(after()), Array(2 * FADE).fill('dark'), 'no flip: two fades in dark')
  assert.equal(host.data().storage.mode, undefined)
  // A change made in Orca after a fade is still noticed, at the next switch: light, no fade.
  await settled()
  outside()
  const start = after().length
  await worker.emit('workspace.changed', { context: workspace('ws-a') })
  assert.deepEqual(basesOf(after().slice(start)), ['light'], 'the noticed mode only, once')
  assert.equal(host.data().storage.mode, 'light')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('D36: host API 1.11, a switch fades the stored mode with selectMode false, then publishes both themes', async () => {
  const seen: unknown[] = []
  const { host, mount } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen, FADE),
    colors: { 'ws-a': '#44419a', 'ws-b': '#ff6600' },
    initial: workspace('ws-a')
  })
  const { worker, after } = await mount()
  const from = seen.length
  await worker.emit('workspace.changed', { context: workspace('ws-b') })
  assert.deepEqual(basesOf(after()), [...Array(FADE - 1).fill('dark'), 'light', 'dark'], 'in-between dark steps, then both')
  assert.deepEqual(seen.slice(from), Array(FADE + 1).fill(false), 'selectMode false on every apply')
  const applies = only<ApplyParams>(after(), 'appearance.apply')
  assert.equal(applies[FADE].app, appearanceOf('#ff6600', 'dark', null).app, 'the last apply is exact')
  assert.equal(applies[FADE - 1].app, appearanceOf('#ff6600', 'light', null).app)
  assert.equal(lastStatus(host).text, '● #ff6600', 'the status bar names ws-b')
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

/** `count` turns of the event loop. */
const turns = async (count: number): Promise<void> => {
  for (let i = 0; i < count; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

const KNOWN = 'knownWorkspaces'
const KNOWN_API = 'knownWorkspacesApi'
const [MAUVE, SKY] = windowLibrary().map((color) => color.applied)

/**
 * An Orca with workspaces, for D55. `listed`, `active` and `list` can change during a test; `list`
 * replaces the whole answer of `workspace.list`. `slow` gives each storage call one turn, so a paint
 * and the work of the queue take their steps side by side. `refuse` makes a `storage.set` fail. `api`:
 * the host API version from the next start on, 1.10 when it is left out; the known workspaces in
 * `storage` come from a fill on 1.10.
 */
function orcaWith(options: {
  storage: Record<string, unknown>
  listed: string[]
  active?: Context | null
  list?: (() => Promise<unknown>) | null
  slow?: boolean
  contextDelay?: number
  refuse?: (key: string) => boolean
  api?: { major: number; minor: number } | null
}) {
  let revision = 1
  const host = mockHost({
    storage: { deepColors: true, calmColors: true, officialColors: true, favorites: DEFAULT_FAVORITES, [KNOWN_API]: API_1_10, ...options.storage } as never,
    results: {
      'workspace.readContext': async () => (await turns(options.contextDelay ?? 0), options.active ?? null),
      'commands.run': () => ({ ran: true }),
      'appearance.read': () => ({ revision: rev(revision) }),
      'appearance.apply': () => {
        revision += 1
        return { revision: rev(revision), themeId: 'plugin:tint', mode: 'dark', delivery: 'published' }
      }
    }
  })
  let lists = 0
  const base = listing(() => {
    lists += 1
    return options.list ? options.list() : Promise.resolve(listOf(options.listed))
  }, () => (options.api === undefined ? API_1_10 : options.api))
  const module = {
    ...base,
    default(orca: Parameters<typeof main.default>[0]) {
      const storage = Object.create(orca.storage) as typeof orca.storage
      const get = orca.storage.get.bind(orca.storage)
      const set = orca.storage.set.bind(orca.storage)
      const step = (): Promise<void> => turns(options.slow ? 1 : 0)
      Object.defineProperty(storage, 'get', { value: async (key: string) => (await step(), get(key)) })
      Object.defineProperty(storage, 'set', {
        value: async (key: string, value: never) => {
          await step()
          if (options.refuse?.(key)) {
            throw new Error(`no write of ${key}`)
          }
          return set(key, value)
        }
      })
      // The mock host refuses `selectMode`, which Tint sends from host API 1.11.
      const host = Object.create(orca.host) as typeof orca.host
      const call = orca.host.call.bind(orca.host) as (method: string, params?: unknown) => Promise<unknown>
      Object.defineProperty(host, 'call', {
        value: (method: string, params?: unknown) => {
          const { selectMode: _, ...rest } = (params ?? {}) as { selectMode?: boolean }
          return call(method, method === 'appearance.apply' ? rest : params)
        }
      })
      return base.default(Object.create(orca, { storage: { value: storage }, host: { value: host } }) as typeof orca)
    }
  } as typeof main
  const stored = () => host.data().storage as Record<string, unknown>
  return {
    host,
    options,
    lists: () => lists,
    colors: () => (stored().colors ?? {}) as Record<string, string>,
    known: () => stored()[KNOWN] as string[] | undefined,
    /** The tab bar of each theme Orca took since call `from`: the workspace color, or `plain`. */
    window: (from = 0) =>
      darkApplies(host.calls.slice(from)).map((params) => (params.app === BASE_APP ? 'plain' : tokensOf(params)['--tab-bar'])),
    /** Starts the worker, again after a stop, and waits until its queue is empty. */
    async start() {
      const worker = await mountWorker(module, { host })
      const idle = async (): Promise<void> => void (await worker.command('tint.copy'))
      // Orca hands the subscriber the active workspace a moment after the start.
      await turns(2)
      await idle()
      return {
        worker,
        idle,
        /** The event of a switch to `id`; Orca answers it as the active workspace from now on. */
        open(id: string): Promise<void> {
          options.active = workspace(id, id)
          return worker.emit('workspace.changed', { context: options.active })
        },
        /** The switch, and all the work it starts. */
        async visit(id: string): Promise<void> {
          options.active = workspace(id, id)
          await worker.emit('workspace.changed', { context: options.active })
          await idle()
        },
        lastPost: () => changes(worker.posts as readonly Post[]).at(-1) as TintState
      }
    }
  }
}

/** The answer of `workspace.list` with `ids`. */
const listOf = (ids: readonly string[], more: Record<string, unknown> = {}) => ({
  workspaces: ids.map((id) => ({ id, kind: 'worktree', name: id, path: `/repos/${id}`, branch: 'main', hostId: null })),
  truncated: false,
  ...more
})

/** The keys the worker wrote among `calls`, in order. */
const writes = (calls: readonly { method: string; params: unknown }[]): string[] =>
  only<{ key: string }>(calls, 'storage.set').map(({ key }) => key)

const near = (hex: string, others: readonly string[]): boolean => others.some((other) => oklabDistance(hex, other) < 0.06)

test('D55: a new worktree and a new folder get a color at the first switch, saved before the one paint, away from the used colors', async () => {
  for (const id of ['identity:wt2:local:new', 'folder:new', 'repo::/new/path']) {
    for (let round = 0; round < 8; round += 1) {
      const orca = orcaWith({
        storage: { colors: { 'ws-a': '#44419a', 'ws-b': MAUVE }, [KNOWN]: ['ws-a', 'ws-b'] },
        listed: ['ws-a', 'ws-b', id],
        active: workspace('ws-a'),
        slow: round % 2 === 1
      })
      if (round % 4 >= 2) {
        // A list that takes a while: the window and the panel wait for the color.
        orca.options.list = () => new Promise((resolve) => setTimeout(() => resolve(listOf(orca.options.listed)), 40))
      }
      const { worker, visit, lastPost } = await orca.start()
      const from = orca.host.calls.length
      // The first round takes the library color that comes after the used Mauve, as tint.random does.
      await (round === 0 ? withRandom([0.2, 0], () => visit(id)) : visit(id))
      const color = orca.colors()[id]
      assert.ok(color, `${id} has a color`)
      if (round === 0) {
        assert.equal(color, SKY)
      }
      assert.ok(!near(color, ['#44419a', MAUVE]), `${color} is away from the used colors`)
      assert.deepEqual(orca.window(from), [tokensOf(appearanceOf(color, 'dark') as unknown as ApplyParams)['--tab-bar']], 'one paint, not plain')
      const calls = orca.host.calls.slice(from)
      assert.deepEqual(writes(calls), ['colors', KNOWN], 'the color is saved before the workspace is known')
      const order = calls.map((call) => call.method)
      assert.ok(order.lastIndexOf('storage.set') < order.indexOf('appearance.apply'), 'saved before the paint')
      assert.equal(orca.colors()['ws-a'], '#44419a')
      assert.equal(lastPost().workspaceId, id)
      assert.equal(lastPost().color, color)
      assert.equal(changes(worker.posts as readonly Post[]).filter((post) => (post as TintState).workspaceId === id).length, 1)
      assert.equal(lastStatus(orca.host).tone, 'accent')
      // The next visits change nothing.
      await visit('ws-a')
      await visit(id)
      assert.equal(orca.colors()[id], color)
      assert.deepEqual(problems(worker), [])
      await finish(worker)
    }
  }
})

test('D55: a workspace that exists at the update gets no color, whatever the order of the replay and the start-up work', async () => {
  for (let contextDelay = 0; contextDelay <= 40; contextDelay += 2) {
    // Storage of Tint 1.4.0. Orca's list lacks the active workspace at first, the worst case.
    const orca = orcaWith({
      storage: { colors: { 'ws-colored': '#44419a', 'ws-hidden': '#0b6e6e' } },
      listed: ['ws-colored', 'ws-plain'],
      active: workspace('ws-active'),
      slow: true,
      contextDelay
    })
    const first = await orca.start()
    await turns(contextDelay + 60)
    await first.idle()
    const name = `delay ${contextDelay}`
    assert.deepEqual(new Set(orca.known()), new Set(['ws-colored', 'ws-plain', 'ws-active']), name)
    assert.ok(orca.window().every((bar) => bar === 'plain'), name)
    orca.options.listed.push('ws-active', 'ws-hidden')
    await first.visit('ws-plain')
    await first.visit('ws-active')
    await first.visit('ws-colored')
    await finish(first.worker)
    const again = await orca.start()
    await again.visit('ws-active')
    await again.visit('ws-plain')
    assert.deepEqual(orca.colors(), { 'ws-colored': '#44419a', 'ws-hidden': '#0b6e6e' }, name)
    // The feature is on: a workspace made later gets a color.
    orca.options.listed.push('ws-new')
    await again.visit('ws-new')
    assert.ok(orca.colors()['ws-new'], name)
    await finish(again.worker)
  }
})

test('D55: with no workspace at the first start, the key is filled and the first workspace gets a color', async () => {
  const orca = orcaWith({ storage: {}, listed: [] })
  const { worker, visit } = await orca.start()
  assert.deepEqual(orca.known(), [])
  orca.options.listed.push('ws-new')
  await visit('ws-new')
  assert.ok(orca.colors()['ws-new'])
  await finish(worker)
})

test('D55: a cleared workspace stays plain after a switch away and back and after a restart', async () => {
  for (const clear of ['tint.clear', 'tint.clearAll', 'request']) {
    for (const own of [true, false]) {
      // `own`: a color of an existing workspace; else the color Tint gave a new one.
      const orca = orcaWith({
        storage: { colors: own ? { 'ws-a': '#44419a' } : {}, [KNOWN]: own ? ['ws-a', 'ws-b'] : ['ws-b'] },
        listed: ['ws-a', 'ws-b'],
        active: workspace('ws-b')
      })
      const first = await orca.start()
      await first.visit('ws-a')
      assert.ok(orca.colors()['ws-a'])
      await (clear === 'request' ? first.worker.request('tint.clear') : first.worker.command(clear))
      await first.visit('ws-b')
      await first.visit('ws-a')
      await finish(first.worker)
      const again = await orca.start()
      await again.visit('ws-b')
      await again.visit('ws-a')
      assert.deepEqual(orca.colors(), {}, `${clear}, own ${own}`)
      assert.equal(orca.window().at(-1), 'plain')
      await finish(again.worker)
    }
  }
})

test('D55: tint.clearAll keeps a colored workspace known that a crash left unknown', async () => {
  const orca = orcaWith({
    storage: { colors: { 'ws-a': '#44419a', 'ws-c': MAUVE }, [KNOWN]: ['ws-a'] },
    listed: ['ws-a', 'ws-c'],
    active: workspace('ws-a')
  })
  const { worker, visit } = await orca.start()
  await worker.command('tint.clearAll')
  await visit('ws-c')
  assert.deepEqual(orca.colors(), {})
  await finish(worker)
})

test('D55: a list that fails, is cut, skips a host or never comes gives no color; the next good answer fills the key', async () => {
  const some = ['ws-a']
  const bad: [string, () => Promise<unknown>][] = [
    ['fails', () => Promise.reject(new Error('no list'))],
    ['is cut', () => Promise.resolve(listOf(some, { truncated: true }))],
    ['skips a WSL host', () => Promise.resolve(listOf(some, { skippedHosts: [{ hostId: 'runtime:wsl', reason: 'offline' }] }))],
    ['never comes', () => new Promise(() => undefined)]
  ]
  for (const [name, list] of bad) {
    const orca = orcaWith({
      storage: { colors: { 'ws-c': MAUVE } },
      listed: ['ws-a', 'ws-b', 'ws-c'],
      active: workspace('ws-a'),
      list
    })
    const first = await orca.start()
    const from = orca.host.calls.length
    const start = Date.now()
    await first.open('ws-b')
    await first.open('ws-c')
    assert.ok(Date.now() - start < 500, `${name}: the paints do not wait for the list`)
    assert.deepEqual(orca.window(from), [MAUVE], `${name}: ws-b is plain as ws-a was, then ws-c`)
    await first.idle()
    await first.visit('ws-b')
    await finish(first.worker)
    const again = await orca.start()
    assert.equal(orca.known(), undefined, name)
    assert.deepEqual(orca.colors(), { 'ws-c': MAUVE }, name)
    orca.options.list = null
    await again.visit('ws-a')
    assert.deepEqual(new Set(orca.known()), new Set(['ws-a', 'ws-b', 'ws-c']), name)
    await again.visit('ws-b')
    assert.deepEqual(orca.colors(), { 'ws-c': MAUVE }, name)
    orca.options.listed.push('ws-new')
    await again.visit('ws-new')
    assert.ok(orca.colors()['ws-new'], name)
    assert.deepEqual(problems(again.worker), [], name)
    await finish(again.worker)
  }
})

test('D55: a new workspace whose list does not come shows the plain theme, and gets its color at the next switch', async () => {
  for (const list of [() => Promise.reject(new Error('no list')), () => new Promise(() => undefined)]) {
    const orca = orcaWith({
      storage: { colors: { 'ws-a': '#44419a' }, [KNOWN]: ['ws-a'] },
      listed: ['ws-a', 'ws-new'],
      active: workspace('ws-a'),
      list
    })
    const { worker, visit } = await orca.start()
    await visit('ws-new')
    assert.equal(orca.window().at(-1), 'plain', 'the window does not keep the color of ws-a')
    assert.deepEqual(orca.known(), ['ws-a'])
    orca.options.list = null
    await visit('ws-a')
    await visit('ws-new')
    assert.equal(orca.window().at(-1), orca.colors()['ws-new'])
    await finish(worker)
  }
})

test('D55: a workspace that a whole list does not have gets no color, now or later, as one on another paired computer', async () => {
  const orca = orcaWith({
    storage: { colors: { 'ws-a': '#44419a' }, [KNOWN]: ['ws-a'] },
    listed: ['ws-a'],
    active: workspace('ws-a')
  })
  const { worker, visit } = await orca.start()
  await visit('repo::/on/the/server')
  assert.equal(orca.window().at(-1), 'plain')
  const lists = orca.lists()
  await visit('ws-a')
  await visit('repo::/on/the/server')
  assert.equal(orca.lists(), lists, 'the list is read once')
  orca.options.listed.push('repo::/on/the/server')
  await visit('ws-a')
  await visit('repo::/on/the/server')
  assert.deepEqual(orca.colors(), { 'ws-a': '#44419a' })
  await finish(worker)
})

test('D55: a new workspace in a list that skips a host gets its color', async () => {
  const orca = orcaWith({ storage: { [KNOWN]: ['ws-a'] }, listed: [], active: workspace('ws-a') })
  orca.options.list = () =>
    Promise.resolve(listOf(['ws-a', 'ws-new'], { skippedHosts: [{ hostId: 'runtime:wsl', reason: 'offline' }] }))
  const { worker, visit } = await orca.start()
  await visit('ws-new')
  assert.ok(orca.colors()['ws-new'])
  // One that is missing may be on the skipped host: no color, and not known yet.
  await visit('ws-other')
  assert.equal(orca.colors()['ws-other'], undefined)
  assert.ok(!orca.known()?.includes('ws-other'))
  await finish(worker)
})

test('D55: two quick switches give each new workspace one color, saved once; a quick switch away keeps the active one on screen', async () => {
  for (const slow of [false, true]) {
    for (const last of ['ws-n2', 'ws-a']) {
      for (let gap = 0; gap <= 12; gap += 3) {
        const orca = orcaWith({
          storage: { colors: { 'ws-a': '#44419a' }, [KNOWN]: ['ws-a'] },
          listed: ['ws-a', 'ws-n1', 'ws-n2'],
          active: workspace('ws-a'),
          slow
        })
        const { worker, open, idle, lastPost } = await orca.start()
        const from = orca.host.calls.length
        const events = [open('ws-n1')]
        await turns(gap)
        // The same workspace twice: Orca sends an event for each new terminal too.
        events.push(open('ws-n1'), open(last))
        await Promise.all(events)
        await idle()
        const name = `${last}, slow ${slow}, gap ${gap}`
        const added = last === 'ws-a' ? ['ws-n1'] : ['ws-n1', 'ws-n2']
        assert.deepEqual(Object.keys(orca.colors()).sort(), ['ws-a', ...added].sort(), name)
        assert.equal(writes(orca.host.calls.slice(from)).filter((key) => key === 'colors').length, added.length, name)
        assert.ok(!orca.window(from).includes('plain'), name)
        const active = orca.colors()[last]
        assert.equal(orca.window().at(-1), active, `${name}: the window`)
        assert.equal(lastPost().workspaceId, last, `${name}: the panel`)
        assert.equal(lastPost().color, active, `${name}: the panel`)
        await finish(worker)
      }
    }
  }
})

test('D55: a failed write of the color leaves the workspace unknown, and the next switch tries again', async () => {
  const failing = new Set(['colors'])
  const orca = orcaWith({
    storage: { colors: { 'ws-a': '#44419a' }, [KNOWN]: ['ws-a'] },
    listed: ['ws-a', 'ws-new'],
    active: workspace('ws-a'),
    refuse: (key) => failing.has(key)
  })
  const { worker, visit } = await orca.start()
  await visit('ws-new')
  assert.deepEqual(orca.known(), ['ws-a'])
  assert.deepEqual(orca.colors(), { 'ws-a': '#44419a' })
  assert.equal(orca.window().at(-1), 'plain')
  assert.equal(problems(worker).length, 1)
  failing.clear()
  await visit('ws-a')
  await visit('ws-new')
  assert.equal(orca.window().at(-1), orca.colors()['ws-new'])
  assert.ok(orca.known()?.includes('ws-new'))
  await finish(worker)
})

test('D55: a stop between the two writes keeps the color, picks no second one, and a clear after it stays a clear', async () => {
  const failing = new Set([KNOWN])
  const orca = orcaWith({
    storage: { colors: {}, [KNOWN]: ['ws-a'] },
    listed: ['ws-a', 'ws-new'],
    active: workspace('ws-a'),
    refuse: (key) => failing.has(key)
  })
  const first = await orca.start()
  await first.visit('ws-new')
  const color = orca.colors()['ws-new']
  assert.ok(color)
  assert.deepEqual(orca.known(), ['ws-a'])
  assert.equal(orca.window().at(-1), color)
  await finish(first.worker)
  failing.clear()
  const again = await orca.start()
  await again.worker.command('tint.clear')
  await again.visit('ws-a')
  await again.visit('ws-new')
  assert.deepEqual(orca.colors(), {})
  await finish(again.worker)

  // The same stop with no clear: the next start keeps the color and marks the workspace.
  const kept = orcaWith({ storage: { colors: { 'ws-new': SKY }, [KNOWN]: ['ws-a'] }, listed: ['ws-a', 'ws-new'], active: workspace('ws-new') })
  const { worker, visit } = await kept.start()
  await visit('ws-new')
  assert.deepEqual(kept.colors(), { 'ws-new': SKY })
  assert.deepEqual(kept.known(), ['ws-a', 'ws-new'])
  await finish(worker)
})

test('D55: a worker that stops before the color is saved gives it after the restart, once', async () => {
  const orca = orcaWith({
    storage: { colors: {}, [KNOWN]: ['ws-a'] },
    listed: ['ws-a', 'ws-new'],
    active: workspace('ws-a'),
    list: () => new Promise(() => undefined)
  })
  const first = await orca.start()
  void first.open('ws-new')
  await turns(3)
  await first.worker.deactivate()
  orca.options.list = null
  const from = orca.host.calls.length
  const again = await orca.start()
  await again.visit('ws-new')
  const color = orca.colors()['ws-new']
  assert.ok(color)
  assert.equal(writes(orca.host.calls.slice(from)).filter((key) => key === 'colors').length, 1)
  // The late answer of the stopped worker's list limit changes nothing.
  await new Promise((resolve) => setTimeout(resolve, 1100))
  assert.equal(orca.colors()['ws-new'], color)
  await finish(again.worker)
})

test('D55: a command on a new workspace right after the switch, or before its event, wins over the pick', async () => {
  const run: [string, (worker: Worker) => Promise<unknown>, (color: string | undefined) => boolean][] = [
    ['tint.set', (worker) => worker.request('tint.set', { hex: '#ff6600' }), (color) => color === '#ff6600'],
    ['tint.random', (worker) => worker.command('tint.random'), (color) => color !== undefined],
    ['tint.clear', (worker) => worker.command('tint.clear'), (color) => color === undefined],
    ['tint.clearAll', (worker) => worker.command('tint.clearAll'), (color) => color === undefined]
  ]
  for (const [name, command, right] of run) {
    for (const early of [false, true]) {
      for (let gap = 0; gap <= 12; gap += 3) {
        const orca = orcaWith({
          storage: { colors: {}, [KNOWN]: ['ws-a'] },
          listed: ['ws-a', 'ws-new'],
          active: workspace('ws-a'),
          slow: true
        })
        const { worker, open, visit, idle } = await orca.start()
        orca.options.active = workspace('ws-new', 'ws-new')
        const work = early ? [command(worker as Worker)] : [open('ws-new')]
        await turns(gap)
        work.push(early ? open('ws-new') : command(worker as Worker))
        await Promise.all(work)
        await idle()
        const color = orca.colors()['ws-new']
        const label = `${name}, early ${early}, gap ${gap}: ${color}`
        assert.ok(right(color), label)
        assert.equal(orca.window().at(-1), color ? tokensOf(appearanceOf(color, 'dark') as unknown as ApplyParams)['--tab-bar'] : 'plain', label)
        await visit('ws-a')
        await visit('ws-new')
        assert.equal(orca.colors()['ws-new'], color, label)
        await finish(worker)
      }
    }
  }
})

test('D55: a known workspace paints at once while the queue waits for a list that never comes', async () => {
  const orca = orcaWith({
    storage: { colors: { 'ws-a': '#44419a', 'ws-b': MAUVE }, [KNOWN]: ['ws-a', 'ws-b', 'ws-c'] },
    listed: [],
    active: workspace('ws-a'),
    list: () => new Promise(() => undefined)
  })
  const { worker, open, idle } = await orca.start()
  const from = orca.host.calls.length
  const start = Date.now()
  const random = worker.command('tint.random')
  await turns(2)
  await open('ws-b')
  await open('ws-c')
  assert.deepEqual(orca.window(from), [MAUVE, 'plain'])
  assert.ok(Date.now() - start < 500, 'no wait for the queue or the list')
  assert.equal(orca.lists(), 1, 'a known workspace asks for no list')
  await random
  await idle()
  await finish(worker)
})

test('D55: a broken value of the known workspaces gives no workspace a color and is filled again', async () => {
  for (const broken of ['ws-a', 5, true, { 'ws-a': true }, ['ws-a', 5], [null], [['ws-a']]]) {
    const orca = orcaWith({ storage: { colors: {}, [KNOWN]: broken }, listed: ['ws-a', 'ws-b'], active: workspace('ws-a') })
    const { worker, visit } = await orca.start()
    await visit('ws-b')
    await visit('ws-a')
    assert.deepEqual(orca.colors(), {}, JSON.stringify(broken))
    assert.deepEqual(new Set(orca.known()), new Set(['ws-a', 'ws-b']), JSON.stringify(broken))
    await finish(worker)
  }
})

test('D55: Toggle light and dark still selects the mode when a switch to a new workspace holds its paint', async () => {
  const seen: unknown[] = []
  const { host, mount } = setup({
    module: onOrca({ major: 1, minor: 11 }, seen),
    keys: { [KNOWN]: ['ws-a'], [KNOWN_API]: { major: 1, minor: 11 } },
    colors: { 'ws-a': '#44419a' },
    initial: workspace('ws-a'),
    list: () => listOf(['ws-a', 'ws-new']) as { workspaces: ListedWorkspace[]; truncated: boolean }
  })
  const { worker } = await mount()
  seen.length = 0
  const toggle = worker.command('tint.toggleMode')
  await Promise.all([toggle, worker.emit('workspace.changed', { context: workspace('ws-new') })])
  await worker.command('tint.copy')
  assert.ok((host.data().storage.colors as Record<string, string>)['ws-new'])
  assert.equal(host.data().storage.mode, 'light')
  assert.equal(seen.at(-1), undefined, 'the last apply selects the mode')
  assert.ok(seen.length > 0)
  await finish(worker)
})

test('D55: the workspaces of another Orca profile get no color, and a really new one there gets one', async () => {
  const orca = orcaWith({ storage: { [KNOWN]: ['a1', 'a2'] }, listed: ['b1', 'b2', 'b3'] })
  const { worker, visit } = await orca.start()
  await visit('b1')
  await visit('b2')
  assert.deepEqual(orca.colors(), {})
  assert.ok(orca.window().every((bar) => bar === 'plain'), 'the window stays plain')
  assert.deepEqual(new Set(orca.known()), new Set(['a1', 'a2', 'b1', 'b2', 'b3']))
  orca.options.listed.push('b4')
  await visit('b4')
  assert.ok(orca.colors().b4, 'a new workspace of that profile')
  // Back in the first profile: nothing changes there, and a new workspace gets a color.
  orca.options.listed = ['a1', 'a2', 'a3']
  await visit('a1')
  await visit('a3')
  assert.deepEqual(Object.keys(orca.colors()), ['b4', 'a3'])
  assert.deepEqual(problems(worker), [])
  await finish(worker)
})

test('D55: another profile whose list is cut gets no color, and its workspaces stay unknown until a whole list', async () => {
  const orca = orcaWith({ storage: { [KNOWN]: ['a1'] }, listed: ['b1', 'b2'] })
  orca.options.list = () => Promise.resolve(listOf(['b1', 'b2'], { truncated: true }))
  const { worker, visit } = await orca.start()
  await visit('b1')
  assert.deepEqual(orca.known(), ['a1'])
  orca.options.list = null
  await visit('b2')
  await visit('b1')
  assert.deepEqual(orca.colors(), {})
  assert.deepEqual(new Set(orca.known()), new Set(['a1', 'b1', 'b2']))
  await finish(worker)
})

test('D55: when Orca had no workspace at the fill, the first ones get a color, also two made at once', async () => {
  const orca = orcaWith({ storage: { [KNOWN]: [] }, listed: ['ws-one', 'ws-two'] })
  const { worker, visit } = await orca.start()
  await visit('ws-one')
  await visit('ws-two')
  assert.deepEqual(Object.keys(orca.colors()), ['ws-one', 'ws-two'])
  await finish(worker)
})

test('D55: an Orca with a higher host API version fills the known workspaces again before it gives a color', async () => {
  const later = [
    { major: 1, minor: 11 },
    { major: 2, minor: 0 }
  ]
  for (const api of later) {
    const name = `${api.major}.${api.minor}`
    const orca = orcaWith({ storage: {}, listed: ['a', 'cleared'], active: workspace('a') })
    const first = await orca.start()
    await first.visit('cleared')
    await first.worker.command('tint.random')
    await first.worker.command('tint.clear')
    await finish(first.worker)
    assert.deepEqual(orca.host.data().storage[KNOWN_API], API_1_10, name)

    // The later Orca gives no whole list at first: no color, and a clear still counts.
    Object.assign(orca.options, { api, active: workspace('a'), listed: ['a', 'old', 'old-2'] })
    orca.options.list = () => Promise.resolve(listOf(['a', 'old', 'old-2'], { truncated: true }))
    const second = await orca.start()
    await second.visit('old')
    assert.deepEqual(orca.colors(), {}, name)
    assert.ok(!orca.known()?.includes('old'), name)
    await second.worker.command('tint.random')
    await second.worker.command('tint.clear')
    assert.ok(orca.known()?.includes('old'), `${name}: the clear is kept`)
    await finish(second.worker)

    orca.options.list = null
    orca.options.active = workspace('a')
    const third = await orca.start()
    await third.visit('old')
    await third.visit('old-2')
    assert.deepEqual(orca.colors(), {}, name)
    assert.ok(orca.known()?.includes('cleared'), `${name}: the ids known before stay known`)
    assert.deepEqual(orca.host.data().storage[KNOWN_API], api, name)
    orca.options.listed.push('cleared', 'new')
    await third.visit('new')
    await third.visit('cleared')
    assert.deepEqual(Object.keys(orca.colors()), ['new'], name)
    await finish(third.worker)
  }
})

test('D55: a fill without a host API version counts as older than any version; an Orca without one fills nothing again', async () => {
  // [saved, now, whether the key is filled again]
  const cases: [unknown, { major: number; minor: number } | null, boolean][] = [
    [null, API_1_10, true],
    ['1.10', API_1_10, true],
    [{ major: 1, minor: 11 }, API_1_10, false],
    [API_1_10, null, false],
    [null, null, false]
  ]
  for (const [saved, api, again] of cases) {
    const name = JSON.stringify([saved, api])
    const orca = orcaWith({ storage: { [KNOWN]: ['a'], [KNOWN_API]: saved }, listed: ['a', 'b'], active: workspace('a'), api })
    const { worker, visit } = await orca.start()
    await visit('b')
    assert.equal(orca.colors().b === undefined, again, name)
    orca.options.listed.push('c')
    await visit('c')
    assert.ok(orca.colors().c, name)
    await finish(worker)
  }
})

test('D55: two events of one new workspace, the first list too late: the window shows the color only', async () => {
  const orca = orcaWith({
    storage: { colors: { 'ws-a': '#44419a' }, [KNOWN]: ['ws-a'] },
    listed: ['ws-a', 'ws-new'],
    active: workspace('ws-a')
  })
  const { worker, open, idle } = await orca.start()
  const from = orca.host.calls.length
  orca.options.list = () => new Promise(() => undefined)
  const first = open('ws-new')
  while (orca.lists() === 0) {
    await turns(1)
  }
  orca.options.list = null
  await Promise.all([first, open('ws-new')])
  await idle()
  const color = orca.colors()['ws-new']
  assert.ok(color)
  assert.deepEqual(orca.window(from), [tokensOf(appearanceOf(color, 'dark') as unknown as ApplyParams)['--tab-bar']])
  await finish(worker)
})

test('D55: the only workspace of the list gets a color, although Tint knows none of the others', async () => {
  const orca = orcaWith({ storage: { [KNOWN]: ['ws-deleted'] }, listed: ['ws-only'] })
  const { worker, visit } = await orca.start()
  await visit('ws-only')
  assert.ok(orca.colors()['ws-only'])
  await finish(worker)
})

test('D55: while a later Orca gives no whole list, an unknown workspace shows the plain theme at once', async () => {
  const orca = orcaWith({
    storage: { colors: { 'ws-a': '#44419a' }, [KNOWN]: ['ws-a'] },
    listed: [],
    active: workspace('ws-a'),
    list: () => Promise.resolve(listOf(['ws-a', 'ws-old'], { truncated: true })),
    api: { major: 1, minor: 11 }
  })
  const { worker, visit } = await orca.start()
  await visit('ws-old')
  assert.equal(orca.window().at(-1), 'plain', 'the window does not keep the color of ws-a')
  await finish(worker)
})

/** Profile A fills the known workspaces while `b1` of profile B has a color; then Orca shows profile B. */
async function otherProfile(options: { slow?: boolean } = {}) {
  const orca = orcaWith({
    storage: { colors: { a1: '#44419a', b1: MAUVE } },
    listed: ['a1', 'a2'],
    active: workspace('a1'),
    ...options
  })
  const { worker } = await orca.start()
  await finish(worker)
  assert.deepEqual(new Set(orca.known()), new Set(['a1', 'a2']), 'b1 has a color only, so it is not known')
  orca.options.listed = ['b1', 'b2']
  orca.options.active = null
  return orca
}

test('D55: a colored workspace of another profile does not make its other workspaces look new', async () => {
  type Started = Awaited<ReturnType<ReturnType<typeof orcaWith>['start']>>
  const set = (worker: Worker) => worker.request('tint.set', { hex: '#ff6600' })
  const clear = (worker: Worker) => worker.command('tint.clear')
  const clearAll = (worker: Worker) => worker.command('tint.clearAll')
  // A command on b1 before its event: Orca answers b1 as the active workspace already.
  const early = (command: (worker: Worker) => Promise<unknown>) => async ({ worker, visit }: Started, orca: ReturnType<typeof orcaWith>) => {
    orca.options.active = workspace('b1', 'b1')
    await command(worker as Worker)
    await visit('b1')
  }
  const late = (command: (worker: Worker) => Promise<unknown>) => async ({ worker, visit }: Started) => {
    await visit('b1')
    await command(worker as Worker)
  }
  const cases: [string, (started: Started, orca: ReturnType<typeof orcaWith>) => Promise<unknown>, string | undefined][] = [
    ['b1 first', ({ visit }) => visit('b1'), MAUVE],
    ['b2 first', async ({ visit }) => (await visit('b2'), visit('b1')), MAUVE],
    ['tint.set before the event', early(set), '#ff6600'],
    ['tint.set after the event', late(set), '#ff6600'],
    ['tint.clear before the event', early(clear), undefined],
    ['tint.clear after the event', late(clear), undefined],
    ['tint.clearAll before the event', early(clearAll), undefined],
    ['tint.clearAll after the event', late(clearAll), undefined]
  ]
  for (const [name, first, color] of cases) {
    for (const slow of [false, true]) {
      const orca = await otherProfile({ slow })
      const started = await orca.start()
      await first(started, orca)
      await started.visit('b2')
      assert.equal(orca.colors().b2, undefined, `${name}: b2 stays plain`)
      assert.equal(orca.window().at(-1), 'plain', name)
      await finish(started.worker)

      const again = await orca.start()
      await again.visit('b1')
      await again.visit('b2')
      assert.equal(orca.colors().b1, color, `${name}: b1 after a restart`)
      assert.equal(orca.colors().b2, undefined, `${name}: b2 after a restart`)
      orca.options.listed.push('b3')
      await again.visit('b3')
      assert.ok(orca.colors().b3, `${name}: a new workspace of that profile`)

      const before = { ...orca.colors() }
      orca.options.listed = ['a1', 'a2']
      await again.visit('a1')
      await again.visit('a2')
      assert.deepEqual(orca.colors(), before, `${name}: back in the first profile`)
      assert.deepEqual(problems(again.worker), [], name)
      await finish(again.worker)
    }
  }
})

test('D55: with no whole list a colored workspace of another profile paints at once and stays unknown', async () => {
  const lists: [string, () => Promise<unknown>][] = [
    ['never comes', () => new Promise(() => undefined)],
    ['fails', () => Promise.reject(new Error('no list'))],
    ['is cut', () => Promise.resolve(listOf(['b1', 'b2'], { truncated: true }))]
  ]
  for (const [name, list] of lists) {
    const orca = await otherProfile()
    orca.options.list = list
    const { worker, open, idle, visit } = await orca.start()
    const from = orca.host.calls.length
    const start = Date.now()
    await open('b1')
    assert.ok(Date.now() - start < 500, `${name}: the paint does not wait for the list`)
    assert.deepEqual(orca.window(from), [MAUVE], name)
    await worker.request('tint.set', { hex: '#ff6600' })
    await idle()
    assert.equal(orca.colors().b1, '#ff6600', name)
    assert.deepEqual(new Set(orca.known()), new Set(['a1', 'a2']), name)
    orca.options.list = null
    await visit('b2')
    assert.equal(orca.colors().b2, undefined, name)
    assert.deepEqual(new Set(orca.known()), new Set(['a1', 'a2', 'b1', 'b2']), name)
    await finish(worker)
  }
})

test('D55: after Clear all in one profile, each workspace that had a color stays plain, also after a restart', async () => {
  // a3 has a color and is archived at the fill; b1 is a workspace of another profile.
  const orca = orcaWith({
    storage: { colors: { a1: '#44419a', a3: SKY, b1: MAUVE } },
    listed: ['a1', 'a2'],
    active: workspace('a1')
  })
  const first = await orca.start()
  await first.worker.command('tint.clearAll')
  await first.visit('a2')
  await first.visit('a1')
  orca.options.listed = ['a1', 'a2', 'a3']
  await first.visit('a3')
  orca.options.listed = ['b1', 'b2']
  await first.visit('b1')
  assert.deepEqual(orca.colors(), {})
  await finish(first.worker)
  const again = await orca.start()
  await again.visit('b1')
  orca.options.listed = ['a1', 'a2', 'a3']
  await again.visit('a1')
  await again.visit('a3')
  assert.deepEqual(orca.colors(), {})
  await finish(again.worker)
})
