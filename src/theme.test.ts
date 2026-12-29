import { assert, test } from 'orca/testing'
import { PRESETS, contrast, lightFrameColor, mix, mixOklch, oklabDistance, toOklch } from './colors'
import { PALETTES, appearanceOf, windowLibrary } from './palettes'
import {
  ACTIVE_TAB_MIN_FILL_CONTRAST,
  ACTIVE_TAB_PANE_STEP,
  LIGHT_ACTIVE_BORDER_MIX,
  LIGHT_ACTIVE_CARD_MIX,
  LIGHT_LINE_MIX,
  LIGHT_MIN_INDICATOR_CONTRAST,
  LIGHT_SURFACE_MIX,
  blendAppearance,
  buildAppearance
} from './theme'

const HEX = /^#[0-9a-f]{6}$/
const ANSI = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']

function parse(text: string): Record<string, unknown> {
  return JSON.parse(text) as Record<string, unknown>
}

function tokensOf(app: string): Record<string, string> {
  return parse(app).tokens as Record<string, string>
}

test('the base theme is dark with background and foreground', () => {
  const app = parse(buildAppearance(null).app)
  assert.equal(app.schemaVersion, 1)
  assert.equal(app.base, 'dark')
  assert.equal('background' in app, false)
  const tokens = app.tokens as Record<string, string>
  assert.ok(tokens['--background'])
  assert.ok(tokens['--foreground'])
  assert.equal(tokens['--tab-bar'], undefined)
})

test('a color goes to the tab bar, the dividers and the active workspace card', () => {
  const tokens = tokensOf(buildAppearance('#320d9e').app)
  for (const token of [
    '--tab-bar',
    '--worktree-sidebar-active-border',
    '--sidebar-border',
    '--worktree-sidebar-border',
    '--split-divider'
  ]) {
    assert.equal(tokens[token], '#320d9e', token)
  }
  assert.equal(tokens['--tab-active-foreground'], '#ffffff')
})

test('every token is a fixed hex color and each text is below 16 KiB', () => {
  for (const color of [null, '#123456', ...PRESETS.map((preset) => preset.hex)]) {
    const { app, terminal } = buildAppearance(color)
    for (const [token, value] of Object.entries(tokensOf(app))) {
      assert.match(value, HEX, `${color} ${token}`)
    }
    const colors = parse(terminal).terminal as Record<string, string>
    for (const [key, value] of Object.entries(colors)) {
      assert.match(value, HEX, `${color} ${key}`)
    }
    assert.ok(new TextEncoder().encode(app).length < 16384)
    assert.ok(new TextEncoder().encode(terminal).length < 16384)
  }
})

test('the terminal text is dark, complete and the same for every color', () => {
  const terminal = parse(buildAppearance(null).terminal)
  assert.equal(terminal.schemaVersion, 1)
  assert.equal(terminal.mode, 'dark')
  const colors = terminal.terminal as Record<string, string>
  for (const key of ['background', 'foreground', ...ANSI]) {
    assert.ok(colors[key], key)
  }
  assert.equal(buildAppearance('#320d9e').terminal, buildAppearance(null).terminal)
})

test('the base theme sets the popup border, the menu separator and the first chart color', () => {
  const tokens = tokensOf(buildAppearance(null).app)
  assert.equal(tokens['--floating-border'], '#383838')
  assert.equal(tokens['--menu-separator'], '#2f2f2f')
  assert.equal(tokens['--chart-1'], '#90c5ff')
})

test('card, input and popup borders match Orca dark on a #171717 card', () => {
  for (const color of [null, '#320d9e']) {
    const tokens = tokensOf(buildAppearance(color).app)
    assert.equal(tokens['--card'], '#171717', `${color}`)
    assert.equal(tokens['--popover'], '#171717', `${color}`)
    // Orca dark #ffffff12, #ffffff26 and #ffffff24 over #171717.
    assert.equal(tokens['--border'], '#272727', `${color}`)
    assert.equal(tokens['--input'], '#3a3a3a', `${color}`)
    assert.equal(tokens['--floating-border'], '#383838', `${color}`)
  }
})

