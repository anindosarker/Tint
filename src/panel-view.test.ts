// Node tests of the Tint panel view: the markup for each state and what each press does.
import { assert, test } from 'orca/testing'
import manifest from '../orca-plugin.json' with { type: 'json' }
import { DEFAULT_FAVORITES, type FavoriteSlot } from './colors'
import { PALETTES, windowLibrary } from './palettes'
import {
  CSS,
  INITIAL,
  INVALID_HEX,
  MODE_WATCH,
  SHORTCUTS,
  THEME_SETTLE_MS,
  answered,
  centerOf,
  closeTipOnEscape,
  customPickerValue,
  escapeHtml,
  failed,
  keptElements,
  keysOf,
  markup,
  modeAnswered,
  modeSent,
  modeToSend,
  modeToggled,
  navTarget,
  press,
  rebuilt,
  renderPlan,
  renderer,
  revealRadius,
  revealed,
  revealsFrom,
  schemeOf,
  themeSeen,
  tintChanged,
  tipMarkup,
  tipPosition,
  topCenter,
  withTint,
  type Action,
  type Origin,
  type TransitionDocument,
  type ViewState
} from './panel-view'
import type { TintState } from './protocol'

const OCEAN: TintState = {
  workspaceId: 'ws-a',
  workspaceName: 'orca-plugin-root',
  color: '#1a6e9c',
  colorName: 'Ocean',
  favorites: DEFAULT_FAVORITES,
  mode: 'dark'
}
const NO_COLOR: TintState = { ...OCEAN, color: null, colorName: null }
const NO_WORKSPACE: TintState = {
  workspaceId: null,
  workspaceName: null,
  color: null,
  colorName: null,
  favorites: DEFAULT_FAVORITES,
  mode: 'dark'
}

const view = (tint: TintState | null, more: Partial<ViewState> = {}): ViewState => ({ ...INITIAL, tint, ...more })

/** The opening tags of every `<button>` in `html`. */
const buttons = (html: string): string[] => html.match(/<button\b[^>]*>/g) ?? []
/** The opening tags of every control: buttons and inputs. */
const controls = (html: string): string[] => html.match(/<(?:button|input)\b[^>]*>/g) ?? []
const labelOf = (tag: string): string | undefined => /aria-label="([^"]*)"/.exec(tag)?.[1]
const withLabel = (html: string, label: string): string => {
  const tag = controls(html).find((item) => labelOf(item) === label || item.includes(`data-key="${label}"`))
  assert.ok(tag, `a control ${label}`)
  return tag
}
/** `pattern` finds nothing in `text`. */
const noMatch = (text: string, pattern: RegExp, message?: string): void => assert.ok(!pattern.test(text), message ?? `no ${pattern}`)
const isDisabled = (tag: string): boolean => /\sdisabled(?=[\s>])/.test(tag)

/** Runs `actions` from `state` and returns the last outcome. */
function run(state: ViewState, ...actions: Action[]) {
  let outcome = press(state, actions[0])
  for (const action of actions.slice(1)) {
    outcome = press(outcome.state, action)
  }
  return outcome
}

