// The color library: named colors from popular editor palettes, with the hex values of each
// palette's official source. `Tint: Random color` picks from it, and the panel shows it by palette.
// Each color has two variants (D15): `light`, the accent of the palette's dark theme, and `deep`,
// the same accent of the palette's light theme. The window frame is made from `deep`: first
// `frameColor` puts it in the calm band of D20 (OKLCH lightness 0.40 to 0.50, chroma at most
// 0.13), or a tuned `frame` value replaces that; then a color still too pale for the window is
// darkened (HSL lightness, hue and saturation kept) until it fits the frame.
import {
  adjustLightness,
  contrast,
  frameColor,
  lightFrameColor,
  mix,
  movedPresetOf,
  nameOf,
  presetOf,
  readableOn,
  steppedLightFrameColor,
  type FavoriteSlot
} from './colors'
import { buildAppearance, type Appearance, type Mode } from './theme'

export interface LibraryColor {
  readonly palette: string
  readonly name: string
  /** The accent of the palette's dark theme, `#rrggbb` in lower case (D15). */
  readonly light: string
  /**
   * The accent of the same name in the palette's light theme, `#rrggbb` in lower case; the
   * window frame is made from it (D15). Solarized has one set, so `deep` is `light`; Nord and
   * Dracula have no light theme, so `deep` is `frameColor(light)`, or their tuned `frame`.
   */
  readonly deep: string
  /**
   * A tuned frame color, `#rrggbb` in lower case, that replaces `frameColor(deep)` when the band
   * alone fails the judge of D20. Most colors have none.
   */
  readonly frame?: string
  /**
   * A tuned pale frame color of the light theme, `#rrggbb` in lower case, that replaces
   * `lightFrameColor(applied)` when the light band alone fails the judge of D26, or when two
   * library colors or presets get pale frames closer than `LIGHT_FRAME_MIN_DISTANCE` (D32).
   */
  readonly lightFrame?: string
}

/** The palettes, in the order the panel shows them. */
export const PALETTES = [
  'Catppuccin',
  'Gruvbox',
  'Nord',
  'Dracula',
  'Tokyo Night',
  'Rosé Pine',
  'Solarized',
  'One Dark',
  'Everforest',
  'Kanagawa'
] as const

/**
 * A color of a palette with no light theme: its deep variant is computed from `light` (D15). A
 * tuned `frame` (D20) is then also its deep variant, since the palette has no official one.
 */
const withoutLightTheme = (palette: string, name: string, light: string, frame?: string): LibraryColor =>
  frame ? { palette, name, light, deep: frame, frame } : { palette, name, light, deep: frameColor(light) }

