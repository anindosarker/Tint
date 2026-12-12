// Tint's worker. It keeps one color for each workspace in the storage key `colors` and
// applies that color to Orca's window on each `workspace.changed` event. The 8 favorite slots
// are in the storage key `favorites`. A save restarts the worker and drops its memory, so the
// colors and the favorites live in orca.storage (storage:own).
import type { OrcaWorkerApi } from 'orca/worker'
import {
  DEFAULT_FAVORITES,
  FAVORITE_COUNT,
  LIGHTNESS_STEP,
  adjustLightness,
  favoriteOf,
  movedPresetOf,
  parseFavorites,
  parseHex,
  type FavoriteSlot
} from './colors'
import { appliedOfLight, calmOf, colorNameOf, favoriteNameOf, fullName, randomLibraryColor } from './palettes'
import type { TintState } from './protocol'
import { buildAppearance, type Appearance } from './theme'

const COLORS_KEY = 'colors'
const FAVORITES_KEY = 'favorites'
/** True once the saved library `light` colors moved to their deep frame color (D16). */
const MOVED_KEY = 'deepColors'
/**
 * True once the colors saved by Tint 1.0.0 moved to the calm colors of D20: the applied library
 * colors of the D15 band and the old preset hexes. A key of its own, so the move also runs once on
 * an install that already made the D16 move.
 */
const CALM_KEY = 'calmColors'
const STATUS_ITEM = 'color'
const SHOW_PANEL = 'tint.showPanel'
const NO_WORKSPACE = 'Tint: no workspace is active.'
const COLOR_TIP = 'Click to open the Tint panel.'
const NO_COLOR_TIP = 'Tint: no color. Click to open the Tint panel.'
const CHANGED = 'tint.changed'


type Colors = Record<string, string>

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The saved colors; a value that is not a hex color is left out. Until the colors moved (D16),
 * a library `light` value saved before D15 reads as the applied color of that library color.
 * Until the calm move (D20), a color saved by Tint 1.0.0 reads as its color now (`calmOf`).
 */
async function readColors(orca: OrcaWorkerApi): Promise<Colors> {
  const value = await orca.storage.get(COLORS_KEY)
  const move = (await orca.storage.get(MOVED_KEY)) !== true
  const calm = (await orca.storage.get(CALM_KEY)) !== true
  const colors: Colors = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, hex] of Object.entries(value)) {
      const parsed = typeof hex === 'string' ? parseHex(hex) : null
      if (parsed) {
        colors[id] = (move && appliedOfLight(parsed)) || (calm && calmOf(parsed)) || parsed
      }
    }
  }
  return colors
}

/**
 * Saves the colors with each library `light` value moved to its applied color, once, when one
 * moved (D16). Then a favorite or a hex set later is kept as it is.
 */
async function moveLightColors(orca: OrcaWorkerApi): Promise<void> {
  if ((await orca.storage.get(MOVED_KEY)) === true) {
    return
  }
  const value = await orca.storage.get(COLORS_KEY)
  const saved = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const moved = Object.values(saved).some(
    (hex) => typeof hex === 'string' && appliedOfLight(parseHex(hex) ?? '') !== undefined
  )
  if (moved) {
    await orca.storage.set(COLORS_KEY, await readColors(orca))
  }
  await orca.storage.set(MOVED_KEY, true)
}

/**
 * Moves the colors saved by Tint 1.0.0 to the calm colors of D20, once: an applied library color
 * of the D15 band to its applied color now, an old preset hex to the new hex of that preset. A
 * favorite slot moves only when it is the old preset as it was (name and hex): a slot the user
 * edited keeps its value.
 */
