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
  readableOn,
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
  LIGHT_MIN_INDICATOR_CONTRAST,
  blendAppearance,
  buildAppearance,
  type Appearance
} from './theme'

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

/** The 8 presets and the 60 library colors: name and window color. */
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

/** The 10 official colors that took their places (D38). */
const JOINED = [
  'Catppuccin Sky',
  'Catppuccin Lavender',
  'Nord Yellow',
  'Nord Light Blue',
  'Tokyo Night Teal',
  'Tokyo Night Yellow',
  'Rosé Pine Leaf',
  'Solarized Yellow',
  'Kanagawa Wave Aqua',
  'Kanagawa Oni Violet 2'
]

test('the library holds at least 50 colors from the 10 palettes, each { palette, name, light, deep }', () => {
  assert.ok(LIBRARY.length >= 50, `${LIBRARY.length} colors`)
  assert.deepEqual([...new Set(LIBRARY.map((color) => color.palette))], [...PALETTES])
  assert.equal(PALETTES.length, 10)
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

test('Nord and Solarized have one set of accents; every other palette, Dracula with Alucard, has its own light theme accent (D38)', () => {
  for (const color of LIBRARY) {
    if (color.palette === 'Nord' || color.palette === 'Solarized') {
      assert.equal(color.deep, color.light, fullName(color))
    } else {
      assert.notEqual(color.deep, color.light, fullName(color))
    }
  }
  // Alucard, the light theme of Dracula.
  assert.deepEqual(
    Object.fromEntries(LIBRARY.filter((color) => color.palette === 'Dracula').map((color) => [color.name, color.deep])),
    { Purple: '#644ac9', Pink: '#a3144d', Red: '#cb3a2a', Orange: '#a34d14', Green: '#14710a', Cyan: '#036a96' }
  )
})

test('10 colors left the library and 10 official colors of the same palettes took their places (D38)', () => {
  const names = LIBRARY.map(fullName)
  assert.equal(names.length, 60)
  for (const palette of PALETTES) {
    assert.equal(LIBRARY.filter((color) => color.palette === palette).length, 6, palette)
  }
  assert.deepEqual(names.filter((name) => LEFT.includes(name)), [])
  assert.deepEqual(names.filter((name) => !V1_APPLIED.has(name)).sort(), [...JOINED].sort())
  assert.deepEqual([...V1_APPLIED.keys()].filter((name) => !names.includes(name)).sort(), [...LEFT].sort())
})

test('every applied library color keeps the tab tokens and passes the D3 walk and the D4 frame', () => {
  const applied = windowLibrary()
  assert.equal(applied.length, LIBRARY.length)
  for (const color of applied) {
    const hex = color.applied
    assert.match(hex, /^#[0-9a-f]{6}$/)
    const tokens = tokensOf(hex)
    assert.equal(tokens['--tab-bar'], hex, fullName(color))
    assert.equal(tokens['--tab-inactive'], hex, fullName(color))
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${fullName(color)} ${hex} ${surface} ${text}`)
    }
    const ink = readableOn(hex)
    assert.ok(contrast(tokens['--tab-inactive-foreground'], mix(hex, ink, 0.7)) < 1.6, `${fullName(color)} tab text`)
    assert.equal(tokens['--worktree-sidebar'], mix('#2a2a2a', hex, 0.3), `${fullName(color)} frame`)
    assert.ok(fitsWindow(hex))
  }
  // The applied colors differ from each other, so each names one library color.
  assert.equal(new Set(applied.map((color) => color.applied)).size, applied.length)
})

test('a color that fits stays as it is; a pale one is darkened', () => {
  // Pale accents with black tab text fit (D3): they keep their hex.
  assert.equal(windowColor('#cba6f7'), '#cba6f7')
  assert.equal(windowColor('#89b4fa'), '#89b4fa')
  assert.equal(windowColor('#458588'), '#458588')
  // A color that loses the full D4 frame is darkened a little.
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
  assert.equal(named('Dracula Cyan').applied, '#036a96')
  assert.equal(named('Rosé Pine Gold').applied, '#ea9d34')
})

test('the 10 new library colors apply the official value of their palette (D38)', () => {
  assert.deepEqual(Object.fromEntries(JOINED.map((name) => [name, named(name).deep])), {
    'Catppuccin Sky': '#04a5e5',
    'Catppuccin Lavender': '#7287fd',
    'Nord Yellow': '#ebcb8b',
    'Nord Light Blue': '#81a1c1',
    'Tokyo Night Teal': '#118c74',
    'Tokyo Night Yellow': '#8c6c3e',
    'Rosé Pine Leaf': '#6d8f89',
    'Solarized Yellow': '#b58900',
    'Kanagawa Wave Aqua': '#597b75',
    'Kanagawa Oni Violet 2': '#5d57a3'
  })
})

/** How many of the 8 presets and 60 library colors keep white tab text at 4.5. */
const WHITE_TEXT = 34

/** The angle between two hues, in degrees (0 to 180). */
const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

test('every two library colors are at least LIBRARY_MIN_DISTANCE apart in the window (D38)', () => {
  assert.equal(LIBRARY_MIN_DISTANCE, 0.03)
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
  assert.equal(colorNameOf('#fe640b', DEFAULT_FAVORITES), 'Catppuccin Peach')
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

test('dark: every preset and library color keeps every checked pair at 4.5, a clear active tab and a visible line (D24, D29, D38)', () => {
  const colors = windowColors()
  assert.equal(colors.length, PRESETS.length + LIBRARY.length)
  for (const [name, hex] of colors) {
    const tokens = tokensOf(hex)
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${name} ${hex} ${surface} ${text}`)
    }
    const fill = contrast(tokens['--tab-active'], tokens['--tab-inactive'])
    assert.ok(fill >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${name} ${hex} active tab ${tokens['--tab-active']} fill contrast ${fill}`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= 3, `${name} line`)
  }
})

test('dark: a color with white tab text keeps the sidebar shade as active tab, at or above the floor (D24, D29)', () => {
  let lowest = Infinity
  let count = 0
  for (const [name, hex] of windowColors()) {
    const tokens = tokensOf(hex)
    if (contrast(hex, '#ffffff') < 4.5) {
      continue
    }
    count += 1
    assert.equal(tokens['--tab-active-foreground'], '#ffffff', `${name} white text`)
    // The active tab of D24, byte for byte.
    assert.equal(tokens['--tab-active'], tokens['--worktree-sidebar'], `${name} active tab`)
    assert.equal(tokens['--tab-active'], mix('#2a2a2a', hex, 0.3), `${name} active tab unchanged`)
    assert.ok(contrast(tokens['--tab-active'], '#ffffff') > contrast(hex, '#ffffff'), `${name} active tab darker than inactive`)
    lowest = Math.min(lowest, contrast(tokens['--tab-active'], tokens['--tab-inactive']))
  }
  assert.equal(count, WHITE_TEXT, 'the 8 presets and the library colors with white tab text')
  // The floor is the lowest value of these colors (Indigo, 1.47), rounded down.
  assert.ok(lowest >= ACTIVE_TAB_MIN_FILL_CONTRAST && lowest - ACTIVE_TAB_MIN_FILL_CONTRAST < 0.01, `lowest ${lowest}`)
})

test('dark: a library color that cannot keep white tab text gets black text and a lighter shade as active tab (D38)', () => {
  let count = 0
  for (const [name, hex] of windowColors()) {
    if (contrast(hex, '#ffffff') >= 4.5) {
      continue
    }
    count += 1
    const tokens = tokensOf(hex)
    const tab = tokens['--tab-active']
    assert.equal(tokens['--tab-active-foreground'], '#000000', `${name} black text`)
    assert.equal(tokens['--tab-active-indicator'], '#000000', `${name} black line`)
    assert.ok(toOklch(tab)[0] > toOklch(hex)[0], `${name} ${tab} lighter than ${hex}`)
    // A shade of the color: some step of the way to white, the first one that reaches the floor.
    const step = Array.from({ length: 100 }, (_, index) => index + 1).find((p) => mix(hex, '#ffffff', p / 100) === tab)
    assert.ok(step !== undefined, `${name} ${tab} is a shade of ${hex}`)
    assert.ok(contrast(mix(hex, '#ffffff', (step - 1) / 100), hex) < ACTIVE_TAB_MIN_FILL_CONTRAST, `${name} no lighter than needed`)
  }
  assert.equal(count, PRESETS.length + LIBRARY.length - WHITE_TEXT)
})

test('dark and light: each step of a fade between two colors keeps every checked pair at 4.5 (D36, D38)', () => {
  const steps = [0.2, 0.4, 0.6, 0.8]
  for (const mode of ['dark', 'light'] as const) {
    const themes = windowColors().map(([name, hex]) => ({ name, theme: appearanceOf(hex, mode) }))
    for (const from of themes) {
      for (const to of themes) {
        for (const ratio of from === to ? [] : steps) {
          const tokens = parseTokens(blendAppearance(from.theme, to.theme, ratio))
          for (const [surface, text] of CHECKED_PAIRS) {
            if (contrast(tokens[surface], tokens[text]) < 4.5) {
              assert.fail(`${mode}: ${from.name} to ${to.name} at ${ratio}: ${surface} ${tokens[surface]} ${text} ${tokens[text]}`)
            }
          }
        }
      }
    }
  }
})

test('dark: a dark color gets a distinct active tab of the same hue, readable text and line, every checked pair (D29)', () => {
  const shades: Record<string, string> = {}
  for (const hex of ['#242352', '#1a1a2e', '#202020', '#101010', '#000000']) {
    const tokens = tokensOf(hex)
    const tab = tokens['--tab-active']
    shades[hex] = tab
    assert.equal(tokens['--tab-inactive'], hex, `${hex} inactive tab`)
    assert.ok(contrast(tab, tokens['--tab-inactive']) >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${hex} fill contrast`)
    const [, chroma, hue] = toOklch(hex)
    const [, tabChroma, tabHue] = toOklch(tab)
    if (chroma > 0.02) {
      assert.ok(hueGap(hue, tabHue) <= 10, `${hex} ${tab} hue`)
    } else {
      assert.ok(tabChroma <= Math.max(chroma, 0.02), `${hex} ${tab} stays grey`)
    }
    assert.ok(contrast(tab, tokens['--tab-active-foreground']) >= 4.5, `${hex} active text`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tab) >= 3, `${hex} line`)
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${hex} ${surface} ${text}`)
    }
  }
  // No darker shade reaches the floor for these, so each gets a lighter shade of its hue.
  assert.deepEqual(shades, {
    '#242352': '#414152',
    '#1a1a2e': '#38383e',
    '#202020': '#3c3c3c',
    '#101010': '#313131',
    '#000000': '#2a2a2a'
  })
  // A mid dark color gets a darker shade, mixed toward the pane color.
  const mid = tokensOf('#5a2030')
  assert.ok(contrast(mid['--tab-active'], '#ffffff') > contrast(mid['--worktree-sidebar'], '#ffffff'), 'darker shade')
  assert.ok(contrast(mid['--tab-active'], '#5a2030') >= ACTIVE_TAB_MIN_FILL_CONTRAST, 'darker shade fill contrast')
  // The light theme has no D29 step: its active tab is the white pane (D30).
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
    assert.equal(color === undefined, LEFT.includes(name), name)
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
  assert.equal(officialOf('#356c7a'), '#88c0d0', 'Nord Frost')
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
  assert.equal(colors.length, 68)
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

test('light: the frame is lightFrameColor of the applied color, or a tuned lightFrame in the pale band (D26)', () => {
  for (const color of windowLibrary()) {
    const frame = lightFrameOf(color.applied)
    if (color.lightFrame) {
      assert.equal(frame, color.lightFrame, fullName(color))
      assert.match(color.lightFrame, /^#[0-9a-f]{6}$/)
      // The D26 band: L about 0.85 to 0.92, chroma at most LIGHT_FRAME_MAX_CHROMA (hex rounding
      // slack), the hue within 25 degrees of the applied color.
      const [lightness, chroma, hue] = toOklch(color.lightFrame)
      const name = fullName(color)
      assert.ok(lightness >= 0.85 && lightness <= LIGHT_FRAME_MAX_LIGHTNESS, `${name} tuned light frame lightness ${lightness}`)
      assert.ok(chroma <= LIGHT_FRAME_MAX_CHROMA + 0.002, `${name} tuned light frame chroma ${chroma}`)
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
  for (const name of ['One Dark Cyan', 'Rosé Pine Love', 'Everforest Red']) {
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
  const cyan = named('One Dark Cyan')
  const stepped = adjustLightness(cyan.applied, LIGHTNESS_STEP)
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

test('light: every two library colors and presets get pale frames at least LIGHT_FRAME_MIN_DISTANCE apart (D32)', () => {
  const frames = [
    ...PRESETS.map((preset) => [preset.name, lightFrameOf(preset.hex)]),
    ...windowLibrary().map((color) => [fullName(color), lightFrameOf(color.applied)])
  ]
  assert.equal(frames.length, 68)
  for (let i = 0; i < frames.length; i += 1) {
    for (let j = i + 1; j < frames.length; j += 1) {
      const [nameA, frameA] = frames[i]
      const [nameB, frameB] = frames[j]
      const distance = oklabDistance(frameA, frameB)
      assert.ok(distance >= LIGHT_FRAME_MIN_DISTANCE, `${nameA} ${frameA} and ${nameB} ${frameB} distance ${distance}`)
    }
  }
  assert.equal(LIGHT_FRAME_MIN_DISTANCE, 0.012)
  // A pair that shared one frame before D32 (Kanagawa Surimi Orange of the other pair left).
  assert.notEqual(lightFrameOf(named('Catppuccin Red').applied), lightFrameOf(named('Solarized Red').applied))
  assert.equal(oklabDistance('#f6c3c2', '#f6c3c2'), 0)
})