test('a color changes exactly the 16 color tokens, with the expected values', () => {
  const base = tokensOf(buildAppearance(null).app)
  const tokens = tokensOf(buildAppearance('#320d9e').app)
  const changed = Object.fromEntries(
    Object.keys(tokens)
      .filter((token) => tokens[token] !== base[token])
      .map((token) => [token, tokens[token]])
  )
  for (const token of Object.keys(base)) {
    assert.ok(token in tokens, token)
  }
  assert.deepEqual(changed, {
    '--sidebar-border': '#320d9e',
    '--worktree-sidebar': '#2c214d',
    '--worktree-sidebar-accent': '#372c56',
    '--worktree-sidebar-border': '#320d9e',
    '--worktree-sidebar-section-divider': '#4a4066',
    '--worktree-sidebar-ring': '#746c8a',
    '--split-divider': '#320d9e',
    '--split-divider-hover': '#654ab6',
    '--tab-bar': '#320d9e',
    // A little lighter than the sidebar shade: the active tab needs room for its tint.
    '--tab-inactive': '#372c56',
    '--tab-inactive-foreground': '#c3c0cc',
    '--tab-active': '#15111f',
    '--tab-active-foreground': '#ffffff',
    '--tab-active-indicator': '#846ec5',
    '--worktree-sidebar-active': '#402f72',
    '--worktree-sidebar-active-border': '#320d9e'
  })
})

test('every text and surface pair that Orca checks has a contrast of at least 4.5', () => {
  const pairs = [
    ['--tab-inactive', '--tab-inactive-foreground'],
    ['--tab-inactive', '--tab-active-foreground'],
    ['--tab-active', '--tab-active-foreground'],
    ['--worktree-sidebar-active', '--worktree-sidebar-foreground']
  ]
  for (const color of [...PRESETS.map((preset) => preset.hex), '#ffff00', '#777777', '#ffffff', '#000000']) {
    const tokens = tokensOf(buildAppearance(color).app)
    for (const [surface, text] of pairs) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${color} ${surface} ${text}`)
    }
  }
})

test('the frame surface is the color mixed about 30% over #2a2a2a, and no color keeps the base', () => {
  const tokens = tokensOf(buildAppearance('#9b1c31').app)
  // #9b1c31 30% over #2a2a2a.
  assert.equal(tokens['--worktree-sidebar'], mix('#2a2a2a', '#9b1c31', 0.3))
  assert.equal(tokens['--worktree-sidebar'], '#4c262c')
  const base = tokensOf(buildAppearance(null).app)
  assert.equal(base['--worktree-sidebar'], '#2a2a2a')
  assert.equal(base['--worktree-sidebar-foreground'], '#f0f0f0')
  assert.equal(base['--worktree-sidebar-accent'], '#353535')
  assert.equal(base['--worktree-sidebar-ring'], '#737373')
  assert.equal(base['--worktree-sidebar-active'], undefined)
})

test('the frame text, the active card, the ring and the status bar text stay readable', () => {
  for (const color of [...PRESETS.map((preset) => preset.hex), '#ffff00', '#000080']) {
    const tokens = tokensOf(buildAppearance(color).app)
    const surface = tokens['--worktree-sidebar']
    const ink = tokens['--worktree-sidebar-foreground']
    for (const [value, against, minimum, name] of [
      [ink, surface, 4.5, 'foreground on surface'],
      [tokens['--worktree-sidebar-active'], ink, 4.5, 'active against foreground'],
      [tokens['--worktree-sidebar-accent'], tokens['--worktree-sidebar-accent-foreground'], 4.5, 'accent'],
      [tokens['--worktree-sidebar-ring'], surface, 2, 'ring against surface'],
      [tokens['--foreground'], surface, 4.5, 'status bar text'],
      [tokens['--muted-foreground'], surface, 4.5, 'muted status bar text']
    ] as const) {
      assert.ok(contrast(value, against) >= minimum, `${color} ${name}`)
    }
    assert.ok(contrast(tokens['--worktree-sidebar-active'], surface) > 1.1, `${color} active card shows`)
  }
})

test('every frame token is a fixed hex color for the presets, #ffff00 and #000080', () => {
  for (const color of [...PRESETS.map((preset) => preset.hex), '#ffff00', '#000080']) {
    for (const [token, value] of Object.entries(tokensOf(buildAppearance(color).app))) {
      assert.match(value, HEX, `${color} ${token}`)
    }
  }
})

test('the inactive tabs of a preset have the sidebar shade and the active tab a darker one, with white text and a light line of the color (D24, D42)', () => {
  for (const color of PRESETS.map((preset) => preset.hex)) {
    const tokens = tokensOf(buildAppearance(color).app)
    assert.equal(tokens['--tab-bar'], color, `${color} tab bar`)
    // Crimson is so dark that its inactive tabs are 1% lighter, which leaves room for the tint below.
    const inactive = mix(tokens['--worktree-sidebar'], '#ffffff', color === '#8b2b42' ? 0.01 : 0)
    assert.equal(tokens['--tab-inactive'], inactive, `${color} inactive tab`)
    assert.ok(contrast(tokens['--tab-active'], tokens['--tab-inactive']) >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${color} fill contrast`)
    assert.ok(contrast(tokens['--tab-active'], '#ffffff') > contrast(tokens['--tab-inactive'], '#ffffff'), `${color} active tab darker`)
    assert.ok(oklabDistance(tokens['--tab-active'], tokens['--background']) >= ACTIVE_TAB_PANE_STEP, `${color} not the pane color`)
    assert.equal(tokens['--tab-active-foreground'], '#ffffff', `${color} active text`)
    assert.ok(contrast(tokens['--tab-active'], tokens['--tab-active-foreground']) >= 4.5, `${color} active text`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= 3, `${color} line`)
    // The line is a light shade of the color: lighter than the color, at least 40% toward white.
    assert.ok(contrast(tokens['--tab-active-indicator'], '#ffffff') < contrast(color, '#ffffff'), `${color} line`)
    assert.notEqual(tokens['--tab-inactive-foreground'], tokens['--tab-active-foreground'], `${color} dimmed text`)
  }
  // Indigo keeps 3 to 1 on its active tab already at 40% toward white.
  assert.equal(tokensOf(buildAppearance('#44419a').app)['--tab-active-indicator'], mix('#44419a', '#ffffff', 0.4))
  // A very dark custom color gets a shade that differs from the inactive tab by the D29 floor,
  // and the line steps up until it shows.
  const navy = tokensOf(buildAppearance('#000080').app)
  assert.ok(contrast(navy['--tab-active'], navy['--tab-inactive']) >= ACTIVE_TAB_MIN_FILL_CONTRAST)
  assert.ok(contrast(navy['--tab-active-indicator'], navy['--tab-active']) >= 3)
})