test('the markup for Ocean shows the workspace, the swatch, 8 favorites and 61 library colors', () => {
  const html = markup(view(OCEAN))
  assert.match(html, /<p class="workspace"[^>]*>orca-plugin-root<\/p>/)
  assert.match(html, /<div class="current" data-swatch="#1a6e9c"><span class="big" data-ink="#ffffff">Ocean<\/span><span class="small mono" data-ink="#ffffff">#1a6e9c<\/span><\/div>/)

  const tiles = buttons(html).filter((tag) => tag.includes('data-action="tile"'))
  assert.deepEqual(
    tiles.map(labelOf),
    DEFAULT_FAVORITES.map((slot, index) => `Favorite ${index + 1}: ${slot?.name} ${slot?.hex}`)
  )
  for (let slot = 1; slot <= 8; slot += 1) {
    assert.match(html, new RegExp(`<span class="slot" data-ink="#[0-9a-f]{6}">${slot}</span>`))
  }

  const dots = buttons(html).filter((tag) => tag.includes('data-action="library"'))
  assert.equal(dots.length, 61)
  assert.deepEqual(
    dots.map(labelOf),
    windowLibrary().map((color) => `${color.palette} ${color.name} ${color.applied}`)
  )
  const rows = html.match(/<div class="lib-row"><span class="palette">([^<]*)<\/span>/g) ?? []
  assert.deepEqual(
    rows.map((row) => /palette">([^<]*)</.exec(row)?.[1]),
    PALETTES.map((name) => escapeHtml(name))
  )
  // D15, D38: each dot shows the window color, the official deep value, with its accent (light) as the ring.
  const mauve = windowLibrary()[0]
  assert.equal(mauve.applied, '#8839ef')
  for (const [index, color] of windowLibrary().entries()) {
    const tag = dots[index]
    assert.match(tag, new RegExp(`data-swatch="${color.applied}"`))
    assert.match(tag, new RegExp(`data-ink="${color.light}"`))
    assert.match(tag, new RegExp(`title="${color.palette} ${color.name} ${color.applied} \\(accent ${color.light}\\)"`))
  }
  assert.match(CSS, /\.dot \{[^}]*box-shadow: inset 0 0 0 2px currentColor;/)
  assert.match(CSS, /\.dot\.ring \{[^}]*inset 0 0 0 2px currentColor;/)

  const current = controls(html).filter((tag) => tag.includes('aria-current="true"'))
  assert.deepEqual(current.map(labelOf), ['Favorite 2: Ocean #1a6e9c'])
  assert.ok(current.every((tag) => tag.includes('#1a6e9c')))
  assert.match(html, /<span class="swatch ring" data-swatch="#1a6e9c">/)
  // The Tab stop of the grid is the tile of the workspace color.
  assert.match(withLabel(html, 'Favorite 2: Ocean #1a6e9c'), /tabindex="0"/)
  assert.match(withLabel(html, 'Favorite 1: Indigo #44419a'), /tabindex="-1"/)
  assert.match(withLabel(html, 'Catppuccin Mauve #8839ef'), /tabindex="0"/)
  assert.ok(!controls(html).some(isDisabled), 'every control works')
})

test('a library color of the workspace has the ring and aria-current, and is the Tab stop', () => {
  const nord = windowLibrary().find((color) => color.palette === 'Nord' && color.name === 'Blue')
  assert.ok(nord)
  const html = markup(view({ ...OCEAN, color: nord.applied, colorName: 'Nord Blue' }))
  const tag = withLabel(html, `Nord Blue ${nord.applied}`)
  assert.match(tag, /class="dot ring"/)
  assert.match(tag, /aria-current="true"/)
  assert.match(tag, /tabindex="0"/)
  assert.match(withLabel(html, 'Catppuccin Mauve #8839ef'), /tabindex="-1"/)
  assert.equal(controls(html).filter((item) => item.includes('aria-current')).length, 1)
  // No favorite has the color: the first tile is the Tab stop.
  assert.match(withLabel(html, 'Favorite 1: Indigo #44419a'), /tabindex="0"/)
})

test('the hero of a library color shows the name, the applied hex and the accent hex', () => {
  const mauve = windowLibrary()[0]
  const html = markup(view({ ...OCEAN, color: mauve.applied, colorName: 'Catppuccin Mauve' }))
  assert.match(
    html,
    new RegExp(
      `<div class="current" data-swatch="${mauve.applied}"><span class="big" data-ink="#ffffff">Catppuccin Mauve</span>` +
        `<span class="small mono" data-ink="#ffffff">${mauve.applied} <span class="accent">accent #cba6f7</span></span></div>`
    )
  )
  // A color typed as the accent itself is applied as it is: no accent line.
  const typed = markup(view({ ...OCEAN, color: '#cba6f7', colorName: 'Catppuccin Mauve' }))
  assert.match(typed, /<span class="small mono" data-ink="#000000">#cba6f7<\/span><\/div>/)
})

test('a favorite whose name is its hex shows the hex once', () => {
  const favorites: FavoriteSlot[] = [...DEFAULT_FAVORITES]
  favorites[2] = { name: '#ff6600', hex: '#ff6600' }
  const html = markup(view({ ...OCEAN, favorites }))
  assert.ok(withLabel(html, 'Favorite 3: #ff6600'))
  assert.match(html, /<span class="caption">#ff6600<\/span>/)
})

test('each press sends its request', () => {
  const state = view(OCEAN)
  assert.deepEqual(press(state, { type: 'tile', slot: 3 }).request, { name: 'tint.set', input: { hex: '#2b6a3a' } })
  // A library swatch sends the color Tint applies: the official deep value, not the accent.
  assert.deepEqual(press(state, { type: 'library', index: 0 }).request, {
    name: 'tint.set',
    input: { hex: '#8839ef' }
  })
  assert.deepEqual(press(state, { type: 'random' }).request, { name: 'tint.random' })
  assert.deepEqual(press(state, { type: 'darken' }).request, { name: 'tint.darken' })
  assert.deepEqual(press(state, { type: 'lighten' }).request, { name: 'tint.lighten' })
  assert.deepEqual(press(state, { type: 'clear' }).request, { name: 'tint.clear' })
  assert.deepEqual(press(state, { type: 'toggleMode' }).request, { name: 'tint.toggleMode' })
  const copy = press(state, { type: 'copy' })
  assert.equal(copy.copy, '#1a6e9c')
  assert.equal(copy.request, undefined)
})

test('a + tile saves the workspace color into its slot', () => {
  const favorites: FavoriteSlot[] = [...DEFAULT_FAVORITES]
  favorites[7] = null
  const state = view({ ...OCEAN, color: '#ff6600', colorName: null, favorites })
  const html = markup(state)
  const tag = withLabel(html, 'Save the current color as favorite 8')
  assert.ok(!isDisabled(tag))
  assert.match(html, /<span class="caption">Empty<\/span>/)
  assert.deepEqual(press(state, { type: 'tile', slot: 8 }).request, {
    name: 'tint.editFavorite',
    input: { slot: 8, name: '#ff6600', hex: '#ff6600' }
  })
  const named = view({ ...OCEAN, favorites })
  assert.deepEqual(press(named, { type: 'tile', slot: 8 }).request, {
    name: 'tint.editFavorite',
    input: { slot: 8, name: 'Ocean', hex: '#1a6e9c' }
  })
})

test('the custom row: the live preview, Apply, Enter and the picker', () => {
  let state = view(OCEAN)
  assert.equal(customPickerValue(state), '#1a6e9c')
  const typed = press(state, { type: 'customInput', value: 'f60' })
  assert.equal(typed.render, false)
  assert.equal(typed.request, undefined)
  state = typed.state
  assert.equal(customPickerValue(state), '#ff6600')
  const applied = press(state, { type: 'apply' })
  assert.deepEqual(applied.request, { name: 'tint.set', input: { hex: '#ff6600' } })
  assert.equal(applied.after, 'clearCustom')
  const after = answered(applied.state, { ...OCEAN, color: '#ff6600', colorName: null }, applied.after)
  assert.equal(after.custom, '')
  assert.equal(after.tint?.color, '#ff6600')

  const picked = run(view(OCEAN), { type: 'pickerOpen' }, { type: 'pickerInput', value: '#123456' })
  assert.equal(picked.state.custom, '#123456')
  assert.equal(picked.request, undefined)
  assert.deepEqual(press(picked.state, { type: 'pickerChange', value: '#123456' }).request, {
    name: 'tint.set',
    input: { hex: '#123456' }
  })
  assert.equal(customPickerValue(view(NO_COLOR)), '#44419a')
})

test('Edit mode: the form, Use current color, Save, Cancel, × and Reset favorites', () => {
  let state = view(OCEAN)
  let outcome = press(state, { type: 'toggleEdit' })
  state = outcome.state
  let html = markup(state)
  assert.match(html, /data-action="toggleEdit"[^>]*aria-pressed="true"[^>]*>Done<\/button>/)
  assert.ok(withLabel(html, 'Edit favorite 3: Forest'))
  assert.equal(buttons(html).filter((tag) => tag.includes('data-action="emptySlot"')).length, 8)
  assert.ok(buttons(html).filter((tag) => tag.includes('data-action="emptySlot"')).every((tag) => tag.includes('tabindex="-1"')))
  assert.ok(withLabel(html, 'Empty favorite 3'))

  outcome = press(state, { type: 'tile', slot: 3 })
  assert.equal(outcome.request, undefined)
  state = outcome.state
  assert.deepEqual(state.form, { slot: 3, name: 'Forest', hex: '#2b6a3a', invalid: false })
  html = markup(state)
  assert.match(html, /<h3>Favorite 3<\/h3>/)
  assert.match(html, /data-key="form-name"[^>]*value="Forest"/)
  assert.match(html, /data-key="form-hex"[^>]*value="#2b6a3a"/)
  // The ring marks the tile of the open form, not the workspace color.
  assert.match(html, /<span class="swatch ring" data-swatch="#2b6a3a">/)
  noMatch(html, /<span class="swatch ring" data-swatch="#1a6e9c">/)

  state = press(state, { type: 'useCurrent' }).state
  assert.deepEqual(state.form, { slot: 3, name: 'Ocean', hex: '#1a6e9c', invalid: false })
  state = press(state, { type: 'formInput', field: 'name', value: 'Sea' }).state
  outcome = press(state, { type: 'save' })
  assert.deepEqual(outcome.request, { name: 'tint.editFavorite', input: { slot: 3, name: 'Sea', hex: '#1a6e9c' } })
  assert.equal(answered(outcome.state, OCEAN, outcome.after).form, null)

  outcome = press(state, { type: 'cancel' })
  assert.equal(outcome.request, undefined)
  assert.equal(outcome.state.form, null)
  assert.ok(outcome.state.editing)

  assert.deepEqual(press(state, { type: 'emptySlot', slot: 3 }).request, { name: 'tint.emptyFavorite', input: { slot: 3 } })
  assert.equal(press(view(OCEAN), { type: 'emptySlot', slot: 3 }).request, undefined, '× works in Edit mode only')

  assert.match(html, /data-action="resetAsk"/)
  noMatch(markup(view(OCEAN)), /Reset favorites/)
  outcome = press(state, { type: 'resetAsk' })
  assert.equal(outcome.request, undefined)
  html = markup(outcome.state)
  assert.match(html, /Put the 8 presets back\?/)
  assert.equal(press(outcome.state, { type: 'resetNo' }).request, undefined)
  assert.equal(press(outcome.state, { type: 'resetNo' }).state.confirmReset, false)
  const reset = press(outcome.state, { type: 'resetYes' })
  assert.deepEqual(reset.request, { name: 'tint.resetFavorites' })
  assert.equal(answered(reset.state, OCEAN, reset.after).confirmReset, false)

  const done = press(state, { type: 'toggleEdit' }).state
  assert.equal(done.editing, false)
  assert.equal(done.form, null)
  assert.match(markup(done), />Edit<\/button>/)
})

test('the form of an empty slot starts with the workspace color, or empty with no color', () => {
  const favorites: FavoriteSlot[] = [...DEFAULT_FAVORITES]
  favorites[7] = null
  const edit = run(view({ ...OCEAN, favorites }), { type: 'toggleEdit' }, { type: 'tile', slot: 8 })
  assert.deepEqual(edit.state.form, { slot: 8, name: 'Ocean', hex: '#1a6e9c', invalid: false })
  const plain = run(view({ ...NO_COLOR, favorites }), { type: 'toggleEdit' }, { type: 'tile', slot: 8 })
  assert.deepEqual(plain.state.form, { slot: 8, name: '', hex: '', invalid: false })
  const html = markup(plain.state)
  assert.ok(!isDisabled(withLabel(html, 'Edit favorite 8: Empty')))
  assert.ok(isDisabled(withLabel(html, 'useCurrent')))
})

test('no workspace: the box, every control but the light and dark button disabled, no ring', () => {
  const html = markup(view(NO_WORKSPACE))
  assert.match(html, /<div class="placeholder tall">No workspace is active\.<\/div>/)
  const all = controls(html)
  assert.ok(all.length >= 61 + 8 + 6 + 4)
  assert.deepEqual(
    all.filter((tag) => !isDisabled(tag)),
    [withLabel(html, 'Switch to light mode')],
    'only the light and dark button (D35)'
  )
  noMatch(html, /aria-current|class="[^"]*\bring\b/)
  // The favorites and the library still show their colors.
  assert.match(html, /data-swatch="#44419a"/)
  assert.match(html, new RegExp(`data-swatch="${windowLibrary()[0].applied}"`))
  for (const action of [{ type: 'random' }, { type: 'tile', slot: 1 }, { type: 'library', index: 0 }, { type: 'apply' }] as Action[]) {
    assert.equal(press(view(NO_WORKSPACE, { custom: '#123' }), action).request, undefined)
  }
})

test('no color: the box, and the color controls disabled', () => {
  const favorites: FavoriteSlot[] = [...DEFAULT_FAVORITES]
  favorites[7] = null
  const html = markup(view({ ...NO_COLOR, favorites }))
  assert.match(html, /<span class="big">No color<\/span><span class="small muted">Pick a swatch or press Random\.<\/span>/)
  for (const label of ['Darken color', 'Lighten color', 'Copy hex', 'Clear color', 'Save the current color as favorite 8']) {
    assert.ok(isDisabled(withLabel(html, label)), label)
  }
  assert.match(withLabel(html, 'Save the current color as favorite 8'), /title="Pick a color first"/)
  assert.ok(!isDisabled(withLabel(html, 'random')))
  assert.ok(!isDisabled(withLabel(html, 'Favorite 1: Indigo #44419a')))
  noMatch(html, /aria-current|class="[^"]*\bring\b/)
  for (const type of ['darken', 'lighten', 'clear', 'copy'] as const) {
    const outcome = press(view(NO_COLOR), { type })
    assert.equal(outcome.request, undefined)
    assert.equal(outcome.copy, undefined)
  }
})

test('loading: the box, the library drawn, every control disabled', () => {
  const html = markup(INITIAL)
  assert.match(html, /Loading the workspace color/)
  assert.equal(buttons(html).filter((tag) => tag.includes('data-action="library"')).length, 61)
  assert.deepEqual(controls(html).filter((tag) => !isDisabled(tag)), [])
  assert.equal(press(INITIAL, { type: 'random' }).request, undefined)
})

test('an invalid hex in the custom field and in the form marks the field and sends nothing', () => {
  const custom = run(view(OCEAN), { type: 'customInput', value: '#12xz' }, { type: 'apply' })
  assert.equal(custom.request, undefined)
  let html = markup(custom.state)
  assert.match(withLabel(html, 'Custom hex'), /aria-invalid="true"/)
  assert.ok(html.includes(INVALID_HEX))
  assert.equal(INVALID_HEX, 'Not a hex color. Use #rgb or #rrggbb.')
  // The next key removes the mark.
  const next = press(custom.state, { type: 'customInput', value: '#12x' })
  assert.equal(next.render, true)
  noMatch(markup(next.state), /aria-invalid/)

  const form = run(view(OCEAN), { type: 'toggleEdit' }, { type: 'tile', slot: 3 }, { type: 'formInput', field: 'hex', value: 'blue' }, { type: 'save' })
  assert.equal(form.request, undefined)
  html = markup(form.state)
  assert.match(html, /data-key="form-hex"[^>]*aria-invalid="true"/)
  assert.ok(html.includes(INVALID_HEX))
  assert.ok(form.state.form, 'the form stays open')
})

test('a failed request shows the error line and keeps the last state', () => {
  const state = failed(view(OCEAN), 'timeout')
  const html = markup(state)
  assert.match(html, /<p class="error" role="alert">Tint could not change the color: timeout<\/p>/)
  assert.equal(state.tint, OCEAN)
  assert.equal(answered(state, OCEAN).error, null)
})

test('the Copy message', () => {
  assert.match(markup(view(OCEAN, { note: { copied: true, hex: '#1a6e9c' } })), /aria-live="polite">Copied #1a6e9c</)
  assert.match(
    markup(view(OCEAN, { note: { copied: false, hex: '#1a6e9c' } })),
    /aria-live="polite">Could not copy\. The hex is #1a6e9c\.</
  )
})

test('a favorite name is text: markup characters are escaped', () => {
  const favorites: FavoriteSlot[] = [...DEFAULT_FAVORITES]
  favorites[0] = { name: '<b>&"x"', hex: '#44419a' }
  const html = markup(view({ ...OCEAN, workspaceName: '<i>ws</i>', favorites }))
  assert.ok(html.includes('&lt;b&gt;&amp;&quot;x&quot;'))
  noMatch(html, /<b>|<i>/)
  const edit = markup(run(view({ ...OCEAN, favorites }), { type: 'toggleEdit' }, { type: 'tile', slot: 1 }).state)
  assert.match(edit, /value="&lt;b&gt;&amp;&quot;x&quot;"/)
  noMatch(edit, /<b>/)
})

test('a new state from the worker keeps the fields, the form and Edit mode', () => {
  const typed = run(view(OCEAN), { type: 'customInput', value: '12' }, { type: 'toggleEdit' }, { type: 'tile', slot: 3 })
  const forest = { ...OCEAN, color: '#2b6a3a', colorName: 'Forest' }
  const next = withTint(typed.state, forest)
  assert.equal(next.custom, '12')
  assert.ok(next.editing)
  assert.deepEqual(next.form, typed.state.form)
  const html = markup(next)
  assert.match(withLabel(html, 'Custom hex'), /value="12"/)
  assert.match(html, /<h3>Favorite 3<\/h3>/)
  // Outside the form the ring follows the new color.
  const plain = markup(withTint(view(OCEAN), forest))
  assert.match(plain, /<span class="swatch ring" data-swatch="#2b6a3a">/)
  noMatch(plain, /<span class="swatch ring" data-swatch="#1a6e9c">/)
})

test('arrow keys, Home and End move in the favorites grid and the library', () => {
  assert.equal(navTarget('favorites', 1, 'ArrowRight'), 2)
  assert.equal(navTarget('favorites', 4, 'ArrowRight'), 4)
  assert.equal(navTarget('favorites', 2, 'ArrowDown'), 6)
  assert.equal(navTarget('favorites', 6, 'ArrowUp'), 2)
  assert.equal(navTarget('favorites', 7, 'Home'), 5)
  assert.equal(navTarget('favorites', 5, 'End'), 8)
  assert.equal(navTarget('favorites', 5, 'Tab'), null)
  assert.equal(navTarget('library', 0, 'ArrowRight'), 1)
  assert.equal(navTarget('library', 0, 'ArrowLeft'), 0)
  assert.equal(navTarget('library', 2, 'ArrowDown'), 5)
  assert.equal(navTarget('library', 5, 'ArrowUp'), 2)
  assert.equal(navTarget('library', 5, 'End'), 7)
  // From a row of 5 (Nord) to a row of 3 (Dracula): its last color.
  assert.equal(navTarget('library', 12, 'ArrowDown'), 15)
  assert.equal(navTarget('library', 15, 'ArrowUp'), 10)
  assert.equal(navTarget('library', 60, 'ArrowDown'), 60)
})

test('the Tab order of the controls follows module 1.6.9', () => {
  const html = markup(run(view(OCEAN), { type: 'toggleEdit' }, { type: 'tile', slot: 3 }).state)
  const order = controls(html)
    .filter((tag) => !tag.includes('tabindex="-1"'))
    .map((tag) => /data-key="([^"]*)"/.exec(tag)?.[1])
  assert.deepEqual(order, [
    'random',
    'darken',
    'lighten',
    'copy',
    'clear',
    'toggleMode',
    'toggleEdit',
    'tile-2',
    'form-name',
    'form-picker',
    'form-hex',
    'useCurrent',
    'save',
    'cancel',
    'resetAsk',
    'custom-picker',
    'custom-hex',
    'apply',
    'lib-0'
  ])
  assert.equal(html.match(/<h2\b/g)?.length, 3)
})

test('the CSS uses only --orca-* variables for surfaces and text', () => {
  noMatch(CSS, /#[0-9a-f]{3,6}\b/i)
  assert.match(CSS, /outline: 2px solid var\(--orca-ring\); outline-offset: 2px/)
  assert.match(CSS, /@media \(max-width: 279px\)/)
  assert.match(CSS, /color-mix\(in srgb, var\(--orca-foreground\) 15%, transparent\)/)
})

/** The `data-key` values of the buttons with `tabindex="0"` in the arrow-key group `group`. */
const tabStops = (html: string, group: string): string[] =>
  buttons(html)
    .filter((tag) => tag.includes(`data-nav="${group}"`) && tag.includes('tabindex="0"'))
    .map((tag) => /data-key="([^"]*)"/.exec(tag)?.[1] ?? '')

test('the favorites grid and the library each have exactly one Tab stop in every state', () => {
  const states = [
    INITIAL,
    view(OCEAN),
    view(NO_COLOR),
    view(NO_WORKSPACE),
    run(view(OCEAN), { type: 'toggleEdit' }, { type: 'tile', slot: 3 }).state
  ]
  for (const state of states) {
    const html = markup(state)
    assert.equal(tabStops(html, 'favorites').length, 1)
    assert.equal(tabStops(html, 'library').length, 1)
  }
})

test('a control that a render can remove names the control that gets the focus instead', () => {
  const open = run(view(OCEAN), { type: 'toggleEdit' }, { type: 'tile', slot: 3 }).state
  let html = markup(open)
  for (const key of ['form-name', 'form-picker', 'form-hex', 'useCurrent', 'save', 'cancel']) {
    assert.match(withLabel(html, key), /data-fallback="tile-3"/, key)
  }
  // The x button of each filled slot has its own key and goes back to its tile.
  assert.match(html, /data-action="emptySlot" data-slot="3" data-key="remove-3" data-fallback="tile-3" tabindex="-1"/)
  // Escape or Cancel closes the form; the tile it names is still there.
  const closed = press(open, { type: 'cancel' })
  assert.equal(closed.state.form, null)
  assert.equal(closed.render, true)
  assert.ok(markup(closed.state).includes('data-key="tile-3"'))

  const asking = press(open, { type: 'resetAsk' }).state
  html = markup(asking)
  assert.match(withLabel(html, 'resetYes'), /data-fallback="resetAsk"/)
  assert.match(withLabel(html, 'resetNo'), /data-fallback="resetAsk"/)
  assert.ok(markup(press(asking, { type: 'resetNo' }).state).includes('data-key="resetAsk"'))
})

test('a picker input never rebuilds the markup, also when it removes the invalid mark', () => {
  const custom = run(view(OCEAN), { type: 'customInput', value: '#12xz' }, { type: 'apply' }).state
  assert.equal(custom.customInvalid, true)
  const picked = press(press(custom, { type: 'pickerOpen' }).state, { type: 'pickerInput', value: '#ff6600' })
  assert.equal(picked.render, false)
  assert.equal(picked.state.customInvalid, false)
  assert.equal(picked.state.custom, '#ff6600')
  noMatch(markup(picked.state), /aria-invalid/)

  const form = run(view(OCEAN), { type: 'toggleEdit' }, { type: 'tile', slot: 3 }, { type: 'formInput', field: 'hex', value: 'blue' }, { type: 'save' }).state
  assert.equal(form.form?.invalid, true)
  const formPicked = press(form, { type: 'formPicker', value: '#ff6600' })
  assert.equal(formPicked.render, false)
  assert.equal(formPicked.state.form?.invalid, false)
  assert.equal(formPicked.state.form?.hex, '#ff6600')
  // A key in a text field still renders to remove the mark (the caret is kept).
  assert.equal(press(form, { type: 'formInput', field: 'hex', value: 'blu' }).render, true)
})

test('no workspace with an open form: the form is disabled, but Cancel, the Reset Cancel and Done still work', () => {
  const open = run(view(OCEAN), { type: 'toggleEdit' }, { type: 'tile', slot: 3 }, { type: 'resetAsk' }).state
  const off = withTint(open, NO_WORKSPACE)
  const html = markup(off)
  for (const key of ['form-name', 'form-picker', 'form-hex', 'useCurrent', 'save', 'resetYes']) {
    assert.ok(isDisabled(withLabel(html, key)), `${key} disabled`)
  }
  for (const key of ['cancel', 'resetNo', 'toggleEdit']) {
    assert.ok(!isDisabled(withLabel(html, key)), `${key} enabled`)
  }
  assert.equal(press(off, { type: 'save' }).request, undefined)
  assert.equal(press(off, { type: 'useCurrent' }).state, off)
  assert.equal(press(off, { type: 'resetYes' }).request, undefined)
  assert.equal(press(off, { type: 'cancel' }).state.form, null)
  assert.equal(press(off, { type: 'resetNo' }).state.confirmReset, false)
  const done = press(off, { type: 'toggleEdit' })
  assert.equal(done.request, undefined)
  assert.deepEqual([done.state.editing, done.state.form, done.state.confirmReset], [false, null, false])
  // Out of Edit mode, Edit stays disabled with no workspace.
  assert.ok(isDisabled(withLabel(markup(done.state), 'toggleEdit')))
  assert.equal(press(done.state, { type: 'toggleEdit' }).state.editing, false)
})

test('the page root has only the class tint', () => {
  for (const state of [INITIAL, view(NO_WORKSPACE), view(OCEAN)]) {
    assert.match(markup(state), /^<main class="tint">/)
  }
})

// Mode (D27): the panel reports Orca's light or dark mode to the worker.

/** The watch after the theme events `schemes`, from the page class `start`. */
const seen = (start: 'light' | 'dark', ...schemes: ('light' | 'dark')[]) =>
  schemes.reduce(themeSeen, themeSeen(MODE_WATCH, start))

test('the page class gives the first mode', () => {
  const classes = (...names: string[]) => ({ contains: (name: string) => names.includes(name) })
  assert.equal(schemeOf(classes('light')), 'light')
  assert.equal(schemeOf(classes('dark')), 'dark')
  assert.equal(schemeOf(classes()), 'dark')
  assert.ok(THEME_SETTLE_MS > 0)
})

test('a theme event with a mode that differs from the stored mode sends tint.setMode', () => {
  assert.equal(modeToSend(seen('dark', 'light'), OCEAN), 'light')
  assert.equal(modeToSend(seen('light', 'dark'), { ...OCEAN, mode: 'light' }), 'dark')
  // The page opens in a mode Tint does not store.
  assert.equal(modeToSend(seen('light'), NO_WORKSPACE), 'light')
})

test('the same mode as the stored one, or no worker state yet, sends nothing', () => {
  assert.equal(modeToSend(seen('dark'), OCEAN), null)
  assert.equal(modeToSend(seen('light', 'light'), { ...OCEAN, mode: 'light' }), null)
  assert.equal(modeToSend(seen('dark', 'light'), null), null)
  assert.equal(modeToSend(MODE_WATCH, OCEAN), null)
})

test("the theme events of Tint's own apply settle on the stored mode and send nothing", () => {
  // Tint applies the other mode first and the stored mode (dark) last: light, then dark.
  assert.equal(modeToSend(seen('dark', 'light', 'dark'), OCEAN), null)
  assert.equal(modeToSend(seen('light', 'dark', 'light'), { ...OCEAN, mode: 'light' }), null)
})

test('while tint.setMode is not answered, its mode counts as the stored mode', () => {
  let watch = seen('dark', 'light')
  const mode = modeToSend(watch, OCEAN)
  assert.equal(mode, 'light')
  watch = modeSent(watch, 'light')
  // The worker applies dark, then light, before its answer arrives: nothing is sent again.
  watch = themeSeen(themeSeen(watch, 'dark'), 'light')
  assert.equal(modeToSend(watch, OCEAN), null)
  watch = modeAnswered(watch)
  assert.equal(watch.sent, null)
  assert.equal(modeToSend(watch, { ...OCEAN, mode: 'light' }), null)
})

// Task 28: macOS's shared color panel, left open on the custom picker, sends its color again (a
// little darker) each time Orca changes the app appearance; that is never the person's pick.

test('task 28: a picker color with no press on the picker first sends nothing and changes nothing', () => {
  const state = view(OCEAN)
  for (const action of [
    { type: 'pickerInput', value: '#19699a' },
    { type: 'pickerChange', value: '#19699a' }
  ] as const) {
    const outcome = press(state, action)
    assert.equal(outcome.request, undefined)
    assert.equal(outcome.state, state)
  }
})

test('task 28: a press on the picker allows one color; a new state or a new markup ends it', () => {
  const open = press(view(OCEAN), { type: 'pickerOpen' })
  assert.equal(open.render, false, 'the open system picker keeps its element')
  assert.equal(open.state.picking, true)
  const sent = press(open.state, { type: 'pickerChange', value: '#123456' })
  assert.deepEqual(sent.request, { name: 'tint.set', input: { hex: '#123456' } })
  assert.equal(sent.state.picking, false)
  assert.equal(press(sent.state, { type: 'pickerChange', value: '#112233' }).request, undefined, 'one color per press')
  const redrawn = [
    withTint(open.state, { ...OCEAN, mode: 'light' }),
    answered(open.state, OCEAN),
    failed(open.state, 'no'),
    rebuilt(open.state)
  ]
  for (const state of redrawn) {
    assert.equal(state.picking, false)
    assert.equal(press(state, { type: 'pickerChange', value: '#19699a' }).request, undefined)
    assert.equal(press(state, { type: 'pickerInput', value: '#19699a' }).state.custom, '')
  }
})

test('task 28: the saved color from the picker sends nothing', () => {
  const outcome = run(view(OCEAN), { type: 'pickerOpen' }, { type: 'pickerChange', value: '#1A6E9C' })
  assert.equal(outcome.request, undefined)
  assert.equal(outcome.state.picking, false)
  assert.equal(outcome.state.custom, '')
})

test('task 28: with no workspace a press on the picker changes nothing', () => {
  const state = view(NO_WORKSPACE)
  assert.equal(press(state, { type: 'pickerOpen' }).state, state)
})

test("task 28: Orca's theme events and the state Tint posts after a mode switch never send a color", () => {
  // The panel's own path: theme events, the settle check, the answer and the posted state.
  let state = run(view(OCEAN), { type: 'pickerOpen' }).state
  let watch = seen('dark', 'light')
  const mode = modeToSend(watch, state.tint)
  assert.equal(mode, 'light')
  watch = modeSent(watch, 'light')
  state = withTint(state, { ...OCEAN, mode: 'light' })
  watch = modeAnswered(themeSeen(watch, 'light'))
  assert.equal(modeToSend(watch, state.tint), null, 'the echo of the own apply sends nothing')
  assert.equal(state.tint?.color, OCEAN.color)
  assert.equal(press(state, { type: 'pickerChange', value: '#19699a' }).request, undefined)
})

// D35: Darken and Lighten stop looking like a light/dark switch; a real one ends the row.

/** The path data of Lucide moon and sun, as the panel draws them. */
const MOON = 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'
const SUN_RAY = 'M12 2v2'
/** The whole `<button ...>...</button>` of the control with `key`. */
const buttonOf = (html: string, key: string): string => {
  const found = new RegExp(`<button\\b[^>]*data-key="${key}"[^>]*>.*?</button>`).exec(html)?.[0]
  assert.ok(found, `a button ${key}`)
  return found
}

test('D35: Darken and Lighten have no moon or sun icon, keep their tooltips and place, and send the same requests', () => {
  for (const tint of [OCEAN, { ...OCEAN, mode: 'light' as const }]) {
    const html = markup(view(tint))
    const darken = buttonOf(html, 'darken')
    const lighten = buttonOf(html, 'lighten')
    for (const button of [darken, lighten]) {
      assert.ok(!button.includes(MOON), 'no moon')
      assert.ok(!button.includes(SUN_RAY), 'no sun')
    }
    // Lucide circle-minus and circle-plus.
    assert.match(darken, /aria-label="Darken color" title="Darken color"/)
    assert.match(darken, /<circle cx="12" cy="12" r="10"\/><path d="M8 12h8"\/><\/svg>/)
    assert.match(lighten, /aria-label="Lighten color" title="Lighten color"/)
    assert.match(lighten, /<path d="M8 12h8"\/><path d="M12 8v8"\/>/)
    // The row order: Random, Darken, Lighten, Copy, Clear, then the light and dark button.
    const keys = buttons(html.slice(html.indexOf('<div class="actions">'), html.indexOf('<p class="note"')))
      .map((tag) => /data-key="([^"]*)"/.exec(tag)?.[1])
    assert.deepEqual(keys, ['random', 'darken', 'lighten', 'copy', 'clear', 'toggleMode'])
  }
  assert.deepEqual(press(view(OCEAN), { type: 'darken' }).request, { name: 'tint.darken' })
  assert.deepEqual(press(view(OCEAN), { type: 'lighten' }).request, { name: 'tint.lighten' })
})

test('D35: the light and dark button shows the mode it switches to and sends tint.toggleMode', () => {
  const light = buttonOf(markup(view({ ...OCEAN, mode: 'light' })), 'toggleMode')
  assert.match(light, /aria-label="Switch to dark mode" data-tip="Switch to dark mode"/)
  assert.ok(light.includes(MOON), 'a moon in light mode')
  assert.ok(!light.includes(SUN_RAY))
  const dark = buttonOf(markup(view(OCEAN)), 'toggleMode')
  assert.match(dark, /aria-label="Switch to light mode" data-tip="Switch to light mode"/)
  assert.ok(dark.includes(SUN_RAY), 'a sun in dark mode')
  assert.ok(!dark.includes(MOON))
  for (const tint of [OCEAN, NO_COLOR, NO_WORKSPACE, { ...NO_WORKSPACE, mode: 'light' as const }]) {
    const state = view(tint)
    const outcome = press(state, { type: 'toggleMode' })
    assert.deepEqual(outcome.request, { name: 'tint.toggleMode' }, `sent with ${tint.workspaceId ?? 'no workspace'}`)
    assert.equal(outcome.state, state, 'the panel state stays')
    assert.ok(!isDisabled(withLabel(markup(state), 'toggleMode')))
  }
  // Loading: disabled, nothing sent.
  assert.ok(isDisabled(withLabel(markup(INITIAL), 'toggleMode')))
  assert.equal(press(INITIAL, { type: 'toggleMode' }).request, undefined)
})

test('D35: while tint.toggleMode is out, the theme events of its apply send no tint.setMode', () => {
  const dark = withTint(INITIAL, OCEAN)
  // The toggle to light is sent; Orca's theme events settle on light before the answer.
  let watch = modeToggled(themeSeen(MODE_WATCH, 'dark'), dark.tint)
  watch = themeSeen(watch, 'light')
  assert.equal(modeToSend(watch, dark.tint), null)
  // The answer brings mode light: still nothing to send.
  watch = modeAnswered(watch)
  assert.equal(modeToSend(watch, { ...OCEAN, mode: 'light' }), null)
  // Before the state arrived, a toggle changes nothing in the watch.
  assert.deepEqual(modeToggled(MODE_WATCH, null), MODE_WATCH)
})

// D37: animated panel buttons (module 1.6.29).

/** A `document` stub: records the CSS variables, and the update when it has startViewTransition. */
function stubDocument(withTransition: boolean) {
  const vars = new Map<string, string>()
  const calls: (() => void)[] = []
  const doc: TransitionDocument = {
    documentElement: { style: { setProperty: (name: string, value: string) => void vars.set(name, value) } },
    ...(withTransition ? { startViewTransition: (update: () => void) => void calls.push(update) } : {})
  }
  return { doc, vars, calls }
}

/** What the page does for `pressedAt` and a render from `before` to `after`, as src/panel.ts runs it. */
function showOn(withTransition: boolean, before: ViewState, after: ViewState, pressedAt: Origin | null, reduce = false) {
  const stub = stubDocument(withTransition)
  let drawn = 0
  const plan = renderPlan({ markup: markup(before), tint: before.tint }, { markup: markup(after), tint: after.tint }, pressedAt, 330)
  let started = false
  if (plan.draw) {
    const update = () => void drawn++
    if (plan.origin) {
      started = revealed(stub.doc, update, plan.origin, revealRadius(plan.origin, 330, 800), reduce)
    } else {
      update()
    }
  }
  return { ...stub, plan, started, drawn: () => drawn }
}

const BUTTON_BOX = { left: 100, top: 90, width: 30, height: 30 }

test('D37: a swatch, a favorite, Random, Darken, Lighten, Clear, Apply or the toggle grows the new state from the button center', () => {
  const state = view(OCEAN)
  const library = windowLibrary().findIndex((entry) => entry.applied !== OCEAN.color)
  const actions: Action[] = [
    { type: 'library', index: library },
    { type: 'tile', slot: 2 },
    { type: 'random' },
    { type: 'darken' },
    { type: 'lighten' },
    { type: 'clear' },
    { type: 'toggleMode' }
  ]
  const center = centerOf(BUTTON_BOX)
  assert.deepEqual(center, { x: 115, y: 105 })
  for (const action of actions) {
    const outcome = press(state, action)
    assert.ok(revealsFrom(outcome.request), `${action.type} remembers the button`)
    // The worker's new color or mode: inside startViewTransition, the circle from the button.
    const after = answered(outcome.state, action.type === 'toggleMode' ? { ...OCEAN, mode: 'light' } : { ...OCEAN, color: '#8a2be2', colorName: null })
    const shown = showOn(true, state, after, center)
    assert.deepEqual(shown.plan.origin, center, action.type)
    assert.ok(shown.started, `${action.type} starts a view transition`)
    assert.equal(shown.calls.length, 1)
    assert.equal(shown.drawn(), 0, 'the render waits for the transition')
    shown.calls[0]()
    assert.equal(shown.drawn(), 1, 'the transition runs the render')
    assert.equal(shown.vars.get('--tint-x'), '115px')
    assert.equal(shown.vars.get('--tint-y'), '105px')
    assert.equal(shown.vars.get('--tint-r'), `${revealRadius(center, 330, 800)}px`)
  }
  // The hex field's Apply sends tint.set too.
  assert.ok(revealsFrom(press(view(OCEAN, { custom: '#8a2be2' }), { type: 'apply' }).request))
  // The circle covers the panel from its farthest corner.
  assert.equal(revealRadius({ x: 115, y: 105 }, 330, 800), Math.ceil(Math.hypot(215, 695)))
  // Copy, Edit and Reset favorites bring no new color: no circle from them.
  for (const action of [{ type: 'copy' }, { type: 'toggleEdit' }, { type: 'resetAsk' }] as Action[]) {
    assert.ok(!revealsFrom(press(state, action).request), action.type)
  }
})

test('D37: a worker push or a theme event grows the new state from the top center', () => {
  assert.deepEqual(topCenter(330), { x: 165, y: 0 })
  const before = view(OCEAN)
  for (const tint of [{ ...OCEAN, color: '#8a2be2', colorName: null }, { ...OCEAN, mode: 'light' as const }, { ...OCEAN, workspaceId: 'ws-b', workspaceName: 'other' }]) {
    const shown = showOn(true, before, withTint(before, tint), null)
    assert.deepEqual(shown.plan.origin, { x: 165, y: 0 })
    assert.ok(shown.started)
    assert.equal(shown.vars.get('--tint-x'), '165px')
    assert.equal(shown.vars.get('--tint-y'), '0px')
  }
})

test('D37: with no startViewTransition, or with reduced motion, the render runs at once', () => {
  const before = view(OCEAN)
  const after = withTint(before, { ...OCEAN, color: '#8a2be2', colorName: null })
  const none = showOn(false, before, after, centerOf(BUTTON_BOX))
  assert.ok(!none.started)
  assert.equal(none.drawn(), 1, 'drawn at once')
  assert.equal(none.vars.size, 0)
  const reduced = showOn(true, before, after, centerOf(BUTTON_BOX), true)
  assert.ok(!reduced.started)
  assert.equal(reduced.calls.length, 0, 'no view transition under reduce')
  assert.equal(reduced.drawn(), 1)
})

test('D37: on a hidden page the render runs at once, with no view transition', () => {
  const stub = stubDocument(true)
  let drawn = 0
  assert.ok(!revealed({ ...stub.doc, hidden: true }, () => void drawn++, { x: 1, y: 2 }, 3, false))
  assert.equal(drawn, 1, 'drawn at once')
  assert.equal(stub.calls.length, 0)
  assert.ok(revealed({ ...stub.doc, hidden: false }, () => void drawn++, { x: 1, y: 2 }, 3, false))
})

test('D37: a page that hides during the transition still renders, leaves no rejected promise, and shows a real error', async () => {
  // An unhandled rejection fails this test: Node reports it before the wait at the end is over.
  const aborted = () => Promise.reject(new Error('Transition was aborted because of invalid state. Document hidden'))
  const doc: TransitionDocument = {
    ...stubDocument(false).doc,
    startViewTransition(update) {
      update()
      return { ready: aborted(), finished: aborted(), updateCallbackDone: aborted() }
    }
  }
  let drawn = 0
  const reported: string[] = []
  const report = (error: unknown): void => void reported.push(String(error))
  assert.ok(revealed(doc, () => void drawn++, { x: 1, y: 2 }, 3, false, report))
  assert.equal(drawn, 1, 'the DOM update ran')
  assert.equal(reported.length, 0, 'the dropped animation is no error')
  const broken = (): void => {
    throw new Error('draw failed')
  }
  revealed(doc, broken, { x: 1, y: 2 }, 3, false, report)
  assert.equal(reported.join(), 'Error: draw failed', 'an error of the update shows once')
  await new Promise((resolve) => setTimeout(resolve, 10))
})

/**
 * A page that renders as src/panel.ts does, over a `document` stub that keeps the update of each view
 * transition in `calls`: `set` changes the panel state and renders it.
 */
function pageOf(first: ViewState) {
  const stub = stubDocument(true)
  const page = { state: first, hidden: false, html: '', turns: 0, draws: 0, unchanged: 0 }
  const show = renderer({
    next() {
      page.state = rebuilt(page.state)
      return { markup: markup(page.state), tint: page.state.tint }
    },
    width: () => 330,
    hidden: () => page.hidden,
    draw(html, turned) {
      page.html = html
      page.draws += 1
      page.turns += turned ? 1 : 0
    },
    unchanged: () => void page.unchanged++,
    reveal: (update, origin) => void revealed({ ...stub.doc, hidden: page.hidden }, update, origin, 100, false)
  })
  const set = (state: ViewState, pressedAt: Origin | null = null): void => {
    page.state = state
    show(pressedAt)
  }
  set(first)
  assert.equal(page.html, markup(first), 'the first render draws at once')
  assert.equal(stub.calls.length, 0)
  return { page, set, calls: stub.calls, vars: stub.vars }
}

const VIOLET: TintState = { ...OCEAN, color: '#8a2be2', colorName: null }

test('a view transition that updates late never draws markup older than the newest state', () => {
  // Apply in the Custom field: the worker posts the new color, then its answer clears the field.
  const { page, set, calls } = pageOf(view(OCEAN, { custom: '#8a2be2', error: 'Tint could not change the color: old' }))
  const posted = withTint(page.state, VIOLET)
  set(posted, centerOf(BUTTON_BOX))
  assert.equal(calls.length, 1, 'the new color starts a transition')
  const after = answered(posted, VIOLET, 'clearCustom')
  assert.notEqual(markup(after), markup(posted))
  set(after)
  calls[0]()
  assert.equal(page.html, markup(after), 'the cleared field and no error line')
  assert.equal(calls.length, 1, 'one animation')
  // The next renders still work: nothing for the same state, a plain change at once, a new color animated.
  const draws = page.draws
  set(after)
  assert.equal(page.draws, draws)
  assert.equal(page.unchanged, 1)
  set(failed(after, 'boom'))
  assert.equal(page.html, markup(failed(after, 'boom')), 'a plain change draws at once')
  set(withTint(after, OCEAN))
  assert.equal(calls.length, 2)
  calls[1]()
  assert.equal(page.html, markup(withTint(after, OCEAN)))
})

test('a late update draws what was typed since, and lets go of the old custom picker', () => {
  const { page, set, calls } = pageOf(view(OCEAN))
  set(withTint(page.state, VIOLET))
  // Typing and a press on the picker change the state with no render.
  page.state = { ...page.state, custom: '#12', picking: true }
  calls[0]()
  assert.equal(page.html, markup(view(VIOLET, { custom: '#12' })))
  assert.equal(page.state.picking, false, 'the picker is a new element')
})

test('two new colors in a row end on the newest one; the light and dark icon turns once for a new mode', () => {
  const { page, set, calls, vars } = pageOf(view(OCEAN))
  set(withTint(page.state, { ...VIOLET, mode: 'light' }), centerOf(BUTTON_BOX))
  set(withTint(page.state, { ...OCEAN, color: '#ff6600', colorName: null, mode: 'light' }))
  set({ ...page.state, note: { copied: true, hex: '#ff6600' } })
  assert.equal(page.draws, 1, 'nothing is drawn before the transition')
  assert.equal(vars.get('--tint-x'), '115px', 'the circle still grows from the button')
  calls.forEach((update) => update())
  assert.equal(page.html, markup(page.state))
  assert.equal(page.state.tint?.color, '#ff6600')
  assert.equal(page.turns, 1, 'the turn is not lost to the later renders')
  // Back to the state on the page before the update: nothing to draw.
  const draws = page.draws
  const now = page.state
  set(withTint(now, VIOLET))
  set(now)
  calls[calls.length - 1]()
  assert.equal(page.draws, draws)
})

test('a page that hides while a transition waits draws the next render at once, and the late update changes nothing', () => {
  const { page, set, calls } = pageOf(view(OCEAN))
  set(withTint(page.state, VIOLET))
  page.hidden = true
  set({ ...page.state, custom: '#abc' })
  assert.equal(page.html, markup(page.state))
  const draws = page.draws
  calls[0]()
  assert.equal(page.draws, draws, 'the late update')
  set(withTint(page.state, OCEAN))
  assert.equal(page.html, markup(page.state), 'a new color on the hidden page')
  assert.equal(calls.length, 1)
})

test('D37: a render that changes nothing starts no animation; a change that is not a color or mode draws at once', () => {
  const state = view(OCEAN)
  // The same worker state again (a push after the answer): nothing to draw.
  const same = showOn(true, state, withTint(state, { ...OCEAN }), null)
  assert.deepEqual(same.plan, { draw: false, origin: null, turned: false })
  assert.equal(same.drawn(), 0)
  assert.equal(same.calls.length, 0)
  // Edit mode, a Copy message, an error line: drawn with no circle.
  for (const after of [view(OCEAN, { editing: true }), view(OCEAN, { note: { copied: true, hex: '#1a6e9c' } }), failed(state, 'boom')]) {
    const shown = showOn(true, state, after, centerOf(BUTTON_BOX))
    assert.ok(shown.plan.draw)
    assert.equal(shown.plan.origin, null)
    assert.ok(!shown.started)
    assert.equal(shown.drawn(), 1)
  }
  // The first state after Loading shows at once.
  assert.ok(!tintChanged(null, OCEAN))
  assert.equal(showOn(true, INITIAL, view(OCEAN), null).plan.origin, null)
  // A favorite saved, a new name or new favorites: no new color or mode.
  assert.ok(!tintChanged(OCEAN, { ...OCEAN, favorites: [...DEFAULT_FAVORITES].reverse() }))
})

test('D37: a render with the same mode keeps the light and dark button, so its turn does not start again', () => {
  const dark = markup(view(OCEAN))
  const darkOther = markup(view({ ...OCEAN, color: '#8a2be2', colorName: null }))
  const light = markup(view({ ...OCEAN, mode: 'light' }))
  // The same mode: the same button markup; a new mode: another one.
  assert.equal(buttonOf(dark, 'toggleMode'), buttonOf(darkOther, 'toggleMode'))
  assert.notEqual(buttonOf(dark, 'toggleMode'), buttonOf(light, 'toggleMode'))
  const keyed = (html: string, tag: string) =>
    buttons(html).map((button) => {
      const key = /data-key="([^"]*)"/.exec(button)?.[1] ?? ''
      return { key, html: key === 'toggleMode' ? buttonOf(html, key) : button, element: `${tag}:${key}` }
    })
  const kept = new Map(keptElements(keyed(dark, 'old'), keyed(darkOther, 'new')))
  assert.equal(kept.get('new:toggleMode'), 'old:toggleMode', 'the same mode keeps the element')
  assert.equal(kept.get('new:random'), 'old:random')
  assert.ok(!kept.has('new:lib-0') || buttonOf(dark, 'lib-0') === buttonOf(darkOther, 'lib-0'))
  const turned = new Map(keptElements(keyed(dark, 'old'), keyed(light, 'new')))
  assert.ok(!turned.has('new:toggleMode'), 'a new mode gets a new button')
  // The icon turns only for a new mode.
  const before = view(OCEAN)
  assert.ok(showOn(true, before, withTint(before, { ...OCEAN, mode: 'light' }), null).plan.turned)
  assert.ok(!showOn(true, before, withTint(before, { ...OCEAN, color: '#8a2be2', colorName: null }), null).plan.turned)
  assert.ok(!showOn(true, INITIAL, before, null).plan.turned, 'not on the first state')
})

