// The view of the Tint panel (module 1.6.9): the CSS text, the markup for one panel state and
// what each press does. It has no DOM and no `orca`, so Node tests run it; src/panel.ts connects
// it to the page and to the worker.
//
// Colors: a swatch gets its color from the attribute `data-swatch`, and text on a swatch (and the
// accent ring of a library dot, drawn in `currentColor`) gets `data-ink`; src/panel.ts sets them
// with `element.style` after it writes the markup, so the page
// needs no inline `style` attribute (a strict content policy refuses those).
//
// Icons: path data of the Lucide icons dices, circle-minus, circle-plus, moon, sun, copy, check,
// eraser, rotate-ccw and x
// (https://lucide.dev, lucide-static 0.460.0), ISC License, Copyright (c) Lucide Contributors.
import { FAVORITE_COUNT, MAX_NAME_LENGTH, parseHex, readableOn } from './colors'
import { PALETTES, libraryColorOf, windowLibrary, type WindowLibraryColor } from './palettes'
import type { TintState } from './protocol'
import type { Mode } from './theme'

/** The picker color when the field and the workspace have no color. */
export const DEFAULT_PICK = '#44419a'
/** How long the Copy message shows, in milliseconds. */
export const NOTE_MS = 2000
/** How long the pointer or the focus rests on a button before its tooltip shows, in milliseconds. */
export const TIP_MS = 300
export const INVALID_HEX = 'Not a hex color. Use #rgb or #rrggbb.'

// Motion (D37), in milliseconds: the press reaction, Random's dice turn, the sun and moon turn and
// the circle mask of a new color or mode.
/** The press reaction of a button. */
export const PRESS_MS = 120
/** The one turn of Random's dice. */
export const DICE_MS = 420
/** The sun turning into the moon, or back. */
export const TURN_MS = 250
/** The circle mask of a new color or mode. */
export const REVEAL_MS = 400

/** The open form of Edit mode. */
export interface FavoriteForm {
  readonly slot: number
  readonly name: string
  readonly hex: string
  /** True after Save or Enter with a hex that `parseHex` refuses, until the next key. */
  readonly invalid: boolean
}

/** The panel's own state. */
export interface ViewState {
  /** What the worker reported last; null until it answers (Loading). */
  readonly tint: TintState | null
  readonly editing: boolean
  readonly form: FavoriteForm | null
  /** True while `Reset favorites` asks `Put the 8 presets back?`. */
  readonly confirmReset: boolean
  /** The text of the `Custom hex` field. */
  readonly custom: string
  readonly customInvalid: boolean
  /** The Copy message, or null. */
  readonly note: { readonly copied: boolean; readonly hex: string } | null
  /** The line of a failed request, or null. */
  readonly error: string | null
  /** The text of the name readout in the Library header. */
  readonly readout: string
  /**
   * True from a press on the custom picker until its color is sent or the markup is drawn again
   * (task 28). Only then does a picker event come from the person: macOS's shared color panel,
   * left open, sends its color again (a little darker) when Orca changes the app appearance.
   */
  readonly picking: boolean
  /** True on macOS, where the shortcuts have other keys. */
  readonly mac: boolean
}

export const INITIAL: ViewState = {
  tint: null,
  editing: false,
  form: null,
  confirmReset: false,
  custom: '',
  customInvalid: false,
  note: null,
  error: null,
  readout: '',
  picking: false,
  mac: false
}

/** One request to the worker, as `orca.plugin.request(name, input)` takes it. */
export type Request =
  | { readonly name: 'tint.set'; readonly input: { hex: string } }
  | { readonly name: 'tint.editFavorite'; readonly input: { slot: number; name: string; hex: string } }
  | { readonly name: 'tint.emptyFavorite'; readonly input: { slot: number } }
  | {
      readonly name:
        | 'tint.random'
        | 'tint.darken'
        | 'tint.lighten'
        | 'tint.clear'
        | 'tint.resetFavorites'
        | 'tint.toggleMode'
      readonly input?: undefined
    }

/** What to change in the panel state after the request succeeds. */
export type AfterSuccess = 'clearCustom' | 'closeForm' | 'closeReset'

/** A press or a key: what the person did. */
export type Action =
  | {
      readonly type:
        | 'random'
        | 'darken'
        | 'lighten'
        | 'toggleMode'
        | 'copy'
        | 'clear'
        | 'toggleEdit'
        | 'apply'
        | 'useCurrent'
        | 'save'
        | 'cancel'
        | 'resetAsk'
        | 'resetYes'
        | 'resetNo'
        | 'pickerOpen'
    }
  | { readonly type: 'tile' | 'emptySlot'; readonly slot: number }
  | { readonly type: 'library'; readonly index: number }
  | { readonly type: 'customInput' | 'pickerInput' | 'pickerChange' | 'formPicker'; readonly value: string }
  | { readonly type: 'formInput'; readonly field: 'name' | 'hex'; readonly value: string }

/** The result of a press: the next state, at most one request, and a hex to copy. */
export interface Outcome {
  readonly state: ViewState
  readonly request?: Request
  readonly after?: AfterSuccess
  readonly copy?: string
  /** False when only field values changed: the page updates them in place and keeps the caret. */
  readonly render: boolean
}

// ---------------------------------------------------------------------------------------------
// Small helpers

/** `text` safe inside markup and inside a double-quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) =>
    char === '&' ? '&amp;' : char === '<' ? '&lt;' : char === '>' ? '&gt;' : char === '"' ? '&quot;' : '&#39;'
  )
}

/** True when a workspace is active and the worker answered: the controls work. */
export function interactive(state: ViewState): boolean {
  return state.tint !== null && state.tint.workspaceId !== null
}

/** The color of the active workspace, or null. */
function colorOf(state: ViewState): string | null {
  return interactive(state) ? (state.tint?.color ?? null) : null
}

/** The name a saved color gets: the color name, else the hex. */
function currentName(state: ViewState): string {
  return state.tint?.colorName ?? state.tint?.color ?? ''
}

/** The color the picker of the custom row shows. */
export function customPickerValue(state: ViewState): string {
  return parseHex(state.custom) ?? colorOf(state) ?? DEFAULT_PICK
}

/** The color the picker of the form shows. */
export function formPickerValue(state: ViewState): string {
  return parseHex(state.form?.hex ?? '') ?? colorOf(state) ?? DEFAULT_PICK
}

/** The library rows, one for each palette in `PALETTES` order, with the library index of each color. */
export function libraryRows(): readonly { palette: string; colors: readonly { index: number; color: WindowLibraryColor }[] }[] {
  const library = windowLibrary()
  return PALETTES.map((palette) => ({
    palette,
    colors: library.map((color, index) => ({ index, color })).filter(({ color }) => color.palette === palette)
  }))
}

