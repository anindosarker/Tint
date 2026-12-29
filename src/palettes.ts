// The color library: named colors from popular editor palettes, with the hex values of each
// palette's official source. `Tint: Random color` picks from it half the time (D39), and the panel
// shows it by palette.
// Each color has two variants (D15): `light`, the accent of the palette's dark theme, and `deep`,
// the same accent of the palette's light theme. The window gets the official `deep` value as it is
// (D38); only a color too pale for the window is darkened (HSL lightness, hue and saturation kept)
// until it fits the frame. No two colors of the library are near twins (`LIBRARY_MIN_DISTANCE`).
import {
  adjustLightness,
  contrast,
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
   * The accent of the same name in the palette's light theme, `#rrggbb` in lower case; the window
   * gets this color (D15). A palette with one set of colors (`oneSet`) has the same value in both.
   */
  readonly deep: string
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
  'Kanagawa',
  'Tomorrow',
  'Iceberg',
  'Oceanic Next',
  'Ocean Blue Serenity',
  'Fiery Red Sunset',
  'Purple Raindrops',
  'Fresh Greens'
] as const

/** A color of a palette with one set of colors for both themes: its deep value is `light` (D15). */
const oneSet = (palette: string, name: string, hex: string): LibraryColor => ({ palette, name, light: hex, deep: hex })

/**
 * The least OKLab distance between the applied colors of every two library colors (D38), so that
 * two workspaces do not look the same.
 */
export const LIBRARY_MIN_DISTANCE = 0.03