export const LIBRARY: readonly LibraryColor[] = [
  // Catppuccin: light = Mocha, deep = Latte.
  // Source: https://raw.githubusercontent.com/catppuccin/palette/main/palette.json
  { palette: 'Catppuccin', name: 'Mauve', light: '#cba6f7', deep: '#8839ef' },
  { palette: 'Catppuccin', name: 'Red', light: '#f38ba8', deep: '#d20f39' },
  { palette: 'Catppuccin', name: 'Peach', light: '#fab387', deep: '#fe640b', lightFrame: '#f0c9ac' },
  { palette: 'Catppuccin', name: 'Green', light: '#a6e3a1', deep: '#40a02b' },
  { palette: 'Catppuccin', name: 'Sapphire', light: '#74c7ec', deep: '#209fb5', frame: '#006787' },
  { palette: 'Catppuccin', name: 'Blue', light: '#89b4fa', deep: '#1e66f5' },
  // Gruvbox: light = dark theme neutral_*, deep = light theme faded_*.
  // Source: https://raw.githubusercontent.com/morhetz/gruvbox/master/colors/gruvbox.vim
  { palette: 'Gruvbox', name: 'Red', light: '#cc241d', deep: '#9d0006', lightFrame: '#fbc7ca' },
  { palette: 'Gruvbox', name: 'Green', light: '#98971a', deep: '#79740e', frame: '#55660c' },
  { palette: 'Gruvbox', name: 'Blue', light: '#458588', deep: '#076678' },
  { palette: 'Gruvbox', name: 'Purple', light: '#b16286', deep: '#8f3f71' },
  { palette: 'Gruvbox', name: 'Aqua', light: '#689d6a', deep: '#427b58' },
  { palette: 'Gruvbox', name: 'Orange', light: '#d65d0e', deep: '#af3a03', lightFrame: '#eecfbc' },
  // Nord: Frost (nord8, nord10) and Aurora (nord11 to nord15); no light theme, deep computed.
  // Source: https://raw.githubusercontent.com/nordtheme/nord/develop/src/nord.css
  { ...withoutLightTheme('Nord', 'Frost', '#88c0d0'), lightFrame: '#b0dbdd' },
  withoutLightTheme('Nord', 'Blue', '#5e81ac'),
  withoutLightTheme('Nord', 'Red', '#bf616a'),
  { ...withoutLightTheme('Nord', 'Orange', '#d08770'), lightFrame: '#f0c8b1' },
  { ...withoutLightTheme('Nord', 'Green', '#a3be8c'), lightFrame: '#c6d9b7' },
  withoutLightTheme('Nord', 'Purple', '#b48ead', '#814979'),
  // Dracula: no light theme, deep computed.
  // Source: https://raw.githubusercontent.com/dracula/dracula-theme/master/README.md
  withoutLightTheme('Dracula', 'Purple', '#bd93f9'),
  { ...withoutLightTheme('Dracula', 'Pink', '#ff79c6'), lightFrame: '#eeccdd' },
  { ...withoutLightTheme('Dracula', 'Red', '#ff5555'), lightFrame: '#fbcabf' },
  { ...withoutLightTheme('Dracula', 'Orange', '#ffb86c', '#995011'), lightFrame: '#fedccc' },
  withoutLightTheme('Dracula', 'Green', '#50fa7b'),
  // Tuned frame (D20): the band gives #006f80, the band color of Catppuccin Sapphire too; this is the
  // same hue, a little darker.
  { ...withoutLightTheme('Dracula', 'Cyan', '#8be9fd', '#006a7b'), lightFrame: '#bbe9ec' },
  // Tokyo Night: light = Night, deep = Day.
  // Source: https://raw.githubusercontent.com/folke/tokyonight.nvim/main/extras/lua/tokyonight_night.lua
  // and https://raw.githubusercontent.com/folke/tokyonight.nvim/main/extras/lua/tokyonight_day.lua
  { palette: 'Tokyo Night', name: 'Blue', light: '#7aa2f7', deep: '#2e7de9' },
  { palette: 'Tokyo Night', name: 'Cyan', light: '#7dcfff', deep: '#007197', lightFrame: '#acdbe4' },
  { palette: 'Tokyo Night', name: 'Magenta', light: '#bb9af7', deep: '#9854f1', lightFrame: '#e9defc' },
  { palette: 'Tokyo Night', name: 'Red', light: '#f7768e', deep: '#f52a65', lightFrame: '#f7d2dc' },
  { palette: 'Tokyo Night', name: 'Orange', light: '#ff9e64', deep: '#b15c00', lightFrame: '#f8d3c3' },
  { palette: 'Tokyo Night', name: 'Green', light: '#9ece6a', deep: '#587539', lightFrame: '#d8dec5' },
  // Rosé Pine: light = main, deep = Dawn.
  // Source: https://raw.githubusercontent.com/rose-pine/neovim/main/lua/rose-pine/palette.lua
  { palette: 'Rosé Pine', name: 'Love', light: '#eb6f92', deep: '#b4637a' },
  { palette: 'Rosé Pine', name: 'Gold', light: '#f6c177', deep: '#ea9d34', frame: '#8b6400' },
  { palette: 'Rosé Pine', name: 'Rose', light: '#ebbcba', deep: '#d7827e', frame: '#9c666b', lightFrame: '#f0c6be' },
  { palette: 'Rosé Pine', name: 'Pine', light: '#31748f', deep: '#286983', frame: '#1c5979' },
  { palette: 'Rosé Pine', name: 'Foam', light: '#9ccfd8', deep: '#56949f', frame: '#277676' },
  { palette: 'Rosé Pine', name: 'Iris', light: '#c4a7e7', deep: '#907aa9', frame: '#715391' },
  // Solarized: one set of accents for both themes, so deep = light.
  // Source: https://raw.githubusercontent.com/altercation/solarized/master/README.md
  { palette: 'Solarized', name: 'Orange', light: '#cb4b16', deep: '#cb4b16', frame: '#9c4d11' },
  { palette: 'Solarized', name: 'Red', light: '#dc322f', deep: '#dc322f', frame: '#99383f', lightFrame: '#ffd8dd' },
  { palette: 'Solarized', name: 'Magenta', light: '#d33682', deep: '#d33682', lightFrame: '#f4cdeb' },
  { palette: 'Solarized', name: 'Violet', light: '#6c71c4', deep: '#6c71c4', lightFrame: '#dcd7fe' },
  { palette: 'Solarized', name: 'Blue', light: '#268bd2', deep: '#268bd2' },
  { palette: 'Solarized', name: 'Cyan', light: '#2aa198', deep: '#2aa198' },
  // One Dark and One Light (Atom), HSL values in hex: red @hue-5, green @hue-4, orange @hue-6,
  // blue @hue-2, purple @hue-3, cyan @hue-1.
  // Source: https://raw.githubusercontent.com/atom/atom/master/packages/one-dark-syntax/styles/colors.less
  // and https://raw.githubusercontent.com/atom/atom/master/packages/one-light-syntax/styles/colors.less
  { palette: 'One Dark', name: 'Red', light: '#e06c75', deep: '#e45649', lightFrame: '#fdd3cf' },
  { palette: 'One Dark', name: 'Green', light: '#98c379', deep: '#50a14f', lightFrame: '#bee8cc' },
  { palette: 'One Dark', name: 'Orange', light: '#d19a66', deep: '#b76b01', frame: '#964c0f', lightFrame: '#f3dac2' },
  { palette: 'One Dark', name: 'Blue', light: '#61afef', deep: '#4078f2', lightFrame: '#cee4ff' },
  { palette: 'One Dark', name: 'Purple', light: '#c678dd', deep: '#a626a4' },
  { palette: 'One Dark', name: 'Cyan', light: '#56b6c2', deep: '#0184bc', frame: '#00707d' },
  // Everforest: light = dark theme, deep = light theme (the accents are the same for every contrast).
  // Source: https://raw.githubusercontent.com/sainnhe/everforest/master/autoload/everforest.vim
  { palette: 'Everforest', name: 'Red', light: '#e67e80', deep: '#f85552', lightFrame: '#f2cbcd' },
  { palette: 'Everforest', name: 'Orange', light: '#e69875', deep: '#f57d26', lightFrame: '#f5d1b2' },
  { palette: 'Everforest', name: 'Green', light: '#a7c080', deep: '#8da101', frame: '#4d6c18' },
  { palette: 'Everforest', name: 'Aqua', light: '#83c092', deep: '#35a77c' },
  { palette: 'Everforest', name: 'Blue', light: '#7fbbb3', deep: '#3a94c5', lightFrame: '#b5e3fb' },
  { palette: 'Everforest', name: 'Purple', light: '#d699b6', deep: '#df69ba', lightFrame: '#fbd7f7' },
  // Kanagawa: light = Wave, deep = the Lotus color in the same role of themes.lua (Crystal Blue
  // fun and blue: lotusBlue4; Oni Violet keyword: lotusViolet4; Sakura Pink number: lotusPink;
  // Autumn Red red: lotusRed; Autumn Green green: lotusGreen; Surimi Orange constant: lotusOrange).
  // Source: https://raw.githubusercontent.com/rebelot/kanagawa.nvim/master/lua/kanagawa/colors.lua
  // and https://raw.githubusercontent.com/rebelot/kanagawa.nvim/master/lua/kanagawa/themes.lua
  { palette: 'Kanagawa', name: 'Crystal Blue', light: '#7e9cd8', deep: '#4d699b' },
  { palette: 'Kanagawa', name: 'Oni Violet', light: '#957fb8', deep: '#624c83' },
  { palette: 'Kanagawa', name: 'Sakura Pink', light: '#d27e99', deep: '#b35b79', frame: '#90466e' },
  { palette: 'Kanagawa', name: 'Autumn Red', light: '#c34043', deep: '#c84053', frame: '#9c3d3a', lightFrame: '#ffccd0' },
  { palette: 'Kanagawa', name: 'Autumn Green', light: '#76946a', deep: '#6f894e', lightFrame: '#d6eccb' },
  { palette: 'Kanagawa', name: 'Surimi Orange', light: '#ffa066', deep: '#cc6d00', lightFrame: '#fdddb9' }
]

