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
  CHECKED_PAIRS,
  LIBRARY,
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
  originOf,
  randomLibraryColor,
  windowColor,
  windowLibrary
} from './palettes'
import { ACTIVE_TAB_MIN_FILL_CONTRAST, LIGHT_MIN_INDICATOR_CONTRAST, buildAppearance } from './theme'

/** A seeded random source, so a failing case can be found again. */
function seeded(seed: number): () => number {
  let value = seed
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648
    return value / 2147483648
  }
}

function tokensOf(color: string): Record<string, string> {
  return (JSON.parse(buildAppearance(color).app) as { tokens: Record<string, string> }).tokens
}

test('the library holds at least 50 colors from the 10 palettes, each { palette, name, light, deep }', () => {
  assert.ok(LIBRARY.length >= 50, `${LIBRARY.length} colors`)
  assert.deepEqual([...new Set(LIBRARY.map((color) => color.palette))], [...PALETTES])
  assert.equal(PALETTES.length, 10)
  for (const color of LIBRARY) {
    const keys = Object.keys(color).filter((key) => key !== 'frame' && key !== 'lightFrame')
    assert.deepEqual(keys.sort(), ['deep', 'light', 'name', 'palette'])
    if (color.frame !== undefined) {
      assert.match(color.frame, /^#[0-9a-f]{6}$/, fullName(color))
    }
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

test('Solarized deep is light; Nord and Dracula deep is their tuned frame, else computed from light by the frame band', () => {
  for (const color of LIBRARY) {
    if (color.palette === 'Solarized') {
      assert.equal(color.deep, color.light, fullName(color))
    } else if (color.palette === 'Nord' || color.palette === 'Dracula') {
      assert.equal(color.deep, color.frame ?? frameColor(color.light), fullName(color))
    } else {
      assert.notEqual(color.deep, color.light, fullName(color))
    }
  }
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

test('a library color applies its tuned frame, else frameColor(deep); the D3 and D4 darkening after the band changes none', () => {
  for (const color of windowLibrary()) {
    const frame = color.frame ?? frameColor(color.deep)
    assert.equal(color.applied, windowColor(frame), fullName(color))
    assert.equal(color.applied, frame, fullName(color))
  }
  assert.equal(windowLibrary()[0].applied, frameColor('#8839ef'))
  // A deep value in the lightness band keeps its lightness and loses only chroma (Gruvbox Red faded_red).
  assert.equal(windowLibrary().find((color) => fullName(color) === 'Gruvbox Red')?.applied, '#8b2d25')
  // Dracula Cyan has a tuned frame: the band alone gives the band color of Catppuccin Sapphire.
  const cyan = windowLibrary().find((color) => fullName(color) === 'Dracula Cyan')
  assert.equal(cyan?.applied, '#006a7b')
  const sapphire = windowLibrary().find((color) => fullName(color) === 'Catppuccin Sapphire')
  assert.equal(frameColor(cyan!.light), frameColor(sapphire!.deep))
})

test('a tuned frame (D20, judge round 1) is applied as it is and stays calm: OKLCH L 0.40 to 0.60, chroma at most 0.13', () => {
  const tuned = Object.fromEntries(
    windowLibrary()
      .filter((color) => color.frame !== undefined)
      .map((color) => [fullName(color), color.applied])
  )
  assert.deepEqual(tuned, {
    'Catppuccin Sapphire': '#006787',
    'Gruvbox Green': '#55660c',
    'Nord Purple': '#814979',
    'Dracula Orange': '#995011',
    'Dracula Cyan': '#006a7b',
    'Rosé Pine Gold': '#8b6400',
    'Rosé Pine Rose': '#9c666b',
    'Rosé Pine Pine': '#1c5979',
    'Rosé Pine Foam': '#277676',
    'Rosé Pine Iris': '#715391',
    'Solarized Orange': '#9c4d11',
    'Solarized Red': '#99383f',
    'One Dark Orange': '#964c0f',
    'One Dark Cyan': '#00707d',
    'Everforest Green': '#4d6c18',
    'Kanagawa Sakura Pink': '#90466e',
    'Kanagawa Autumn Red': '#9c3d3a'
  })
  for (const [name, hex] of Object.entries(tuned)) {
    const [lightness, chroma] = toOklch(hex)
    assert.ok(lightness >= 0.4 && lightness <= 0.6, `${name} ${hex} L ${lightness}`)
    assert.ok(chroma <= 0.13, `${name} ${hex} C ${chroma}`)
  }
})

/** The angle between two hues, in degrees (0 to 180). */
const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

test('every library color without a tuned frame is applied in the calm band, its hue kept (D20)', () => {
  for (const color of windowLibrary()) {
    if (color.frame !== undefined) {
      continue
    }
    const [lightness, chroma, hue] = toOklch(color.applied)
    assert.ok(lightness >= 0.4 && lightness <= 0.5, `${fullName(color)} ${color.applied} L ${lightness}`)
    assert.ok(chroma <= 0.13, `${fullName(color)} ${color.applied} C ${chroma}`)
    assert.ok(hueGap(hue, toOklch(color.deep)[2]) <= 2, `${fullName(color)} ${color.applied} hue`)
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
  assert.equal(libraryColorOf('#50fa7b')?.applied, '#1c7635')
  assert.equal(libraryColorOf('#1c7635')?.light, '#50fa7b')
  assert.equal(colorNameOf('#50fa7b', DEFAULT_FAVORITES), 'Dracula Green')
  assert.equal(favoriteNameOf('#50fa7b'), 'Dracula Green')
  assert.equal(colorNameOf('#fe640b', DEFAULT_FAVORITES), 'Catppuccin Peach')
})

test('randomLibraryColor never gives the present color by its light, deep or applied hex', () => {
  for (const present of ['#50fa7b', '#1c7635', '#cba6f7', '#8839ef', frameColor('#8839ef')]) {
    const name = fullName(libraryColorOf(present)!)
    for (let i = 0; i < 100; i += 1) {
      const value = i / 100
      const pick = randomLibraryColor(present, () => value)
      assert.notEqual(fullName(pick), name, present)
    }
  }
  assert.equal(windowLibrary().filter((color) => color.applied !== '#1c7635').length, LIBRARY.length - 1)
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

test('every preset and library color gets the tinted sidebar shade as active tab, a visible line and passes every checked pair (D24)', () => {
  const colors = [
    ...PRESETS.map((preset) => [preset.name, preset.hex]),
    ...windowLibrary().map((color) => [fullName(color), color.applied])
  ]
  assert.equal(colors.length, PRESETS.length + LIBRARY.length)
  for (const [name, hex] of colors) {
    const tokens = tokensOf(hex)
    assert.equal(tokens['--tab-active'], tokens['--worktree-sidebar'], `${name} active tab`)
    assert.ok(contrast(tokens['--tab-active'], '#ffffff') > contrast(hex, '#ffffff'), `${name} active tab darker than inactive`)
    assert.ok(contrast(tokens['--tab-active'], tokens['--tab-active-foreground']) >= 4.5, `${name} active text`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= 3, `${name} line`)
    for (const [surface, text] of CHECKED_PAIRS) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${name} ${hex} ${surface} ${text}`)
    }
  }
})

test('dark: the 68 preset and library colors keep the sidebar shade as active tab, at or above the floor (D29)', () => {
  const colors = [
    ...PRESETS.map((preset) => [preset.name, preset.hex]),
    ...windowLibrary().map((color) => [fullName(color), color.applied])
  ]
  assert.equal(colors.length, 68)
  let lowest = Infinity
  for (const [name, hex] of colors) {
    const tokens = tokensOf(hex)
    // The active tab of D24, byte for byte.
    assert.equal(tokens['--tab-active'], mix('#2a2a2a', hex, 0.3), `${name} active tab unchanged`)
    lowest = Math.min(lowest, contrast(tokens['--tab-active'], tokens['--tab-inactive']))
  }
  // The floor is the lowest value of the 68 colors (Indigo, 1.47), rounded down.
  assert.ok(lowest >= ACTIVE_TAB_MIN_FILL_CONTRAST && lowest - ACTIVE_TAB_MIN_FILL_CONTRAST < 0.01, `lowest ${lowest}`)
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

test('calmOf moves a color saved by Tint 1.0.0 to its color now, else undefined (D20)', () => {
  assert.equal(V1_APPLIED.size, 60)
  assert.deepEqual([...V1_APPLIED.keys()], LIBRARY.map(fullName))
  const lights = new Set(LIBRARY.map((color) => color.light))
  for (const color of windowLibrary()) {
    const old = V1_APPLIED.get(fullName(color))!
    // An old applied color is no light value, preset or applied color of another library color.
    assert.ok(!lights.has(old) && !PRESETS.some((preset) => preset.hex === old), old)
    assert.ok(windowLibrary().every((other) => other === color || other.applied !== old), old)
    assert.equal(calmOf(old), old === color.applied ? undefined : color.applied, fullName(color))
    assert.equal(calmOf(color.applied), undefined, fullName(color))
  }
  assert.equal(calmOf('#8737ed'), windowLibrary()[0].applied)
  assert.equal(calmOf('#320d9e'), '#44419a')
  assert.equal(calmOf('#9b1c31'), '#8b2b42')
  assert.equal(calmOf('#7b2fa8'), '#753c86')
  assert.equal(calmOf('#ff6600'), undefined)
  assert.equal(calmOf('#44419a'), undefined)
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
    // The line is the color, or the color darkened just enough to keep 4 (Rosé Pine Rose, Gold).
    if (contrast(hex, tokens['--tab-active']) >= LIGHT_MIN_INDICATOR_CONTRAST) {
      assert.equal(tokens['--tab-active-indicator'], hex, `${name} line is the color`)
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
  for (const name of ['Tokyo Night Cyan', 'Nord Frost', 'Rosé Pine Rose']) {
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
  const cyan = windowLibrary().find((entry) => fullName(entry) === 'Tokyo Night Cyan')
  assert.ok(cyan)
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
  // The two pairs that shared one frame before D32.
  const frameOf = (name: string): string => {
    const color = windowLibrary().find((entry) => fullName(entry) === name)
    assert.ok(color, name)
    return lightFrameOf(color.applied)
  }
  assert.notEqual(frameOf('Catppuccin Red'), frameOf('Solarized Red'))
  assert.notEqual(frameOf('Tokyo Night Orange'), frameOf('Kanagawa Surimi Orange'))
  assert.equal(oklabDistance('#f6c3c2', '#f6c3c2'), 0)
})
