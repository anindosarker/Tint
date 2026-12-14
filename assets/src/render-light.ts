// Renders the light-mode store screenshot page (D27): a mock Orca window in Orca light, tinted by
// Tint's light theme (appearanceOf(color, 'light')), with the Tint panel in the right sidebar on
// Orca's light theme variables. The tab bar is drawn as Orca 1.4.310 paints it: rounded pills
// filled with --tab-active and --tab-inactive on --tab-bar, no indicator line.
// Run on a copy of src/ whose relative imports carry the .ts extension:
//   node render-light.ts '#6c50a3' 'Catppuccin Mauve' > window-light.html
// then take a 1600x1000 headless Chrome screenshot of window-light.html.
import { CSS, INITIAL, markup } from './panel-view.ts'
import { DEFAULT_FAVORITES } from './colors.ts'
import { appearanceOf } from './palettes.ts'

const [color, name] = [process.argv[2] ?? '#6c50a3', process.argv[3] ?? 'Catppuccin Mauve']
type Tokens = Record<string, string>
const tokensOf = (hex: string | null): Tokens => (JSON.parse(appearanceOf(hex, 'light').app) as { tokens: Tokens }).tokens
const t = tokensOf(color)
const base = tokensOf(null)

// The panel page: Orca gives it the --orca-* variables of the active (light) theme.
const vars =
  Object.entries(base)
    .map(([key, value]) => `--orca-${key.slice(2)}:${value};`)
    .join('') +
  '--orca-font-sans:-apple-system,"SF Pro Text","Helvetica Neue",Arial,sans-serif;--orca-font-mono:"SF Mono",Menlo,monospace;--orca-destructive:#dc2626;'
const state = {
  ...INITIAL,
  tint: { workspaceId: 'ws-1', workspaceName: 'new-feature', color, colorName: name, favorites: DEFAULT_FAVORITES, mode: 'light' as const }
}
const panel = `<!doctype html><html class="light"><head><meta charset="utf-8"><style>:root{${vars}}html,body{margin:0;background:${base['--background']};color:${base['--foreground']};font-family:var(--orca-font-sans);width:340px}</style><style>${CSS}</style></head><body><div>${markup(state)}</div>
<script>document.querySelectorAll('[data-swatch]').forEach(e=>e.style.backgroundColor=e.dataset.swatch);document.querySelectorAll('[data-ink]').forEach(e=>e.style.color=e.dataset.ink)</script></body></html>`

const others = [
  { title: 'api-refactor', sub: 'Rewrite the request layer', hex: '#44419a' },
  { title: 'fix-login', sub: 'Session timeout bug', hex: '#8b2b42' },
  { title: 'docs-update', sub: 'Getting started guide', hex: '#2b6a3a' },
  { title: 'new-feature', sub: 'Settings page', hex: color }
]
const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 17l6-6-6-6M12 19h8"/></svg>'
const cards = others
  .map(
    (w) =>
      `<div class="card${w.hex === color ? ' on' : ''}"><span class="dot" style="background:${w.hex}"></span><div><div class="ct">${w.title}</div><div class="cs">${w.sub}</div></div></div>`
  )
  .join('')
const lines = [
  '<div><span class="p">$</span> git switch new-feature</div>',
  '<div class="dim">Switched to branch \'new-feature\'</div>',
  '<div><span class="p">$</span> npm test</div>',
  '<div class="ok">✓ 128 passing</div>',
  '<div><span class="p">$</span> npm run build</div>',
  '<div class="ok">✓ built in 1.4s</div>',
  '<div><span class="p">$</span> <span class="cur"></span></div>'
].join('')