/** The label of a library color: palette, name and applied hex. */
export function libraryLabel(color: WindowLibraryColor): string {
  return `${color.palette} ${color.name} ${color.applied}`
}

/** The title of a library color: its label and its accent, the palette's dark-theme color (D15). */
export function libraryTitle(color: WindowLibraryColor): string {
  return `${libraryLabel(color)} (accent ${color.light})`
}

// ---------------------------------------------------------------------------------------------
// Presses

const keep = (state: ViewState): Outcome => ({ state, render: false })

/**
 * The state once the page writes the markup again: the custom picker is a new element, so a color
 * the old picker's color panel sends later is not the person's pick (task 28).
 */
export function rebuilt(state: ViewState): ViewState {
  return state.picking ? { ...state, picking: false } : state
}

/** The state after a successful request: the new worker state, no error line, and the `after` step. */
export function answered(state: ViewState, tint: TintState, after?: AfterSuccess): ViewState {
  const next: ViewState = { ...rebuilt(state), tint, error: null }
  switch (after) {
    case 'clearCustom':
      return { ...next, custom: '', customInvalid: false }
    case 'closeForm':
      return { ...next, form: null }
    case 'closeReset':
      return { ...next, confirmReset: false }
    default:
      return next
  }
}

/** The state after a new state from the worker (`tint.changed`): fields, form and Edit mode stay. */
export function withTint(state: ViewState, tint: TintState): ViewState {
  return { ...rebuilt(state), tint }
}

/** The state after a request failed: the last worker state stays. */
export function failed(state: ViewState, message: string): ViewState {
  return { ...rebuilt(state), error: `Tint could not change the color: ${message}` }
}

/** The state after a copy attempt. */
export function copied(state: ViewState, ok: boolean, hex: string): ViewState {
  return { ...state, note: { copied: ok, hex } }
}

/** The state after the Copy message timed out. */
export function clearNote(state: ViewState): ViewState {
  return { ...state, note: null }
}

/** The state with a new name readout (hover or focus on a library color). */
export function withReadout(state: ViewState, readout: string): ViewState {
  return { ...state, readout }
}

/** Opens the form of `slot` with the texts of that slot, or of the workspace color for an empty slot. */
function openForm(state: ViewState, slot: number): ViewState {
  const favorite = state.tint?.favorites[slot - 1] ?? null
  const color = colorOf(state)
  const form: FavoriteForm = favorite
    ? { slot, name: favorite.name, hex: favorite.hex, invalid: false }
    : { slot, name: color ? currentName(state) : '', hex: color ?? '', invalid: false }
  return { ...state, form }
}

/**
 * What a press does with no active workspace: only the controls that close something work, so an
 * open form, the Reset question and Edit mode can still be closed.
 */
function pressOff(state: ViewState, action: Action): Outcome {
  switch (action.type) {
    case 'cancel':
      return state.form ? { state: { ...state, form: null }, render: true } : keep(state)
    case 'resetNo':
      return state.confirmReset ? { state: { ...state, confirmReset: false }, render: true } : keep(state)
    case 'toggleEdit':
      return state.editing ? { state: { ...state, editing: false, form: null, confirmReset: false }, render: true } : keep(state)
    default:
      return keep(state)
  }
}

/** What a press does. A press on a disabled control changes nothing. */
export function press(state: ViewState, action: Action): Outcome {
  // The light and dark button (D35) works also with no workspace; it waits only for the state.
  if (action.type === 'toggleMode') {
    return state.tint ? { state, request: { name: 'tint.toggleMode' }, render: false } : keep(state)
  }
  if (!interactive(state)) {
    return pressOff(state, action)
  }
  const color = colorOf(state)
  const send = (request: Request, after?: AfterSuccess): Outcome => ({ state, request, after, render: false })
  switch (action.type) {
    case 'random':
      return send({ name: 'tint.random' })
    case 'darken':
      return color ? send({ name: 'tint.darken' }) : keep(state)
    case 'lighten':
      return color ? send({ name: 'tint.lighten' }) : keep(state)
    case 'clear':
      return color ? send({ name: 'tint.clear' }) : keep(state)
    case 'copy':
      return color ? { state, copy: color, render: false } : keep(state)
    case 'toggleEdit':
      return state.editing
        ? { state: { ...state, editing: false, form: null, confirmReset: false }, render: true }
        : { state: { ...state, editing: true }, render: true }
    case 'tile': {
      if (action.slot < 1 || action.slot > FAVORITE_COUNT) {
        return keep(state)
      }
      if (state.editing) {
        return { state: openForm(state, action.slot), render: true }
      }
      const favorite = state.tint?.favorites[action.slot - 1] ?? null
      if (favorite) {
        return send({ name: 'tint.set', input: { hex: favorite.hex } })
      }
      return color
        ? send({ name: 'tint.editFavorite', input: { slot: action.slot, name: currentName(state), hex: color } })
        : keep(state)
    }
    case 'emptySlot':
      return state.editing && state.tint?.favorites[action.slot - 1]
        ? send({ name: 'tint.emptyFavorite', input: { slot: action.slot } })
        : keep(state)
    case 'library': {
      const entry = windowLibrary()[action.index]
      return entry ? send({ name: 'tint.set', input: { hex: entry.applied } }) : keep(state)
    }
    case 'customInput':
      return {
        state: { ...state, custom: action.value, customInvalid: false },
        render: state.customInvalid
      }
    case 'pickerOpen':
      return { state: { ...state, picking: true }, render: false }
    case 'pickerInput':
      // Only a color the person picks after a press on the picker (task 28).
      // No render: a new markup would replace the picker that owns the open system picker, and its
      // `change` would never fire. The page removes the invalid mark in place.
      return state.picking ? { state: { ...state, custom: action.value, customInvalid: false }, render: false } : keep(state)
    case 'pickerChange': {
      const hex = state.picking ? parseHex(action.value) : null
      if (!hex) {
        return keep(state)
      }
      const picked: ViewState = { ...state, custom: hex, customInvalid: false, picking: false }
      // The saved color again saves nothing.
      return hex === color
        ? { state: { ...picked, custom: '' }, render: state.customInvalid }
        : { state: picked, request: { name: 'tint.set', input: { hex } }, after: 'clearCustom', render: state.customInvalid }
    }
    case 'apply': {
      const hex = parseHex(state.custom)
      return hex
        ? send({ name: 'tint.set', input: { hex } }, 'clearCustom')
        : { state: { ...state, customInvalid: true }, render: true }
    }
    case 'formInput':
    case 'formPicker': {
      if (!state.form) {
        return keep(state)
      }
      const field = action.type === 'formInput' ? action.field : 'hex'
      const value = field === 'name' ? action.value.slice(0, MAX_NAME_LENGTH) : action.value
      return {
        state: { ...state, form: { ...state.form, [field]: value, invalid: false } },
        // The picker is never rebuilt while it is open (see `pickerInput`).
        render: action.type === 'formInput' && state.form.invalid
      }
    }
    case 'useCurrent':
      return state.form && color
        ? { state: { ...state, form: { ...state.form, name: currentName(state), hex: color, invalid: false } }, render: true }
        : keep(state)
    case 'save': {
      if (!state.form) {
        return keep(state)
      }
      const hex = parseHex(state.form.hex)
      return hex
        ? send({ name: 'tint.editFavorite', input: { slot: state.form.slot, name: state.form.name, hex } }, 'closeForm')
        : { state: { ...state, form: { ...state.form, invalid: true } }, render: true }
    }
    case 'cancel':
      return state.form ? { state: { ...state, form: null }, render: true } : keep(state)
    case 'resetAsk':
      return state.editing ? { state: { ...state, confirmReset: true }, render: true } : keep(state)
    case 'resetNo':
      return { state: { ...state, confirmReset: false }, render: true }
    case 'resetYes':
      return state.confirmReset ? send({ name: 'tint.resetFavorites' }, 'closeReset') : keep(state)
  }
}

