import { assert, test } from 'orca/testing'
import {
  DEFAULT_FAVORITES,
  LIGHTNESS_STEP,
  LIGHT_FRAME_MAX_CHROMA,
  LIGHT_FRAME_MIN_DISTANCE,
  LIGHT_FRAME_MAX_LIGHTNESS,
  LIGHT_FRAME_MIN_LIGHTNESS,
  PRESETS,
  adjustLightness,
  contrast,
  frameColor,
  lightFrameColor,
  mix,
  oklabDistance,
  toOklch
} from './colors'
import {
  CALM_APPLIED,
  CHECKED_PAIRS,
  LIBRARY,
  LIBRARY_MIN_DISTANCE,
  V1_APPLIED,
  appearanceOf,
  appliedOfLight,
  calmOf,
  PALETTES,
  colorNameOf,
  favoriteNameOf,
  fitsWindow,
  fullName,
  libraryColorOf,
  lightFrameOf,
  officialOf,
  originOf,
  randomColor,
  randomLibraryColor,
  windowColor,
  windowLibrary
} from './palettes'
import {
  ACTIVE_TAB_MIN_FILL_CONTRAST,
  ACTIVE_TAB_PANE_STEP,
  LIGHT_MIN_INDICATOR_CONTRAST,
  TAB_BAR_MIN_STEP,
  blendAppearance,
  buildAppearance,
  type Appearance
} from './theme'
import { FADE_STEPS } from './worker'

/** A seeded random source, so a failing case can be found again. */
function seeded(seed: number): () => number {
  let value = seed
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648
    return value / 2147483648
  }
}

const parseTokens = ({ app }: Appearance): Record<string, string> =>
  (JSON.parse(app) as { tokens: Record<string, string> }).tokens

function tokensOf(color: string): Record<string, string> {
  return parseTokens(buildAppearance(color))
}

/** The library color with this full name. */
function named(name: string): ReturnType<typeof windowLibrary>[number] {
  const color = windowLibrary().find((entry) => fullName(entry) === name)
  assert.ok(color, name)
  return color
}

/** The 8 presets and the 61 library colors: name and window color. */
const windowColors = (): [name: string, hex: string][] => [
  ...PRESETS.map((preset): [string, string] => [preset.name, preset.hex]),
  ...windowLibrary().map((color): [string, string] => [fullName(color), color.applied])
]

/** The 10 colors that left the library with D38. */
const LEFT = [
  'Catppuccin Green',
  'Catppuccin Sapphire',
  'Nord Red',
  'Nord Orange',
  'Tokyo Night Blue',
  'Tokyo Night Cyan',
  'Rosé Pine Pine',
  'Solarized Orange',
  'Kanagawa Sakura Pink',
  'Kanagawa Surimi Orange'
]

/** The 39 colors that left the library with D43, with the color that a workspace may have saved. */
const LEFT_D43: Record<string, string> = {
  'Catppuccin Red': '#d20f39',
  'Catppuccin Peach': '#fe640b',
  'Catppuccin Blue': '#1e66f5',
  'Gruvbox Aqua': '#427b58',
  'Nord Frost': '#88c0d0',
  'Dracula Red': '#cb3a2a',
  'Dracula Orange': '#a34d14',
  'Dracula Cyan': '#036a96',
  'Tokyo Night Magenta': '#9854f1',
  'Tokyo Night Green': '#587539',
  'Rosé Pine Foam': '#56949f',
  'Solarized Red': '#dc322f',
  'One Dark Red': '#e45649',
  'One Dark Orange': '#b76b01',
  'One Dark Cyan': '#0184bc',
  'Everforest Red': '#f85552',
  'Everforest Aqua': '#35a77c',
  'Everforest Blue': '#3a94c5',
  'Kanagawa Autumn Green': '#6f894e',
  'Kanagawa Oni Violet 2': '#5d57a3',
  'Tomorrow Blue': '#4271ae',
  'Iceberg Red': '#cc517a',
  'Iceberg Green': '#668e3d',
  'Iceberg Purple': '#7759b4',
  'Iceberg Cyan': '#3f83a6',
  'Oceanic Next Orange': '#f99157',
  'Oceanic Next Yellow': '#fac863',
  'Oceanic Next Blue': '#6699cc',
  'Oceanic Next Purple': '#c594c5',
  'Ocean Blue Serenity Cyan': '#00b4d8',
  'Fiery Red Sunset Tangerine': '#f48c06',
  'Fiery Red Sunset Amber': '#faa307',
  'Fiery Red Sunset Yellow': '#ffba08',
  'Purple Raindrops Pink': '#f72585',
  'Purple Raindrops Magenta': '#b5179e',
  'Purple Raindrops Violet': '#560bad',
  'Purple Raindrops Sky': '#4895ef',
  'Fresh Greens Jade': '#74c69d',
  'Fresh Greens Green': '#40916c'
}

/** The palettes with one set of colors for the dark and the light theme. */
const ONE_SET = [
  'Nord',
  'Solarized',
  'Oceanic Next',
  'Ocean Blue Serenity',
  'Fiery Red Sunset',
  'Purple Raindrops',
  'Fresh Greens'
]

