// Builds the app theme text and the terminal theme text that `appearance.apply` takes, in a
// dark or a light mode (D26). Each base theme copies Orca's default theme of its mode; Orca's
// alpha colors are flattened over their surface, because every value must be one fixed
// `#rrggbb` color.
import { contrast, frameColor, lightFrameColor, mix, mixOklch, oklabDistance, parseHex, readableOn, shade } from './colors'

export interface Appearance {
  /** JSON text of an app theme: { schemaVersion: 1, base: 'dark' | 'light', tokens } */
  readonly app: string
  /** JSON text of a terminal theme: { schemaVersion: 1, mode: the same as base, terminal } */
  readonly terminal: string
}

/** The mode of a theme: Orca's dark or light base (D26). */
export type Mode = 'dark' | 'light'

const BACKGROUND = '#0a0a0a'
const CARD = '#171717'
const SIDEBAR = '#171717'
const POPOVER = '#171717'
const WORKTREE_SIDEBAR = '#2a2a2a'
const WORKTREE_SIDEBAR_FOREGROUND = '#f0f0f0'

/** The contrast Orca requires of a text and its surface; a pair below it loses both tokens. */
const MIN_CONTRAST = 4.5
/**
 * The contrast the muted status bar text keeps on the light frame surface; the dark one keeps 4.5 (D42).
 * Also of the gray icons on the dark inactive tabs.
 */
export const MIN_MUTED_CONTRAST = 3
/** The contrast the focus ring keeps against the frame surface. */
const MIN_RING_CONTRAST = 2
/** The contrast the active tab line keeps against the active tab (D24). */
const MIN_INDICATOR_CONTRAST = 3
/** The full-contrast text of the active tab on the tinted frame surface (D24). */
const ACTIVE_TAB_FOREGROUND = '#ffffff'
/**
 * The lowest fill contrast of the dark active tab against the inactive tabs (D29): in every color
 * the active tab is darker than the inactive tabs by at least this (D42).
 */
export const ACTIVE_TAB_MIN_FILL_CONTRAST = 1.46
/**
 * The smallest OKLab distance of the dark inactive tabs from the tab bar, so that they do not melt
 * into it. A distance and not a contrast, because a gray tab on a strong color of the same
 * lightness is easy to see.
 */
export const TAB_BAR_MIN_STEP = 0.08
/**
 * The smallest OKLab distance of the dark active tab from the pane color, so that it keeps a visible
 * tint of the workspace color (D24): the lowest value of the colors that never came near black
 * (Purple Raindrops Blue `#3f37c9`, 0.051), rounded down so each of them keeps its tabs.
 */
export const ACTIVE_TAB_PANE_STEP = 0.05

/** A white line at `alpha` (0 to 255) over `surface`, as one fixed color. */
const whiteOver = (surface: string, alpha: number): string => mix(surface, '#ffffff', alpha / 255)

/** Orca's default dark theme tokens. */
const BASE_TOKENS: Readonly<Record<string, string>> = {
  '--background': BACKGROUND,
  '--editor-surface': '#1e1e1e',
  '--foreground': '#f0f0f0',
  '--card': CARD,
  '--card-foreground': '#f0f0f0',
  '--popover': POPOVER,
  '--popover-foreground': '#f0f0f0',
  '--primary': '#e5e5e5',
  '--primary-foreground': '#171717',
  '--secondary': '#262626',
  '--secondary-foreground': '#f0f0f0',
  '--muted': '#262626',
  '--muted-foreground': '#acacac',
  '--accent': '#404040',
  '--accent-foreground': '#f0f0f0',
  // Orca dark `#ffffff12` and `#ffffff26`, flattened over the card, where these lines show most.
  '--border': whiteOver(CARD, 0x12),
  '--input': whiteOver(CARD, 0x26),
  '--ring': '#737373',
  '--floating-border': whiteOver(POPOVER, 0x24),
  '--menu-separator': whiteOver(POPOVER, 0x1a),
  '--chart-1': '#90c5ff',
  '--sidebar': SIDEBAR,
  '--sidebar-foreground': '#f0f0f0',
  '--sidebar-primary': '#1447e6',
  '--sidebar-primary-foreground': '#f0f0f0',
  '--sidebar-accent': '#262626',
  '--sidebar-accent-foreground': '#f0f0f0',
  '--sidebar-border': whiteOver(SIDEBAR, 0x12),
  '--sidebar-ring': '#525252',
  '--worktree-sidebar': WORKTREE_SIDEBAR,
  '--worktree-sidebar-foreground': WORKTREE_SIDEBAR_FOREGROUND,
  '--worktree-sidebar-accent': '#353535',
  '--worktree-sidebar-accent-foreground': '#f0f0f0',
  '--worktree-sidebar-border': whiteOver(WORKTREE_SIDEBAR, 0x12),
  '--worktree-sidebar-section-divider': whiteOver(WORKTREE_SIDEBAR, 0x24),
  '--worktree-sidebar-ring': '#737373',
  '--split-divider': '#71717a',
  '--split-divider-hover': '#a1a1aa'
}