// ---------------------------------------------------------------------------------------------
// Keyboard: the favorites grid and the library are each one Tab stop with arrow keys inside.

export type NavGroup = 'favorites' | 'library'

/** The rows of a group, as lists of the `data-index` of their buttons. */
function rowsOf(group: NavGroup): readonly (readonly number[])[] {
  if (group === 'favorites') {
    return [
      [1, 2, 3, 4],
      [5, 6, 7, 8]
    ]
  }
  return libraryRows().map((row) => row.colors.map(({ index }) => index))
}

/**
 * The index the focus moves to for `key` from `index`, or null when the key does nothing:
 * Left and Right in the row, Up and Down in the column, Home and End to the ends of the row.
 */
export function navTarget(group: NavGroup, index: number, key: string): number | null {
  const rows = rowsOf(group)
  const row = rows.findIndex((items) => items.includes(index))
  if (row === -1) {
    return null
  }
  const column = rows[row].indexOf(index)
  const at = (r: number, c: number): number => rows[r][Math.min(c, rows[r].length - 1)]
  switch (key) {
    case 'ArrowLeft':
      return column > 0 ? rows[row][column - 1] : index
    case 'ArrowRight':
      return column < rows[row].length - 1 ? rows[row][column + 1] : index
    case 'ArrowUp':
      return row > 0 ? at(row - 1, column) : index
    case 'ArrowDown':
      return row < rows.length - 1 ? at(row + 1, column) : index
    case 'Home':
      return rows[row][0]
    case 'End':
      return rows[row][rows[row].length - 1]
    default:
      return null
  }
}

// ---------------------------------------------------------------------------------------------
// Markup

const svg = (body: string): string =>
  `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`

const ICONS = {
  dices: svg(
    '<rect width="12" height="12" x="2" y="10" rx="2" ry="2"/><path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"/><path d="M6 18h.01"/><path d="M10 14h.01"/><path d="M15 6h.01"/><path d="M18 9h.01"/>'
  ),
  // Darken and Lighten (D35): a darker or lighter step, never a moon or a sun, which read as the mode.
  circleMinus: svg('<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>'),
  circlePlus: svg('<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>'),
  moon: svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
  sun: svg(
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'
  ),
  copy: svg('<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  eraser: svg('<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>'),
  reset: svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'),
  x: svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>')
}

const disabledIf = (off: boolean): string => (off ? ' disabled' : '')
const attr = (name: string, value: string): string => ` ${name}="${escapeHtml(value)}"`

// Tooltips with the shortcut of a button. src/panel.ts shows them from `data-tip` and `data-keys`.

/** The shortcuts of the panel buttons, as `contributes.keybindings` of orca-plugin.json has them. */
export const SHORTCUTS = {
  random: 'Cmd+Ctrl+Shift+K',
  clear: 'Mod+Alt+0',
  toggleMode: 'Mod+Alt+L',
  /** Followed by the number of the slot. */
  favorite: 'Mod+Alt+'
} as const

/** Each modifier in the order macOS writes them: its key cap there, its cap elsewhere, its ARIA name. */
const MODIFIERS = [
  ['Ctrl', '⌃', 'Ctrl', 'Control'],
  ['Alt', '⌥', 'Alt', 'Alt'],
  ['Shift', '⇧', 'Shift', 'Shift'],
  ['Cmd', '⌘', '', 'Meta']
] as const

/** The key caps and the `aria-keyshortcuts` value of `shortcut`, or null when the platform has no such key. */
export function keysOf(shortcut: string, mac: boolean): { caps: string[]; aria: string } | null {
  const parts = shortcut.split('+').map((part) => (part === 'Mod' ? (mac ? 'Cmd' : 'Ctrl') : part))
  if (!mac && parts.includes('Cmd')) {
    return null
  }
  const key = parts[parts.length - 1]
  const modifiers = MODIFIERS.filter(([name]) => parts.includes(name))
  return {
    caps: [...modifiers.map(([, onMac, other]) => (mac ? onMac : other)), key],
    aria: [...modifiers.map(([, , , aria]) => aria), key].join('+')
  }
}

/** The attributes of a button with a tooltip: its text, its key caps and `aria-keyshortcuts`; no `title`. */
function tipAttrs(text: string, shortcut: string, mac: boolean): string {
  const keys = keysOf(shortcut, mac)
  return attr('data-tip', text) + (keys ? attr('data-keys', keys.caps.join(' ')) + attr('aria-keyshortcuts', keys.aria) : '')
}

/** The content of the tooltip for `data-tip` and `data-keys`. */
export function tipMarkup(text: string, keys: string | undefined): string {
  const caps = keys ? `<span class="keys">${keys.split(' ').map((key) => `<kbd>${escapeHtml(key)}</kbd>`).join('')}</span>` : ''
  return `<span class="tip-text">${escapeHtml(text)}</span>${caps}`
}

/** What `closeTipOnEscape` needs of `document` (a stub in the tests). */
export interface KeyTarget {
  addEventListener(type: 'keydown', listener: (event: { readonly key: string }) => void, capture: boolean): void
}

/**
 * Runs `dismiss` once for each Escape, wherever the focus is: a tooltip under the pointer also shows
 * while the focus is on the page body, outside the panel's own element. In the capture phase, so the
 * tooltip is gone before the same press closes a form and draws the panel again.
 */
export function closeTipOnEscape(page: KeyTarget, dismiss: () => void): void {
  page.addEventListener('keydown', (event) => event.key === 'Escape' && dismiss(), true)
}

/** The space between a tooltip and its button, and between a tooltip and the panel edge, in pixels. */
const TIP_GAP = 6
const TIP_MARGIN = 8

/**
 * The top left corner of a tooltip of size `tip` for the button `box`: centered below it, above it
 * when there is no room below, and inside the panel of size `panel`.
 */
export function tipPosition(
  box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number },
  tip: { readonly width: number; readonly height: number },
  panel: { readonly width: number; readonly height: number }
): Origin {
  const inside = (value: number, size: number, limit: number): number =>
    Math.round(Math.max(TIP_MARGIN, Math.min(value, limit - TIP_MARGIN - size)))
  const below = box.top + box.height + TIP_GAP
  const above = box.top - TIP_GAP - tip.height
  const y = below + tip.height + TIP_MARGIN > panel.height && above >= TIP_MARGIN ? above : below
  return { x: inside(box.left + box.width / 2 - tip.width / 2, tip.width, panel.width), y: inside(y, tip.height, panel.height) }
}