async function moveCalmColors(orca: OrcaWorkerApi): Promise<void> {
  if ((await orca.storage.get(CALM_KEY)) === true) {
    return
  }
  const value = await orca.storage.get(COLORS_KEY)
  const saved = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const moved = Object.values(saved).some((hex) => typeof hex === 'string' && calmOf(parseHex(hex) ?? '') !== undefined)
  if (moved) {
    await orca.storage.set(COLORS_KEY, await readColors(orca))
  }
  const favorites = parseFavorites(await orca.storage.get(FAVORITES_KEY))
  if (favorites) {
    let changed = false
    const next = favorites.map((slot) => {
      const preset = slot ? movedPresetOf(slot.hex) : undefined
      if (slot && preset && slot.name === preset.name) {
        changed = true
        return { name: preset.name, hex: preset.hex }
      }
      return slot
    })
    if (changed) {
      await writeFavorites(orca, next)
    }
  }
  await orca.storage.set(CALM_KEY, true)
}

/** The 8 favorite slots; the 8 presets when the key holds no list yet (first start). */
async function readFavorites(orca: OrcaWorkerApi): Promise<FavoriteSlot[]> {
  return parseFavorites(await orca.storage.get(FAVORITES_KEY)) ?? [...DEFAULT_FAVORITES]
}

async function writeFavorites(orca: OrcaWorkerApi, favorites: readonly FavoriteSlot[]): Promise<void> {
  await orca.storage.set(FAVORITES_KEY, [...favorites])
}

/** Applies colors to Orca's window, one change at a time, and skips an unchanged appearance. */
class Painter {
  private lastApplied: string | null = null
  /** The status item shown last (JSON of its fields), or undefined before the first update. */
  private lastStatus: string | undefined = undefined
  /** The workspace of the newest `workspace.changed` event, or undefined before the first one. */
  private current: string | null | undefined = undefined
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly orca: OrcaWorkerApi) {}

  /** Records the active workspace of a `workspace.changed` event and applies its color. */
  paint(workspaceId: string | null): Promise<void> {
    this.current = workspaceId
    return this.refresh(workspaceId)
  }

  /**
   * Applies the color of the active workspace again (the base theme for null or no saved
   * color). The active workspace is the one of the newest event when the paint runs, so a
   * command that read `fallback` before a switch never paints the old workspace.
   */
  refresh(fallback: string | null): Promise<void> {
    const run = this.queue.then(() => this.paintNow(this.current === undefined ? fallback : this.current))
    this.queue = run.catch(() => undefined)
    return run
  }

  private async paintNow(workspaceId: string | null): Promise<void> {
    let color: string | null = null
    let favorites: readonly FavoriteSlot[] = DEFAULT_FAVORITES
    if (workspaceId) {
      try {
        color = (await readColors(this.orca))[workspaceId] ?? null
        favorites = color ? await readFavorites(this.orca) : favorites
      } catch (error) {
        this.orca.log(`Tint: could not read the saved colors: ${errorText(error)}`)
      }
    }
    const appearance = buildAppearance(color)
    const key = `${appearance.app}\n${appearance.terminal}`
    if (key !== this.lastApplied) {
      if (!(await this.apply(appearance))) {
        // The window keeps its old colors, so the status bar keeps its old text.
        return
      }
      this.lastApplied = key
    }
    await this.showStatus(color ? (colorNameOf(color, favorites) ?? color) : null)
  }

  private async apply(appearance: Appearance): Promise<boolean> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const { revision } = await this.orca.host.call('appearance.read')
        await this.orca.host.call('appearance.apply', {
          expectedRevision: revision,
          app: appearance.app,
          terminal: appearance.terminal
        })
        return true
      } catch (error) {
        if (errorCode(error) === 'conflict' && attempt === 1) {
          continue
        }
        this.orca.log(`Tint: could not apply the colors: ${errorText(error)}`)
        return false
      }
    }
  }

  /**
   * Shows the color name in the status bar item, or `● Tint` with no color (D14: the item stays
   * visible, and a click runs `tint.showPanel`). Updates only when a field changed since the last
   * successful update.
   */
  private async showStatus(name: string | null): Promise<void> {
    const item = name
      ? { text: `● ${name}`, tone: 'accent' as const, tooltip: `Tint: ${name}. ${COLOR_TIP}` }
      : { text: '● Tint', tone: 'neutral' as const, tooltip: NO_COLOR_TIP }
    const key = JSON.stringify(item)
    if (key === this.lastStatus) {
      return
    }
    try {
      await this.orca.host.call('statusBar.update', { id: STATUS_ITEM, ...item, visible: true })
      this.lastStatus = key
    } catch (error) {
      this.orca.log(`Tint: could not update the status bar: ${errorText(error)}`)
    }
  }
}