/** Orca's default dark terminal, "Ghostty Default Style Dark". The same for every color. */
const TERMINAL_COLORS: Readonly<Record<string, string>> = {
  background: '#282c34',
  foreground: '#ffffff',
  cursor: '#ffffff',
  cursorAccent: '#282c34',
  selectionBackground: '#5a7898',
  selectionForeground: '#ffffff',
  black: '#1d1f21',
  red: '#cc6666',
  green: '#b5bd68',
  yellow: '#f0c674',
  blue: '#81a2be',
  magenta: '#b294bb',
  cyan: '#8abeb7',
  white: '#c5c8c6',
  brightBlack: '#666666',
  brightRed: '#d54e53',
  brightGreen: '#b9ca4a',
  brightYellow: '#e7c547',
  brightBlue: '#7aa6da',
  brightMagenta: '#c397d8',
  brightCyan: '#70c0b1',
  brightWhite: '#eaeaea'
}

const TERMINAL_TEXT = JSON.stringify({ schemaVersion: 1, mode: 'dark', terminal: TERMINAL_COLORS })

/** A text that a surface must keep readable: the text color and the lowest contrast it needs. */
type Ink = readonly [text: string, minimum: number]

/**
 * `from` mixed toward `to`, starting at `percent` and stepping by 1% toward `limit` until the
 * result has at least the contrast each ink needs. At `limit` the result is used as it is.
 */
function readableMix(from: string, to: string, percent: number, limit: number, inks: readonly Ink[]): string {
  const step = limit > percent ? 1 : -1
  for (let p = percent; p !== limit; p += step) {
    const value = mix(from, to, p / 100)
    if (inks.every(([text, minimum]) => contrast(value, text) >= minimum)) {
      return value
    }
  }
  return mix(from, to, limit / 100)
}

/**
 * The frame surface (D4): the workspace color mixed 30% over the base sidebar color, moved back
 * toward the base color until the sidebar text, the status bar text (`--foreground`) and the
 * muted text (also the gray icons of a tab, D42) keep 4.5 on it. Orca checks only the sidebar pair,
 * so the worker checks the status bar pairs itself.
 */
function frameTokens(color: string): Record<string, string> {
  const surface = readableMix(WORKTREE_SIDEBAR, color, 30, 0, [
    [WORKTREE_SIDEBAR_FOREGROUND, MIN_CONTRAST],
    [BASE_TOKENS['--foreground'], MIN_CONTRAST],
    [BASE_TOKENS['--muted-foreground'], MIN_CONTRAST]
  ])
  const text: Ink = [WORKTREE_SIDEBAR_FOREGROUND, MIN_CONTRAST]
  return {
    '--worktree-sidebar': surface,
    '--worktree-sidebar-foreground': WORKTREE_SIDEBAR_FOREGROUND,
    // The color lightened 25%, so the active card stands out from a surface that already has the color.
    '--worktree-sidebar-active': readableMix(surface, shade(color, 0.25), 35, 0, [text]),
    // Orca dark #353535 on #2a2a2a: about 5% white over the surface.
    '--worktree-sidebar-accent': readableMix(surface, '#ffffff', 5, 0, [text]),
    '--worktree-sidebar-section-divider': whiteOver(surface, 0x24),
    // Orca dark #737373 on #2a2a2a: about 34% white over the surface.
    '--worktree-sidebar-ring': readableMix(surface, '#ffffff', 34, 100, [[surface, MIN_RING_CONTRAST]])
  }
}

