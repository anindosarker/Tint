// Preset colors and small color helpers. Every result is a fixed `#rrggbb` color in lower case,
// because Orca refuses a theme color that is not one fixed color (no color-mix(), no var()).

export interface Preset {
  readonly id: string
  readonly name: string
  readonly hex: string
}

export const PRESETS: readonly Preset[] = [
  { id: 'indigo', name: 'Indigo', hex: '#44419a' },
  { id: 'ocean', name: 'Ocean', hex: '#1a6e9c' },
  { id: 'forest', name: 'Forest', hex: '#2b6a3a' },
  { id: 'plum', name: 'Plum', hex: '#753c86' },
  { id: 'rust', name: 'Rust', hex: '#a3431b' },
  { id: 'crimson', name: 'Crimson', hex: '#8b2b42' },
  { id: 'teal', name: 'Teal', hex: '#0b6e6e' },
  { id: 'gold', name: 'Gold', hex: '#8a6d0b' }
]

/** The preset with this color, or undefined. */
export function presetOf(hex: string): Preset | undefined {
  return PRESETS.find((preset) => preset.hex === hex)
}

/**
 * The preset hexes of v1.0.0 that the judge of D20 failed, with the id of the preset that has a
 * new hex now. A saved color or an unedited favorite slot with an old hex moves to the new one.
 */
const OLD_PRESET_HEXES: ReadonlyMap<string, string> = new Map([
  ['#320d9e', 'indigo'],
  ['#7b2fa8', 'plum'],
  ['#9b1c31', 'crimson']
])

/** The preset whose v1.0.0 hex was `hex` and is another hex now (D20), or undefined. */
export function movedPresetOf(hex: string): Preset | undefined {
  const id = OLD_PRESET_HEXES.get(hex)
  return id === undefined ? undefined : PRESETS.find((preset) => preset.id === id)
}

/** Accepts `#rgb` or `#rrggbb`, with or without `#`, any case, with spaces around it. */
export function parseHex(input: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())
  if (!match) {
    return null
  }
  const digits = match[1].toLowerCase()
  const full =
    digits.length === 3
      ? digits
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : digits
  return `#${full}`
}

type Rgb = readonly [number, number, number]

function toRgb(hex: string): Rgb {
  const parsed = parseHex(hex)
  if (!parsed) {
    throw new Error(`Not a hex color: ${hex}`)
  }
  return [
    parseInt(parsed.slice(1, 3), 16),
    parseInt(parsed.slice(3, 5), 16),
    parseInt(parsed.slice(5, 7), 16)
  ]
}

function toHex(rgb: Rgb): string {
  return `#${rgb
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`
}

/** `hex` moved `ratio` (0 to 1) of the way toward `other`. */
export function mix(hex: string, other: string, ratio: number): string {
  const from = toRgb(hex)
  const to = toRgb(other)
  const amount = Math.min(1, Math.max(0, ratio))
  return toHex([
    from[0] + (to[0] - from[0]) * amount,
    from[1] + (to[1] - from[1]) * amount,
    from[2] + (to[2] - from[2]) * amount
  ])
}