/** An error that reaches the panel with the host error code `invalid_params`. */
function invalidParams(message: string): Error {
  return Object.assign(new Error(message), { code: 'invalid_params' })
}

/** The state of `workspaceId` (null: no active workspace) for the panel. */
async function stateOf(
  orca: OrcaWorkerApi,
  workspaceId: string | null,
  workspaceName: string | null
): Promise<TintState> {
  let color: string | null = null
  let favorites: readonly FavoriteSlot[] = DEFAULT_FAVORITES
  try {
    favorites = await readFavorites(orca)
    color = workspaceId ? ((await readColors(orca))[workspaceId] ?? null) : null
  } catch (error) {
    orca.log(`Tint: could not read the saved colors: ${errorText(error)}`)
  }
  if (!workspaceId) {
    return { workspaceId: null, workspaceName: null, color: null, colorName: null, favorites }
  }
  return {
    workspaceId,
    workspaceName,
    color,
    colorName: color ? colorNameOf(color, favorites) : null,
    favorites
  }
}

/** The slot number (1 to 8) of a panel request, or an `invalid_params` error. */
function slotOf(input: unknown): number {
  const slot: unknown = (input as { slot?: unknown } | undefined)?.slot
  if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1 || slot > FAVORITE_COUNT) {
    throw invalidParams(`Tint: ${JSON.stringify(slot ?? null)} is not a favorite slot from 1 to ${FAVORITE_COUNT}.`)
  }
  return slot
}

/** Saves `hex` for `workspaceId` (null removes it) into `colors`, read now when not given. */
async function writeColor(
  orca: OrcaWorkerApi,
  workspaceId: string,
  hex: string | null,
  read?: Colors
): Promise<void> {
  const colors = read ?? (await readColors(orca))
  if (hex) {
    colors[workspaceId] = hex
  } else {
    delete colors[workspaceId]
  }
  await orca.storage.set(COLORS_KEY, colors)
}

/** What a change did: the result line, and whether it saved something. */
type Result = { readonly line: string; readonly changed: boolean }

const done = (line: string): Result => ({ line, changed: true })
const same = (line: string): Result => ({ line, changed: false })

/** The active workspace of a command or request. */
type Active = { readonly id: string; readonly name: string }