const css = `*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1600px;height:1000px;overflow:hidden;font-family:-apple-system,"SF Pro Text","Helvetica Neue",Arial,sans-serif}
body{position:relative;background:radial-gradient(900px 700px at 40% 55%,${t['--tab-bar']} 0%,transparent 70%),#e7e7ec}
.win{position:absolute;left:40px;top:40px;width:1520px;height:920px;border-radius:12px;overflow:hidden;background:${t['--background']};
  display:grid;grid-template-rows:40px 1fr 28px;border:1px solid ${t['--split-divider']};box-shadow:0 40px 90px rgba(0,0,0,.18),0 0 0 1px rgba(0,0,0,.06)}
.top{background:${t['--tab-bar']};display:flex;align-items:center}
.lead{width:260px;align-self:stretch;background:${t['--worktree-sidebar']};border-right:1px solid ${t['--sidebar-border']};display:flex;align-items:center;gap:8px;padding-left:14px}
.lead b{width:12px;height:12px;border-radius:50%;display:block;background:rgba(0,0,0,.18)}
.tab{height:28px;margin-left:6px;padding:0 12px;border-radius:6px;border:1px solid transparent;display:flex;align-items:center;gap:8px;font-size:13px;font-weight:500;
  background:${t['--tab-inactive']};color:${t['--tab-inactive-foreground']}}
.tab.on{background:${t['--tab-active']};color:${t['--tab-active-foreground']}}
.tabs{display:flex;padding-left:4px}.tab svg{width:14px;height:14px;opacity:.8}
.mid{display:grid;grid-template-columns:260px 1fr 341px;min-height:0}
.side{background:${t['--worktree-sidebar']};color:${t['--worktree-sidebar-foreground']};border-right:1px solid ${t['--worktree-sidebar-border']};padding:12px 10px;display:flex;flex-direction:column;gap:4px}
.side .h{font-size:11px;font-weight:600;letter-spacing:.8px;opacity:.6;padding:4px 8px 8px;display:flex;justify-content:space-between}
.card{border-radius:8px;padding:9px 10px;display:flex;gap:10px;align-items:flex-start;border:1px solid transparent}
.card.on{background:${t['--worktree-sidebar-active']};border-color:${t['--worktree-sidebar-active-border']}}
.card .dot{width:10px;height:10px;border-radius:50%;margin-top:4px;flex:none}
.ct{font-size:13px;font-weight:600}.cs{font-size:11.5px;opacity:.7;margin-top:3px}
.center{background:${t['--background']};padding:20px 24px;font:14px/1.8 "SF Mono",Menlo,monospace;color:#2e3434;min-width:0;overflow:hidden}
.p{color:#75507b}.ok{color:#4e9a06}.dim{color:#6a6a6a}
.cur{display:inline-block;width:8px;height:16px;background:#2e3434;vertical-align:-3px}
.right{background:${base['--background']};border-left:1px solid ${t['--split-divider']};display:flex;flex-direction:column;min-height:0}
.rh{height:34px;flex:none;display:flex;align-items:center;padding:0 14px;font-size:11px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:${base['--muted-foreground']};border-bottom:1px solid ${base['--border']}}
.right iframe{border:0;width:340px;flex:1;background:${base['--background']}}
.bar{background:${t['--worktree-sidebar']};border-top:1px solid ${t['--split-divider']};display:flex;align-items:center;padding:0 12px;font-size:12px;gap:16px;color:${t['--muted-foreground']}}
.bar .tint{color:${t['--foreground']};padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.05)}
.bar .r{margin-left:auto}`

const html = `<!doctype html><html class="light"><head><meta charset="utf-8"><title>Tint light mock window</title><style>${css}</style></head><body>
<div class="win">
  <div class="top"><div class="lead"><b></b><b></b><b></b></div><div class="tabs"><span class="tab on">${icon}terminal</span><span class="tab">${icon}agent</span><span class="tab">${icon}server</span></div></div>
  <div class="mid"><div class="side"><div class="h"><span>WORKSPACES</span><span>+</span></div>${cards}</div>
    <div class="center">${lines}</div>
    <div class="right"><div class="rh">Tint</div><iframe scrolling="no" srcdoc="${panel.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"></iframe></div></div>
  <div class="bar"><span>${icon.replace('<svg', '<svg width="12" height="12"')} new-feature</span><span class="tint">● ${name}</span><span class="r">UTF-8</span></div>
</div>
</body></html>`
process.stdout.write(html)