/** Whether the dark tab fills `one` and `other` are at least `ACTIVE_TAB_MIN_FILL_CONTRAST` apart. */
const distinctFill = (one: string, other: string): boolean => contrast(one, other) >= ACTIVE_TAB_MIN_FILL_CONTRAST

/** `from` mixed toward `end` 1% at a time, `from` itself first. */
const shadesTo = (from: string, end: string): string[] => Array.from({ length: 101 }, (_, p) => mix(from, end, p / 100))

/**
 * The dark tab fills for the tab bar `bar`, with `surface` the shade of the left sidebar:
 * - inactive: `surface` when it is `TAB_BAR_MIN_STEP` away from the bar and leaves room for an active
 *   tab, else the nearest darker shade that does, else the nearest lighter one (mixed toward white)
 *   on which the gray icons keep `MIN_MUTED_CONTRAST`;
 * - active (D24, D29, D42): the lightest darker shade of `surface` that is distinct from the inactive
 *   tabs, `ACTIVE_TAB_PANE_STEP` away from the pane color and `TAB_BAR_MIN_STEP` away from the bar. On
 *   a tab bar near black no shade is that far from the bar: there it only has to keep the other two.
 *
 * A few dull, dark colors (`#5a402a`) have no such pair, because the inactive tabs must pass the
 * color of the bar: there the active tab comes nearer to the pane color, as little as needed.
 */
function tabFills(surface: string, bar: string): { inactive: string; active: string } {
  const darker = shadesTo(surface, BACKGROUND)
  const others = [...darker, ...shadesTo(surface, '#ffffff')].filter(
    (value) =>
      oklabDistance(value, bar) >= TAB_BAR_MIN_STEP && contrast(value, BASE_TOKENS['--muted-foreground']) >= MIN_MUTED_CONTRAST
  )
  for (let step = ACTIVE_TAB_PANE_STEP; step > 0; step -= 0.005) {
    const shades = darker.filter((value) => oklabDistance(value, BACKGROUND) >= step)
    const darkest = shades.at(-1)
    const inactive = darkest && others.find((value) => distinctFill(darkest, value))
    if (inactive) {
      const distinct = shades.filter((value) => distinctFill(value, inactive))
      return { inactive, active: distinct.find((value) => oklabDistance(value, bar) >= TAB_BAR_MIN_STEP) ?? distinct[0] }
    }
  }
  return distinctFills(surface, surface)
}

/**
 * The dark tab fills of a fade step: `inactive`, lighter where not even the pane color is distinct
 * from it, and `active`, darker until it is distinct from that (D29).
 */
function distinctFills(inactive: string, active: string): { inactive: string; active: string } {
  const other = shadesTo(inactive, '#ffffff').find((value) => distinctFill(BACKGROUND, value)) ?? inactive
  return { inactive: other, active: shadesTo(active, BACKGROUND).find((value) => distinctFill(value, other)) ?? BACKGROUND }
}

/**
 * The text of the inactive tabs on `surface`: 70% of the way to `ink`, by default the black or white
 * that reads best on it, more until Orca keeps it.
 */
export function tabText(surface: string, ink: string = readableOn(surface)): string {
  return readableMix(surface, ink, 70, 100, [[surface, MIN_CONTRAST]])
}

/**
 * The tabs on the tab bar. Orca also checks the active tab text on the inactive tab, and it paints
 * the close button, the pin and the activity mark of a tab in fixed colors for a dark theme, so
 * both tabs are dark enough for white text and mix their text toward white, also where black reads a
 * little better, so that no text jumps from dark to light in a fade:
 * - The inactive tabs have the shade of the left sidebar (`surface`), or a near lighter or darker one
 *   where that is too close to the tab bar or too dark for a darker active tab with a visible tint.
 * - The active tab is a darker shade of the left sidebar (D42), never the black of the pane (D24).
 * - Its line is a light shade of the color: 40% toward white, more until it keeps 3 to 1.
 */
function tabTokens(color: string, surface: string): Record<string, string> {
  const { inactive, active } = tabFills(surface, color)
  return {
    '--tab-bar': color,
    '--tab-inactive': inactive,
    '--tab-inactive-foreground': tabText(inactive, ACTIVE_TAB_FOREGROUND),
    '--tab-active': active,
    '--tab-active-foreground': ACTIVE_TAB_FOREGROUND,
    '--tab-active-indicator': readableMix(color, '#ffffff', 40, 100, [[active, MIN_INDICATOR_CONTRAST]])
  }
}

