// Renders the Tint panel markup (src/panel-view.ts) with fake state to a standalone HTML page (assets/src/panel.html).
// Run on a copy of src/ whose relative imports carry the .ts extension: node render-panel.ts '#6c50a3' 'Catppuccin Mauve' 340 > panel.html
import { CSS, INITIAL, markup } from './panel-view.ts'
import { DEFAULT_FAVORITES } from './colors.ts'
import { buildAppearance } from './theme.ts'
const [color, name, width] = [process.argv[2], process.argv[3], process.argv[4] ?? '340']
const t = JSON.parse(buildAppearance(null).app).tokens
const vars = Object.entries(t).map(([k, v]) => `--orca-${k.slice(2)}:${v};`).join('') +
  `--orca-font-sans:-apple-system,"SF Pro Text","Helvetica Neue",Arial,sans-serif;--orca-font-mono:"SF Mono",Menlo,monospace;--orca-destructive:#f87171;`
const state = { ...INITIAL, tint: { workspaceId: 'ws-1', workspaceName: 'new-feature', color, colorName: name, favorites: DEFAULT_FAVORITES } }
const html = `<!doctype html><html><head><meta charset="utf-8"><style>:root{${vars}}html,body{margin:0;background:${t['--background']};color:${t['--foreground']};font-family:var(--orca-font-sans);width:${width}px}</style><style>${CSS}</style></head><body><div id="root">${markup(state)}</div>
<script>document.querySelectorAll('[data-swatch]').forEach(e=>e.style.backgroundColor=e.dataset.swatch);document.querySelectorAll('[data-ink]').forEach(e=>e.style.color=e.dataset.ink)</script></body></html>`
process.stdout.write(html)