/** The 61 colors of D43 with their values before it (commit 1f99c3d): `light`, `deep`, applied, light frame. */
const LIBRARY_61: Record<string, string> = {
  'Catppuccin Mauve': '#cba6f7 #8839ef #8839ef #cfb8f4',
  'Catppuccin Sky': '#89dceb #04a5e5 #04a5e5 #a7deff',
  'Catppuccin Lavender': '#b4befe #7287fd #7287fd #c6d2ff',
  'Gruvbox Red': '#cc241d #9d0006 #9d0006 #ffab9f',
  'Gruvbox Green': '#98971a #79740e #79740e #d1d093',
  'Gruvbox Blue': '#458588 #076678 #076678 #9cd0de',
  'Gruvbox Purple': '#b16286 #8f3f71 #8f3f71 #f1b1d5',
  'Gruvbox Orange': '#d65d0e #af3a03 #af3a03 #f7ae94',
  'Nord Blue': '#5e81ac #5e81ac #5e81ac #b7d2f1',
  'Nord Yellow': '#ebcb8b #ebcb8b #e9c783 #f6deaf',
  'Nord Light Blue': '#81a1c1 #81a1c1 #81a1c1 #c2d9f1',
  'Nord Green': '#a3be8c #a3be8c #a3be8c #cfe3bf',
  'Nord Purple': '#b48ead #b48ead #b48ead #e8cce2',
  'Dracula Purple': '#bd93f9 #644ac9 #644ac9 #cec5f4',
  'Dracula Pink': '#ff79c6 #a3144d #a3144d #ffaac3',
  'Dracula Green': '#50fa7b #14710a #14710a #9ed997',
  'Tokyo Night Teal': '#1abc9c #118c74 #118c74 #9adeca',
  'Tokyo Night Yellow': '#e0af68 #8c6c3e #8c6c3e #e1c8a7',
  'Tokyo Night Red': '#f7768e #f52a65 #f52a65 #f9c0c5',
  'Tokyo Night Orange': '#ff9e64 #b15c00 #b15c00 #febd8f',
  'Rosé Pine Love': '#eb6f92 #b4637a #b4637a #f2bacf',
  'Rosé Pine Gold': '#f6c177 #ea9d34 #ea9d34 #ffd19d',
  'Rosé Pine Rose': '#ebbcba #d7827e #d7827e #ffc7c5',
  'Rosé Pine Leaf': '#95b1ac #6d8f89 #6d8f89 #bed7d2',
  'Rosé Pine Iris': '#c4a7e7 #907aa9 #907aa9 #d9c9ec',
  'Solarized Yellow': '#b58900 #b58900 #b58900 #efcf8b',
  'Solarized Magenta': '#d33682 #d33682 #d33682 #feb5d4',
  'Solarized Violet': '#6c71c4 #6c71c4 #6c71c4 #c3caff',
  'Solarized Blue': '#268bd2 #268bd2 #268bd2 #a6d6ff',
  'Solarized Cyan': '#2aa198 #2aa198 #2aa198 #9ce2da',
  'One Dark Green': '#98c379 #50a14f #50a14f #abe3a8',
  'One Dark Blue': '#61afef #4078f2 #4078f2 #b8c7f5',
  'One Dark Purple': '#c678dd #a626a4 #a626a4 #edb1ef',
  'Everforest Orange': '#e69875 #f57d26 #f57d26 #ffcba5',
  'Everforest Green': '#a7c080 #8da101 #8da101 #cddf8b',
  'Everforest Purple': '#d699b6 #df69ba #df69ba #ffbfe7',
  'Kanagawa Crystal Blue': '#7e9cd8 #4d699b #4d699b #afcbed',
  'Kanagawa Oni Violet': '#957fb8 #624c83 #624c83 #cdbde9',
  'Kanagawa Wave Aqua': '#7aa89f #597b75 #597b75 #b5d1cd',
  'Kanagawa Autumn Red': '#c34043 #c84053 #c84053 #ffb8ba',
  'Tomorrow Yellow': '#f0c674 #eab700 #eab700 #fcda86',
  'Tomorrow Green': '#b5bd68 #718c00 #718c00 #c3da8f',
  'Tomorrow Purple': '#b294bb #8959a8 #8959a8 #dfbcf8',
  'Iceberg Orange': '#e2a478 #c57339 #c57339 #f6c49e',
  'Iceberg Blue': '#84a0c6 #2d539e #2d539e #a7c6ff',
  'Oceanic Next Red': '#ec5f67 #ec5f67 #ec5f67 #fcc6d3',
  'Oceanic Next Teal': '#5fb3b3 #5fb3b3 #5fb3b3 #ace4e3',
  'Oceanic Next Brown': '#ab7967 #ab7967 #ab7967 #eec7b9',
  'Ocean Blue Serenity Navy': '#023e8a #023e8a #023e8a #99c2ff',
  'Ocean Blue Serenity Blue': '#0077b6 #0077b6 #0077b6 #8fcdfe',
  'Ocean Blue Serenity Sky': '#48cae4 #48cae4 #48cae4 #9cecfe',
  'Fiery Red Sunset Maroon': '#6a040f #6a040f #6a040f #f2a6a0',
  'Fiery Red Sunset Red': '#d00000 #d00000 #d00000 #f4b3a8',
  'Fiery Red Sunset Orange': '#e85d04 #e85d04 #e85d04 #febfa5',
  'Purple Raindrops Purple': '#7209b7 #7209b7 #7209b7 #d4b3ff',
  'Purple Raindrops Indigo': '#3a0ca3 #3a0ca3 #3a0ca3 #b6b5fe',
  'Purple Raindrops Blue': '#3f37c9 #3f37c9 #3f37c9 #abbef7',
  'Fresh Greens Mint': '#95d5b2 #95d5b2 #95d5b2 #c1ebd3',
  'Fresh Greens Emerald': '#52b788 #52b788 #52b788 #a7e8c1',
  'Fresh Greens Forest': '#2d6a4f #2d6a4f #2d6a4f #a8d2bc',
  'Fresh Greens Pine': '#1b4332 #1b4332 #1b4332 #a8c6b7'
}

test('the library has the 61 colors of D43 in 17 palettes, in this order', () => {
  assert.deepEqual(
    PALETTES.map((palette) => [palette, LIBRARY.filter((color) => color.palette === palette).length]),
    [
      ['Catppuccin', 3],
      ['Gruvbox', 5],
      ['Nord', 5],
      ['Dracula', 3],
      ['Tokyo Night', 4],
      ['Rosé Pine', 5],
      ['Solarized', 5],
      ['One Dark', 3],
      ['Everforest', 3],
      ['Kanagawa', 4],
      ['Tomorrow', 3],
      ['Iceberg', 2],
      ['Oceanic Next', 3],
      ['Ocean Blue Serenity', 3],
      ['Fiery Red Sunset', 3],
      ['Purple Raindrops', 3],
      ['Fresh Greens', 4]
    ]
  )
  assert.equal(LIBRARY.length, 61)
  assert.deepEqual(LIBRARY.map(fullName), Object.keys(LIBRARY_61))
})

test('no color of the library changed with D43: the 61 keep their values and their light frame', () => {
  for (const color of windowLibrary()) {
    const values = `${color.light} ${color.deep} ${color.applied} ${lightFrameOf(color.applied)}`
    assert.equal(values, LIBRARY_61[fullName(color)], fullName(color))
  }
})