test('D37: the CSS has the circle mask, the icon turn, the press and the dice turn, all only with no-preference', () => {
  assert.match(CSS, /@keyframes tint-reveal \{\s*from \{ clip-path: circle\(0px at var\(--tint-x[^)]*\) var\(--tint-y[^)]*\)\); \}\s*to \{ clip-path: circle\(var\(--tint-r/)
  assert.match(CSS, /@keyframes tint-turn \{ from \{ transform: rotate\(-90deg\)/)
  assert.match(CSS, /@keyframes tint-press \{[^}]*scale\(1\)[^}]*\}[^}]*scale\(0\.92\)/)
  assert.match(CSS, /@keyframes tint-dice \{ from \{ transform: rotate\(0deg\); \} to \{ transform: rotate\(360deg\)/)
  const start = CSS.indexOf('@media (prefers-reduced-motion: no-preference) {')
  assert.ok(start > 0)
  const end = CSS.indexOf('\n}\n', start)
  const motion = CSS.slice(start, end)
  assert.match(motion, /button\.pop \{ animation: tint-press 120ms/)
  assert.match(motion, /\.random\.spin \.icon \{ animation: tint-dice/)
  assert.match(motion, /\.icon-button\.turn \.icon \{ animation: tint-turn 250ms/)
  assert.match(motion, /::view-transition-new\(root\) \{ animation: tint-reveal 400ms/)
  // No animation or transition outside that rule, except the switch-off under reduce.
  const outside = CSS.slice(0, start) + CSS.slice(end)
  const uses = outside.match(/(?:animation|transition):[^;]*/g) ?? []
  assert.ok(uses.length > 0)
  for (const use of uses) {
    assert.match(use, /: none( !important)?$/, `${use} is switched off`)
  }
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ animation: none !important; transition: none !important; \}/)
})

// Tooltips with the shortcut of a button.

/** The buttons with a tooltip: `data-key`, the text, the caps and `aria-keyshortcuts` on macOS and elsewhere. */
const TIPS: [key: string, text: string, mac: [string, string], other: [string, string] | null][] = [
  ['random', 'Random color', ['⌃ ⇧ ⌘ K', 'Control+Shift+Meta+K'], null],
  ['clear', 'Clear color', ['⌥ ⌘ 0', 'Alt+Meta+0'], ['Ctrl Alt 0', 'Control+Alt+0']],
  ['toggleMode', 'Switch to light mode', ['⌥ ⌘ L', 'Alt+Meta+L'], ['Ctrl Alt L', 'Control+Alt+L']],
  ...DEFAULT_FAVORITES.map((favorite, index): (typeof TIPS)[number] => [
    `tile-${index + 1}`,
    `Favorite ${index + 1}: ${favorite?.name} ${favorite?.hex}`,
    [`⌥ ⌘ ${index + 1}`, `Alt+Meta+${index + 1}`],
    [`Ctrl Alt ${index + 1}`, `Control+Alt+${index + 1}`]
  ])
]

test('a button with a shortcut has its text and keys for the tooltip, on macOS and elsewhere, and no title', () => {
  for (const mac of [true, false]) {
    const html = markup(view(OCEAN, { mac }))
    for (const [key, text, onMac, other] of TIPS) {
      const tag = withLabel(html, key)
      const keys = mac ? onMac : other
      noMatch(tag, /\stitle=/, `${key}: no title beside the tooltip`)
      assert.ok(tag.includes(` data-tip="${text}"`), `${key}: ${tag}`)
      assert.equal(/data-keys="([^"]*)"/.exec(tag)?.[1], keys?.[0], `${key} keys, macOS ${mac}`)
      assert.equal(/aria-keyshortcuts="([^"]*)"/.exec(tag)?.[1], keys?.[1], `${key} aria, macOS ${mac}`)
      if (key !== 'random') {
        assert.equal(labelOf(tag), text, `${key} keeps its aria-label`)
      }
    }
    // The other buttons keep their title and have no tooltip.
    for (const [key, title] of [['darken', 'Darken color'], ['lighten', 'Lighten color'], ['copy', 'Copy hex']]) {
      const tag = withLabel(html, key)
      assert.ok(tag.includes(` title="${title}"`), key)
      noMatch(tag, /data-tip/)
    }
    assert.equal(buttons(html).filter((tag) => tag.includes('data-tip=')).length, TIPS.length)
  }
  // An empty slot and a tile in Edit mode do not do what the key does: they keep their title.
  const favorites = DEFAULT_FAVORITES.map((slot, index) => (index === 7 ? null : slot))
  const empty = withLabel(markup(view({ ...OCEAN, favorites })), 'tile-8')
  const editing = withLabel(markup(view(OCEAN, { editing: true })), 'tile-1')
  for (const tag of [empty, editing]) {
    assert.match(tag, /\stitle="/)
    noMatch(tag, /data-tip|aria-keyshortcuts/)
  }
})

test('the shortcuts of the tooltips are the keybindings of orca-plugin.json', () => {
  const keys = Object.fromEntries(manifest.contributes.keybindings.map(({ command, key }) => [command, key]))
  const { favorite, ...single } = SHORTCUTS
  const shown = Object.fromEntries([
    ...Object.entries(single).map(([name, key]) => [`tint.${name}`, key]),
    ...DEFAULT_FAVORITES.map((_, index) => [`tint.favorite.${index + 1}`, `${favorite}${index + 1}`])
  ])
  // Each keybinding has a button in the panel, so each one shows.
  assert.deepEqual(shown, keys)
  assert.equal(keysOf(SHORTCUTS.random, false), null, 'Random has a key on macOS only')
})

test('the tooltip shows the text and one key cap for each key', () => {
  assert.equal(
    tipMarkup('Random color', '⌃ ⇧ ⌘ K'),
    '<span class="tip-text">Random color</span><span class="keys"><kbd>⌃</kbd><kbd>⇧</kbd><kbd>⌘</kbd><kbd>K</kbd></span>'
  )
  assert.equal(tipMarkup('Random color', undefined), '<span class="tip-text">Random color</span>')
  assert.equal(tipMarkup('<b>', undefined), '<span class="tip-text">&lt;b&gt;</span>')
})

test('Escape closes the tooltip wherever the focus is, once and before the panel handles the press', () => {
  // The page as a path of elements: a press runs the capture listeners from the document down to its
  // target, then the others back up.
  type Listener = (event: { readonly key: string }) => void
  const element = () => {
    const listeners: { listener: Listener; capture: boolean }[] = []
    return {
      listeners,
      addEventListener: (_type: 'keydown', listener: Listener, capture: boolean) => void listeners.push({ listener, capture })
    }
  }
  const [page, body, root, tile] = [element(), element(), element(), element()]
  const pressKey = (key: string, path: ReturnType<typeof element>[]): void => {
    const run = (item: ReturnType<typeof element>, capture: boolean) =>
      item.listeners.filter((entry) => entry.capture === capture).forEach((entry) => entry.listener({ key }))
    path.forEach((item) => run(item, true))
    ;[...path].reverse().forEach((item) => run(item, false))
  }
  const ran: string[] = []
  const tip = { hidden: false }
  root.addEventListener('keydown', () => void ran.push('panel'), false)
  closeTipOnEscape(page, () => {
    tip.hidden = true
    ran.push('tooltip')
  })
  pressKey('a', [page, body])
  assert.ok(!tip.hidden, 'another key keeps it')
  pressKey('Escape', [page, body])
  assert.ok(tip.hidden, 'a hover tooltip with the focus on the body')
  assert.deepEqual(ran, ['tooltip'])
  ran.length = 0
  pressKey('Escape', [page, body, root, tile])
  assert.deepEqual(ran, ['tooltip', 'panel'], 'once, and first')
})

test('the tooltip stays inside the panel, below its button or above it at the bottom', () => {
  const tip = { width: 160, height: 28 }
  for (const width of [200, 260, 340]) {
    const panel = { width, height: 600 }
    for (const left of [0, 12, width / 2, width - 42, width - 30]) {
      const { x, y } = tipPosition({ left, top: 90, width: 30, height: 30 }, tip, panel)
      assert.ok(x >= 8 && x + tip.width <= width - 8, `${width} px, button at ${left}: ${x}`)
      assert.equal(y, 126, 'below the button')
    }
  }
  assert.deepEqual(tipPosition({ left: 150, top: 90, width: 40, height: 30 }, tip, { width: 340, height: 600 }), { x: 90, y: 126 })
  assert.equal(tipPosition({ left: 150, top: 560, width: 40, height: 30 }, tip, { width: 340, height: 600 }).y, 526, 'above the button')
  // A long text wraps instead of leaving the panel.
  assert.match(CSS, /\.tip \{[^}]*max-width: calc\(100% - 16px\)/)
})