test('a very pale color gets the dark tabs of a bright color too, and every pair passes (D42)', () => {
  for (const color of ['#ffff00', '#ffffff']) {
    const tokens = tokensOf(buildAppearance(color).app)
    assert.equal(tokens['--tab-bar'], color)
    assert.equal(tokens['--tab-inactive'], tokens['--worktree-sidebar'], color)
    assert.equal(tokens['--tab-active-foreground'], '#ffffff', color)
    // The tint of the sidebar is weaker than 30%, so its muted text keeps 4.5.
    assert.ok(contrast(mix('#2a2a2a', color, 0.3), tokens['--muted-foreground']) < 4.5, color)
    assert.ok(contrast(tokens['--worktree-sidebar'], tokens['--muted-foreground']) >= 4.5, color)
    assert.ok(contrast(tokens['--tab-inactive'], tokens['--tab-active-foreground']) >= 4.5, color)
    assert.ok(contrast(tokens['--tab-active'], tokens['--tab-active-foreground']) >= 4.5, color)
  }
})

test('a color gets the sidebar shade as inactive tab and a darker active tab, bright or not (D42)', () => {
  // #f8c85d and #8c6c3e (white text fits it) are the colors of the owner's screenshots.
  for (const [color, inactive, active] of [
    ['#f8c85d', '#474031', '#2a261e'],
    ['#fe640b', '#5d3823', '#362217'],
    ['#8c6c3e', '#473e30', '#29241d']
  ]) {
    const tokens = tokensOf(buildAppearance(color).app)
    assert.equal(tokens['--tab-bar'], color, color)
    assert.equal(tokens['--tab-inactive'], inactive, color)
    assert.equal(tokens['--worktree-sidebar'], inactive, color)
    assert.equal(tokens['--tab-active'], active, color)
    assert.equal(tokens['--tab-active-foreground'], '#ffffff', color)
    assert.ok(contrast(active, inactive) >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${color} fill contrast`)
    assert.ok(contrast(active, '#ffffff') > contrast(inactive, '#ffffff'), `${color} darker than the inactive tab`)
    assert.ok(contrast(tokens['--tab-active-indicator'], active) >= 3, `${color} line`)
    // The gray that Orca paints on the selected tab.
    assert.ok(contrast(active, '#acacac') >= 4.5, `${color} gray icons`)
  }
})

// ---------------------------------------------------------------------------------------------
// Light theme (D26).

/** A 53-bit hash of a text (cyrb53), to compare the dark output with the one before D26. */
function hashOf(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

/**
 * The hash of `app + '\n' + terminal` of the dark output before D26 (commit 68e2cd8), for no
 * color, the 8 presets, the calm color Tint 1.1.0 to 1.3.0 applied for each of its 60 library colors,
 * and 7 custom colors. Every color has the hash of its D42 tabs: the inactive tabs in the sidebar
 * shade and a darker active tab.
 */
const DARK_BEFORE: readonly (readonly [string, string])[] = [
  ['none', '1d1c30d5e3a3e7'], // none
  ['#44419a', '08968f034bfd67'], // Preset Indigo
  ['#1a6e9c', '0b55c78f7e74f0'], // Preset Ocean
  ['#2b6a3a', '179640da7733f2'], // Preset Forest
  ['#753c86', '0709178934dfba'], // Preset Plum
  ['#a3431b', '1fc2b173027ebc'], // Preset Rust
  ['#8b2b42', '07fca7d095a5a8'], // Preset Crimson
  ['#0b6e6e', '1142f9096bb83e'], // Preset Teal
  ['#8a6d0b', '02af164a3b4dee'], // Preset Gold
  ['#6c50a3', '069a113f4dacd9'], // Catppuccin Mauve
  ['#9f3e44', '1179814085f1a8'], // Catppuccin Red
  ['#9d451d', '1d6030fa9e8f88'], // Catppuccin Peach
  ['#347426', '084f831f617400'], // Catppuccin Green
  ['#006787', '04391d7955dbf3'], // Catppuccin Sapphire
  ['#3860ac', '0ac6d0fc5fdf40'], // Catppuccin Blue
  ['#8b2d25', '0d1de8bacbb6e9'], // Gruvbox Red
  ['#55660c', '04b9f485825e7b'], // Gruvbox Green
  ['#076678', '1a9dd708b6048d'], // Gruvbox Blue
  ['#8f3f71', '1e949d566bfd75'], // Gruvbox Purple
  ['#38714f', '11105a1ad60766'], // Gruvbox Aqua
  ['#9e4323', '0e82850d8e8d78'], // Gruvbox Orange
  ['#356c7a', '0dbd92b50b993f'], // Nord Frost
  ['#43658f', '0229a542ab7a6f'], // Nord Blue
  ['#9b414c', '17edc9d42ee33f'], // Nord Red
  ['#914e39', '131bc5be6b1881'], // Nord Orange
  ['#546c3e', '005270f854f239'], // Nord Green
  ['#814979', '113452bc3f3b71'], // Nord Purple
  ['#714ea0', '1a3e346c5d2d21'], // Dracula Purple
  ['#954071', '1fb4bc81f94c63'], // Dracula Pink
  ['#a03f3d', '136aa16f199f3e'], // Dracula Red
  ['#995011', '0d57db8a9692cb'], // Dracula Orange
  ['#1c7635', '12d4a75a74d874'], // Dracula Green
  ['#006a7b', '079aca0a6af6ac'], // Dracula Cyan
  ['#2e62ab', '1706a016224e9e'], // Tokyo Night Blue
  ['#006c91', '0c3556b1c1af09'], // Tokyo Night Cyan
  ['#6e4fa1', '1fc571a98ced8a'], // Tokyo Night Magenta
  ['#9e3e50', '033ac424e8306d'], // Tokyo Night Red
  ['#954d00', '1c3814aaec6a57'], // Tokyo Night Orange
  ['#516d32', '03287067139953'], // Tokyo Night Green
  ['#93465d', '044b2bb98f964f'], // Rosé Pine Love
  ['#8b6400', '0b35e43d54a5d5'], // Rosé Pine Gold
  ['#9c666b', '043cabf61db853'], // Rosé Pine Rose
  ['#1c5979', '09486c070bf627'], // Rosé Pine Pine
  ['#277676', '0c4becd95f4596'], // Rosé Pine Foam
  ['#715391', '0ef815df461ef0'], // Rosé Pine Iris
  ['#9c4d11', '07a7267370f3c4'], // Solarized Orange
  ['#99383f', '13060d41ec76c2'], // Solarized Red
  ['#993e65', '04a943d1a18a59'], // Solarized Magenta
  ['#5558a9', '0743900e83e9bc'], // Solarized Violet
  ['#0068a5', '0b7e26fb514e4f'], // Solarized Blue
  ['#00726b', '119818642f11ca'], // Solarized Cyan
  ['#a04036', '07e62f290a1b0e'], // One Dark Red
  ['#2c752c', '1c756e5cbb1c31'], // One Dark Green
  ['#964c0f', '0c2b8aefe4b811'], // One Dark Orange
  ['#3b5fac', '099c2f37e89a39'], // One Dark Blue
  ['#8a4487', '015e08493472ad'], // One Dark Purple
  ['#00707d', '15147a57798acf'], // One Dark Cyan
  ['#9f3f3b', '108d28a182bb40'], // Everforest Red
  ['#9b4802', '1d1d231dd515ac'], // Everforest Orange
  ['#4d6c18', '065931c4f2aeeb'], // Everforest Green
  ['#007552', '198d020cb2f77f'], // Everforest Aqua
  ['#006b98', '01323b4a112cb8'], // Everforest Blue
  ['#924179', '0a1a69d0ed95c0'], // Everforest Purple
  ['#476394', '01bfa57b1e0f0c'], // Kanagawa Crystal Blue
  ['#624c83', '052e5150158deb'], // Kanagawa Oni Violet
  ['#90466e', '1cf1538264b5bd'], // Kanagawa Sakura Pink
  ['#9c3d3a', '15b9e1149bb8c0'], // Kanagawa Autumn Red
  ['#546c32', '18021231ce36af'], // Kanagawa Autumn Green
  ['#944e00', '0d280fd2b4ded8'], // Kanagawa Surimi Orange
  ['#ffff00', '1431931f0bb103'], // custom
  ['#cba6f7', '1f98ffd6de6293'], // custom
  ['#ffffff', '1154311519e2d6'], // custom
  ['#777777', '1ca62578635dac'], // custom
  ['#000000', '1551c3184c2ed4'], // custom
  ['#000080', '0ce96597ea226a'], // custom
  ['#123456', '035421dfc433ce'], // custom
]

test('the dark output is byte for byte the output before the light theme, but for the D42 tabs (D26)', () => {
  assert.equal(DARK_BEFORE.length, 76)
  for (const [color, hash] of DARK_BEFORE) {
    const value = color === 'none' ? null : color
    for (const appearance of [buildAppearance(value), buildAppearance(value, 'dark')]) {
      assert.equal(hashOf(`${appearance.app}\n${appearance.terminal}`), hash, color)
    }
  }
})

/**
 * The hash of the applied hex and the light app theme (`hex + '\n' + app` of each color, joined by a
 * line break) of the 8 presets and of each palette, before D42 (commit 7e3659d), for the 61 colors that
 * D43 keeps.
 */
const LIGHT_69: readonly (readonly [string, string])[] = [
  ['Presets', '080ca90f55f9c5'],
  ['Catppuccin', '13f083e4f80286'],
  ['Gruvbox', '060e11366d0544'],
  ['Nord', '11b65c5b39121a'],
  ['Dracula', '18287fb15d3055'],
  ['Tokyo Night', '09651bac20891f'],
  ['Rosé Pine', '07a0ee9b469a40'],
  ['Solarized', '0cebc2a285b75a'],
  ['One Dark', '1b403a4d801b3f'],
  ['Everforest', '0b3d25ecb7a3be'],
  ['Kanagawa', '0099a76fad6e43'],
  ['Tomorrow', '1e73265de63b17'],
  ['Iceberg', '0fa3718c919455'],
  ['Oceanic Next', '1a888942489a53'],
  ['Ocean Blue Serenity', '0b171a0cf14205'],
  ['Fiery Red Sunset', '0d0f5f7c6902c0'],
  ['Purple Raindrops', '139e617be00719'],
  ['Fresh Greens', '1ac69c92aa36db']
]

test('the tab bar, the applied hex and the light output of the 8 presets and 61 library colors did not change with D42 and D43', () => {
  assert.deepEqual(LIGHT_69.map(([name]) => name), ['Presets', ...PALETTES])
  for (const [name, hash] of LIGHT_69) {
    const colors =
      name === 'Presets'
        ? PRESETS.map((preset) => preset.hex)
        : windowLibrary().filter((color) => color.palette === name).map((color) => color.applied)
    assert.equal(hashOf(colors.map((hex) => `${hex}\n${appearanceOf(hex, 'light').app}`).join('\n')), hash, name)
    for (const hex of colors) {
      assert.equal(tokensOf(appearanceOf(hex, 'dark').app)['--tab-bar'], hex, `${name} ${hex}`)
    }
  }
})

test('the light base theme is Orca light: base light, white pane, dark text, Tango Light terminal', () => {
  const { app, terminal } = buildAppearance(null, 'light')
  const parsed = parse(app)
  assert.equal(parsed.schemaVersion, 1)
  assert.equal(parsed.base, 'light')
  assert.equal('background' in parsed, false)
  const tokens = parsed.tokens as Record<string, string>
  assert.deepEqual(Object.keys(tokens).sort(), Object.keys(tokensOf(buildAppearance(null).app)).sort())
  assert.equal(tokens['--background'], '#ffffff')
  assert.equal(tokens['--foreground'], '#0a0a0a')
  assert.equal(tokens['--card'], '#ffffff')
  assert.equal(tokens['--muted-foreground'], '#696969')
  assert.equal(tokens['--border'], '#e5e5e5')
  assert.equal(tokens['--worktree-sidebar'], '#f5f5f5')
  assert.equal(tokens['--worktree-sidebar-foreground'], '#0a0a0a')
  assert.equal(tokens['--worktree-sidebar-accent'], '#eaeaea')
  assert.equal(tokens['--split-divider'], '#868690')
  // Orca light #00000024 and #00000012 over #ffffff.
  assert.equal(tokens['--floating-border'], '#dbdbdb')
  assert.equal(tokens['--menu-separator'], '#ededed')
  assert.equal(tokens['--tab-bar'], undefined)
  for (const [token, value] of Object.entries(tokens)) {
    assert.match(value, HEX, token)
  }
  const term = parse(terminal)
  assert.equal(term.schemaVersion, 1)
  assert.equal(term.mode, 'light')
  const colors = term.terminal as Record<string, string>
  assert.equal(colors.background, '#ffffff')
  assert.equal(colors.foreground, '#2e3434')
  assert.equal(colors.red, '#cc0000')
  for (const key of ['background', 'foreground', ...ANSI]) {
    assert.match(colors[key], HEX, key)
  }
})

test('a light theme has base light, a light terminal, the same for every color, and fixed hex colors', () => {
  for (const color of [null, '#123456', '#ffff00', '#000080', '#ffffff', '#000000', ...PRESETS.map((preset) => preset.hex)]) {
    const { app, terminal } = buildAppearance(color, 'light')
    assert.equal(parse(app).base, 'light', `${color}`)
    assert.equal(parse(terminal).mode, 'light', `${color}`)
    assert.equal(terminal, buildAppearance(null, 'light').terminal, `${color}`)
    for (const [token, value] of Object.entries(tokensOf(app))) {
      assert.match(value, HEX, `${color} ${token}`)
    }
    assert.ok(new TextEncoder().encode(app).length < 16384)
  }
})

/** The light tokens of Preset Indigo `#44419a` that differ from the light base theme. */
const LIGHT_INDIGO = {
  '--sidebar-border': '#8385d2',
  '--worktree-sidebar': '#d7dbff',
  '--worktree-sidebar-accent': '#ced2f5',
  '--worktree-sidebar-border': '#8385d2',
  '--worktree-sidebar-section-divider': '#babedd',
  '--worktree-sidebar-ring': '#8e91a8',
  '--split-divider': '#8385d2',
  '--split-divider-hover': '#44419a',
  '--tab-bar': '#b7bdff',
  '--tab-inactive': '#b7bdff',
  '--tab-inactive-foreground': '#37394d',
  '--tab-active': '#ffffff',
  '--tab-active-foreground': '#0a0a0a',
  '--tab-active-indicator': '#44419a',
  '--worktree-sidebar-active': '#babceb',
  '--worktree-sidebar-active-border': '#7f7fc2'
}

test('a light color frame: the pale tab bar, a lighter tinted surface, a white active tab, dark text (D26, D30)', () => {
  const tokens = tokensOf(buildAppearance('#44419a', 'light').app)
  const frame = lightFrameColor('#44419a')
  assert.equal(tokens['--tab-bar'], frame)
  assert.equal(tokens['--tab-inactive'], frame)
  assert.equal(tokens['--worktree-sidebar'], mix('#ffffff', frame, LIGHT_SURFACE_MIX))
  assert.equal(tokens['--tab-active'], tokens['--background'])
  assert.equal(tokens['--tab-active-foreground'], '#0a0a0a')
  assert.equal(tokens['--tab-active-indicator'], '#44419a')
  assert.equal(tokens['--worktree-sidebar-active'], mix(tokens['--worktree-sidebar'], '#44419a', LIGHT_ACTIVE_CARD_MIX))
  assert.equal(tokens['--worktree-sidebar-active-border'], mix(tokens['--worktree-sidebar'], '#44419a', LIGHT_ACTIVE_BORDER_MIX))
  assert.equal(tokens['--split-divider'], mix(frame, '#44419a', LIGHT_LINE_MIX))
  assert.equal(tokens['--background'], '#ffffff')
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(tokens).filter(([token, value]) => value !== tokensOf(buildAppearance(null, 'light').app)[token])
    ),
    LIGHT_INDIGO
  )
})

test('a tuned light frame replaces lightFrameColor in light mode only', () => {
  const tuned = tokensOf(buildAppearance('#44419a', 'light', '#d0d0f0').app)
  assert.equal(tuned['--tab-bar'], '#d0d0f0')
  assert.equal(tuned['--tab-inactive'], '#d0d0f0')
  assert.equal(buildAppearance('#44419a', 'dark').app, buildAppearance('#44419a').app)
})

test('light: every checked pair at 4.5, a white active tab, its line at 4, for a spread of custom colors (D26, D40)', () => {
  const pairs = [
    ['--tab-inactive', '--tab-inactive-foreground'],
    ['--tab-inactive', '--tab-active-foreground'],
    ['--tab-active', '--tab-active-foreground'],
    ['--worktree-sidebar', '--worktree-sidebar-foreground'],
    ['--worktree-sidebar-active', '--worktree-sidebar-foreground'],
    ['--worktree-sidebar-accent', '--worktree-sidebar-accent-foreground']
  ]
  // 6 steps of each channel: 216 colors from black to white.
  const steps = ['00', '33', '66', '99', 'cc', 'ff']
  const spread = steps.flatMap((red) => steps.flatMap((green) => steps.map((blue) => `#${red}${green}${blue}`)))
  for (const color of [...PRESETS.map((preset) => preset.hex), ...spread, '#777777', '#000080', '#cba6f7']) {
    const tokens = tokensOf(buildAppearance(color, 'light').app)
    for (const [surface, text] of pairs) {
      assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${color} ${surface} ${text}`)
    }
    assert.equal(tokens['--tab-active'], '#ffffff', `${color} white active tab`)
    assert.ok(toOklch(tokens['--tab-active'])[0] > toOklch(tokens['--tab-inactive'])[0], `${color} active tab lighter`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= LIGHT_MIN_INDICATOR_CONTRAST, `${color} line`)
    assert.ok(contrast(tokens['--foreground'], tokens['--worktree-sidebar']) >= 4.5, `${color} status bar text`)
    assert.ok(contrast(tokens['--muted-foreground'], tokens['--worktree-sidebar']) >= 3, `${color} muted status bar text`)
    assert.ok(contrast(tokens['--worktree-sidebar-ring'], tokens['--worktree-sidebar']) >= 2, `${color} ring`)
    assert.ok(contrast(tokens['--worktree-sidebar-active'], tokens['--worktree-sidebar']) > 1.1, `${color} active card shows`)
  }
})

test('blendAppearance mixes each changed token in OKLCH, keeps the rest and is exact at 1 (D36)', () => {
  for (const mode of ['dark', 'light'] as const) {
    const from = buildAppearance('#44419a', mode)
    const to = buildAppearance('#ff6600', mode)
    assert.equal(blendAppearance(from, to, 1), to)
    const half = blendAppearance(from, to, 0.5)
    assert.equal(half.terminal, to.terminal)
    const parse = (app: string) => JSON.parse(app) as { schemaVersion: number; base: string; tokens: Record<string, string> }
    const [a, b, mid] = [from, to, half].map((appearance) => parse(appearance.app))
    assert.equal(mid.base, mode)
    assert.deepEqual(Object.keys(mid.tokens), Object.keys(b.tokens))
    let changed = 0
    // Dark: the active tab may leave the mix to stay clear of the inactive tabs (the next test).
    const moved = mode === 'dark' ? ['--tab-active'] : []
    for (const [name, value] of Object.entries(b.tokens)) {
      if (!moved.includes(name)) {
        assert.equal(mid.tokens[name], mixOklch(a.tokens[name], value, 0.5), `${mode} ${name}`)
      }
      assert.match(mid.tokens[name], /^#[0-9a-f]{6}$/)
      changed += a.tokens[name] === value ? 0 : 1
    }
    assert.ok(changed > 3, `${mode}: the frame tokens change`)
  }
  // Two modes never blend: the new theme at once.
  const dark = buildAppearance('#44419a', 'dark')
  const light = buildAppearance('#ff6600', 'light')
  assert.equal(blendAppearance(dark, light, 0.5), light)
})

test('blendAppearance keeps each tab text readable and the active tab clear on the way to a bright color (D38, D42)', () => {
  const pairs = [
    ['--tab-inactive', '--tab-inactive-foreground'],
    ['--tab-inactive', '--tab-active-foreground'],
    ['--tab-active', '--tab-active-foreground'],
    ['--worktree-sidebar-active', '--worktree-sidebar-foreground']
  ]
  const [white, bright] = [buildAppearance('#8839ef'), buildAppearance('#fe640b')]
  for (const [from, to] of [[white, bright], [bright, white]]) {
    for (let percent = 5; percent < 100; percent += 5) {
      const tokens = tokensOf(blendAppearance(from, to, percent / 100).app)
      for (const [surface, text] of pairs) {
        assert.ok(contrast(tokens[surface], tokens[text]) >= 4.5, `${percent}% ${surface} ${tokens[surface]} ${text} ${tokens[text]}`)
      }
      assert.equal(tokens['--tab-active-foreground'], '#ffffff', `${percent}% white text`)
      assert.ok(contrast(tokens['--tab-active'], tokens['--tab-inactive']) >= ACTIVE_TAB_MIN_FILL_CONTRAST, `${percent}% fill`)
      // The frame itself is still the plain mix.
      assert.equal(tokens['--tab-bar'], mixOklch(tokensOf(from.app)['--tab-bar'], tokensOf(to.app)['--tab-bar'], percent / 100))
    }
  }
  // A fade between two colors with white text that needs no help is the plain mix.
  const [indigo, ocean] = [buildAppearance('#44419a'), buildAppearance('#1a6e9c')]
  const half = tokensOf(blendAppearance(indigo, ocean, 0.5).app)
  for (const [name, value] of Object.entries(tokensOf(ocean.app))) {
    if (name !== '--tab-active') {
      assert.equal(half[name], mixOklch(tokensOf(indigo.app)[name], value, 0.5), name)
    }
  }
})