test('a saved color that left the library with D43 stays, and no one-time move gives one (D43)', () => {
  assert.equal(Object.keys(LEFT_D43).length, 39)
  const left = new Set(Object.values(LEFT_D43))
  for (const [name, hex] of Object.entries(LEFT_D43)) {
    assert.ok(!LIBRARY.some((color) => fullName(color) === name), `${name} left`)
    // The applied color, and the colors Tint 1.0.0 and 1.1.0 to 1.3.0 saved for the same name.
    for (const saved of [hex, V1_APPLIED.get(name), CALM_APPLIED.get(name)]) {
      if (saved) {
        assert.deepEqual([appliedOfLight(saved), calmOf(saved), officialOf(saved)], [undefined, undefined, undefined], `${name} ${saved}`)
      }
    }
    // It has no library name now, so it shows its hex value.
    assert.equal(libraryColorOf(hex), undefined, `${name} ${hex}`)
  }
  for (const saved of [...V1_APPLIED.values(), ...CALM_APPLIED.values(), ...LIBRARY.map((color) => color.light)]) {
    for (const moved of [appliedOfLight(saved), calmOf(saved), officialOf(saved)]) {
      assert.ok(!moved || !left.has(moved), `${saved} moves to ${moved}`)
    }
  }
})

test('each library color is { palette, name, light, deep } of one of the 17 palettes', () => {
  assert.deepEqual([...new Set(LIBRARY.map((color) => color.palette))], [...PALETTES])
  assert.equal(PALETTES.length, 17)
  for (const color of LIBRARY) {
    const keys = Object.keys(color).filter((key) => key !== 'lightFrame')
    assert.deepEqual(keys.sort(), ['deep', 'light', 'name', 'palette'])
    assert.match(color.light, /^#[0-9a-f]{6}$/, fullName(color))
    assert.match(color.deep, /^#[0-9a-f]{6}$/, fullName(color))
    assert.ok(color.name.length > 0)
  }
  assert.equal(new Set(LIBRARY.map(fullName)).size, LIBRARY.length, 'full names are unique')
  assert.equal(fullName(LIBRARY[0]), 'Catppuccin Mauve')
  // D15: light = Catppuccin Mocha, deep = Catppuccin Latte.
  assert.equal(LIBRARY[0].light, '#cba6f7')
  assert.equal(LIBRARY[0].deep, '#8839ef')
})

test('a palette with one set of colors has deep equal to light; every other one, Dracula with Alucard, has its own light theme accent (D38, D41)', () => {
  for (const color of LIBRARY) {
    if (ONE_SET.includes(color.palette)) {
      assert.equal(color.deep, color.light, fullName(color))
    } else {
      assert.notEqual(color.deep, color.light, fullName(color))
    }
  }
  // Alucard, the light theme of Dracula.
  assert.deepEqual(
    Object.fromEntries(LIBRARY.filter((color) => color.palette === 'Dracula').map((color) => [color.name, color.deep])),
    { Purple: '#644ac9', Pink: '#a3144d', Green: '#14710a' }
  )
})

test('each color that Tint 1.0.0 had is in the library, or left with D38 or D43', () => {
  const names = LIBRARY.map(fullName)
  const gone = [...V1_APPLIED.keys()].filter((name) => !names.includes(name))
  assert.deepEqual(gone.filter((name) => !(name in LEFT_D43)).sort(), [...LEFT].sort())
  assert.deepEqual(names.filter((name) => LEFT.includes(name)), [])
})

test('every applied library color keeps the tab tokens and passes the D3 walk and the D4 frame', () => {
  const applied = windowLibrary()
  assert.equal(applied.length, LIBRARY.length)
  for (const color of applied) {
    const hex = color.applied
    assert.match(hex, /^#[0-9a-f]{6}$/)
    const tokens = tokensOf(hex)
    assert.equal(tokens['--tab-bar'], hex, fullName(color))
    const bright = contrast(hex, '#ffffff') < 4.5
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${fullName(color)} ${hex} ${surface} ${text}`)
    }
    const inactive = tokens['--tab-inactive']
    assert.ok(contrast(tokens['--tab-inactive-foreground'], mix(inactive, '#ffffff', 0.7)) < 1.6, `${fullName(color)} tab text`)
    // The full 30% (D4), or less on a bright color that needs it for the muted text (D42).
    const full = mix('#2a2a2a', hex, 0.3)
    if (contrast(full, tokens['--muted-foreground']) >= 4.5) {
      assert.equal(tokens['--worktree-sidebar'], full, `${fullName(color)} frame`)
    } else {
      assert.ok(bright, `${fullName(color)} only a bright color loses tint`)
    }
    assert.ok(fitsWindow(hex))
  }
  // The applied colors differ from each other, so each names one library color.
  assert.equal(new Set(applied.map((color) => color.applied)).size, applied.length)
})

test('a color that fits stays as it is; a pale one is darkened', () => {
  // Pale accents fit (D3): they keep their hex.
  assert.equal(windowColor('#cba6f7'), '#cba6f7')
  assert.equal(windowColor('#89b4fa'), '#89b4fa')
  assert.equal(windowColor('#458588'), '#458588')
  // A color with a full 30% frame that leaves the muted text under 3 is darkened a little (D4).
  assert.equal(fitsWindow('#50fa7b'), false)
  assert.equal(windowColor('#50fa7b'), '#05fa3f')
  assert.equal(windowColor('#a6e3a1'), '#96df91')
  assert.equal(windowColor('#8be9fd'), '#59dffd')
  for (const preset of DEFAULT_FAVORITES) {
    assert.equal(windowColor(preset!.hex), preset!.hex)
  }
})

test('a library color applies its official light theme value as it is; only Nord Yellow is darkened (D38)', () => {
  const darkened: Record<string, string> = {}
  for (const color of windowLibrary()) {
    assert.equal(color.applied, windowColor(color.deep), fullName(color))
    if (color.applied !== color.deep) {
      darkened[fullName(color)] = `${color.deep} ${color.applied}`
    }
  }
  assert.deepEqual(darkened, { 'Nord Yellow': '#ebcb8b #e9c783' })
  // The official values, not the calm band of D20.
  assert.equal(named('Catppuccin Mauve').applied, '#8839ef')
  assert.equal(named('Gruvbox Red').applied, '#9d0006')
  assert.equal(named('Dracula Green').applied, '#14710a')
  assert.equal(named('Rosé Pine Gold').applied, '#ea9d34')
})

/** The library colors whose sidebar shade is too dark or too near the color for the inactive tabs. */
const LIGHTER_TABS = [
  'Crimson',
  'Dracula Pink',
  'Fiery Red Sunset Red',
  'Ocean Blue Serenity Navy',
  'Purple Raindrops Purple',
  'Gruvbox Red',
  'Fiery Red Sunset Maroon',
  'Purple Raindrops Indigo',
  'Fresh Greens Pine'
]

/** The angle between two hues, in degrees (0 to 180). */
const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

test('every two library colors are at least LIBRARY_MIN_DISTANCE apart in the window (D38, D43)', () => {
  assert.equal(LIBRARY_MIN_DISTANCE, 0.06)
  const colors = windowLibrary()
  for (const [index, a] of colors.entries()) {
    for (const b of colors.slice(index + 1)) {
      const distance = oklabDistance(a.applied, b.applied)
      assert.ok(distance >= LIBRARY_MIN_DISTANCE, `${fullName(a)} ${a.applied} and ${fullName(b)} ${b.applied} distance ${distance}`)
    }
  }
})

test('randomLibraryColor gives only library colors and never the present one', () => {
  const random = seeded(11)
  const applied = new Set(windowLibrary().map((color) => color.applied))
  let present = windowLibrary()[0].applied
  for (let i = 0; i < 200; i += 1) {
    const pick = randomLibraryColor(present, random)
    assert.ok(applied.has(pick.applied))
    assert.notEqual(pick.applied, present)
    present = pick.applied
  }
  // The last random() value close to 1 still gives a color.
  assert.ok(randomLibraryColor(null, () => 0.9999999))
})

test('randomColor gives a library color in about half of the picks and any other color in the rest (D39)', () => {
  const random = seeded(39)
  const applied = new Set(windowLibrary().map((color) => color.applied))
  const others = new Set<string>()
  let library = 0
  let present: string | null = null
  const picks = 2000
  for (let i = 0; i < picks; i += 1) {
    const pick = randomColor(present, random)
    assert.match(pick, /^#[0-9a-f]{6}$/)
    assert.notEqual(pick, present)
    if (applied.has(pick)) {
      library += 1
    } else {
      others.add(pick)
    }
    for (const mode of ['dark', 'light'] as const) {
      const tokens = parseTokens(appearanceOf(pick, mode))
      for (const [surface, text] of CHECKED_PAIRS) {
        assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${mode} ${pick} ${surface} ${text}`)
      }
    }
    present = pick
  }
  assert.ok(library > picks * 0.45 && library < picks * 0.55, `${library} library colors in ${picks} picks`)
  assert.ok(others.size > picks * 0.4, `${others.size} different other colors`)
})

