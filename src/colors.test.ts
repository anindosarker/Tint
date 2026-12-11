import { assert, test } from 'orca/testing'
import {
  DEFAULT_FAVORITES,
  PRESETS,
  adjustLightness,
  contrast,
  favoriteOf,
  frameColor,
  mix,
  nameOf,
  parseFavorites,
  parseHex,
  presetOf,
  readableOn,
  shade,
  toOklch
} from './colors'
import { LIBRARY, fullName } from './palettes'

test('PRESETS has the 8 presets in order', () => {
  assert.deepEqual(
    PRESETS.map((preset) => [preset.id, preset.name, preset.hex]),
    [
      ['indigo', 'Indigo', '#320d9e'],
      ['ocean', 'Ocean', '#1a6e9c'],
      ['forest', 'Forest', '#2b6a3a'],
      ['plum', 'Plum', '#7b2fa8'],
      ['rust', 'Rust', '#a3431b'],
      ['crimson', 'Crimson', '#9b1c31'],
      ['teal', 'Teal', '#0b6e6e'],
      ['gold', 'Gold', '#8a6d0b']
    ]
  )
  assert.equal(presetOf('#1a6e9c')?.name, 'Ocean')
  assert.equal(presetOf('#123456'), undefined)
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

test('frameColor keeps OKLCH lightness 0.30 to 0.55 and the hue (D15)', () => {
  const inputs = [...LIBRARY.flatMap((color) => [color.light, color.deep]), '#ffffff', '#000000']
  for (const hex of inputs) {
    const framed = frameColor(hex)
    assert.match(framed, /^#[0-9a-f]{6}$/)
    const [lightness, chroma, hue] = toOklch(framed)
    assert.ok(lightness >= 0.3 && lightness <= 0.55, `${hex} gives ${framed}, L ${lightness}`)
    const [, sourceChroma, sourceHue] = toOklch(hex)
    // White and black have no hue; every other color keeps its hue within 2 degrees.
    if (sourceChroma > 0.02 && chroma > 0.02) {
      assert.ok(hueGap(hue, sourceHue) <= 2, `${hex} gives ${framed}, hue ${sourceHue} to ${hue}`)
    }
  }
  for (const color of LIBRARY) {
    assert.ok(toOklch(frameColor(color.deep))[0] <= 0.55, fullName(color))
  }
  assert.equal(frameColor('#ffffff'), '#717171')
  assert.equal(frameColor('#000000'), '#2e2e2e')
})

test('frameColor returns a color in the band unchanged, lower case and parsed', () => {
  for (const hex of ['#9d0006', '#320d9e', '#1a6e9c', '#076678', '#624c83']) {
    const lightness = toOklch(hex)[0]
    assert.ok(lightness >= 0.3 && lightness <= 0.55, hex)
    assert.equal(frameColor(hex), hex)
  }
  assert.equal(frameColor('9D0006'), '#9d0006')
  assert.equal(frameColor('#8839ef'), '#8737ed')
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
