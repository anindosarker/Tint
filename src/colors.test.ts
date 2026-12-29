import { assert, test } from 'orca/testing'
import {
  DEFAULT_FAVORITES,
  FRAME_MAX_CHROMA,
  FRAME_MAX_LIGHTNESS,
  FRAME_MIN_LIGHTNESS,
  LIGHT_FRAME_CHROMA_SCALE,
  LIGHT_FRAME_MAX_CHROMA,
  LIGHT_FRAME_MAX_LIGHTNESS,
  LIGHT_FRAME_MIN_LIGHTNESS,
  PRESETS,
  adjustLightness,
  contrast,
  favoriteOf,
  frameColor,
  lightFrameColor,
  mix,
  mixOklch,
  nameOf,
  parseFavorites,
  parseHex,
  movedPresetOf,
  presetOf,
  readableOn,
  oklabDistance,
  shade,
  toOklch
} from './colors'
import { LIBRARY, windowLibrary } from './palettes'

test('PRESETS has the 8 presets in order', () => {
  assert.deepEqual(
    PRESETS.map((preset) => [preset.id, preset.name, preset.hex]),
    [
      ['indigo', 'Indigo', '#44419a'],
      ['ocean', 'Ocean', '#1a6e9c'],
      ['forest', 'Forest', '#2b6a3a'],
      ['plum', 'Plum', '#753c86'],
      ['rust', 'Rust', '#a3431b'],
      ['crimson', 'Crimson', '#8b2b42'],
      ['teal', 'Teal', '#0b6e6e'],
      ['gold', 'Gold', '#8a6d0b']
    ]
  )
  assert.equal(presetOf('#1a6e9c')?.name, 'Ocean')
  assert.equal(presetOf('#123456'), undefined)
})

test('movedPresetOf names the preset of an old v1.0.0 hex that the judge failed (D20)', () => {
  assert.equal(movedPresetOf('#320d9e')?.hex, '#44419a')
  assert.equal(movedPresetOf('#7b2fa8')?.hex, '#753c86')
  assert.equal(movedPresetOf('#9b1c31')?.hex, '#8b2b42')
  assert.equal(movedPresetOf('#44419a'), undefined)
  assert.equal(movedPresetOf('#1a6e9c'), undefined)
  assert.equal(movedPresetOf('#123456'), undefined)
})

test('parseHex accepts #rgb and #rrggbb in any case', () => {
  assert.equal(parseHex('320D9E'), '#320d9e')
  assert.equal(parseHex('#320d9e'), '#320d9e')
  assert.equal(parseHex(' #320D9E '), '#320d9e')
  assert.equal(parseHex('#fa0'), '#ffaa00')
})

test('parseHex refuses other text', () => {
  assert.equal(parseHex('#12'), null)
  assert.equal(parseHex('blue'), null)
  assert.equal(parseHex(''), null)
})

test('mix, shade and readableOn give fixed hex colors', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080')
  assert.equal(mix('#320d9e', '#ffffff', 0), '#320d9e')
  assert.equal(shade('#000000', 1), '#ffffff')
  assert.equal(shade('#ffffff', -1), '#000000')
  assert.equal(readableOn('#320d9e'), '#ffffff')
  assert.equal(readableOn('#f0f0f0'), '#000000')
  for (const preset of PRESETS) {
    assert.match(mix(preset.hex, readableOn(preset.hex), 0.15), /^#[0-9a-f]{6}$/)
  }
})

test('adjustLightness moves the lightness by 10 points and stops at black and white', () => {
  assert.equal(adjustLightness('#808080', 0.1), '#9a9a9a')
  assert.equal(adjustLightness('#808080', -0.1), '#676767')
  assert.equal(adjustLightness('#ff0000', -0.1), '#cc0000')
  assert.equal(adjustLightness('#ff0000', 0.1), '#ff3333')
  assert.equal(adjustLightness('#000000', -0.1), '#000000')
  assert.equal(adjustLightness('#ffffff', 0.1), '#ffffff')
  for (const preset of PRESETS) {
    // Lighten then darken comes back to the preset, give or take rounding.
    assert.ok(contrast(adjustLightness(adjustLightness(preset.hex, 0.1), -0.1), preset.hex) < 1.03, preset.name)
  }
})