/** The full name of a library color, for example `Catppuccin Mauve`. */
export function fullName(color: LibraryColor): string {
  return `${color.palette} ${color.name}`
}

/** The darken step while a library color is too pale for the window: 1 point of HSL lightness. */
export const DARKEN_STEP = 0.01

/** The pairs Orca 1.4.305 checks at 4.5; a pair below it loses both tokens. */
export const CHECKED_PAIRS = [
  ['--tab-inactive', '--tab-inactive-foreground'],
  ['--tab-inactive', '--tab-active-foreground'],
  ['--tab-active', '--tab-active-foreground'],
  ['--worktree-sidebar', '--worktree-sidebar-foreground'],
  ['--worktree-sidebar-active', '--worktree-sidebar-foreground'],
  ['--worktree-sidebar-accent', '--worktree-sidebar-accent-foreground']
] as const

/**
 * True when `hex` fits the window: every pair Orca checks at 4.5 or more, the tab text (black
 * or white, D3) near its 70% start mix (the D3 walk moves it only a little), and the frame
 * surface at its full 30% (D4: no walk back toward the base color).
 */
export function fitsWindow(hex: string): boolean {
  const ink = readableOn(hex)
  const tokens = (JSON.parse(buildAppearance(hex).app) as { tokens: Record<string, string> }).tokens
  return (
    tokens['--tab-bar'] === hex &&
    tokens['--tab-inactive'] === hex &&
    CHECKED_PAIRS.every(([surface, text]) => contrast(tokens[surface], tokens[text]) >= 4.5) &&
    contrast(tokens['--tab-inactive-foreground'], mix(hex, ink, 0.7)) < 1.6 &&
    tokens['--worktree-sidebar'] === mix('#2a2a2a', hex, 0.3)
  )
}