/** Parts 1 and 2: the workspace line and the current swatch, or the box of the state. */
function currentMarkup(state: ViewState): string {
  const tint = state.tint
  if (!tint) {
    return '<div class="placeholder tall">Loading the workspace color</div>'
  }
  if (!tint.workspaceId) {
    return '<div class="placeholder tall">No workspace is active.</div>'
  }
  const line = `<p class="workspace"${attr('title', tint.workspaceName ?? '')}>${escapeHtml(tint.workspaceName ?? '')}</p>`
  if (!tint.color) {
    return `${line}<div class="placeholder swatch-box"><span class="big">No color</span><span class="small muted">Pick a swatch or press Random.</span></div>`
  }
  const ink = readableOn(tint.color)
  const name = tint.colorName ?? tint.color
  // A library color also shows its accent, the palette's dark-theme color (D15).
  const library = libraryColorOf(tint.color)
  const accent = library?.applied === tint.color ? ` <span class="accent">accent ${library.light}</span>` : ''
  const hex = tint.colorName ? `<span class="small mono"${attr('data-ink', ink)}>${tint.color}${accent}</span>` : ''
  return `${line}<div class="current"${attr('data-swatch', tint.color)}><span class="big"${attr('data-ink', ink)}>${escapeHtml(name)}</span>${hex}</div>`
}

/** The label of the light and dark button: the mode it switches to (D35). */
export function modeLabel(mode: Mode): string {
  return mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'
}

/**
 * Part 3: Random, the 4 icon buttons and the light and dark button (D35), then the Copy message
 * and the error line.
 */
function actionsMarkup(state: ViewState): string {
  const off = !interactive(state)
  const noColor = off || !colorOf(state)
  const mode = state.tint?.mode ?? 'dark'
  const icon = (action: string, label: string, glyph: string, disabled: boolean, shortcut?: string): string =>
    `<button type="button" class="icon-button" data-action="${action}" data-key="${action}"${attr('aria-label', label)}${shortcut ? tipAttrs(label, shortcut, state.mac) : attr('title', label)}${disabledIf(disabled)}>${glyph}</button>`
  const note = state.note
    ? state.note.copied
      ? `Copied ${state.note.hex}`
      : `Could not copy. The hex is ${state.note.hex}.`
    : ''
  return (
    '<div class="actions">' +
    `<button type="button" class="random" data-action="random" data-key="random"${tipAttrs('Random color', SHORTCUTS.random, state.mac)}${disabledIf(off)}>${ICONS.dices}<span>Random</span></button>` +
    icon('darken', 'Darken color', ICONS.circleMinus, noColor) +
    icon('lighten', 'Lighten color', ICONS.circlePlus, noColor) +
    icon('copy', 'Copy hex', state.note?.copied ? ICONS.check : ICONS.copy, noColor) +
    icon('clear', 'Clear color', ICONS.eraser, noColor, SHORTCUTS.clear) +
    icon('toggleMode', modeLabel(mode), mode === 'light' ? ICONS.moon : ICONS.sun, state.tint === null, SHORTCUTS.toggleMode) +
    '</div>' +
    `<p class="note" aria-live="polite">${escapeHtml(note)}</p>` +
    `<p class="error" role="alert">${escapeHtml(state.error ?? '')}</p>`
  )
}

/** One favorite tile, with its `×` button in Edit mode. */
function tileMarkup(state: ViewState, slot: number, tabStop: number): string {
  const off = !interactive(state)
  const color = colorOf(state)
  const favorite = state.tint?.favorites[slot - 1] ?? null
  const tabindex = ` tabindex="${slot === tabStop ? 0 : -1}"`
  const common = `type="button" data-action="tile" data-slot="${slot}" data-nav="favorites" data-index="${slot}" data-key="tile-${slot}"${tabindex}`
  if (!favorite) {
    const label = state.editing ? `Edit favorite ${slot}: Empty` : `Save the current color as favorite ${slot}`
    const disabled = off || (!state.editing && !color)
    const title = !state.editing && !color ? 'Pick a color first' : label
    const ring = state.editing && state.form?.slot === slot ? ' ring' : ''
    return (
      `<div class="cell"><button ${common} class="tile empty"${attr('aria-label', label)}${attr('title', title)}${disabledIf(disabled)}>` +
      `<span class="swatch dashed${ring}"><span class="slot">${slot}</span><span class="plus" aria-hidden="true">+</span></span>` +
      '<span class="caption">Empty</span></button></div>'
    )
  }
  const named = favorite.name !== favorite.hex
  const text = named ? `${favorite.name} ${favorite.hex}` : favorite.hex
  const label = state.editing ? `Edit favorite ${slot}: ${favorite.name}` : `Favorite ${slot}: ${text}`
  const current = color !== null && favorite.hex === color
  const ringed = state.form ? state.form.slot === slot : current
  // The shortcut applies the favorite, as a press does; in Edit mode a press opens the form instead.
  const hint = state.editing ? attr('title', label) : tipAttrs(label, `${SHORTCUTS.favorite}${slot}`, state.mac)
  const remove = state.editing
    ? `<button type="button" class="remove" data-action="emptySlot" data-slot="${slot}" data-key="remove-${slot}" data-fallback="tile-${slot}" tabindex="-1"${attr('aria-label', `Empty favorite ${slot}`)}${attr('title', `Empty favorite ${slot}`)}${disabledIf(off)}><span>${ICONS.x}</span></button>`
    : ''
  return (
    `<div class="cell"><button ${common} class="tile${ringed ? ' selected' : ''}"${attr('aria-label', label)}${hint}${current ? ' aria-current="true"' : ''}${disabledIf(off)}>` +
    `<span class="swatch${ringed && !off ? ' ring' : ''}"${attr('data-swatch', favorite.hex)}><span class="slot"${attr('data-ink', readableOn(favorite.hex))}>${slot}</span></span>` +
    `<span class="caption">${escapeHtml(favorite.name)}</span></button>${remove}</div>`
  )
}