export default function activate(orca: OrcaWorkerApi): void {
  const painter = new Painter(orca)

  /** The text of the state posted last, so a repeated event posts nothing. */
  let lastPosted: string | null = null

  /** Tells every open Tint panel the new state; `always` also posts an unchanged state. */
  const post = (state: TintState, always: boolean): void => {
    const text = JSON.stringify(state)
    if (!always && text === lastPosted) {
      return
    }
    try {
      orca.panels.post(CHANGED, state)
      lastPosted = text
    } catch (error) {
      orca.log(`Tint: could not tell the panel: ${errorText(error)}`)
    }
  }

  orca.events.on('workspace.changed', async ({ context }) => {
    const workspaceId = context?.workspaceId ?? null
    await painter.paint(workspaceId)
    post(await stateOf(orca, workspaceId, context?.displayName ?? null), false)
  })

  // Commands and panel requests run one at a time, so two quick changes never overwrite each
  // other's `colors` or `favorites`.
  let queue: Promise<unknown> = Promise.resolve()

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work)
    queue = run.catch(() => undefined)
    return run
  }

  // On first start the favorites are the 8 presets. A library `light` color saved before D15
  // moves to its deep frame color (D16); a color saved by Tint 1.0.0 moves to its calm color (D20).
  void serial(async () => {
    try {
      await moveLightColors(orca)
    } catch (error) {
      orca.log(`Tint: could not move the saved library colors: ${errorText(error)}`)
    }
    try {
      await moveCalmColors(orca)
    } catch (error) {
      orca.log(`Tint: could not move the colors of Tint 1.0.0: ${errorText(error)}`)
    }
    try {
      if (parseFavorites(await orca.storage.get(FAVORITES_KEY)) === null) {
        await writeFavorites(orca, DEFAULT_FAVORITES)
      }
    } catch (error) {
      orca.log(`Tint: could not save the first favorites: ${errorText(error)}`)
    }
  })

  /**
   * Runs `change` with the active workspace (null: none). After a change that saved something
   * it applies the color again and tells the panels. Returns the result line and the new state.
   */
  const run = (change: (active: Active | null) => Promise<Result>): Promise<{ line: string; state: TintState }> =>
    serial(async () => {
      const context = await orca.host.call('workspace.readContext')
      const active = context?.workspaceId ? { id: context.workspaceId, name: context.displayName } : null
      const { line, changed } = await change(active)
      if (changed) {
        await painter.refresh(active?.id ?? null)
      }
      const state = await stateOf(orca, active?.id ?? null, active?.name ?? null)
      if (changed) {
        post(state, true)
      }
      return { line, state }
    })

  type Change = (active: Active) => Promise<Result>

  /** `change` for the active workspace; with no active workspace it changes nothing. */
  const onActive =
    (change: Change) =>
    (active: Active | null): Promise<Result> =>
      active ? change(active) : Promise.resolve(same(NO_WORKSPACE))

  /** A palette command: answers the result line. */
  const command = (change: (active: Active | null) => Promise<Result>) => async (): Promise<string> =>
    (await run(change)).line
  /** A panel request: answers the new state. */
  const request = (change: (active: Active | null) => Promise<Result>) => async (): Promise<TintState> =>
    (await run(change)).state

  /** Saves `hex` for the active workspace; `name` names it in the result line. */
  const setHex =
    (hex: string, name?: string): Change =>
    async (active) => {
      await writeColor(orca, active.id, hex)
      return done(`Tint: ${active.name} is now ${name ?? colorNameOf(hex, await readFavorites(orca)) ?? hex}.`)
    }

  const applyFavorite =
    (slot: number): Change =>
    async (active) => {
      const favorite = (await readFavorites(orca))[slot - 1]
      return favorite ? setHex(favorite.hex, favorite.name)(active) : same(`Tint: favorite ${slot} is empty.`)
    }

  const random: Change = async (active) => {
    const colors = await readColors(orca)
    const color = randomLibraryColor(colors[active.id])
    await writeColor(orca, active.id, color.applied, colors)
    return done(`Tint: ${active.name} is now ${fullName(color)}.`)
  }

  const randomFavorite: Change = async (active) => {
    const present = (await readColors(orca))[active.id]
    const choices = (await readFavorites(orca)).filter(
      (slot): slot is NonNullable<FavoriteSlot> => slot !== null && slot.hex !== present
    )
    if (choices.length === 0) {
      return same('Tint: no favorite differs from the present color.')
    }
    const favorite = choices[Math.min(choices.length - 1, Math.floor(Math.random() * choices.length))]
    return setHex(favorite.hex, favorite.name)(active)
  }

  const saveFavorite: Change = async (active) => {
    const color = (await readColors(orca))[active.id]
    if (!color) {
      return same(`Tint: ${active.name} has no color to save.`)
    }
    const favorites = await readFavorites(orca)
    const empty = favorites.indexOf(null)
    const index = empty === -1 ? FAVORITE_COUNT - 1 : empty
    const name = favoriteNameOf(color)
    favorites[index] = { name, hex: color }
    await writeFavorites(orca, favorites)
    return done(`Tint: saved ${name} as favorite ${index + 1}.`)
  }

  const adjust =
    (amount: number, verb: string): Change =>
    async (active) => {
      const colors = await readColors(orca)
      const color = colors[active.id]
      if (!color) {
        return same(`Tint: ${active.name} has no color to ${verb}.`)
      }
      const hex = adjustLightness(color, amount)
      await writeColor(orca, active.id, hex, colors)
      return done(`Tint: ${active.name} is now ${hex}.`)
    }

  // Orca's host API (1.10) has no clipboard call for a worker or a panel, so the reply holds the hex.
  const copy: Change = async (active) => {
    const color = (await readColors(orca))[active.id]
    return same(color ? `Tint: the color of ${active.name} is ${color}.` : `Tint: ${active.name} has no color.`)
  }

  const clear: Change = async (active) => {
    await writeColor(orca, active.id, null)
    return done(`Tint: ${active.name} has no color now.`)
  }

  const clearAll = async (): Promise<Result> => {
    await orca.storage.set(COLORS_KEY, {})
    return done('Tint: every workspace has no color now.')
  }

  for (let slot = 1; slot <= FAVORITE_COUNT; slot += 1) {
    orca.commands.register(`tint.favorite.${slot}`, command(onActive(applyFavorite(slot))))
  }
  orca.commands.register('tint.random', command(onActive(random)))
  orca.commands.register('tint.randomFavorite', command(onActive(randomFavorite)))
  orca.commands.register('tint.saveFavorite', command(onActive(saveFavorite)))
  const darken = onActive(adjust(-LIGHTNESS_STEP, 'darken'))
  const lighten = onActive(adjust(LIGHTNESS_STEP, 'lighten'))
  orca.commands.register('tint.darken', command(darken))
  orca.commands.register('tint.lighten', command(lighten))
  orca.commands.register('tint.copy', command(onActive(copy)))
  orca.commands.register('tint.clear', command(onActive(clear)))
  orca.commands.register('tint.clearAll', command(clearAll))

  // The status bar item `color` runs this command (D14). Orca has no call that opens one plugin
  // panel, so it toggles the right sidebar, which opens on the panel it showed last.
  orca.commands.register(SHOW_PANEL, async (): Promise<string | undefined> => {
    try {
      await orca.host.call('commands.run', { action: 'sidebar.right.toggle' })
      return undefined
    } catch (error) {
      orca.log(`Tint: could not open the right sidebar: ${errorText(error)}`)
      return 'Tint: could not open the right sidebar.'
    }
  })

  orca.panels.handle('tint.state', () =>
    serial(async () => {
      const context = await orca.host.call('workspace.readContext')
      return stateOf(orca, context?.workspaceId ?? null, context?.displayName ?? null)
    })
  )

  orca.panels.handle('tint.set', async (input) => {
    const raw: unknown = (input as { hex?: unknown } | undefined)?.hex
    const hex = typeof raw === 'string' ? parseHex(raw) : null
    if (!hex) {
      throw invalidParams(`Tint: ${JSON.stringify(raw ?? null)} is not a hex color.`)
    }
    return request(onActive(setHex(hex)))()
  })
  orca.panels.handle('tint.random', request(onActive(random)))
  orca.panels.handle('tint.clear', request(onActive(clear)))
  orca.panels.handle('tint.darken', request(darken))
  orca.panels.handle('tint.lighten', request(lighten))

  orca.panels.handle('tint.editFavorite', async (input) => {
    const slot = slotOf(input)
    const { name, hex } = (input ?? {}) as { name?: unknown; hex?: unknown }
    const favorite = typeof hex === 'string' ? favoriteOf(typeof name === 'string' ? name : '', hex) : null
    if (!favorite) {
      throw invalidParams(`Tint: ${JSON.stringify(hex ?? null)} is not a hex color.`)
    }
    return request(async () => {
      const favorites = await readFavorites(orca)
      favorites[slot - 1] = favorite
      await writeFavorites(orca, favorites)
      return done(`Tint: favorite ${slot} is now ${favorite.name}.`)
    })()
  })
  orca.panels.handle('tint.emptyFavorite', async (input) => {
    const slot = slotOf(input)
    return request(async () => {
      const favorites = await readFavorites(orca)
      favorites[slot - 1] = null
      await writeFavorites(orca, favorites)
      return done(`Tint: favorite ${slot} is empty now.`)
    })()
  })
  orca.panels.handle(
    'tint.resetFavorites',
    request(async () => {
      await writeFavorites(orca, DEFAULT_FAVORITES)
      return done('Tint: the favorites are the 8 presets again.')
    })
  )
}