/** `hex` as a window color: itself when it fits, else darkened step by step until it fits. */
export function windowColor(hex: string): string {
  let value = hex
  for (let lightness = 1; lightness > 0 && !fitsWindow(value); lightness -= DARKEN_STEP) {
    value = adjustLightness(value, -DARKEN_STEP)
  }
  return value
}

/** A library color with the color Tint applies for it. */
export interface WindowLibraryColor extends LibraryColor {
  /** The color Tint applies: `windowColor(frame ?? frameColor(deep))`. */
  readonly applied: string
}

let computed: readonly WindowLibraryColor[] | null = null

/** The library with the applied color of each entry, in library order. */
export function windowLibrary(): readonly WindowLibraryColor[] {
  computed ??= LIBRARY.map((color) => ({ ...color, applied: windowColor(color.frame ?? frameColor(color.deep)) }))
  return computed
}

/**
 * The pale frame of the light theme for the applied color `hex` (D26): the tuned `lightFrame`
 * of the library color Tint applies as `hex`, else `lightFrameColor(hex)`. With `origin`, the
 * applied color of the library color that `hex` was lightened or darkened from (D31), a tuned
 * origin gives its hue and chroma, and only the lightness follows the step.
 */
export function lightFrameOf(hex: string, origin?: string | null): string {
  const own = windowLibrary().find((color) => color.applied === hex)
  if (own) {
    return own.lightFrame ?? lightFrameColor(hex)
  }
  const from = origin ? windowLibrary().find((color) => color.applied === origin) : undefined
  return from?.lightFrame ? steppedLightFrameColor(hex, from.applied, from.lightFrame) : lightFrameColor(hex)
}