/** The form of Edit mode. */
function formMarkup(state: ViewState): string {
  const form = state.form
  if (!form) {
    return ''
  }
  const off = !interactive(state)
  const noColor = !colorOf(state)
  const invalid = form.invalid
  // The focus goes back to the tile when the form closes under it.
  const back = ` data-fallback="tile-${form.slot}"`
  return (
    `<div class="form" data-form="favorite"><h3>Favorite ${form.slot}</h3>` +
    `<label class="field"><span class="label">Name</span><input type="text" class="text" data-field="name" data-key="form-name"${back}${disabledIf(off)} maxlength="${MAX_NAME_LENGTH}" autocomplete="off" spellcheck="false"${attr('value', form.name)}></label>` +
    `<div class="field"><label class="label" for="tint-form-hex">Hex</label><span class="hex-row"><input type="color" class="picker small-picker" data-picker="form" data-key="form-picker"${back}${disabledIf(off)} aria-label="Pick the favorite color"${attr('value', formPickerValue(state))}>` +
    `<input type="text" id="tint-form-hex" class="text mono" data-field="hex" data-key="form-hex"${back}${disabledIf(off)} placeholder="${DEFAULT_PICK}" autocomplete="off" spellcheck="false"${invalid ? ' aria-invalid="true" aria-describedby="tint-form-invalid"' : ''}${attr('value', form.hex)}></span></div>` +
    `<p class="invalid" id="tint-form-invalid" aria-live="polite">${invalid ? INVALID_HEX : ''}</p>` +
    '<div class="form-buttons">' +
    `<button type="button" class="secondary" data-action="useCurrent" data-key="useCurrent"${back}${disabledIf(noColor)}>Use current color</button>` +
    `<button type="button" class="primary" data-action="save" data-key="save"${back}${disabledIf(off)}>Save</button>` +
    `<button type="button" class="ghost" data-action="cancel" data-key="cancel"${back}>Cancel</button>` +
    '</div></div>'
  )
}

/** `Reset favorites`, or its question, in Edit mode. */
function resetMarkup(state: ViewState): string {
  if (!state.editing) {
    return ''
  }
  const off = !interactive(state)
  if (state.confirmReset) {
    return (
      '<div class="confirm" data-form="reset"><span>Put the 8 presets back?</span>' +
      `<button type="button" class="secondary" data-action="resetYes" data-key="resetYes" data-fallback="resetAsk"${disabledIf(off)}>Reset</button>` +
      `<button type="button" class="ghost" data-action="resetNo" data-key="resetNo" data-fallback="resetAsk">Cancel</button></div>`
    )
  }
  return `<button type="button" class="link" data-action="resetAsk" data-key="resetAsk"${disabledIf(off)}>${ICONS.reset}<span>Reset favorites</span></button>`
}

/** Part 4: the favorites. */
function favoritesMarkup(state: ViewState): string {
  const off = !interactive(state)
  const color = colorOf(state)
  const favorites = state.tint?.favorites ?? []
  const currentSlot = color ? favorites.findIndex((slot) => slot?.hex === color) + 1 : 0
  const tabStop = currentSlot > 0 ? currentSlot : 1
  const tiles = Array.from({ length: FAVORITE_COUNT }, (_, index) => tileMarkup(state, index + 1, tabStop)).join('')
  return (
    '<section class="favorites" aria-labelledby="tint-favorites">' +
    `<div class="header"><h2 id="tint-favorites">Favorites</h2><button type="button" class="toggle" data-action="toggleEdit" data-key="toggleEdit" aria-pressed="${state.editing}"${disabledIf(off && !state.editing)}>${state.editing ? 'Done' : 'Edit'}</button></div>` +
    `<div class="grid${state.editing ? ' editing' : ''}" role="group" aria-label="Favorites">${tiles}</div>` +
    formMarkup(state) +
    resetMarkup(state) +
    '</section>'
  )
}

/** Part 5: the custom color row. */
function customMarkup(state: ViewState): string {
  const off = !interactive(state)
  const invalid = state.customInvalid
  return (
    '<section class="custom" aria-labelledby="tint-custom">' +
    '<div class="header"><h2 id="tint-custom">Custom color</h2></div>' +
    '<div class="custom-row">' +
    `<input type="color" class="picker" data-picker="custom" data-key="custom-picker" aria-label="Pick a custom color" title="Pick a custom color"${attr('value', customPickerValue(state))}${disabledIf(off)}>` +
    `<input type="text" class="text mono" data-field="custom" data-key="custom-hex" aria-label="Custom hex" placeholder="${DEFAULT_PICK}" autocomplete="off" spellcheck="false"${invalid ? ' aria-invalid="true" aria-describedby="tint-custom-invalid"' : ''}${attr('value', state.custom)}${disabledIf(off)}>` +
    `<button type="button" class="secondary apply" data-action="apply" data-key="apply"${disabledIf(off)}>Apply</button>` +
    '</div>' +
    `<p class="invalid" id="tint-custom-invalid" aria-live="polite">${invalid ? INVALID_HEX : ''}</p>` +
    '</section>'
  )
}

/** Part 6: the library, one row for each palette. */
function libraryMarkup(state: ViewState): string {
  const off = !interactive(state)
  const color = colorOf(state)
  const rows = libraryRows()
  const all = rows.flatMap((row) => row.colors)
  const tabStop = (color ? all.find(({ color: entry }) => entry.applied === color)?.index : undefined) ?? all[0]?.index ?? 0
  const rowMarkup = rows
    .map(({ palette, colors }) => {
      const dots = colors
        .map(({ index, color: entry }) => {
          const current = color !== null && entry.applied === color
          const label = libraryLabel(entry)
          return (
            `<button type="button" class="dot${current ? ' ring' : ''}" data-action="library" data-nav="library" data-index="${index}" data-key="lib-${index}" tabindex="${index === tabStop ? 0 : -1}"` +
            `${attr('aria-label', label)}${attr('title', libraryTitle(entry))}${attr('data-readout', label)}${attr('data-swatch', entry.applied)}${attr('data-ink', entry.light)}${current ? ' aria-current="true"' : ''}${disabledIf(off)}></button>`
          )
        })
        .join('')
      return `<div class="lib-row"><span class="palette">${escapeHtml(palette)}</span><div class="dots">${dots}</div></div>`
    })
    .join('')
  return (
    '<section class="library" aria-labelledby="tint-library">' +
    `<div class="header"><h2 id="tint-library">Library</h2><span class="readout" aria-live="off">${escapeHtml(state.readout)}</span></div>` +
    `<div class="lib-rows" role="group" aria-label="Library">${rowMarkup}</div>` +
    '</section>'
  )
}