/**
 * The tokens that carry the workspace color `color` (`#rrggbb`). Orca drops a text token and
 * its surface when their contrast is below 4.5, so the spec's mix ratios move only as far as
 * that needs: the inactive tab text toward white, the active workspace card back
 * toward its surface.
 */
function colorTokens(color: string): Record<string, string> {
  const frame = frameTokens(color)
  return {
    ...tabTokens(color, frame['--worktree-sidebar']),
    ...frame,
    '--worktree-sidebar-active-border': color,
    '--sidebar-border': color,
    '--worktree-sidebar-border': color,
    '--split-divider': color,
    '--split-divider-hover': shade(color, 0.25)
  }
}

// ---------------------------------------------------------------------------------------------
// The light theme (D26): Orca's default light theme, a pale frame of the workspace hue, dark text.

const LIGHT_BACKGROUND = '#ffffff'
const LIGHT_FOREGROUND = '#0a0a0a'
const LIGHT_POPOVER = '#ffffff'
const LIGHT_MUTED_FOREGROUND = '#696969'
const LIGHT_WORKTREE_SIDEBAR = '#f5f5f5'
const LIGHT_WORKTREE_SIDEBAR_ACCENT_FOREGROUND = '#171717'

/** A black line at `alpha` (0 to 255) over `surface`, as one fixed color. */
const blackOver = (surface: string, alpha: number): string => mix(surface, '#000000', alpha / 255)

/** Orca's default light theme tokens (the `:root` values of Orca's stylesheet). */
const LIGHT_BASE_TOKENS: Readonly<Record<string, string>> = {
  '--background': LIGHT_BACKGROUND,
  '--editor-surface': '#ffffff',
  '--foreground': LIGHT_FOREGROUND,
  '--card': '#ffffff',
  '--card-foreground': '#0a0a0a',
  '--popover': LIGHT_POPOVER,
  '--popover-foreground': '#0a0a0a',
  '--primary': '#171717',
  '--primary-foreground': '#fafafa',
  '--secondary': '#f5f5f5',
  '--secondary-foreground': '#171717',
  '--muted': '#f5f5f5',
  '--muted-foreground': LIGHT_MUTED_FOREGROUND,
  '--accent': '#f5f5f5',
  '--accent-foreground': '#171717',
  '--border': '#e5e5e5',
  '--input': '#e5e5e5',
  '--ring': '#a1a1a1',
  // Orca light `#00000024` and `#00000012`, flattened over the popover.
  '--floating-border': blackOver(LIGHT_POPOVER, 0x24),
  '--menu-separator': blackOver(LIGHT_POPOVER, 0x12),
  '--chart-1': '#90c5ff',
  '--sidebar': '#fafafa',
  '--sidebar-foreground': '#0a0a0a',
  '--sidebar-primary': '#171717',
  '--sidebar-primary-foreground': '#fafafa',
  '--sidebar-accent': '#f5f5f5',
  '--sidebar-accent-foreground': '#171717',
  '--sidebar-border': '#e5e5e5',
  '--sidebar-ring': '#a1a1a1',
  '--worktree-sidebar': LIGHT_WORKTREE_SIDEBAR,
  '--worktree-sidebar-foreground': LIGHT_FOREGROUND,
  '--worktree-sidebar-accent': '#eaeaea',
  '--worktree-sidebar-accent-foreground': LIGHT_WORKTREE_SIDEBAR_ACCENT_FOREGROUND,
  '--worktree-sidebar-border': '#e5e5e5',
  '--worktree-sidebar-section-divider': '#d4d4d8',
  '--worktree-sidebar-ring': '#a1a1a1',
  '--split-divider': '#868690',
  '--split-divider-hover': '#71717a'
}

/** Orca's default light terminal, "Builtin Tango Light". The same for every color. */
const LIGHT_TERMINAL_COLORS: Readonly<Record<string, string>> = {
  background: '#ffffff',
  foreground: '#2e3434',
  cursor: '#2e3434',
  cursorAccent: '#ffffff',
  selectionBackground: '#accef7',
  selectionForeground: '#2e3434',
  black: '#2e3436',
  red: '#cc0000',
  green: '#4e9a06',
  yellow: '#8e7700',
  blue: '#3465a4',
  magenta: '#75507b',
  cyan: '#05727e',
  white: '#6a6a6a',
  brightBlack: '#555753',
  brightRed: '#ef2929',
  brightGreen: '#1b7a1b',
  brightYellow: '#6d5a00',
  brightBlue: '#204a87',
  brightMagenta: '#ad7fa8',
  brightCyan: '#034b50',
  brightWhite: '#3d3d3d'
}