test('favorites: the 8 presets first, stored slots read back, bad slots empty', () => {
  assert.deepEqual(
    DEFAULT_FAVORITES,
    PRESETS.map(({ name, hex }) => ({ name, hex }))
  )
  assert.equal(parseFavorites(null), null)
  assert.equal(parseFavorites({}), null)
  assert.deepEqual(parseFavorites([{ name: 'Mine', hex: 'FF6600' }, null, { name: 'Bad', hex: 'blue' }, 3]), [
    { name: 'Mine', hex: '#ff6600' },
    null,
    null,
    null,
    null,
    null,
    null,
    null
  ])
  assert.deepEqual(favoriteOf('  ', '#abc'), { name: '#aabbcc', hex: '#aabbcc' })
  assert.equal(favoriteOf('x', 'nope'), null)
  assert.equal(favoriteOf('a'.repeat(60), '#abc')?.name.length, 40)
})

test('nameOf names a color by the first favorite, then the preset', () => {
  const favorites = [{ name: 'Mine', hex: '#320d9e' }, null]
  assert.equal(nameOf('#320d9e', favorites), 'Mine')
  assert.equal(nameOf('#1a6e9c', favorites), 'Ocean')
  assert.equal(nameOf('#123456', favorites), null)
})

/** The angle between two hues, in degrees (0 to 180). */
const hueGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