/** The whole panel for `state`. */
export function markup(state: ViewState): string {
  return (
    '<main class="tint">' +
    `<section class="top">${currentMarkup(state)}${actionsMarkup(state)}</section>` +
    favoritesMarkup(state) +
    customMarkup(state) +
    libraryMarkup(state) +
    '</main>'
  )
}

// ---------------------------------------------------------------------------------------------
// CSS: only the `--orca-*` variables for surfaces and text; only a swatch has a fixed color.

const LINE = 'inset 0 0 0 1px color-mix(in srgb, var(--orca-foreground) 15%, transparent)'
const RING = '0 0 0 2px var(--orca-background), 0 0 0 4px var(--orca-foreground)'
/** A library dot shows the frame color with a 2 px inner ring in its accent, set as `data-ink` (D15). */
const ACCENT = 'inset 0 0 0 2px currentColor'

export const CSS = `
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--orca-background); color: var(--orca-foreground); }
body { font: 13px/1.35 var(--orca-font-sans, system-ui, sans-serif); overflow-x: hidden; -webkit-font-smoothing: antialiased; }
.tint { display: flex; flex-direction: column; gap: 16px; padding: 12px; min-width: 0; }
.tint p { margin: 0; }
.mono { font-family: var(--orca-font-mono, ui-monospace, monospace); }
.muted { color: var(--orca-muted-foreground); }
button, input { font: inherit; color: inherit; margin: 0; }
button { cursor: pointer; }
button:disabled, input:disabled { opacity: 0.35; cursor: default; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 2px; }
button:focus:not(:focus-visible), input:focus:not(:focus-visible) { outline: none; }
.icon { width: 16px; height: 16px; flex: none; display: block; }
h2 { margin: 0; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--orca-muted-foreground); }
h3 { margin: 0; font-size: 13px; font-weight: 600; }
.header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 18px; margin-bottom: 8px; }
section { min-width: 0; }

.top { display: flex; flex-direction: column; gap: 10px; }
.workspace { font-size: 12px; color: var(--orca-muted-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: -2px !important; }
.current { height: 60px; border-radius: 8px; box-shadow: ${LINE}; padding: 0 12px; display: flex; flex-direction: column; justify-content: center; gap: 2px; min-width: 0; }
.big { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.small { font-size: 12px; }
.accent { font-size: 11px; margin-left: 6px; }
.placeholder { border: 1px dashed var(--orca-border); border-radius: 8px; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 2px; text-align: center; padding: 0 12px; color: var(--orca-muted-foreground); }
.placeholder.tall { height: 82px; }
.placeholder.swatch-box { height: 60px; color: var(--orca-foreground); }
.placeholder .small { color: var(--orca-muted-foreground); }

.actions { display: flex; gap: 6px; height: 30px; }
.actions button { height: 30px; border: 1px solid var(--orca-border); background: var(--orca-secondary); border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; padding: 0; }
.actions .random { flex: 1 1 auto; min-width: 0; gap: 6px; padding: 0 8px; font-weight: 500; overflow: hidden; }
.random span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.actions .icon-button { width: 30px; flex: none; }
.actions [data-action="toggleMode"] { margin-left: 6px; }
.note, .error { font-size: 12px; }
.note:empty, .error:empty, .invalid:empty { display: none; }
.note { color: var(--orca-muted-foreground); margin-top: -4px !important; }
.error { color: var(--orca-destructive); margin-top: -4px !important; }

.toggle, .link { background: none; border: 0; padding: 2px 4px; border-radius: 4px; font-size: 12px; color: var(--orca-foreground); }
.toggle[aria-pressed="true"] { font-weight: 600; }
.grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.cell { position: relative; min-width: 0; }
.tile { display: flex; flex-direction: column; align-items: stretch; gap: 4px; width: 100%; padding: 0; border: 0; background: none; border-radius: 6px; min-width: 0; }
.swatch { position: relative; display: block; height: 40px; border-radius: 6px; box-shadow: ${LINE}; }
.swatch.dashed { box-shadow: none; border: 1px dashed var(--orca-muted-foreground); display: flex; align-items: center; justify-content: center; }
.swatch.ring { box-shadow: ${RING}, ${LINE}; }
.slot { position: absolute; top: 3px; left: 6px; font-size: 10px; line-height: 12px; font-weight: 600; }
.dashed .slot { color: var(--orca-muted-foreground); }
.plus { font-size: 18px; line-height: 1; color: var(--orca-muted-foreground); }
.caption { font-size: 11px; color: var(--orca-muted-foreground); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tile.selected .caption { color: var(--orca-foreground); }
.empty .caption { opacity: 0.8; }
.remove { position: absolute; top: -7px; right: -7px; width: 24px; height: 24px; padding: 0; border: 0; background: none; display: flex; align-items: center; justify-content: center; }
.remove > span { width: 18px; height: 18px; border-radius: 50%; background: var(--orca-secondary); border: 1px solid var(--orca-border); color: var(--orca-foreground); display: flex; align-items: center; justify-content: center; }
.remove .icon { width: 12px; height: 12px; }

.form { margin-top: 12px; background: var(--orca-card); border: 1px solid var(--orca-border); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.field { display: flex; align-items: center; gap: 8px; min-width: 0; }
.field .label { width: 36px; flex: none; font-size: 11px; color: var(--orca-muted-foreground); }
.hex-row { display: flex; gap: 6px; flex: 1 1 auto; min-width: 0; }
.text { flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 8px; border-radius: 6px; border: 1px solid var(--orca-input); background: var(--orca-background); font-size: 12px; }
.form .text { height: 28px; }
.text::placeholder { color: var(--orca-muted-foreground); opacity: 0.7; }
.text[aria-invalid="true"] { border-color: var(--orca-destructive); }
.invalid { font-size: 11px; color: var(--orca-destructive); margin-top: 6px !important; }
.form .invalid { margin: -2px 0 0 44px !important; }
.form-buttons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.form-buttons button, .confirm button { height: 28px; padding: 0 10px; border-radius: 6px; font-size: 12px; }
.secondary { background: var(--orca-secondary); border: 1px solid var(--orca-border); }
.primary { background: var(--orca-primary); color: var(--orca-primary-foreground); border: 1px solid var(--orca-primary); font-weight: 600; }
.ghost { background: none; border: 1px solid transparent; color: var(--orca-muted-foreground); }
.link { display: inline-flex; align-items: center; gap: 6px; margin-top: 10px; color: var(--orca-muted-foreground); }
.link .icon { width: 14px; height: 14px; }
.confirm { margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; }
.confirm span { margin-right: auto; }

.custom-row { display: flex; gap: 6px; height: 30px; min-width: 0; }
.picker { flex: none; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 6px; background: none; box-shadow: ${LINE}; cursor: pointer; overflow: hidden; }
.small-picker { width: 28px; height: 28px; }
.picker::-webkit-color-swatch-wrapper { padding: 0; }
.picker::-webkit-color-swatch { border: 0; border-radius: 6px; }
.picker::-moz-color-swatch { border: 0; border-radius: 6px; }
.apply { flex: none; width: 64px; height: 30px; border-radius: 6px; padding: 0; }

.readout { font-size: 12px; color: var(--orca-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; text-align: right; }
.lib-rows { display: flex; flex-direction: column; gap: 6px; }
.lib-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.palette { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.dots { display: flex; gap: 7px; flex: none; }
.dot { width: 24px; height: 24px; border-radius: 50%; border: 0; padding: 0; box-shadow: ${ACCENT}; flex: none; }
.dot.ring { box-shadow: ${RING}, ${ACCENT}; }
.tip { position: fixed; left: 0; top: 0; z-index: 10; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; width: max-content; max-width: calc(100% - ${2 * TIP_MARGIN}px); padding: 5px 8px; border: 1px solid var(--orca-border); border-radius: 6px; background: var(--orca-card); color: var(--orca-foreground); font-size: 12px; line-height: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / 0.25); pointer-events: none; }
.tip[hidden] { display: none; }
.tip-text { min-width: 0; overflow-wrap: anywhere; }
.keys { display: inline-flex; gap: 2px; flex: none; }
.keys kbd { min-width: 18px; height: 18px; padding: 0 4px; border: 1px solid var(--orca-border); border-radius: 4px; background: var(--orca-secondary); font: inherit; font-size: 11px; line-height: 16px; text-align: center; }
@media (max-width: 279px) {
  .actions .random .icon { display: none; }
  .lib-row { flex-direction: column; align-items: flex-start; gap: 4px; }
}

/* Motion (D37): only with no-preference; under prefers-reduced-motion: reduce nothing animates. */
@keyframes tint-press { 0%, 100% { transform: scale(1); } 45% { transform: scale(0.92); } }
@keyframes tint-dice { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes tint-turn { from { transform: rotate(-90deg) scale(0.4); opacity: 0; } to { transform: rotate(0deg) scale(1); opacity: 1; } }
@keyframes tint-reveal {
  from { clip-path: circle(0px at var(--tint-x, 50%) var(--tint-y, 0px)); }
  to { clip-path: circle(var(--tint-r, 150vmax) at var(--tint-x, 50%) var(--tint-y, 0px)); }
}
@media (prefers-reduced-motion: no-preference) {
  button.pop { animation: tint-press ${PRESS_MS}ms ease-out; }
  .random.spin .icon { animation: tint-dice ${DICE_MS}ms cubic-bezier(0.3, 0.7, 0.4, 1); }
  .icon-button.turn .icon { animation: tint-turn ${TURN_MS}ms ease-out; }
  ::view-transition-old(root) { animation: none; mix-blend-mode: normal; }
  ::view-transition-new(root) { animation: tint-reveal ${REVEAL_MS}ms ease-in-out; mix-blend-mode: normal; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; }
}
`