test('randomColor never gives the present color, also when the random source gives one value each time (D39)', () => {
  for (const value of [0, 0.25, 0.4999, 0.5, 0.6, 0.75, 0.9, 0.9999999, 1]) {
    const same = (): number => value
    const first = randomColor(null, same)
    const second = randomColor(first, same)
    assert.notEqual(second, first, `random ${value}`)
    for (const pick of [first, second]) {
      assert.match(pick, /^#[0-9a-f]{6}$/, `random ${value}`)
      const tokens = tokensOf(pick)
      for (const [surface, text] of CHECKED_PAIRS) {
        assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `random ${value} ${pick} ${surface} ${text}`)
      }
    }
  }
  // A color too pale for the window is darkened.
  const pale = randomColor(null, () => 0.9999999)
  assert.equal(pale, windowColor('#fffffe'))
  assert.notEqual(pale, '#fffffe')
})

/** The least OKLab distance from `hex` to the `used` colors. */
const nearest = (hex: string, used: readonly string[]): number => Math.min(...used.map((other) => oklabDistance(hex, other)))

test('randomColor never gives a color closer than 0.06 to a used color, a library color or any other (D44)', () => {
  const random = seeded(44)
  const library = windowLibrary().map((color) => color.applied)
  // Colors of other workspaces: every fourth library color, two presets and two custom colors.
  const used = [...library.filter((_, index) => index % 4 === 0), '#44419a', '#1a6e9c', '#ff6600', '#808080']
  const counts = { library: 0, other: 0 }
  let present: string | null = null
  for (let i = 0; i < 2000; i += 1) {
    const pick = randomColor(present, random, used)
    assert.ok(nearest(pick, used) >= 0.06, `${pick} is ${nearest(pick, used)} from a used color`)
    assert.notEqual(pick, present)
    counts[library.includes(pick) ? 'library' : 'other'] += 1
    present = pick
  }
  assert.ok(counts.library > 700 && counts.other > 700, JSON.stringify(counts))
  // The any-color half tries again after a value that is too close, and then takes a library color.
  const values = [0.5, 0xff6600 / 0x1000000, 0x808080 / 0x1000000, 0x0b6e6e / 0x1000000]
  assert.equal(randomColor(null, () => values.shift() ?? 0, used), '#0b6e6e')
  const stuck = randomColor(null, () => 0xff6600 / 0x1000000, used)
  assert.ok(library.includes(stuck) && nearest(stuck, used) >= 0.06, stuck)
})

test('with every library color in use, the pick is the farthest one and not the present color (D44)', () => {
  // Each library color a little darker or lighter: all closer than 0.06, at different distances.
  const library = windowLibrary().map((color) => color.applied)
  const used = library.map((hex, index) => mix(hex, index % 2 ? '#000000' : '#ffffff', 0.02 + (index % 7) / 200))
  assert.ok(library.every((hex) => nearest(hex, used) < 0.06))
  const byDistance = [...library].sort((a, b) => nearest(b, used) - nearest(a, used))
  for (const value of [0, 0.3, 0.4999, 0.9999999]) {
    assert.equal(randomLibraryColor(null, () => value, used).applied, byDistance[0])
    // The farthest one is the present color: the next one.
    assert.equal(randomLibraryColor(byDistance[0], () => value, used).applied, byDistance[1])
  }
  assert.equal(randomColor(byDistance[0], () => 0.2, used), byDistance[1])
  // The same colors in use give a distance of 0 for each, and still a pick.
  const same = randomColor(library[0], () => 0, library)
  assert.ok(library.includes(same) && same !== library[0], same)
})

