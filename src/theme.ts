// Builds the app theme text and the terminal theme text that `appearance.apply` takes.
// The base theme copies Orca's default dark theme; Orca's alpha colors are flattened over
// their surface, because every value must be one fixed `#rrggbb` color.
import { contrast, mix, readableOn, shade } from './colors'

export interface Appearance {
  /** JSON text of an app theme: { schemaVersion: 1, base: 'dark', tokens } */
  readonly app: string
  /** JSON text of a terminal theme: { schemaVersion: 1, mode: 'dark', terminal } */
  readonly terminal: string
}

const BACKGROUND = '#0a0a0a'
const CARD = '#171717'
const SIDEBAR = '#171717'
const POPOVER = '#171717'
const WORKTREE_SIDEBAR = '#2a2a2a'
const WORKTREE_SIDEBAR_FOREGROUND = '#f0f0f0'

/** The contrast Orca requires of a text and its surface; a pair below it loses both tokens. */
const MIN_CONTRAST = 4.5
/** The contrast the muted status bar text keeps on the frame surface. */
const MIN_MUTED_CONTRAST = 3
/** The contrast the focus ring keeps against the frame surface. */
const MIN_RING_CONTRAST = 2
/** The contrast the active tab line keeps against the active tab (D24). */
const MIN_INDICATOR_CONTRAST = 3
/** The full-contrast text of the active tab on the tinted frame surface (D24). */
const ACTIVE_TAB_FOREGROUND = '#ffffff'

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
 * muted status bar text stay readable on it. Orca checks only the sidebar pair, so the worker
 * checks the status bar pairs itself.
 */
function frameTokens(color: string): Record<string, string> {
  const surface = readableMix(WORKTREE_SIDEBAR, color, 30, 0, [
    [WORKTREE_SIDEBAR_FOREGROUND, MIN_CONTRAST],
    [BASE_TOKENS['--foreground'], MIN_CONTRAST],
    [BASE_TOKENS['--muted-foreground'], MIN_MUTED_CONTRAST]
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

/**
 * The active tab (D24): the dark tinted frame surface of the left sidebar (`--worktree-sidebar`)
 * with white text, so it stands out from the brighter inactive tabs by its much lower lightness
 * and stays in the color family, and a line in a light shade of the color (40% toward white,
 * more until it keeps 3 to 1 against the tab). Orca also checks the active tab text on the
 * inactive tab, so a pale color that cannot keep white text at 4.5 keeps the old active tab
 * (D22): the color mixed 15% toward its text (moved back until the text is readable), with that
 * text and line.
 */
function activeTabTokens(color: string, ink: string, surface: string): Record<string, string> {
  if (contrast(color, ACTIVE_TAB_FOREGROUND) >= MIN_CONTRAST) {
    return {
      '--tab-active': surface,
      '--tab-active-foreground': ACTIVE_TAB_FOREGROUND,
      '--tab-active-indicator': readableMix(color, '#ffffff', 40, 100, [[surface, MIN_INDICATOR_CONTRAST]])
    }
  }
  return {
    '--tab-active': readableMix(color, ink, 15, 0, [[ink, MIN_CONTRAST]]),
    '--tab-active-foreground': ink,
    '--tab-active-indicator': ink
  }
}

/**
 * The tokens that carry the workspace color `color` (`#rrggbb`). Orca drops a text token and
 * its surface when their contrast is below 4.5, so the spec's mix ratios move only as far as
 * that needs: the inactive tab text toward `readableOn(C)`, the active workspace card back
 * toward its surface.
 */
function colorTokens(color: string): Record<string, string> {
  const ink = readableOn(color)
  const frame = frameTokens(color)
  return {
    '--tab-bar': color,
    '--tab-inactive': color,
    '--tab-inactive-foreground': readableMix(color, ink, 70, 100, [[color, MIN_CONTRAST]]),
    ...activeTabTokens(color, ink, frame['--worktree-sidebar']),
    ...frame,
    '--worktree-sidebar-active-border': color,
    '--sidebar-border': color,
    '--worktree-sidebar-border': color,
    '--split-divider': color,
    '--split-divider-hover': shade(color, 0.25)
  }
}

/** The theme texts for `color` (`#rrggbb`), or the plain base theme for `null`. */
export function buildAppearance(color: string | null): Appearance {
  const tokens = color ? { ...BASE_TOKENS, ...colorTokens(color) } : { ...BASE_TOKENS }
  return {
    app: JSON.stringify({ schemaVersion: 1, base: 'dark', tokens }),
    terminal: TERMINAL_TEXT
  }
}