// ---------------------------------------------------------------------------------------------
// Motion (D37, module 1.6.29): a press reaction, the dice turn, the sun and moon turn and a circle
// mask that grows the new color or mode from the clicked button (`document.startViewTransition`).

/** A point in the panel, in CSS pixels of the viewport. */
export interface Origin {
  readonly x: number
  readonly y: number
}

/** The center of a clicked button's box. */
export function centerOf(box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }): Origin {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

/** The origin for a change the panel did not click (a worker push, a theme event): the top center. */
export function topCenter(width: number): Origin {
  return { x: width / 2, y: 0 }
}

/** The radius that covers the whole `width` x `height` panel from `origin`. */
export function revealRadius(origin: Origin, width: number, height: number): number {
  return Math.ceil(Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)))
}

/**
 * True when the worker state shows a new color or mode (or another workspace) since the one on the
 * page, so the render gets the circle mask. The first state (after Loading) and an equal one do not.
 */
export function tintChanged(shown: TintState | null, next: TintState | null): boolean {
  if (!shown || !next) {
    return false
  }
  return shown.color !== next.color || shown.mode !== next.mode || shown.workspaceId !== next.workspaceId
}

/** True when the light and dark button's icon turns: the stored mode changed since the page showed it. */
export function modeTurned(shown: TintState | null, next: TintState | null): boolean {
  return shown !== null && next !== null && shown.mode !== next.mode
}

/** What the page shows: the markup it wrote and the worker state of that markup. */
export interface Shown {
  readonly markup: string
  readonly tint: TintState | null
}

/** What a render does: nothing, write the markup at once, or grow it as a circle from `origin`. */
export interface RenderPlan {
  readonly draw: boolean
  /** The circle's center for a new color or mode, else null (no animation). */
  readonly origin: Origin | null
  /** True when the light and dark button's icon turns. */
  readonly turned: boolean
}

/**
 * The plan for showing `next` on a page that shows `page`: a render that changes nothing does
 * nothing; a new color or mode grows from the pressed button (`pressedAt`), or from the top center
 * of a panel `width` wide for a change the panel did not click (a worker push, a theme event).
 */
export function renderPlan(page: Shown, next: Shown, pressedAt: Origin | null, width: number): RenderPlan {
  if (next.markup === page.markup) {
    return { draw: false, origin: null, turned: false }
  }
  const origin = tintChanged(page.tint, next.tint) ? (pressedAt ?? topCenter(width)) : null
  return { draw: true, origin, turned: modeTurned(page.tint, next.tint) }
}

/** The requests that may bring a new color or mode, so their press remembers the button's center. */
export function revealsFrom(request: Request | undefined): boolean {
  switch (request?.name) {
    case 'tint.set':
    case 'tint.random':
    case 'tint.darken':
    case 'tint.lighten':
    case 'tint.clear':
    case 'tint.toggleMode':
      return true
    default:
      return false
  }
}

/** The promises of a view transition; each one rejects on its own. */
const TRANSITION_PROMISES = ['ready', 'finished', 'updateCallbackDone'] as const