test('library names: colorNameOf, favoriteNameOf, libraryColorOf', () => {
  const mauve = windowLibrary()[0]
  assert.equal(libraryColorOf(mauve.applied)?.name, 'Mauve')
  assert.equal(colorNameOf(mauve.applied, DEFAULT_FAVORITES), 'Catppuccin Mauve')
  assert.equal(favoriteNameOf(mauve.applied), 'Catppuccin Mauve')
  // A favorite name comes first, then the preset name.
  assert.equal(colorNameOf(mauve.applied, [{ name: 'Mine', hex: mauve.applied }]), 'Mine')
  assert.equal(colorNameOf('#44419a', DEFAULT_FAVORITES), 'Indigo')
  assert.equal(favoriteNameOf('#44419a'), 'Indigo')
  assert.equal(colorNameOf('#ff6600', DEFAULT_FAVORITES), null)
  assert.equal(favoriteNameOf('#ff6600'), '#ff6600')
  // A color is also named by its light or deep value (typed, saved as a favorite, or stored
  // before D15).
  assert.equal(libraryColorOf('#cba6f7')?.applied, mauve.applied)
  assert.equal(libraryColorOf('#8839ef')?.applied, mauve.applied)
  assert.equal(libraryColorOf('#50fa7b')?.applied, '#14710a')
  assert.equal(libraryColorOf('#14710a')?.light, '#50fa7b')
  assert.equal(colorNameOf('#50fa7b', DEFAULT_FAVORITES), 'Dracula Green')
  assert.equal(favoriteNameOf('#50fa7b'), 'Dracula Green')
  assert.equal(colorNameOf('#04a5e5', DEFAULT_FAVORITES), 'Catppuccin Sky')
  assert.equal(colorNameOf('#fe640b', DEFAULT_FAVORITES), null, 'Catppuccin Peach left with D43')
})

test('randomLibraryColor never gives the present color by its light, deep or applied hex', () => {
  for (const present of ['#50fa7b', '#14710a', '#cba6f7', '#8839ef', '#ebcb8b', '#e9c783']) {
    const name = fullName(libraryColorOf(present)!)
    for (let i = 0; i < 100; i += 1) {
      const value = i / 100
      const pick = randomLibraryColor(present, () => value)
      assert.notEqual(fullName(pick), name, present)
    }
  }
  assert.equal(windowLibrary().filter((color) => color.applied !== '#14710a').length, LIBRARY.length - 1)
})

test('appliedOfLight maps a library light value to its applied color, and nothing else (D16)', () => {
  for (const color of windowLibrary()) {
    const moved = appliedOfLight(color.light)
    if (color.light === color.applied) {
      assert.equal(moved, undefined, fullName(color))
    } else {
      assert.equal(moved, color.applied, fullName(color))
    }
    assert.equal(appliedOfLight(color.applied), undefined, fullName(color))
  }
  for (const preset of PRESETS) {
    assert.equal(appliedOfLight(preset.hex), undefined, preset.name)
  }
  assert.equal(appliedOfLight('#ff6600'), undefined)
  assert.equal(appliedOfLight('#cba6f7'), windowLibrary().find((color) => fullName(color) === 'Catppuccin Mauve')?.applied)
})

/** Custom colors with each of `steps` in each channel, as [name, hex]. */
const customColors = (steps: readonly string[]): [string, string][] =>
  steps.flatMap((red) => steps.flatMap((green) => steps.map((blue): [string, string] => ['custom', `#${red}${green}${blue}`])))

test('dark: every preset, library and custom color keeps every checked pair at 4.5, the muted text at 4.5, a clear active tab and a visible line (D24, D29, D38, D42)', () => {
  const colors = [...windowColors(), ...customColors(['00', '33', '66', '99', 'cc', 'ff'])]
  assert.equal(colors.length, PRESETS.length + LIBRARY.length + 216)
  for (const [name, hex] of colors) {
    const tokens = tokensOf(hex)
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${name} ${hex} ${surface} ${text}`)
    }
    // The gray of the status bar and of the icons on the selected tab (D42).
    const muted = tokens['--muted-foreground']
    assert.equal(muted, '#acacac')
    assert.ok(contrast(tokens['--worktree-sidebar'], muted) >= 4.5, `${name} ${hex} muted text on the sidebar`)
    assert.ok(contrast(tokens['--tab-active'], muted) >= 4.5, `${name} ${hex} muted text on the active tab`)
    const fill = contrast(tokens['--tab-active'], tokens['--tab-inactive'])
    assert.ok(fill >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${name} ${hex} active tab ${tokens['--tab-active']} fill contrast ${fill}`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= 3, `${name} line`)
  }
})

test('dark: the inactive tabs differ from the tab bar and from the active tab by a visible step in every color, very dark ones too (D42)', () => {
  assert.equal(TAB_BAR_MIN_STEP, 0.08)
  const custom = [
    ...customColors(['00', '10', '20', '2a', '34', '40', '5a']),
    ...['#8c6c3e', '#81a1c1', '#320d9e', '#242352', '#1a1a2e', '#123456', '#3f3f3f', '#4a4a4a', '#ffffff'].map((hex): [string, string] => ['custom', hex])
  ]
  for (const [name, hex] of [...windowColors(), ...custom]) {
    const tokens = tokensOf(hex)
    const [bar, inactive, active] = [tokens['--tab-bar'], tokens['--tab-inactive'], tokens['--tab-active']]
    assert.equal(bar, hex, `${name} ${hex} tab bar`)
    assert.ok(oklabDistance(bar, inactive) >= TAB_BAR_MIN_STEP, `${name} ${hex} inactive tab ${inactive} on the tab bar`)
    assert.ok(contrast(active, inactive) >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${name} ${hex} active tab ${active} by ${inactive}`)
    assert.ok(contrast(active, '#ffffff') > contrast(inactive, '#ffffff'), `${name} ${hex} active tab ${active} is the darker one`)
    assert.equal(tokens['--tab-active-foreground'], '#ffffff', `${name} ${hex} white text`)
    // The gray that Orca paints on a tab.
    assert.ok(contrast(inactive, tokens['--muted-foreground']) >= 3, `${name} ${hex} gray icons on ${inactive}`)
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${name} ${hex} ${surface} ${text}`)
    }
  }
})

test('dark: a preset or library color has the sidebar shade as inactive tab and a darker shade of it as active tab, clear of the tab bar (D42)', () => {
  const lighter: string[] = []
  for (const [name, hex] of windowColors()) {
    const tokens = tokensOf(hex)
    const [surface, inactive, active] = [tokens['--worktree-sidebar'], tokens['--tab-inactive'], tokens['--tab-active']]
    if (inactive !== surface) {
      lighter.push(name)
      assert.ok(contrast(inactive, '#ffffff') < contrast(surface, '#ffffff'), `${name} ${inactive} is lighter than ${surface}`)
    }
    assert.ok(oklabDistance(hex, active) >= TAB_BAR_MIN_STEP, `${name} active tab ${active} on the tab bar`)
    // The first step from the sidebar shade toward the pane color that is clear of both.
    const step = Array.from({ length: 101 }, (_, index) => index).find((p) => mix(surface, tokens['--background'], p / 100) === active)
    assert.ok(step !== undefined, `${name} ${active} is a darker shade of ${surface}`)
    if (step > 0) {
      const before = mix(surface, tokens['--background'], (step - 1) / 100)
      assert.ok(
        contrast(before, inactive) < ACTIVE_TAB_MIN_FILL_CONTRAST || oklabDistance(hex, before) < TAB_BAR_MIN_STEP,
        `${name} no darker than needed`
      )
    }
    const [, chroma, hue] = toOklch(surface)
    const [, activeChroma, activeHue] = toOklch(active)
    if (chroma > 0.02 && activeChroma > 0.005) {
      assert.ok(hueGap(hue, activeHue) <= 10, `${name} ${active} keeps the hue`)
    }
  }
  assert.deepEqual(lighter.sort(), [...LIGHTER_TABS].sort())
})