/** A positive `factor` (up to 1) lightens toward white, a negative one darkens toward black. */
export function shade(hex: string, factor: number): string {
  return factor >= 0 ? mix(hex, '#ffffff', factor) : mix(hex, '#000000', -factor)
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((channel) => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast ratio of two colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** White or black, whichever has the higher contrast on `hex`. */
export function readableOn(hex: string): '#ffffff' | '#000000' {
  const light = luminance(hex)
  const onWhite = 1.05 / (light + 0.05)
  const onBlack = (light + 0.05) / 0.05
  return onWhite >= onBlack ? '#ffffff' : '#000000'
}

/** Hue (0 to 360), saturation and lightness (0 to 1) of a color. */
type Hsl = readonly [number, number, number]

function toHsl(hex: string): Hsl {
  const [r, g, b] = toRgb(hex).map((channel) => channel / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const lightness = (max + min) / 2
  if (max === min) {
    return [0, 0, lightness]
  }
  const delta = max - min
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  const hue =
    max === r ? ((g - b) / delta + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / delta + 2) * 60 : ((r - g) / delta + 4) * 60
  return [hue, saturation, lightness]
}

function fromHsl([hue, saturation, lightness]: Hsl): string {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
  const h = (((hue % 360) + 360) % 360) / 60
  const x = chroma * (1 - Math.abs((h % 2) - 1))
  const [r, g, b] =
    h < 1 ? [chroma, x, 0] : h < 2 ? [x, chroma, 0] : h < 3 ? [0, chroma, x] : h < 4 ? [0, x, chroma] : h < 5 ? [x, 0, chroma] : [chroma, 0, x]
  const m = lightness - chroma / 2
  return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255])
}

/** The darken and lighten step: 10 points of HSL lightness, as the Peacock extension does. */
export const LIGHTNESS_STEP = 0.1

/** `hex` with its HSL lightness moved by `amount` (-1 to 1), kept between black and white. */
export function adjustLightness(hex: string, amount: number): string {
  const [hue, saturation, lightness] = toHsl(hex)
  return fromHsl([hue, saturation, Math.min(1, Math.max(0, lightness + amount))])
}

/** One favorite slot: a name and a `#rrggbb` color, or null for an empty slot. */
export type Favorite = {
  readonly name: string
  readonly hex: string
}

export type FavoriteSlot = Favorite | null

/** The number of favorite slots. */
export const FAVORITE_COUNT = 8

/** The favorites on first start: the 8 presets in their order. */
export const DEFAULT_FAVORITES: readonly FavoriteSlot[] = PRESETS.map(({ name, hex }) => ({ name, hex }))

/** A favorite name: trimmed, at most this many characters. */
export const MAX_NAME_LENGTH = 40

/** A valid favorite from `name` and `hex`, or null when `hex` is not a hex color. An empty name becomes the hex. */
export function favoriteOf(name: string, hex: string): Favorite | null {
  const parsed = parseHex(hex)
  if (!parsed) {
    return null
  }
  const trimmed = name.trim().slice(0, MAX_NAME_LENGTH)
  return { name: trimmed || parsed, hex: parsed }
}

/**
 * The 8 slots read from a stored value; null for a value that is not a list (first start). A
 * slot that is not a valid favorite is empty; a short list is filled with empty slots.
 */
export function parseFavorites(value: unknown): FavoriteSlot[] | null {
  if (!Array.isArray(value)) {
    return null
  }
  return Array.from({ length: FAVORITE_COUNT }, (_, index) => {
    const slot: unknown = value[index]
    if (!slot || typeof slot !== 'object') {
      return null
    }
    const { name, hex } = slot as { name?: unknown; hex?: unknown }
    return typeof name === 'string' && typeof hex === 'string' ? favoriteOf(name, hex) : null
  })
}

/** The name of `hex`: the first favorite with that color, else the preset name, else null. */
export function nameOf(hex: string, favorites: readonly FavoriteSlot[]): string | null {
  return favorites.find((slot) => slot?.hex === hex)?.name ?? presetOf(hex)?.name ?? null
}

// ---------------------------------------------------------------------------------------------
// OKLCH (Björn Ottosson, https://bottosson.github.io/posts/oklab/) and the frame band of D15 and D20.

/** OKLCH lightness (0 to 1), chroma (0 and up) and hue (degrees, 0 to 360) of a color. */
export type Oklch = readonly [number, number, number]

const toLinear = (channel: number): number => {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

const fromLinear = (value: number): number =>
  255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055)

/** `hex` in OKLCH. */
export function toOklch(hex: string): Oklch {
  const [r, g, b] = toRgb(hex).map(toLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const hue = (Math.atan2(bb, a) * 180) / Math.PI
  return [lightness, Math.hypot(a, bb), hue < 0 ? hue + 360 : hue]
}

/** Linear sRGB of an OKLCH color; a channel outside 0 to 1 means the color is outside sRGB. */
function oklchToLinear([lightness, chroma, hue]: Oklch): Rgb {
  const angle = (hue * Math.PI) / 180
  const a = chroma * Math.cos(angle)
  const b = chroma * Math.sin(angle)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ]
}

const inGamut = (rgb: Rgb): boolean => rgb.every((value) => value >= -1e-7 && value <= 1 + 1e-7)

/** The OKLCH color as `#rrggbb`, with its chroma lowered only as far as needed to stay in sRGB. */
function fromOklch([lightness, chroma, hue]: Oklch): string {
  let fit = chroma
  if (!inGamut(oklchToLinear([lightness, chroma, hue]))) {
    let low = 0
    let high = chroma
    for (let step = 0; step < 40; step += 1) {
      const middle = (low + high) / 2
      if (inGamut(oklchToLinear([lightness, middle, hue]))) {
        low = middle
      } else {
        high = middle
      }
    }
    fit = low
  }
  const [r, g, b] = oklchToLinear([lightness, fit, hue]).map((value) => fromLinear(Math.min(1, Math.max(0, value))))
  return toHex([r, g, b])
}

/**
 * The calm frame band (D20): OKLCH lightness 0.40 to 0.50 and chroma at most 0.13. The library
 * applies its official colors since D38; the light theme still takes its deep color from this band.
 */
export const FRAME_MIN_LIGHTNESS = 0.4
export const FRAME_MAX_LIGHTNESS = 0.5
export const FRAME_MAX_CHROMA = 0.13

/** True when the OKLCH color is in the frame band. */
const inBand = ([lightness, chroma]: Oklch): boolean =>
  lightness >= FRAME_MIN_LIGHTNESS && lightness <= FRAME_MAX_LIGHTNESS && chroma <= FRAME_MAX_CHROMA

/**
 * `hex` as a calm color (D20), the deep color of the light theme for a color too pale for it: the
 * OKLCH lightness is set into the band 0.40 to 0.50 and the chroma is capped at 0.13; the hue stays,
 * and the chroma is lowered more only where sRGB needs it. A color already in the band comes back
 * unchanged.
 */
export function frameColor(hex: string): string {
  const parsed = parseHex(hex)
  if (!parsed) {
    throw new Error(`Not a hex color: ${hex}`)
  }
  const [lightness, chroma, hue] = toOklch(parsed)
  if (inBand([lightness, chroma, hue])) {
    return parsed
  }
  // Rounding to 8 bits can move the color a little past an edge: step inside until it fits.
  let result = parsed
  for (let nudge = 0; nudge <= 0.02; nudge += 0.001) {
    const target = Math.min(FRAME_MAX_LIGHTNESS - nudge, Math.max(FRAME_MIN_LIGHTNESS + nudge, lightness))
    result = fromOklch([target, Math.min(chroma, FRAME_MAX_CHROMA - nudge), hue])
    if (inBand(toOklch(result))) {
      break
    }
  }
  return result
}

// ---------------------------------------------------------------------------------------------
// The frame of the light theme (D26, D40).

/**
 * The frame band of the light theme (D40): OKLCH lightness 0.78 to 0.93 and chroma at most 0.11. A
 * frame gets 0.7 of the chroma of its color (`LIGHT_FRAME_CHROMA_SCALE`), so a dusty color stays
 * dusty next to a vivid one of the same hue.
 */
export const LIGHT_FRAME_MIN_LIGHTNESS = 0.78
export const LIGHT_FRAME_MAX_LIGHTNESS = 0.93
export const LIGHT_FRAME_MAX_CHROMA = 0.11
export const LIGHT_FRAME_CHROMA_SCALE = 0.7

/**
 * How the lightness of a color spreads over the band: [OKLCH lightness of the color, of its frame],
 * straight between two points. The presets and the library colors lie between 0.3 and 0.9, so they
 * get nearly the whole band; a darker or lighter custom color still gets a frame of its own.
 */
const LIGHT_FRAME_SPREAD: readonly (readonly [number, number])[] = [
  [0, LIGHT_FRAME_MIN_LIGHTNESS],
  [0.3, 0.79],
  [0.9, 0.92],
  [1, LIGHT_FRAME_MAX_LIGHTNESS]
]

/** The lightness of the light frame of a color with OKLCH lightness `lightness`. */
function spreadLightness(lightness: number): number {
  const value = Math.min(1, Math.max(0, lightness))
  const end = Math.max(1, LIGHT_FRAME_SPREAD.findIndex(([from]) => value <= from))
  const [[x0, y0], [x1, y1]] = [LIGHT_FRAME_SPREAD[end - 1], LIGHT_FRAME_SPREAD[end]]
  return y0 + ((value - x0) / (x1 - x0)) * (y1 - y0)
}

/** True when the OKLCH color is in the light frame band. */
const inLightBand = ([lightness, chroma]: Oklch): boolean =>
  lightness >= LIGHT_FRAME_MIN_LIGHTNESS && lightness <= LIGHT_FRAME_MAX_LIGHTNESS && chroma <= LIGHT_FRAME_MAX_CHROMA

/**
 * `hex` as the frame color of the light theme (D26, D40): the OKLCH lightness is spread over the band
 * 0.78 to 0.93, so a dark color gets a deeper frame than a bright one; the chroma is 0.7 of the
 * color's and at most 0.11; the hue stays, and the chroma is lowered more only where sRGB needs it.
 */
export function lightFrameColor(hex: string): string {
  const parsed = parseHex(hex)
  if (!parsed) {
    throw new Error(`Not a hex color: ${hex}`)
  }
  const [lightness, chroma, hue] = toOklch(parsed)
  const spread = spreadLightness(lightness)
  // Rounding to 8 bits can move the color a little past an edge: step inside until it fits.
  let result = parsed
  for (let nudge = 0; nudge <= 0.02; nudge += 0.001) {
    const target = Math.min(LIGHT_FRAME_MAX_LIGHTNESS - nudge, Math.max(LIGHT_FRAME_MIN_LIGHTNESS + nudge, spread))
    result = fromOklch([target, Math.min(chroma * LIGHT_FRAME_CHROMA_SCALE, LIGHT_FRAME_MAX_CHROMA - nudge), hue])
    if (inLightBand(toOklch(result))) {
      break
    }
  }
  return result
}

/**
 * The least OKLab distance between the light frames of every two library colors and presets (D32,
 * D40): about the step that an eye can just see.
 */
export const LIGHT_FRAME_MIN_DISTANCE = 0.02

/** The OKLab (Euclidean) distance between two colors. */
export function oklabDistance(a: string, b: string): number {
  const [l1, c1, h1] = toOklch(a)
  const [l2, c2, h2] = toOklch(b)
  const r1 = (h1 * Math.PI) / 180
  const r2 = (h2 * Math.PI) / 180
  return Math.hypot(l1 - l2, c1 * Math.cos(r1) - c2 * Math.cos(r2), c1 * Math.sin(r1) - c2 * Math.sin(r2))
}

/**
 * The light frame of a color stepped by Lighten or Darken from a library color with a tuned light
 * frame (D31): the hue and chroma of `tuned` (the tuned `lightFrame` of the library color whose
 * applied color is `base`); only the OKLCH lightness follows the step from `base` to `hex`, spread
 * over the band as in `lightFrameColor` and clamped into it (D40). The chroma is lowered only
 * where sRGB needs it.
 */
export function steppedLightFrameColor(hex: string, base: string, tuned: string): string {
  const [stepped] = toOklch(hex)
  const [from] = toOklch(base)
  const [lightness, chroma, hue] = toOklch(tuned)
  const target = lightness + spreadLightness(stepped) - spreadLightness(from)
  // Rounding to 8 bits can move the color a little past an edge: step inside until it fits.
  let result = tuned
  for (let nudge = 0; nudge <= 0.02; nudge += 0.001) {
    result = fromOklch([
      Math.min(LIGHT_FRAME_MAX_LIGHTNESS - nudge, Math.max(LIGHT_FRAME_MIN_LIGHTNESS + nudge, target)),
      chroma,
      hue
    ])
    const [l] = toOklch(result)
    if (l >= LIGHT_FRAME_MIN_LIGHTNESS && l <= LIGHT_FRAME_MAX_LIGHTNESS) {
      break
    }
  }
  return result
}

// ---------------------------------------------------------------------------------------------
// The fade of a workspace switch or a color change (D36).

/** Below this OKLCH chroma a color has no hue worth keeping (a gray), so the other side's hue is used. */
const GRAY_CHROMA = 0.002

/**
 * `hex` moved `ratio` (0 to 1) of the way toward `other` in OKLCH (D36): lightness and chroma
 * straight, the hue along the shorter way round (a gray takes the other color's hue). The ends
 * come back exact: `hex` at 0 or below, `other` at 1 or above, and `hex` when both are the same.
 */
export function mixOklch(hex: string, other: string, ratio: number): string {
  if (hex === other || ratio <= 0) {
    return hex
  }
  if (ratio >= 1) {
    return other
  }
  const [fromL, fromC, fromH] = toOklch(hex)
  const [toL, toC, toH] = toOklch(other)
  const startHue = fromC < GRAY_CHROMA ? toH : fromH
  const endHue = toC < GRAY_CHROMA ? startHue : toH
  const turn = ((((endHue - startHue) % 360) + 540) % 360) - 180
  const hue = (((startHue + turn * ratio) % 360) + 360) % 360
  return fromOklch([fromL + (toL - fromL) * ratio, fromC + (toC - fromC) * ratio, hue])
}