/** What src/panel.ts needs of `document` for a view transition (a stub in the tests). */
export interface TransitionDocument {
  readonly hidden?: boolean
  startViewTransition?(update: () => void): Partial<Record<(typeof TRANSITION_PROMISES)[number], Promise<unknown>>> | void
  readonly documentElement: { readonly style: { setProperty(name: string, value: string): void } }
}

/**
 * Runs `update` inside `document.startViewTransition`, the new state growing as a circle from
 * `origin` to `radius`; with no `startViewTransition`, with reduced motion or on a hidden page it runs
 * `update` at once. True when a transition started. The page can also hide during the transition:
 * the browser then drops the animation, still runs `update` and rejects the promises, which is no
 * error of the panel. An error in `update` itself goes to `report`.
 */
export function revealed(
  doc: TransitionDocument,
  update: () => void,
  origin: Origin,
  radius: number,
  reduce: boolean,
  report: (error: unknown) => void = (error) => console.error(error)
): boolean {
  if (reduce || doc.hidden || typeof doc.startViewTransition !== 'function') {
    update()
    return false
  }
  const style = doc.documentElement.style
  style.setProperty('--tint-x', `${Math.round(origin.x)}px`)
  style.setProperty('--tint-y', `${Math.round(origin.y)}px`)
  style.setProperty('--tint-r', `${radius}px`)
  const transition = doc.startViewTransition(() => {
    try {
      update()
    } catch (error) {
      report(error)
    }
  })
  for (const name of TRANSITION_PROMISES) {
    transition?.[name]?.catch(() => undefined)
  }
  return true
}

/** What `renderer` needs of the page (src/panel.ts; a stub in the tests). */
export interface RenderPage {
  /** The markup and the worker state of the newest panel state. */
  next(): Shown
  width(): number
  hidden(): boolean
  /** Writes `markup` to the page; `turned`: the light and dark button's icon turns. */
  draw(markup: string, turned: boolean): void
  /** The page shows the newest state already. */
  unchanged(): void
  /** Runs `update` in a view transition from `origin`, in a later frame, or at once (`revealed`). */
  reveal(update: () => void, origin: Origin): void
}

/**
 * The render function of the panel; its argument is the center of the pressed button, or null. A
 * view transition runs its update in a later frame, so the update draws the newest state of that
 * moment, and a render before it leaves the drawing to it: no older markup ever replaces a newer
 * one. A hidden page may get its frame late, so there a render draws at once and the update that
 * still comes does nothing.
 */
export function renderer(page: RenderPage): (pressedAt: Origin | null) => void {
  /** What is on the page: a render that changes nothing does nothing (D37). */
  let shown: Shown = { markup: '', tint: null }
  /** True from the start of a view transition until its update. */
  let waiting = false
  const update = (): void => {
    waiting = false
    const next = page.next()
    const plan = renderPlan(shown, next, null, page.width())
    if (!plan.draw) {
      page.unchanged()
      return
    }
    shown = next
    page.draw(next.markup, plan.turned)
  }
  return (pressedAt) => {
    const { origin } = renderPlan(shown, page.next(), pressedAt, page.width())
    if (waiting) {
      if (page.hidden()) {
        update()
      }
      return
    }
    if (!origin) {
      update()
      return
    }
    waiting = true
    page.reveal(() => {
      if (waiting) {
        update()
      }
    }, origin)
  }
}

/** One button on the page: its `data-key`, the markup it was written with and the element. */
export interface Keyed<T> {
  readonly key: string
  readonly html: string
  readonly element: T
}

/**
 * The buttons of a new markup to swap back for the old element of the same `data-key` and the same
 * markup, as `[new, old]` pairs: a render that changes nothing on a button keeps it, so its
 * animation (the light and dark button's turn, a press) does not start again.
 */
export function keptElements<T>(old: readonly Keyed<T>[], fresh: readonly Keyed<T>[]): [T, T][] {
  const byKey = new Map(old.map((item) => [item.key, item]))
  const pairs: [T, T][] = []
  for (const item of fresh) {
    const before = byKey.get(item.key)
    if (before && before.html === item.html) {
      pairs.push([item.element, before.element])
    }
  }
  return pairs
}

// ---------------------------------------------------------------------------------------------
// Mode (D27)
//
// On an Orca without `selectMode`, each `appearance.apply` sets Orca's light or dark mode to the
// theme Tint applies, so Tint keeps the mode it learns from this panel. The panel hears each
// `theme` event, waits until they settle and then compares the mode of Orca's theme with the
// stored mode. Tint publishes the other mode first and the stored mode last, so the events of
// its own apply settle on the stored mode and send nothing.

/** How long the theme events must be quiet before the panel compares the mode, in milliseconds. */
export const THEME_SETTLE_MS = 600

/** What the panel knows of Orca's mode. */
export interface ModeWatch {
  /** The mode of Orca's theme in the newest `theme` event (or the page class); null before one. */
  readonly scheme: Mode | null
  /** The mode of a `tint.setMode` request not answered yet, or null. */
  readonly sent: Mode | null
}

export const MODE_WATCH: ModeWatch = { scheme: null, sent: null }

/** The mode of the page: Orca puts the class `light` or `dark` on `<html>`. */
export function schemeOf(classes: { contains(name: string): boolean }): Mode {
  return classes.contains('light') ? 'light' : 'dark'
}

/** The watch after a `theme` event (or the first look at the page class). */
export function themeSeen(watch: ModeWatch, scheme: Mode): ModeWatch {
  return { ...watch, scheme }
}

/**
 * Once the theme events settled: the mode to send with `tint.setMode`, or null. It is the mode of
 * Orca's theme when it differs from the mode Tint stores (or the one the panel just sent), and
 * null before the worker answered or before a `theme` event.
 */
export function modeToSend(watch: ModeWatch, tint: TintState | null): Mode | null {
  const expected = watch.sent ?? tint?.mode
  if (!expected || !watch.scheme || watch.scheme === expected) {
    return null
  }
  return watch.scheme
}

/** The watch after the panel sent `tint.setMode` with `mode`. */
export function modeSent(watch: ModeWatch, mode: Mode): ModeWatch {
  return { ...watch, sent: mode }
}

/**
 * The watch after the panel sent `tint.toggleMode` (D35): it expects the other mode than the
 * stored one until the worker answers, so the theme events of the toggle's own apply send no
 * `tint.setMode`.
 */
export function modeToggled(watch: ModeWatch, tint: TintState | null): ModeWatch {
  return tint ? modeSent(watch, tint.mode === 'light' ? 'dark' : 'light') : watch
}

/** The watch after the worker answered `tint.setMode` (or refused it). */
export function modeAnswered(watch: ModeWatch): ModeWatch {
  return { ...watch, sent: null }
}