test('frameColor puts every color in the calm band: OKLCH L 0.40 to 0.50, chroma at most 0.13, hue kept (D20)', () => {
  assert.equal(FRAME_MIN_LIGHTNESS, 0.4)
  assert.equal(FRAME_MAX_LIGHTNESS, 0.5)
  assert.equal(FRAME_MAX_CHROMA, 0.13)
  const inputs = [
    ...LIBRARY.flatMap((color) => [color.light, color.deep]),
    ...PRESETS.map((preset) => preset.hex),
    '#ffffff',
    '#000000',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#ffff00'
  ]
  for (const hex of inputs) {
    const framed = frameColor(hex)
    assert.match(framed, /^#[0-9a-f]{6}$/)
    const [lightness, chroma, hue] = toOklch(framed)
    assert.ok(lightness >= 0.4 && lightness <= 0.5, `${hex} gives ${framed}, L ${lightness}`)
    assert.ok(chroma <= 0.13, `${hex} gives ${framed}, C ${chroma}`)
    const [, sourceChroma, sourceHue] = toOklch(hex)
    // White and black have no hue; every other color keeps its hue within 2 degrees.
    if (sourceChroma > 0.02 && chroma > 0.02) {
      assert.ok(hueGap(hue, sourceHue) <= 2, `${hex} gives ${framed}, hue ${sourceHue} to ${hue}`)
    }
    // A framed color is in the band, so a second pass keeps it.
    assert.equal(frameColor(framed), framed, hex)
  }
  assert.equal(frameColor('#ffffff'), '#636363')
  assert.equal(frameColor('#000000'), '#484848')
})

test('frameColor keeps a calm color, caps a vivid one and parses the input', () => {
  for (const hex of ['#076678', '#624c83', '#8f3f71', '#356c7a']) {
    const [lightness, chroma] = toOklch(hex)
    assert.ok(lightness >= 0.4 && lightness <= 0.5 && chroma <= 0.13, hex)
    assert.equal(frameColor(hex), hex)
  }
  // Gruvbox faded_red is in the lightness band but too vivid: only its chroma comes down.
  assert.equal(frameColor('#9d0006'), '#8b2d25')
  assert.equal(frameColor('9D0006'), '#8b2d25')
  assert.equal(frameColor('#8839ef'), '#6c50a3')
  assert.throws(() => frameColor('blue'))
})

test('toOklch gives the reference values of Oklab', () => {
  const [lightness, chroma] = toOklch('#ffffff')
  assert.ok(Math.abs(lightness - 1) < 1e-3)
  assert.ok(chroma < 1e-3)
  assert.ok(toOklch('#000000')[0] < 1e-6)
  // sRGB red is about oklch(0.628 0.258 29.2).
  const [l, c, h] = toOklch('#ff0000')
  assert.ok(Math.abs(l - 0.628) < 0.001 && Math.abs(c - 0.258) < 0.001 && Math.abs(h - 29.23) < 0.05)
})

test('lightFrameColor puts every color in the light band: OKLCH L 0.78 to 0.93, chroma at most 0.11, hue kept (D26, D40)', () => {
  assert.equal(LIGHT_FRAME_MIN_LIGHTNESS, 0.78)
  assert.equal(LIGHT_FRAME_MAX_LIGHTNESS, 0.93)
  assert.equal(LIGHT_FRAME_MAX_CHROMA, 0.11)
  assert.equal(LIGHT_FRAME_CHROMA_SCALE, 0.7)
  const inputs = [
    ...windowLibrary().map((color) => color.applied),
    ...LIBRARY.flatMap((color) => [color.light, color.deep]),
    ...PRESETS.map((preset) => preset.hex),
    '#ffffff',
    '#000000',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#ffff00'
  ]
  for (const hex of inputs) {
    const frame = lightFrameColor(hex)
    assert.match(frame, /^#[0-9a-f]{6}$/)
    const [lightness, chroma, hue] = toOklch(frame)
    assert.ok(lightness >= 0.78 && lightness <= 0.93, `${hex} gives ${frame}, L ${lightness}`)
    assert.ok(chroma <= 0.11, `${hex} gives ${frame}, C ${chroma}`)
    const [, sourceChroma, sourceHue] = toOklch(hex)
    if (sourceChroma > 0.02 && chroma > 0.015) {
      assert.ok(hueGap(hue, sourceHue) <= 3, `${hex} gives ${frame}, hue ${sourceHue} to ${hue}`)
    }
  }
})

test('lightFrameColor spreads the lightness: a darker color gets a deeper frame, also at the ends of the band (D40)', () => {
  // Grays from black to white: each step up gives a lighter frame, so none is clamped to an edge.
  const grays = Array.from({ length: 16 }, (_, index) => `#${(index * 17).toString(16).padStart(2, '0').repeat(3)}`)
  const lightness = grays.map((hex) => toOklch(lightFrameColor(hex))[0])
  for (let index = 1; index < grays.length; index += 1) {
    assert.ok(lightness[index] > lightness[index - 1], `${grays[index - 1]} ${lightness[index - 1]} ${grays[index]} ${lightness[index]}`)
  }
  // The presets and library colors use most of the band.
  const all = [...PRESETS.map((preset) => preset.hex), ...windowLibrary().map((color) => color.applied)]
  const frames = all.map((hex) => toOklch(lightFrameColor(hex))[0])
  assert.ok(Math.max(...frames) - Math.min(...frames) > 0.1, `${Math.min(...frames)} to ${Math.max(...frames)}`)
})

test('lightFrameColor keeps 0.7 of the chroma, so a dusty color stays dusty, and parses the input (D40)', () => {
  // #9c666b (dusty, C 0.070) stays less vivid than #93465d (C 0.10) of a near hue.
  const dusty = toOklch(lightFrameColor('#9c666b'))[1]
  const vivid = toOklch(lightFrameColor('#93465d'))[1]
  assert.ok(dusty < vivid - 0.01, `dusty ${dusty} vivid ${vivid}`)
  assert.ok(Math.abs(dusty - toOklch('#9c666b')[1] * 0.7) < 0.004)
  // A pale color gets a frame like any other color.
  assert.notEqual(lightFrameColor('#dde4f0'), '#dde4f0')
  assert.equal(lightFrameColor('44419A'), lightFrameColor('#44419a'))
  assert.throws(() => lightFrameColor('blue'))
})

test('mixOklch gives the exact ends and moves straight in OKLCH between them (D36)', () => {
  assert.equal(mixOklch('#44419a', '#ff6600', 0), '#44419a')
  assert.equal(mixOklch('#44419a', '#ff6600', 1), '#ff6600')
  assert.equal(mixOklch('#44419a', '#44419a', 0.5), '#44419a')
  const steps = [0.2, 0.4, 0.6, 0.8].map((ratio) => mixOklch('#44419a', '#ff6600', ratio))
  const [fromL] = toOklch('#44419a')
  const [toL] = toOklch('#ff6600')
  steps.forEach((hex, index) => {
    const ratio = (index + 1) / 5
    assert.ok(Math.abs(toOklch(hex)[0] - (fromL + (toL - fromL) * ratio)) < 0.01, `${hex}: lightness at ${ratio}`)
  })
  const gaps = ['#44419a', ...steps, '#ff6600'].map((hex) => oklabDistance(hex, '#ff6600'))
  gaps.slice(1).forEach((gap, index) => assert.ok(gap < gaps[index], 'each step nearer the end'))
  // The hue goes the shorter way round: red (about 29) to magenta (about 328) passes 0, not green.
  const [, , hue] = toOklch(mixOklch('#ff0000', '#ff00ff', 0.5))
  assert.ok(hue > 328 || hue < 29, `hue ${hue} stays between magenta and red`)
  // A gray takes the other color's hue, so no third hue shows up.
  const [, , grayHue] = toOklch(mixOklch('#808080', '#0000ff', 0.5))
  assert.ok(Math.abs(grayHue - toOklch('#0000ff')[2]) < 2, 'the hue of blue')
})