const LIGHT_TERMINAL_TEXT = JSON.stringify({ schemaVersion: 1, mode: 'light', terminal: LIGHT_TERMINAL_COLORS })

/**
 * The share of the pale frame color in the light frame surface (sidebar, status bar and left top
 * row): the frame color mixed this far over white, so the surface is a lighter
 * tinted shade than the tab bar.
 */
export const LIGHT_SURFACE_MIX = 0.55
/**
 * The contrast the light active tab line keeps against the white active tab: a light tab needs a
 * firmer line than the dark one (D26 judge), so a dusty color is darkened until it keeps 4.
 */
export const LIGHT_MIN_INDICATOR_CONTRAST = 4
/** The share of the workspace color in the light active workspace card, over the surface. */
export const LIGHT_ACTIVE_CARD_MIX = 0.2
/** The share of the workspace color in the light divider lines, over the pale frame color. */
export const LIGHT_LINE_MIX = 0.45
/** The share of the workspace color in the light active card border, over the surface. */
export const LIGHT_ACTIVE_BORDER_MIX = 0.6

/**
 * The light tokens that carry the workspace color `color` (`#rrggbb`), with `frame` the pale
 * frame color (D26):
 * - tab bar and inactive tabs: `frame`, with dark text (black mixed 70% over it, more until 4.5);
 * - frame surface (sidebar, status bar, left top row): `frame` mixed 55% over white, a lighter
 *   tinted shade, walked toward white until the sidebar and status bar text stay readable;
 * - deep color: the workspace color when it keeps 3 to 1 on that surface (every preset
 *   does), else `frameColor(color)`, the same hue at OKLCH lightness 0.40 to 0.50;
 * - active tab: the white of the center pane with the dark foreground, so the active tab and the
 *   pane read as one surface and it stands out from the pale inactive tabs (D30); its line is
 *   the deep color, darker until 4 to 1;
 * - active card: the deep color mixed 20% over the surface, its border 60%;
 * - lines: the deep color mixed 45% over `frame`; the divider hover line is the deep color.
 */
function lightColorTokens(color: string, frame: string): Record<string, string> {
  const text: Ink = [LIGHT_FOREGROUND, MIN_CONTRAST]
  const surface = readableMix(LIGHT_BACKGROUND, frame, Math.round(LIGHT_SURFACE_MIX * 100), 0, [
    text,
    [LIGHT_MUTED_FOREGROUND, MIN_MUTED_CONTRAST]
  ])
  const deep = contrast(color, surface) >= MIN_INDICATOR_CONTRAST ? color : frameColor(color)
  const line = mix(frame, deep, LIGHT_LINE_MIX)
  return {
    '--tab-bar': frame,
    '--tab-inactive': frame,
    '--tab-inactive-foreground': tabText(frame),
    '--tab-active': LIGHT_BACKGROUND,
    '--tab-active-foreground': LIGHT_FOREGROUND,
    '--tab-active-indicator': readableMix(deep, '#000000', 0, 100, [[LIGHT_BACKGROUND, LIGHT_MIN_INDICATOR_CONTRAST]]),
    '--worktree-sidebar': surface,
    '--worktree-sidebar-foreground': LIGHT_FOREGROUND,
    '--worktree-sidebar-active': readableMix(surface, deep, Math.round(LIGHT_ACTIVE_CARD_MIX * 100), 0, [text]),
    // Orca light #eaeaea on #f5f5f5: about 4.5% black over the surface.
    '--worktree-sidebar-accent': readableMix(surface, '#000000', 4, 0, [
      [LIGHT_WORKTREE_SIDEBAR_ACCENT_FOREGROUND, MIN_CONTRAST]
    ]),
    // Orca light #d4d4d8 on #f5f5f5: about 13% black over the surface.
    '--worktree-sidebar-section-divider': blackOver(surface, 0x22),
    // Orca light #a1a1a1 on #f5f5f5: about 34% black over the surface.
    '--worktree-sidebar-ring': readableMix(surface, '#000000', 34, 100, [[surface, MIN_RING_CONTRAST]]),
    '--worktree-sidebar-active-border': mix(surface, deep, LIGHT_ACTIVE_BORDER_MIX),
    '--sidebar-border': line,
    '--worktree-sidebar-border': line,
    '--split-divider': line,
    '--split-divider-hover': deep
  }
}