/**
 * The theme texts for the applied color `hex` (or `null`, the plain base theme) in `mode`: in
 * light mode with the tuned light frame of a library color (D26), or of the library color
 * `origin` that `hex` was stepped from (D31). Callers use this, not `buildAppearance`, so a tuned
 * `lightFrame` reaches the window. The dark theme ignores `origin`.
 */
export function appearanceOf(hex: string | null, mode: Mode = 'dark', origin?: string | null): Appearance {
  return mode === 'light' && hex
    ? buildAppearance(hex, 'light', lightFrameOf(hex, origin))
    : buildAppearance(hex, mode)
}

/**
 * The origin to keep after Lighten or Darken of `hex` (D31): `origin` when given, else `hex`
 * when it is the applied color of a library color, else undefined.
 */
export function originOf(hex: string, origin?: string | null): string | undefined {
  return origin ?? windowLibrary().find((color) => color.applied === hex)?.applied
}

/** True when `hex` is one of the colors of `color`: the applied color, `light` or `deep`. */
function isOf(color: WindowLibraryColor, hex: string | null | undefined): boolean {
  return color.applied === hex || color.light === hex || color.deep === hex
}

/**
 * The library color Tint applies as `hex`, else the one whose official `light` or `deep` value
 * is `hex` (a color typed or saved before D15), or undefined.
 */
export function libraryColorOf(hex: string): WindowLibraryColor | undefined {
  return (
    windowLibrary().find((color) => color.applied === hex) ??
    windowLibrary().find((color) => color.light === hex) ??
    windowLibrary().find((color) => color.deep === hex)
  )
}

/**
 * The applied color for a hex saved before D15 as the `light` value of a library color (D16),
 * or undefined: for a hex that is no `light` value, is an applied color (Solarized: `light` is
 * applied as it is) or is a preset.
 */
export function appliedOfLight(hex: string): string | undefined {
  if (presetOf(hex) || windowLibrary().some((color) => color.applied === hex)) {
    return undefined
  }
  return windowLibrary().find((color) => color.light === hex)?.applied
}

/**
 * The color Tint 1.0.0 applied for each library color: `windowColor(frameColor(deep))` with the
 * D15 band (OKLCH lightness 0.30 to 0.55, no chroma cap). Workspaces may still have it saved.
 */
