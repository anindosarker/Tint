// Takes the store and README pictures of the pages that render.ts wrote, in headless Chromium.
//   node assets/src/capture.mjs <pages dir> <playwright-core folder> [<assets dir>]
// Needs ffmpeg for the GIF. Neither tool is part of the repo.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [pages, playwright, assets = join(import.meta.dirname, '..')] = process.argv.slice(2)
if (!pages || !playwright) {
  throw new Error('Usage: node assets/src/capture.mjs <pages dir> <playwright-core folder> [<assets dir>]')
}
const { chromium } = await import(pathToFileURL(resolve(playwright, 'index.mjs')).href)
const frames = join(pages, 'frames')
mkdirSync(frames, { recursive: true })
mkdirSync(join(assets, 'screenshots'), { recursive: true })
const browser = await chromium.launch()

/** A picture of `width` by `height` pixels; `cssWidth` is the width of the page it shows. */
async function shoot(file, page, width, height, cssWidth = width, prepare = async () => {}) {
  const scale = width / cssWidth
  const context = await browser.newContext({
    viewport: { width: cssWidth, height: Math.round(height / scale) },
    deviceScaleFactor: scale,
    reducedMotion: 'reduce'
  })
  const tab = await context.newPage()
  await tab.goto(pathToFileURL(resolve(pages, page.split('?')[0])).href + (page.includes('?') ? `?${page.split('?')[1]}` : ''))
  for (const frame of tab.frames().filter((item) => item.url().includes('panel-'))) {
    // The panel draws its color after the worker's answer.
    await frame.waitForSelector('.current')
    const cut = await frame.evaluate(
      () => Math.ceil(document.querySelector('main.tint').getBoundingClientRect().bottom - window.innerHeight)
    )
    if (cut > 0) {
      throw new Error(`${file}: the panel is ${cut}px taller than its place`)
    }
  }
  await prepare(tab)
  // A view transition draws one frame late.
  await tab.waitForTimeout(200)
  await tab.screenshot({ path: file })
  await context.close()
}

/** Points at Random, so that its tooltip with the shortcut shows. */
async function pointAtRandom(tab) {
  const panel = tab.frames().find((frame) => frame.url().includes('panel-'))
  await panel.hover('[data-action="random"]')
  await panel.waitForSelector('.tip:not([hidden]) kbd')
}

await shoot(join(assets, 'cover.png'), 'cover.html', 1600, 1000)
await shoot(join(assets, 'screenshots/windows.png'), 'window.html?mode=windows', 1600, 1000, 1760)
await shoot(join(assets, 'screenshots/windows-light.png'), 'window.html?mode=windows&theme=light', 1600, 1000, 1760)
await shoot(join(assets, 'screenshots/panel-store.png'), 'window.html?mode=store', 1600, 1000, 1600, pointAtRandom)
await shoot(join(assets, 'screenshots/panel.png'), 'panel-dark.html', 680, 1460, 440)

// The demo: each of the 4 workspaces for a second, then the fade to the next one, in a loop.
const HOLD = 1
const STEP = 1 / 15
const list = []
for (let ws = 0; ws < 4; ws += 1) {
  for (const fade of [null, 0, 1, 2, 3]) {
    const name = `${ws}-${fade ?? 'hold'}.png`
    await shoot(join(frames, name), `window.html?mode=gif&ws=${ws}${fade === null ? '' : `&fade=${fade}`}`, 800, 500, 960)
    list.push(...Array(Math.round((fade === null ? HOLD : STEP) * 15)).fill(`file '${name}'\nduration ${STEP}`))
  }
}
await browser.close()
writeFileSync(join(frames, 'list.txt'), list.join('\n'))
execFileSync('ffmpeg', [
  '-v', 'error', '-y', '-f', 'concat', '-i', join(frames, 'list.txt'),
  '-vf', 'fps=15,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
  '-loop', '0', join(assets, 'demo.gif')
])