test('dark: the active tab is a tinted shade, a visible step from the pane color, in the hue of its color (D24)', () => {
  assert.equal(ACTIVE_TAB_PANE_STEP, 0.05)
  // Strong dark colors, whose active tab was black.
  const strong = ['#000080', '#320d9e', '#5a0000', '#4b0082', '#660033', '#003366', '#800020', '#7f0000', '#1a1a2e'].map(
    (hex): [string, string] => ['custom', hex]
  )
  for (const [name, hex] of [...windowColors(), ...strong]) {
    const tokens = tokensOf(hex)
    const active = tokens['--tab-active']
    const distance = oklabDistance(active, tokens['--background'])
    assert.ok(distance >= ACTIVE_TAB_PANE_STEP, `${name} ${hex} active tab ${active} is ${distance} from the pane color`)
    const [, chroma, hue] = toOklch(tokens['--worktree-sidebar'])
    const [, activeChroma, activeHue] = toOklch(active)
    assert.ok(activeChroma >= 0.005, `${name} ${hex} active tab ${active} has a tint`)
    if (chroma > 0.02) {
      assert.ok(hueGap(hue, activeHue) <= 10, `${name} ${hex} active tab ${active} keeps the hue`)
    }
  }
  // A gray stays gray, also on a black tab bar, and is no black pane color either.
  for (const hex of ['#000000', '#101010', '#202020', '#808080', '#ffffff']) {
    const tokens = tokensOf(hex)
    assert.ok(toOklch(tokens['--tab-active'])[1] < 0.005, `${hex} stays gray`)
    assert.ok(oklabDistance(tokens['--tab-active'], tokens['--background']) >= ACTIVE_TAB_PANE_STEP, hex)
  }
  // A dull color whose inactive tabs must be lighter than its tab bar cannot have all of it: the active
  // tab comes nearer to the pane color, and the gray icons and the two tab steps stay.
  for (const hex of ['#5a402a', '#43453d']) {
    const tokens = tokensOf(hex)
    const [inactive, active] = [tokens['--tab-inactive'], tokens['--tab-active']]
    assert.ok(oklabDistance(active, tokens['--background']) < ACTIVE_TAB_PANE_STEP, `${hex} needs the exception`)
    assert.notEqual(active, tokens['--background'], hex)
    assert.ok(contrast(inactive, tokens['--muted-foreground']) >= 3, `${hex} gray icons`)
    assert.ok(oklabDistance(inactive, hex) >= TAB_BAR_MIN_STEP, `${hex} inactive tab`)
    assert.ok(contrast(active, inactive) >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${hex} active tab`)
  }
})

test('dark and light: each step of a fade between two colors keeps every checked pair at 4.5, dark also a clear active tab (D36, D38, D42)', () => {
  const steps = Array.from({ length: FADE_STEPS - 1 }, (_, index) => (index + 1) / FADE_STEPS)
  for (const mode of ['dark', 'light'] as const) {
    const colors = [...windowColors(), ...(mode === 'dark' ? customColors(['00', '80', 'ff']) : [])]
    const themes = colors.map(([name, hex]) => ({ name, theme: appearanceOf(hex, mode) }))
    for (const from of themes) {
      for (const to of themes) {
        for (const ratio of from === to ? [] : steps) {
          const tokens = parseTokens(blendAppearance(from.theme, to.theme, ratio))
          for (const [surface, text] of CHECKED_PAIRS) {
            if (contrast(tokens[surface], tokens[text]) < 4.5) {
              assert.fail(`${mode}: ${from.name} to ${to.name} at ${ratio}: ${surface} ${tokens[surface]} ${text} ${tokens[text]}`)
            }
          }
          if (mode === 'dark' && contrast(tokens['--tab-active'], tokens['--tab-inactive']) < ACTIVE_TAB_MIN_FILL_CONTRAST) {
            assert.fail(`${from.name} to ${to.name} at ${ratio}: ${tokens['--tab-active']} on ${tokens['--tab-inactive']}`)
          }
        }
      }
    }
  }
})

test('dark: no step of a fade between two library colors makes the text of the inactive tabs jump', () => {
  const token = '--tab-inactive-foreground'
  const themes = windowLibrary().map((color) => ({ name: fullName(color), theme: appearanceOf(color.applied, 'dark') }))
  for (const from of themes) {
    for (const to of themes) {
      let before = parseTokens(from.theme)[token]
      for (let step = 1; step <= FADE_STEPS; step += 1) {
        const text = parseTokens(blendAppearance(from.theme, to.theme, step / FADE_STEPS))[token]
        const distance = oklabDistance(before, text)
        assert.ok(distance <= 0.4, `${from.name} to ${to.name}, step ${step}: ${before} to ${text} is ${distance}`)
        before = text
      }
    }
  }
})

test('dark: a very dark color gets lighter inactive tabs and a darker active tab of its hue, with a readable line (D29, D42)', () => {
  const shades: Record<string, string> = {}
  for (const hex of ['#5a2030', '#242352', '#1a1a2e', '#2a2a2a', '#202020', '#101010', '#000000']) {
    const tokens = tokensOf(hex)
    const [inactive, active] = [tokens['--tab-inactive'], tokens['--tab-active']]
    shades[hex] = `${inactive} ${active}`
    const [, chroma, hue] = toOklch(hex)
    for (const tab of [inactive, active]) {
      const [, tabChroma, tabHue] = toOklch(tab)
      if (chroma <= 0.02) {
        assert.ok(tabChroma <= 0.02, `${hex} ${tab} stays grey`)
      } else if (tabChroma > 0.005) {
        assert.ok(hueGap(hue, tabHue) <= 10, `${hex} ${tab} hue`)
      }
    }
    assert.ok(contrast(tokens['--tab-active-indicator'], active) >= 3, `${hex} line`)
  }
  assert.deepEqual(shades, {
    '#5a2030': '#4e3f43 #342529',
    '#242352': '#373744 #1b1b23',
    '#1a1a2e': '#34343a #161619',
    '#2a2a2a': '#3f3f3f #171717',
    '#202020': '#343434 #151515',
    '#101010': '#343434 #151515',
    '#000000': '#343434 #151515'
  })
  // The light theme has no such step: its active tab is the white pane (D30).
  for (const hex of ['#242352', '#000000']) {
    const light = (JSON.parse(buildAppearance(hex, 'light').app) as { tokens: Record<string, string> }).tokens
    assert.equal(light['--tab-active'], '#ffffff', `${hex} light active tab`)
  }
})

test('calmOf moves a color saved by Tint 1.0.0 to its official color, else undefined (D20, D38)', () => {
  assert.equal(V1_APPLIED.size, 60)
  const lights = new Set(LIBRARY.map((color) => color.light))
  for (const [name, old] of V1_APPLIED) {
    const color = windowLibrary().find((entry) => fullName(entry) === name)
    // An old applied color is no light value, preset or applied color of another library color.
    assert.ok(!lights.has(old) && !PRESETS.some((preset) => preset.hex === old), old)
    assert.ok(windowLibrary().every((other) => other === color || other.applied !== old), old)
    // A color that left the library stays as it is.
    assert.equal(color === undefined, LEFT.includes(name) || name in LEFT_D43, name)
    assert.equal(calmOf(old), !color || old === color.applied ? undefined : color.applied, name)
  }
  for (const color of windowLibrary()) {
    assert.equal(calmOf(color.applied), undefined, fullName(color))
  }
  assert.equal(calmOf('#8737ed'), '#8839ef')
  assert.equal(calmOf('#286983'), undefined, 'Rosé Pine Pine left the library')
  assert.equal(calmOf('#320d9e'), '#44419a')
  assert.equal(calmOf('#9b1c31'), '#8b2b42')
  assert.equal(calmOf('#7b2fa8'), '#753c86')
  assert.equal(calmOf('#ff6600'), undefined)
  assert.equal(calmOf('#44419a'), undefined)
})

test('officialOf moves a color saved by Tint 1.1.0 to 1.3.0 to its official color, else undefined (D38)', () => {
  assert.deepEqual([...CALM_APPLIED.keys()], [...V1_APPLIED.keys()])
  const lights = new Set(LIBRARY.map((color) => color.light))
  for (const [name, old] of CALM_APPLIED) {
    const color = windowLibrary().find((entry) => fullName(entry) === name)
    // A calm color names one library color only, so the move cannot pick the wrong one.
    assert.equal([...CALM_APPLIED.values()].filter((hex) => hex === old).length, 1, old)
    assert.ok(!lights.has(old) && !PRESETS.some((preset) => preset.hex === old), old)
    assert.ok(windowLibrary().every((other) => other === color || other.applied !== old), old)
    assert.equal(officialOf(old), !color || old === color.applied ? undefined : color.applied, name)
  }
  for (const color of windowLibrary()) {
    assert.equal(officialOf(color.applied), undefined, fullName(color))
  }
  assert.equal(officialOf('#6c50a3'), '#8839ef')
  assert.equal(officialOf('#43658f'), '#5e81ac', 'Nord Blue')
  assert.equal(officialOf('#356c7a'), undefined, 'Nord Frost left the library')
  assert.equal(officialOf('#624c83'), undefined, 'Kanagawa Oni Violet has the same color now')
  assert.equal(officialOf('#9b414c'), undefined, 'Nord Red left the library')
  assert.equal(officialOf('#ff6600'), undefined)
  assert.equal(officialOf('#44419a'), undefined)
})

test('light: every preset and library color passes every checked pair, a white active tab and a line at 4 (D26, D30)', () => {
  const colors = [
    ...PRESETS.map((preset) => [preset.name, preset.hex]),
    ...windowLibrary().map((color) => [fullName(color), color.applied])
  ]
  assert.equal(colors.length, 69)
  const lightTerminal = buildAppearance(null, 'light').terminal
  for (const [name, hex] of colors) {
    const { app, terminal } = appearanceOf(hex, 'light')
    const parsed = JSON.parse(app) as { base: string; tokens: Record<string, string> }
    assert.equal(parsed.base, 'light', `${name} base`)
    assert.equal('background' in parsed, false, `${name} no background key`)
    assert.equal((JSON.parse(terminal) as { mode: string }).mode, 'light', `${name} terminal mode`)
    assert.equal(terminal, lightTerminal, `${name} terminal`)
    for (const [token, value] of Object.entries(parsed.tokens)) {
      assert.match(value, /^#[0-9a-f]{6}$/, `${name} ${token}`)
    }
    assert.ok(new TextEncoder().encode(app).length < 16384, `${name} size`)
    assert.ok(new TextEncoder().encode(terminal).length < 16384, `${name} terminal size`)
    const tokens = parsed.tokens
    assert.equal(tokens['--tab-bar'], lightFrameOf(hex), `${name} pale frame`)
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${name} ${hex} ${surface} ${text}`)
    }
    assert.notEqual(tokens['--tab-active'], tokens['--tab-inactive'], `${name} active tab differs`)
    // D30: the active tab is the white of the center pane, the inactive tabs keep the pale frame.
    assert.equal(tokens['--tab-active'], '#ffffff', `${name} active tab is the white pane`)
    assert.equal(tokens['--tab-active'], tokens['--background'], `${name} active tab is the pane color`)
    assert.equal(tokens['--tab-inactive'], lightFrameOf(hex), `${name} inactive tab is the pale frame`)
    assert.ok(contrast(tokens['--tab-active'], tokens['--tab-active-foreground']) >= 4.5, `${name} active text`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= 3, `${name} line at 3`)
    assert.ok(toOklch(tokens['--tab-active'])[0] > toOklch(tokens['--tab-inactive'])[0], `${name} active tab lighter`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= LIGHT_MIN_INDICATOR_CONTRAST, `${name} line`)
    // The deep color is the color, or its calm shade when the color is too pale for the light
    // surface (D26); the line is the deep color, or darkened just enough to keep 4.
    const deep = contrast(hex, tokens['--worktree-sidebar']) >= 3 ? hex : frameColor(hex)
    assert.equal(tokens['--split-divider-hover'], deep, `${name} deep color`)
    if (contrast(deep, tokens['--tab-active']) >= LIGHT_MIN_INDICATOR_CONTRAST) {
      assert.equal(tokens['--tab-active-indicator'], deep, `${name} line is the deep color`)
    } else {
      assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) < 4.3, `${name} line just darker`)
    }
    assert.ok(contrast(tokens['--foreground'], tokens['--worktree-sidebar']) >= 4.5, `${name} status bar text`)
    assert.ok(contrast(tokens['--muted-foreground'], tokens['--worktree-sidebar']) >= 3, `${name} muted status bar text`)
  }
})