/**
 * The theme texts for `color` (`#rrggbb`), or the plain base theme for `null`, in `mode` (D26).
 * The dark output is the theme of D3, D4, D20 and D24. In light mode the frame is
 * `lightFrame` when given (a tuned value of a library color), else `lightFrameColor(color)`.
 */
export function buildAppearance(color: string | null, mode: Mode = 'dark', lightFrame?: string): Appearance {
  if (mode === 'light') {
    const tokens = color
      ? { ...LIGHT_BASE_TOKENS, ...lightColorTokens(color, lightFrame ?? lightFrameColor(color)) }
      : { ...LIGHT_BASE_TOKENS }
    return {
      app: JSON.stringify({ schemaVersion: 1, base: 'light', tokens }),
      terminal: LIGHT_TERMINAL_TEXT
    }
  }
  const tokens = color ? { ...BASE_TOKENS, ...colorTokens(color) } : { ...BASE_TOKENS }
  return {
    app: JSON.stringify({ schemaVersion: 1, base: 'dark', tokens }),
    terminal: TERMINAL_TEXT
  }
}

type AppTheme = { schemaVersion: number; base: string; tokens: Record<string, string> }

/**
 * The mixed `tokens` of a fade step with each text Orca checks readable, because Orca drops a text
 * and its surface below 4.5, and the tab would flash in Orca's own colors. The active tab text is
 * white in every dark theme and dark in every light one, so a surface it does not fit moves away
 * from it. In a dark theme the active tab also stays darker than the inactive tabs (D29, D42).
 */
function readableStep(tokens: Record<string, string>, dark: boolean): Record<string, string> {
  const card = tokens['--worktree-sidebar-active']
  if (!tokens['--tab-inactive'] || !card) {
    return tokens
  }
  const text = tokens['--tab-active-foreground']
  const keepsText = (surface: string): string => readableMix(surface, tokens['--background'], 0, 100, [[text, MIN_CONTRAST]])
  const fitted = { inactive: keepsText(tokens['--tab-inactive']), active: keepsText(tokens['--tab-active']) }
  const { inactive, active } = dark ? distinctFills(fitted.inactive, fitted.active) : fitted
  return {
    ...tokens,
    '--tab-inactive': inactive,
    '--tab-inactive-foreground': readableMix(tokens['--tab-inactive-foreground'], text, 0, 100, [[inactive, MIN_CONTRAST]]),
    '--tab-active': active,
    '--worktree-sidebar-active': readableMix(card, tokens['--worktree-sidebar'], 0, 100, [
      [tokens['--worktree-sidebar-foreground'], MIN_CONTRAST]
    ])
  }
}

/**
 * An in-between theme of a fade (D36): each app token of `to` moved `ratio` (0 to 1) of the way
 * from its value in `from`, mixed in OKLCH; a token only one side has or that is not a hex color
 * takes the value of `to`, and the terminal theme is `to`'s. A text that would be hard to read on
 * the way moves until Orca keeps it (`readableStep`). At 1 or above, or when the two
 * themes are not of the same mode, it is `to` exactly.
 */
export function blendAppearance(from: Appearance, to: Appearance, ratio: number): Appearance {
  if (ratio >= 1 || from.app === to.app) {
    return to
  }
  const old = JSON.parse(from.app) as AppTheme
  const next = JSON.parse(to.app) as AppTheme
  if (old.base !== next.base) {
    return to
  }
  const tokens: Record<string, string> = {}
  for (const [name, value] of Object.entries(next.tokens)) {
    const start = old.tokens[name]
    tokens[name] =
      typeof start === 'string' && parseHex(start) === start && parseHex(value) === value
        ? mixOklch(start, value, ratio)
        : value
  }
  return { app: JSON.stringify({ ...next, tokens: readableStep(tokens, next.base === 'dark') }), terminal: to.terminal }
}