export const V1_APPLIED: ReadonlyMap<string, string> = new Map([
  ['Catppuccin Mauve', '#8737ed'],
  ['Catppuccin Red', '#d10e39'],
  ['Catppuccin Peach', '#bc4600'],
  ['Catppuccin Green', '#248803'],
  ['Catppuccin Sapphire', '#007f92'],
  ['Catppuccin Blue', '#1b63f2'],
  ['Gruvbox Red', '#9d0006'],
  ['Gruvbox Green', '#79740e'],
  ['Gruvbox Blue', '#076678'],
  ['Gruvbox Purple', '#8f3f71'],
  ['Gruvbox Aqua', '#427b58'],
  ['Gruvbox Orange', '#af3a03'],
  ['Nord Frost', '#447a89'],
  ['Nord Blue', '#51739d'],
  ['Nord Red', '#ac505a'],
  ['Nord Orange', '#a15c47'],
  ['Nord Green', '#627a4c'],
  ['Nord Purple', '#886481'],
  ['Dracula Purple', '#8258b9'],
  ['Dracula Pink', '#b73686'],
  ['Dracula Red', '#ce1f2d'],
  ['Dracula Orange', '#a06000'],
  ['Dracula Green', '#008935'],
  ['Dracula Cyan', '#0e7f92'],
  ['Tokyo Night Blue', '#1c6dd8'],
  ['Tokyo Night Cyan', '#007197'],
  ['Tokyo Night Magenta', '#8841de'],
  ['Tokyo Night Red', '#d1004f'],
  ['Tokyo Night Orange', '#ab5800'],
  ['Tokyo Night Green', '#587539'],
  ['Rosé Pine Love', '#a4546c'],
  ['Rosé Pine Gold', '#9c6200'],
  ['Rosé Pine Rose', '#a75654'],
  ['Rosé Pine Pine', '#286983'],
  ['Rosé Pine Foam', '#3e7c87'],
  ['Rosé Pine Iris', '#7c6694'],
  ['Solarized Orange', '#c04102'],
  ['Solarized Red', '#ce2022'],
  ['Solarized Magenta', '#c42475'],
  ['Solarized Violet', '#6367b9'],
  ['Solarized Blue', '#0077bc'],
  ['Solarized Cyan', '#00837b'],
  ['One Dark Red', '#c4382e'],
  ['One Dark Green', '#338534'],
  ['One Dark Orange', '#a35e00'],
  ['One Dark Blue', '#3167e0'],
  ['One Dark Purple', '#a626a4'],
  ['One Dark Cyan', '#007aaf'],
  ['Everforest Red', '#cc272e'],
  ['Everforest Orange', '#b05300'],
  ['Everforest Green', '#6b7a00'],
  ['Everforest Aqua', '#00865f'],
  ['Everforest Blue', '#177aaa'],
  ['Everforest Purple', '#b03d8f'],
  ['Kanagawa Crystal Blue', '#4d699b'],
  ['Kanagawa Oni Violet', '#624c83'],
  ['Kanagawa Sakura Pink', '#a7516f'],
  ['Kanagawa Autumn Red', '#c0394d'],
  ['Kanagawa Autumn Green', '#627b41'],
  ['Kanagawa Surimi Orange', '#a95900']
])

/**
 * The color a hex saved by Tint 1.0.0 moves to now (D20), or undefined when it stays: the
 * applied color of 1.0.0 of a library color moves to its applied color now (D16 follows the new
 * values), and an old preset hex moves to the new hex of that preset.
 */
export function calmOf(hex: string): string | undefined {
  const moved = movedPresetOf(hex)?.hex
  if (moved) {
    return moved
  }
  const library = windowLibrary().find((color) => V1_APPLIED.get(fullName(color)) === hex)
  return library && library.applied !== hex ? library.applied : undefined
}

/** A random library color whose applied color, `light` and `deep` all differ from `exceptHex`. */
export function randomLibraryColor(
  exceptHex?: string | null,
  random: () => number = Math.random
): WindowLibraryColor {
  const choices = windowLibrary().filter((color) => !isOf(color, exceptHex))
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))]
}

/** The name of `hex`: a favorite's name, a preset name, a library name (`Dracula Purple`), or null. */
export function colorNameOf(hex: string, favorites: readonly FavoriteSlot[]): string | null {
  const library = libraryColorOf(hex)
  return nameOf(hex, favorites) ?? (library ? fullName(library) : null)
}

/** The name a saved favorite gets for `hex`: the preset name, the library name, else the hex. */
export function favoriteNameOf(hex: string): string {
  const library = libraryColorOf(hex)
  return presetOf(hex)?.name ?? (library ? fullName(library) : hex)
}