export const LIBRARY: readonly LibraryColor[] = [
  // Catppuccin: light = Mocha, deep = Latte.
  // Source: https://raw.githubusercontent.com/catppuccin/palette/main/palette.json
  { palette: 'Catppuccin', name: 'Mauve', light: '#cba6f7', deep: '#8839ef' },
  { palette: 'Catppuccin', name: 'Red', light: '#f38ba8', deep: '#d20f39', lightFrame: '#f6c3be' },
  { palette: 'Catppuccin', name: 'Peach', light: '#fab387', deep: '#fe640b', lightFrame: '#f9cab8' },
  { palette: 'Catppuccin', name: 'Sky', light: '#89dceb', deep: '#04a5e5', lightFrame: '#b1ddf8' },
  { palette: 'Catppuccin', name: 'Lavender', light: '#b4befe', deep: '#7287fd', lightFrame: '#c9d4fe' },
  { palette: 'Catppuccin', name: 'Blue', light: '#89b4fa', deep: '#1e66f5' },
  // Gruvbox: light = dark theme neutral_*, deep = light theme faded_*.
  // Source: https://raw.githubusercontent.com/morhetz/gruvbox/master/colors/gruvbox.vim
  { palette: 'Gruvbox', name: 'Red', light: '#cc241d', deep: '#9d0006', lightFrame: '#fbc8c0' },
  { palette: 'Gruvbox', name: 'Green', light: '#98971a', deep: '#79740e' },
  { palette: 'Gruvbox', name: 'Blue', light: '#458588', deep: '#076678' },
  { palette: 'Gruvbox', name: 'Purple', light: '#b16286', deep: '#8f3f71' },
  { palette: 'Gruvbox', name: 'Aqua', light: '#689d6a', deep: '#427b58', lightFrame: '#bfd9c7' },
  { palette: 'Gruvbox', name: 'Orange', light: '#d65d0e', deep: '#af3a03', lightFrame: '#ffcebe' },
  // Nord: Frost (nord8, nord10, nord9) and Aurora (nord13 to nord15), one set of accents.
  // Source: https://raw.githubusercontent.com/nordtheme/nord/develop/src/nord.css
  { ...oneSet('Nord', 'Frost', '#88c0d0'), lightFrame: '#c0dbe3' },
  oneSet('Nord', 'Blue', '#5e81ac'),
  { ...oneSet('Nord', 'Yellow', '#ebcb8b'), lightFrame: '#e0cfb2' },
  { ...oneSet('Nord', 'Light Blue', '#81a1c1'), lightFrame: '#c5d3e1' },
  oneSet('Nord', 'Green', '#a3be8c'),
  oneSet('Nord', 'Purple', '#b48ead'),
  // Dracula: light = Dracula, deep = Alucard, its light theme.
  // Source: https://raw.githubusercontent.com/dracula/dracula-theme/master/README.md
  { palette: 'Dracula', name: 'Purple', light: '#bd93f9', deep: '#644ac9', lightFrame: '#d3d1fc' },
  { palette: 'Dracula', name: 'Pink', light: '#ff79c6', deep: '#a3144d', lightFrame: '#f9c6d1' },
  { palette: 'Dracula', name: 'Red', light: '#ff5555', deep: '#cb3a2a', lightFrame: '#f1c8c1' },
  { palette: 'Dracula', name: 'Orange', light: '#ffb86c', deep: '#a34d14', lightFrame: '#f4c9b0' },
  { palette: 'Dracula', name: 'Green', light: '#50fa7b', deep: '#14710a', lightFrame: '#bedeba' },
  { palette: 'Dracula', name: 'Cyan', light: '#8be9fd', deep: '#036a96', lightFrame: '#bae1fa' },
  // Tokyo Night: light = Night, deep = Day.
  // Source: https://raw.githubusercontent.com/folke/tokyonight.nvim/main/extras/lua/tokyonight_night.lua
  // and https://raw.githubusercontent.com/folke/tokyonight.nvim/main/extras/lua/tokyonight_day.lua
  { palette: 'Tokyo Night', name: 'Teal', light: '#1abc9c', deep: '#118c74' },
  { palette: 'Tokyo Night', name: 'Yellow', light: '#e0af68', deep: '#8c6c3e', lightFrame: '#e4d3bc' },
  { palette: 'Tokyo Night', name: 'Magenta', light: '#bb9af7', deep: '#9854f1', lightFrame: '#dbcff5' },
  { palette: 'Tokyo Night', name: 'Red', light: '#f7768e', deep: '#f52a65', lightFrame: '#f1c7cb' },
  { palette: 'Tokyo Night', name: 'Orange', light: '#ff9e64', deep: '#b15c00', lightFrame: '#ebcab3' },
  { palette: 'Tokyo Night', name: 'Green', light: '#9ece6a', deep: '#587539', lightFrame: '#c5d9b4' },
  // Rosé Pine: light = main, deep = Dawn.
  // Source: https://raw.githubusercontent.com/rose-pine/neovim/main/lua/rose-pine/palette.lua
  { palette: 'Rosé Pine', name: 'Love', light: '#eb6f92', deep: '#b4637a', lightFrame: '#f1c6d5' },
  { palette: 'Rosé Pine', name: 'Gold', light: '#f6c177', deep: '#ea9d34' },
  { palette: 'Rosé Pine', name: 'Rose', light: '#ebbcba', deep: '#d7827e', lightFrame: '#facbca' },
  { palette: 'Rosé Pine', name: 'Leaf', light: '#95b1ac', deep: '#6d8f89' },
  { palette: 'Rosé Pine', name: 'Foam', light: '#9ccfd8', deep: '#56949f', lightFrame: '#bfd6db' },
  { palette: 'Rosé Pine', name: 'Iris', light: '#c4a7e7', deep: '#907aa9' },
  // Solarized: one set of accents for both themes, so deep = light.
  // Source: https://raw.githubusercontent.com/altercation/solarized/master/README.md
  { palette: 'Solarized', name: 'Yellow', light: '#b58900', deep: '#b58900', lightFrame: '#e7d4aa' },
  { palette: 'Solarized', name: 'Red', light: '#dc322f', deep: '#dc322f', lightFrame: '#ffd0ca' },
  { palette: 'Solarized', name: 'Magenta', light: '#d33682', deep: '#d33682', lightFrame: '#fccbdc' },
  { palette: 'Solarized', name: 'Violet', light: '#6c71c4', deep: '#6c71c4', lightFrame: '#ccd1f3' },
  { palette: 'Solarized', name: 'Blue', light: '#268bd2', deep: '#268bd2', lightFrame: '#b4d5f7' },
  { palette: 'Solarized', name: 'Cyan', light: '#2aa198', deep: '#2aa198', lightFrame: '#acdfd9' },
  // One Dark and One Light (Atom), HSL values in hex: red @hue-5, green @hue-4, orange @hue-6,
  // blue @hue-2, purple @hue-3, cyan @hue-1.
  // Source: https://raw.githubusercontent.com/atom/atom/master/packages/one-dark-syntax/styles/colors.less
  // and https://raw.githubusercontent.com/atom/atom/master/packages/one-light-syntax/styles/colors.less
  { palette: 'One Dark', name: 'Red', light: '#e06c75', deep: '#e45649', lightFrame: '#e8c9c4' },
  { palette: 'One Dark', name: 'Green', light: '#98c379', deep: '#50a14f', lightFrame: '#c2e3c0' },
  { palette: 'One Dark', name: 'Orange', light: '#d19a66', deep: '#b76b01', lightFrame: '#f2ceae' },
  { palette: 'One Dark', name: 'Blue', light: '#61afef', deep: '#4078f2', lightFrame: '#c5d9ff' },
  { palette: 'One Dark', name: 'Purple', light: '#c678dd', deep: '#a626a4', lightFrame: '#eac6e7' },
  { palette: 'One Dark', name: 'Cyan', light: '#56b6c2', deep: '#0184bc', lightFrame: '#a8daef' },
  // Everforest: light = dark theme, deep = light theme (the accents are the same for every contrast).
  // Source: https://raw.githubusercontent.com/sainnhe/everforest/master/autoload/everforest.vim
  { palette: 'Everforest', name: 'Red', light: '#e67e80', deep: '#f85552', lightFrame: '#f1ccca' },
  { palette: 'Everforest', name: 'Orange', light: '#e69875', deep: '#f57d26', lightFrame: '#f6cfb9' },
  { palette: 'Everforest', name: 'Green', light: '#a7c080', deep: '#8da101', lightFrame: '#cfd9ae' },
  { palette: 'Everforest', name: 'Aqua', light: '#83c092', deep: '#35a77c', lightFrame: '#b0e0c9' },
  { palette: 'Everforest', name: 'Blue', light: '#7fbbb3', deep: '#3a94c5', lightFrame: '#bcdbef' },
  { palette: 'Everforest', name: 'Purple', light: '#d699b6', deep: '#df69ba', lightFrame: '#f2c7e2' },
  // Kanagawa: light = Wave, deep = the Lotus color in the same role of themes.lua (Crystal Blue
  // fun and blue: lotusBlue4; Oni Violet keyword: lotusViolet4; Wave Aqua type: lotusAqua; Autumn
  // Red red: lotusRed; Autumn Green green: lotusGreen; Oni Violet 2 parameter: lotusBlue5).
  // Source: https://raw.githubusercontent.com/rebelot/kanagawa.nvim/master/lua/kanagawa/colors.lua
  // and https://raw.githubusercontent.com/rebelot/kanagawa.nvim/master/lua/kanagawa/themes.lua
  { palette: 'Kanagawa', name: 'Crystal Blue', light: '#7e9cd8', deep: '#4d699b', lightFrame: '#c7d7f3' },
  { palette: 'Kanagawa', name: 'Oni Violet', light: '#957fb8', deep: '#624c83', lightFrame: '#dad1eb' },
  { palette: 'Kanagawa', name: 'Wave Aqua', light: '#7aa89f', deep: '#597b75', lightFrame: '#c8dad7' },
  { palette: 'Kanagawa', name: 'Autumn Red', light: '#c34043', deep: '#c84053', lightFrame: '#ffcbd3' },
  { palette: 'Kanagawa', name: 'Autumn Green', light: '#76946a', deep: '#6f894e', lightFrame: '#cedcbe' },
  { palette: 'Kanagawa', name: 'Oni Violet 2', light: '#b8b4d0', deep: '#5d57a3', lightFrame: '#d6d6ff' },
  // Tomorrow: light = Tomorrow Night, deep = Tomorrow. Red, Orange and Aqua are too close to other
  // library colors (D41).
  // Source: https://raw.githubusercontent.com/chriskempson/tomorrow-theme/master/vim/colors/Tomorrow-Night.vim
  // and https://raw.githubusercontent.com/chriskempson/tomorrow-theme/master/vim/colors/Tomorrow.vim
  { palette: 'Tomorrow', name: 'Yellow', light: '#f0c674', deep: '#eab700', lightFrame: '#ede6b9' },
  { palette: 'Tomorrow', name: 'Green', light: '#b5bd68', deep: '#718c00', lightFrame: '#d7eccc' },
  { palette: 'Tomorrow', name: 'Blue', light: '#81a2be', deep: '#4271ae', lightFrame: '#d1dff2' },
  { palette: 'Tomorrow', name: 'Purple', light: '#b294bb', deep: '#8959a8', lightFrame: '#f6d1f2' },
  // Iceberg: light = the dark theme, deep = the light theme, the terminal colors 1 to 6 of each.
  // Source: https://raw.githubusercontent.com/cocopon/iceberg.vim/master/colors/iceberg.vim
  { palette: 'Iceberg', name: 'Red', light: '#e27878', deep: '#cc517a', lightFrame: '#fed8e7' },
  { palette: 'Iceberg', name: 'Green', light: '#b4be82', deep: '#668e3d', lightFrame: '#d7e7bc' },
  { palette: 'Iceberg', name: 'Orange', light: '#e2a478', deep: '#c57339', lightFrame: '#f6e0c9' },
  { palette: 'Iceberg', name: 'Blue', light: '#84a0c6', deep: '#2d539e', lightFrame: '#d0ddff' },
  { palette: 'Iceberg', name: 'Purple', light: '#a093c7', deep: '#7759b4', lightFrame: '#eedcf4' },
  { palette: 'Iceberg', name: 'Cyan', light: '#89b8c2', deep: '#3f83a6', lightFrame: '#c3e3ee' },
  // Oceanic Next: base08 to base0F, one set of accents. Green (base0B) is too close to Nord Green (D41).
  // Source: https://raw.githubusercontent.com/voronianski/oceanic-next-color-scheme/master/README.md
  { ...oneSet('Oceanic Next', 'Red', '#ec5f67'), lightFrame: '#f3d1d6' },
  { ...oneSet('Oceanic Next', 'Orange', '#f99157'), lightFrame: '#ffdbbc' },
  { ...oneSet('Oceanic Next', 'Yellow', '#fac863'), lightFrame: '#e9dec2' },
  { ...oneSet('Oceanic Next', 'Teal', '#5fb3b3'), lightFrame: '#c8ecf1' },
  { ...oneSet('Oceanic Next', 'Blue', '#6699cc'), lightFrame: '#ccdae8' },
  oneSet('Oceanic Next', 'Purple', '#c594c5'),
  { ...oneSet('Oceanic Next', 'Brown', '#ab7967'), lightFrame: '#e2dad5' },
  // Four palettes of the Coolors page, one set of colors each. Coolors names only the palette, so the
  // color names are Tint's. The colors too pale, too dark or too close to others are left out (D41).
  // Source: https://coolors.co/palettes/popular (the Ocean Blue Serenity of 9 colors, Fiery Red
  // Sunset, Purple Raindrops, and the Fresh Greens of 9 colors)
  { ...oneSet('Ocean Blue Serenity', 'Navy', '#023e8a'), lightFrame: '#c6e8ff' },
  { ...oneSet('Ocean Blue Serenity', 'Blue', '#0077b6'), lightFrame: '#b9edff' },
  { ...oneSet('Ocean Blue Serenity', 'Cyan', '#00b4d8'), lightFrame: '#a8e2ea' },
  { ...oneSet('Ocean Blue Serenity', 'Sky', '#48cae4'), lightFrame: '#b1eaf2' },
  { ...oneSet('Fiery Red Sunset', 'Maroon', '#6a040f'), lightFrame: '#ffd5c2' },
  { ...oneSet('Fiery Red Sunset', 'Red', '#d00000'), lightFrame: '#ffd4d9' },
  { ...oneSet('Fiery Red Sunset', 'Orange', '#e85d04'), lightFrame: '#fbdbd4' },
  { ...oneSet('Fiery Red Sunset', 'Tangerine', '#f48c06'), lightFrame: '#f2d4ca' },
  { ...oneSet('Fiery Red Sunset', 'Amber', '#faa307'), lightFrame: '#f1d9b0' },
  { ...oneSet('Fiery Red Sunset', 'Yellow', '#ffba08'), lightFrame: '#e4deb1' },
  { ...oneSet('Purple Raindrops', 'Pink', '#f72585'), lightFrame: '#f2d5e7' },
  { ...oneSet('Purple Raindrops', 'Magenta', '#b5179e'), lightFrame: '#f7d8fd' },
  { ...oneSet('Purple Raindrops', 'Purple', '#7209b7'), lightFrame: '#dbd9f3' },
  { ...oneSet('Purple Raindrops', 'Violet', '#560bad'), lightFrame: '#ebd2f8' },
  { ...oneSet('Purple Raindrops', 'Indigo', '#3a0ca3'), lightFrame: '#e1d7ff' },
  { ...oneSet('Purple Raindrops', 'Blue', '#3f37c9'), lightFrame: '#e4ddff' },
  { ...oneSet('Purple Raindrops', 'Sky', '#4895ef'), lightFrame: '#d9e4ff' },
  { ...oneSet('Fresh Greens', 'Mint', '#95d5b2'), lightFrame: '#d2e8e1' },
  { ...oneSet('Fresh Greens', 'Jade', '#74c69d'), lightFrame: '#bde8dd' },
  { ...oneSet('Fresh Greens', 'Emerald', '#52b788'), lightFrame: '#b9f2e7' },
  { ...oneSet('Fresh Greens', 'Green', '#40916c'), lightFrame: '#cde2d8' },
  { ...oneSet('Fresh Greens', 'Forest', '#2d6a4f'), lightFrame: '#caeddc' },
  { ...oneSet('Fresh Greens', 'Pine', '#1b4332'), lightFrame: '#cee4cd' }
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
  /** The color Tint applies: `windowColor(deep)`. */
  readonly applied: string
}