test('light: the frame is lightFrameColor of the applied color, or a tuned lightFrame in the light band (D26, D40)', () => {
  for (const color of windowLibrary()) {
    const frame = lightFrameOf(color.applied)
    if (color.lightFrame) {
      assert.equal(frame, color.lightFrame, fullName(color))
      assert.match(color.lightFrame, /^#[0-9a-f]{6}$/)
      // The D40 band: L 0.78 to 0.93, chroma at most 0.11, the hue within 25 degrees of the applied color.
      const [lightness, chroma, hue] = toOklch(color.lightFrame)
      const name = fullName(color)
      assert.ok(lightness >= LIGHT_FRAME_MIN_LIGHTNESS && lightness <= LIGHT_FRAME_MAX_LIGHTNESS, `${name} tuned light frame lightness ${lightness}`)
      assert.ok(chroma <= LIGHT_FRAME_MAX_CHROMA, `${name} tuned light frame chroma ${chroma}`)
      const gap = Math.abs(((hue - toOklch(color.applied)[2] + 540) % 360) - 180)
      assert.ok(gap <= 25, `${name} tuned light frame hue gap ${gap}`)
    } else {
      assert.equal(frame, lightFrameColor(color.applied), fullName(color))
    }
  }
  assert.equal(lightFrameOf('#ff6600'), lightFrameColor('#ff6600'))
  // appearanceOf is buildAppearance in dark mode and with no color.
  assert.equal(appearanceOf('#44419a').app, buildAppearance('#44419a').app)
  assert.equal(appearanceOf(null, 'light').app, buildAppearance(null, 'light').app)
})

test('light: a tuned library color after one Lighten or Darken keeps the hue and chroma of its tuned frame (D31)', () => {
  const tunedColors = windowLibrary().filter((color) => color.lightFrame).map(fullName)
  assert.ok(tunedColors.length > 0)
  for (const name of tunedColors) {
    const color = windowLibrary().find((entry) => fullName(entry) === name)
    assert.ok(color?.lightFrame, `${name} has a tuned light frame`)
    const [, tunedChroma, tunedHue] = toOklch(color.lightFrame)
    for (const amount of [LIGHTNESS_STEP, -LIGHTNESS_STEP]) {
      const stepped = adjustLightness(color.applied, amount)
      const origin = originOf(color.applied)
      assert.equal(origin, color.applied, `${name} keeps its origin`)
      const frame = lightFrameOf(stepped, origin)
      const [lightness, chroma, hue] = toOklch(frame)
      const label = `${name} ${amount > 0 ? 'Lighten' : 'Darken'} ${stepped} ${frame}`
      assert.ok(hueGap(hue, tunedHue) <= 2, `${label} hue gap ${hueGap(hue, tunedHue)}`)
      assert.ok(chroma >= 0.8 * tunedChroma, `${label} chroma ${chroma} of ${tunedChroma}`)
      assert.ok(lightness >= LIGHT_FRAME_MIN_LIGHTNESS && lightness <= LIGHT_FRAME_MAX_LIGHTNESS, `${label} lightness ${lightness}`)
      // A second step keeps the first origin.
      assert.equal(originOf(stepped, origin), color.applied, `${label} second step keeps the origin`)
      const tokens = (JSON.parse(appearanceOf(stepped, 'light', origin).app) as { tokens: Record<string, string> }).tokens
      assert.equal(tokens['--tab-bar'], frame, `${label} reaches the light theme`)
      for (const [surface, text] of CHECKED_PAIRS) {
        assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${label} ${surface} ${text}`)
      }
      // The dark output does not change with an origin.
      assert.equal(appearanceOf(stepped, 'dark', origin).app, buildAppearance(stepped).app, `${label} dark`)
      assert.equal(appearanceOf(stepped, 'dark', origin).terminal, buildAppearance(stepped).terminal, `${label} dark terminal`)
    }
  }
})

test('light: a color with no origin, or an untuned origin, gets the computed light frame (D26, D31)', () => {
  const blue = named('One Dark Blue')
  const stepped = adjustLightness(blue.applied, LIGHTNESS_STEP)
  assert.equal(lightFrameOf(stepped), lightFrameColor(stepped))
  assert.equal(lightFrameOf(stepped, null), lightFrameColor(stepped))
  assert.equal(appearanceOf(stepped, 'light').app, buildAppearance(stepped, 'light').app)
  const untuned = windowLibrary().find((entry) => !entry.lightFrame)
  assert.ok(untuned)
  const plain = adjustLightness(untuned.applied, -LIGHTNESS_STEP)
  assert.equal(lightFrameOf(plain, untuned.applied), lightFrameColor(plain))
  // A custom hex has no origin to keep; an origin that is no library color is ignored.
  assert.equal(originOf('#ff6600'), undefined)
  assert.equal(lightFrameOf('#ff6600', '#123456'), lightFrameColor('#ff6600'))
})

test('light: every two library colors and presets get light frames at least LIGHT_FRAME_MIN_DISTANCE apart (D32, D40)', () => {
  const frames = [
    ...PRESETS.map((preset) => [preset.name, lightFrameOf(preset.hex)]),
    ...windowLibrary().map((color) => [fullName(color), lightFrameOf(color.applied)])
  ]
  assert.equal(frames.length, 69)
  for (let i = 0; i < frames.length; i += 1) {
    for (let j = i + 1; j < frames.length; j += 1) {
      const [nameA, frameA] = frames[i]
      const [nameB, frameB] = frames[j]
      const distance = oklabDistance(frameA, frameB)
      assert.ok(distance >= LIGHT_FRAME_MIN_DISTANCE, `${nameA} ${frameA} and ${nameB} ${frameB} distance ${distance}`)
    }
  }
  assert.equal(LIGHT_FRAME_MIN_DISTANCE, 0.02)
  assert.equal(oklabDistance('#f6c3c2', '#f6c3c2'), 0)
})
