import { assert, test } from 'orca/testing'
import { PRESETS, contrast, mix } from './colors'
import { buildAppearance } from './theme'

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
    '--tab-inactive': '#320d9e',
    '--tab-inactive-foreground': '#c2b6e2',
    '--tab-active': '#2c214d',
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
      [tokens['--muted-foreground'], surface, 3, 'muted status bar text']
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

test('the active tab is the dark tinted frame surface with white text and a light line of the color (D24)', () => {
  for (const color of PRESETS.map((preset) => preset.hex)) {
    const tokens = tokensOf(buildAppearance(color).app)
    assert.equal(tokens['--tab-active'], tokens['--worktree-sidebar'], `${color} active tab`)
    assert.notEqual(tokens['--tab-active'], tokens['--background'], `${color} not the pane color`)
    assert.equal(tokens['--tab-active-foreground'], '#ffffff', `${color} active text`)
    assert.ok(contrast(tokens['--tab-active'], tokens['--tab-active-foreground']) >= 4.5, `${color} active text`)
    assert.ok(contrast(tokens['--tab-active-indicator'], tokens['--tab-active']) >= 3, `${color} line`)
    // The line is a light shade of the color: lighter than the color, at least 40% toward white.
    assert.ok(contrast(tokens['--tab-active-indicator'], '#ffffff') < contrast(color, '#ffffff'), `${color} line`)
    // Inactive tabs keep the brighter frame color and their dimmed text.
    assert.equal(tokens['--tab-inactive'], color, `${color} inactive tab`)
    assert.ok(contrast(tokens['--tab-active'], '#ffffff') > contrast(color, '#ffffff'), `${color} active tab darker`)
    assert.notEqual(tokens['--tab-inactive-foreground'], tokens['--tab-active-foreground'], `${color} dimmed text`)
  }
  // Indigo keeps 3 to 1 on its tinted surface already at 40% toward white.
  assert.equal(tokensOf(buildAppearance('#44419a').app)['--tab-active-indicator'], mix('#44419a', '#ffffff', 0.4))
  // A very dark custom color still gets the tinted surface, and the line steps up until it shows.
  const navy = tokensOf(buildAppearance('#000080').app)
  assert.equal(navy['--tab-active'], navy['--worktree-sidebar'])
  assert.ok(contrast(navy['--tab-active-indicator'], navy['--tab-active']) >= 3)
})

test('a pale color that cannot keep white text keeps the old active tab (D22), and every pair passes', () => {
  for (const color of ['#ffff00', '#cba6f7', '#ffffff']) {
    const tokens = tokensOf(buildAppearance(color).app)
    assert.equal(tokens['--tab-active-foreground'], '#000000', color)
    assert.equal(tokens['--tab-active-indicator'], '#000000', color)
    assert.notEqual(tokens['--tab-active'], tokens['--background'], color)
    assert.notEqual(tokens['--tab-active'], tokens['--worktree-sidebar'], color)
    assert.ok(contrast(tokens['--tab-inactive'], tokens['--tab-active-foreground']) >= 4.5, color)
    assert.ok(contrast(tokens['--tab-active'], tokens['--tab-active-foreground']) >= 4.5, color)
  }
})