let computed: readonly WindowLibraryColor[] | null = null

/** The library with the applied color of each entry, in library order. */
export function windowLibrary(): readonly WindowLibraryColor[] {
  computed ??= LIBRARY.map((color) => ({ ...color, applied: windowColor(color.deep) }))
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
 * The color a hex saved by Tint 1.0.0 moves to now (D20, D38), or undefined when it stays: the
 * applied color of 1.0.0 of a library color moves to its applied color now (D16 follows the new
 * values), and an old preset hex moves to the new hex of that preset. A color that left the library
 * stays as it is.
 */
export function calmOf(hex: string): string | undefined {
  const moved = movedPresetOf(hex)?.hex
  if (moved) {
    return moved
  }
  const library = windowLibrary().find((color) => V1_APPLIED.get(fullName(color)) === hex)
  return library && library.applied !== hex ? library.applied : undefined
}

/**
 * The color Tint 1.1.0 to 1.3.0 applied for each library color: `deep` in the calm band of D20, or a
 * tuned color. Workspaces may still have it saved.
 */
export const CALM_APPLIED: ReadonlyMap<string, string> = new Map([
  ['Catppuccin Mauve', '#6c50a3'],
  ['Catppuccin Red', '#9f3e44'],
  ['Catppuccin Peach', '#9d451d'],
  ['Catppuccin Green', '#347426'],
  ['Catppuccin Sapphire', '#006787'],
  ['Catppuccin Blue', '#3860ac'],
  ['Gruvbox Red', '#8b2d25'],
  ['Gruvbox Green', '#55660c'],
  ['Gruvbox Blue', '#076678'],
  ['Gruvbox Purple', '#8f3f71'],
  ['Gruvbox Aqua', '#38714f'],
  ['Gruvbox Orange', '#9e4323'],
  ['Nord Frost', '#356c7a'],
  ['Nord Blue', '#43658f'],
  ['Nord Red', '#9b414c'],
  ['Nord Orange', '#914e39'],
  ['Nord Green', '#546c3e'],
  ['Nord Purple', '#814979'],
  ['Dracula Purple', '#714ea0'],
  ['Dracula Pink', '#954071'],
  ['Dracula Red', '#a03f3d'],
  ['Dracula Orange', '#995011'],
  ['Dracula Green', '#1c7635'],
  ['Dracula Cyan', '#006a7b'],
  ['Tokyo Night Blue', '#2e62ab'],
  ['Tokyo Night Cyan', '#006c91'],
  ['Tokyo Night Magenta', '#6e4fa1'],
  ['Tokyo Night Red', '#9e3e50'],
  ['Tokyo Night Orange', '#954d00'],
  ['Tokyo Night Green', '#516d32'],
  ['Rosé Pine Love', '#93465d'],
  ['Rosé Pine Gold', '#8b6400'],
  ['Rosé Pine Rose', '#9c666b'],
  ['Rosé Pine Pine', '#1c5979'],
  ['Rosé Pine Foam', '#277676'],
  ['Rosé Pine Iris', '#715391'],
  ['Solarized Orange', '#9c4d11'],
  ['Solarized Red', '#99383f'],
  ['Solarized Magenta', '#993e65'],
  ['Solarized Violet', '#5558a9'],
  ['Solarized Blue', '#0068a5'],
  ['Solarized Cyan', '#00726b'],
  ['One Dark Red', '#a04036'],
  ['One Dark Green', '#2c752c'],
  ['One Dark Orange', '#964c0f'],
  ['One Dark Blue', '#3b5fac'],
  ['One Dark Purple', '#8a4487'],
  ['One Dark Cyan', '#00707d'],
  ['Everforest Red', '#9f3f3b'],
  ['Everforest Orange', '#9b4802'],
  ['Everforest Green', '#4d6c18'],
  ['Everforest Aqua', '#007552'],
  ['Everforest Blue', '#006b98'],
  ['Everforest Purple', '#924179'],
  ['Kanagawa Crystal Blue', '#476394'],
  ['Kanagawa Oni Violet', '#624c83'],
  ['Kanagawa Sakura Pink', '#90466e'],
  ['Kanagawa Autumn Red', '#9c3d3a'],
  ['Kanagawa Autumn Green', '#546c32'],
  ['Kanagawa Surimi Orange', '#944e00']
])

/**
 * The official palette color that a calm library color saved by Tint 1.1.0 to 1.3.0 moves to
 * (D38), or undefined when it stays: a color that is the same now, or one that left the library.
 */
export function officialOf(hex: string): string | undefined {
  const library = windowLibrary().find((color) => CALM_APPLIED.get(fullName(color)) === hex)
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

/** How many random hex values `randomColor` tries before it takes a library color. */
const RANDOM_TRIES = 10

/**
 * The color of `Tint: Random color` (D39): half the time a library color, half the time any
 * `#rrggbb` color, as the Peacock extension gives, darkened only when the window needs it
 * (`windowColor`). Never `exceptHex`.
 */
export function randomColor(exceptHex?: string | null, random: () => number = Math.random): string {
  if (random() >= 0.5) {
    for (let attempt = 0; attempt < RANDOM_TRIES; attempt += 1) {
      const value = Math.min(0xffffff, Math.floor(random() * 0x1000000))
      const hex = windowColor(`#${value.toString(16).padStart(6, '0')}`)
      if (hex !== exceptHex) {
        return hex
      }
    }
  }
  return randomLibraryColor(exceptHex, random).applied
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
