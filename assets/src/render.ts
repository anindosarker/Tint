// Writes the mock pages of the store and README pictures, with every color from the plugin's code:
// the window themes from `appearanceOf` (`buildAppearance` with the tuned light frames), the fade of
// the demo from `blendAppearance`. The panel page runs src/panel.ts itself, on a stand-in for Orca
// that answers with the state of a made-up workspace.
//   node assets/src/render.ts <out dir>
// writes cover.html, window.html, panel-dark.html and panel-light.html to <out dir>, never into the
// repo. Then `node assets/src/capture.mjs <out dir> <playwright-core folder>` takes the pictures.
// The names are made up: no real workspace, repo or path.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { join, resolve } from 'node:path'

// src/ imports its modules without the extension, which Node does not resolve by itself.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\.?\/.*(?<!\.[cm]?[jt]s)$/.test(specifier) ? `${specifier}.ts` : specifier, context)
})
const { DEFAULT_FAVORITES, PRESETS } = await import('../../src/colors.ts')
const { appearanceOf, colorNameOf, fullName, windowLibrary } = await import('../../src/palettes.ts')
const { blendAppearance } = await import('../../src/theme.ts')

const out = process.argv[2]
if (!out) {
  throw new Error('Usage: node assets/src/render.ts <out dir>')
}
mkdirSync(out, { recursive: true })
const here = import.meta.dirname

type Tokens = Record<string, string>
type Mode = 'dark' | 'light'
const tokensOf = (appearance: { app: string }): Tokens => (JSON.parse(appearance.app) as { tokens: Tokens }).tokens

/** The applied color of a preset or library color, by its name. */
function hexOf(name: string): string {
  const hex =
    PRESETS.find((preset) => preset.name === name)?.hex ?? windowLibrary().find((color) => fullName(color) === name)?.applied
  if (!hex) {
    throw new Error(`No preset or library color is named ${name}`)
  }
  return hex
}
const colored = (name: string) => {
  const hex = hexOf(name)
  return {
    hex,
    name: colorNameOf(hex, DEFAULT_FAVORITES) ?? hex,
    dark: tokensOf(appearanceOf(hex, 'dark')),
    light: tokensOf(appearanceOf(hex, 'light'))
  }
}

/** The mock workspaces, in sidebar order; the pictures of one window show the last one. */
const workspaces = [
  { title: 'api-refactor', sub: 'Rewrite the request layer', ...colored('One Dark Blue') },
  { title: 'fix-login', sub: 'Session timeout bug', ...colored('Gruvbox Orange') },
  { title: 'docs-update', sub: 'Getting started guide', ...colored('Fresh Greens Forest') },
  { title: 'new-feature', sub: 'Settings page', ...colored('Catppuccin Mauve') }
]
/** The in-between themes of each switch of the demo, from a workspace to the next one (D36). */
const FADE_FRAMES = 4
const fades = workspaces.map((from, index) => {
  const to = workspaces[(index + 1) % workspaces.length]
  return Array.from({ length: FADE_FRAMES }, (_, step) =>
    tokensOf(blendAppearance(appearanceOf(from.hex), appearanceOf(to.hex), (step + 1) / (FADE_FRAMES + 1)))
  )
})
const cover = ['Forest', 'Crimson', 'Indigo'].map(colored)

const data = {
  workspaces,
  fades,
  cover,
  swatches: PRESETS.map((preset) => preset.hex),
  icon: `data:image/png;base64,${readFileSync(join(here, '../icon.png')).toString('base64')}`
}
for (const page of ['cover.html', 'window.html']) {
  const template = readFileSync(join(here, page), 'utf8')
  writeFileSync(join(out, page), template.replace('/*DATA*/', () => `const TINT = ${JSON.stringify(data)}`))
}

/**
 * The modules of the panel as an import map of `data:` URLs, because a `file:` page cannot import
 * other files.
 */
const imports = Object.fromEntries(
  ['colors', 'palettes', 'theme', 'panel-view', 'panel'].map((name) => {
    const source = stripTypeScriptTypes(readFileSync(join(here, `../../src/${name}.ts`), 'utf8'))
    const js = source.replace(/(from\s*)'\.\/([\w-]+)'/g, "$1'tint/$2'")
    return [`tint/${name}`, `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`]
  })
)

/** The panel page: Orca gives it the `--orca-*` variables of the active theme. */
function panelPage(mode: Mode): string {
  const { hex, name, title } = workspaces[workspaces.length - 1]
  const tokens = tokensOf(appearanceOf(hex, mode))
  const vars =
    Object.entries(tokens)
      .map(([key, value]) => `--orca-${key.slice(2)}:${value};`)
      .join('') +
    `--orca-font-sans:-apple-system,"SF Pro Text","Helvetica Neue",Arial,sans-serif;--orca-font-mono:"SF Mono",Menlo,monospace;--orca-destructive:${mode === 'light' ? '#dc2626' : '#f87171'};`
  const tint = { workspaceId: 'ws-1', workspaceName: title, color: hex, colorName: name, favorites: DEFAULT_FAVORITES, mode }
  return `<!doctype html><html class="${mode}"><head><meta charset="utf-8"><title>Tint panel</title><style>:root{color-scheme:${mode};${vars}}</style>
<script type="importmap">${JSON.stringify({ imports })}</script></head><body>
<script>window.orca = { on() {}, plugin: { on() {}, request: async () => (${JSON.stringify(tint)}) } }</script>
<script type="module">import 'tint/panel'</script></body></html>`
}
for (const mode of ['dark', 'light'] as const) {
  writeFileSync(join(out, `panel-${mode}.html`), panelPage(mode))
}
console.log(`${windowLibrary().length} library colors; pages in ${resolve(out)}`)
