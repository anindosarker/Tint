// Tint's worker. It keeps one color for each workspace in the storage key `colors` and
// applies that color to Orca's window on each `workspace.changed` event. The 8 favorite slots
// are in the storage key `favorites`. A save restarts the worker and drops its memory, so the
// colors and the favorites live in orca.storage (storage:own). A workspace that is not in the key
// `knownWorkspaces` is new and gets a random color when it is opened (D55).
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
import {
  appearanceOf,
  appliedOfLight,
  calmOf,
  clearOfUsed,
  colorNameOf,
  favoriteNameOf,
  officialOf,
  originOf,
  randomColor
} from './palettes'
import type { TintState } from './protocol'
import { blendAppearance, type Appearance, type Mode } from './theme'

const COLORS_KEY = 'colors'
/**
 * The library color each workspace color was lightened or darkened from (D31):
 * `{ [workspaceId]: { hex, origin } }`, `origin` the applied color of that library color. An entry
 * counts only while `hex` is the saved color of the workspace; colors saved before D31 have none.
 */
const ORIGINS_KEY = 'origins'
const FAVORITES_KEY = 'favorites'
/** True once the saved library `light` colors moved to their deep frame color (D16). */
const MOVED_KEY = 'deepColors'
/**
 * True once the colors saved by Tint 1.0.0 moved to the calm colors of D20: the applied library
 * colors of the D15 band and the old preset hexes. A key of its own, so the move also runs once on
 * an install that already made the D16 move.
 */
const CALM_KEY = 'calmColors'
/** True once the calm library colors of Tint 1.1.0 to 1.3.0 moved to the official palette colors (D38). */
const OFFICIAL_KEY = 'officialColors'
/**
 * The ids of the workspaces that Tint never gives a color by itself (D55): the ones that existed at
 * the first start with this key, and each one that was active since then. Unset until Orca gave a
 * whole workspace list.
 */
const KNOWN_KEY = 'knownWorkspaces'
/**
 * The host API version of the Orca that filled the known workspaces, or null when it gave none. A
 * later Orca can list more kinds of workspaces (1.11 lists the ones on WSL hosts, 1.10 does not), and
 * those are not new, so a higher version fills the key again (`readFilled`).
 */
const KNOWN_API_KEY = 'knownWorkspacesApi'
/** The light or dark mode Tint believes the user wants (D27); `dark` when unset. */
const MODE_KEY = 'mode'
/**
 * The host API minor from which Tint sends `selectMode` to `appearance.apply`. `selectMode: false`
 * publishes a theme without changing Orca's light or dark setting. No Orca release takes it yet (PR
 * stablyai/orca#68880 is open): Orca 1.4.328 reports host API 1.11 and refuses it, and Tint then
 * leaves it out for the session.
 */
const SELECT_MODE_MINOR = 11
/**
 * How long after its own apply Tint waits before it keeps Orca's appearance revision (D33). Orca's
 * renderer writes the terminal palette setting again after an apply (`usePluginTerminalPaletteRefresh`
 * in Orca's plugin-themes.ts), which changes the revision a moment later; the kept revision must
 * include that write, or the next paint would take it for a mode change made in Orca.
 */
const REVISION_SETTLE_MS = 1500
/**
 * How long Tint waits for Orca's workspace list (D44, D55). Commands and panel requests run one
 * at a time, so a list that never comes would stop every later one.
 */
const LIST_TIMEOUT_MS = 1000
const STATUS_ITEM = 'color'
const SHOW_PANEL = 'tint.showPanel'
const NO_WORKSPACE = 'Tint: no workspace is active.'
const COLOR_TIP = 'Click to open the Tint panel.'
const NO_COLOR_TIP = 'Tint: no color. Click to open the Tint panel.'
const CHANGED = 'tint.changed'
/** The start of the log line of each apply Orca takes (D34: one per workspace switch). */
export const APPLY_LOG = 'Tint: applied the'
/**
 * The themes a workspace switch or a color change applies (D36): `FADE_STEPS - 1` in-between
 * themes, frame tokens mixed in OKLCH from the old to the new value, then the exact new theme.
 * 1 turns the fade off (one apply). The official colors (D38) are further apart than the calm ones
 * of 1.3.0, so 8 steps keep each step as small as its 5 were; one read plus apply takes about 4 ms.
 */
export const FADE_STEPS = 8
/** About how long a fade takes, from its first apply to its last (D36). */
export const FADE_MS = 300
/**
 * The start of the timing log line of each paint that applied something (D36):
 * `Tint: paint <n> steps in <ms> ms (read+apply <ms> ms each)`, read with `orca plugin logs`.
 */
export const PAINT_LOG = 'Tint: paint'


type Colors = Record<string, string>
type Origins = Record<string, { hex: string; origin: string }>

/** The saved origins; an entry that is not two hex colors is left out. */
async function readOrigins(orca: OrcaWorkerApi): Promise<Origins> {
  const value = await orca.storage.get(ORIGINS_KEY)
  const origins: Origins = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
      const { hex, origin } = (entry ?? {}) as { hex?: unknown; origin?: unknown }
      const parsedHex = typeof hex === 'string' ? parseHex(hex) : null
      const parsedOrigin = typeof origin === 'string' ? parseHex(origin) : null
      if (parsedHex && parsedOrigin) {
        origins[id] = { hex: parsedHex, origin: parsedOrigin }
      }
    }
  }
  return origins
}

/** The origin of the saved color `color` of `workspaceId` (D31), or null. */
async function readOrigin(orca: OrcaWorkerApi, workspaceId: string, color: string): Promise<string | null> {
  const entry = (await readOrigins(orca))[workspaceId]
  return entry && entry.hex === color ? entry.origin : null
}

/** `appearance.apply` params with the optional `selectMode` of Orca PR stablyai/orca#68880. */
type ApplyParams = { expectedRevision: string; app: string; terminal: string; selectMode?: boolean }

const otherMode = (mode: Mode): Mode => (mode === 'light' ? 'dark' : 'light')

/** The stored mode; `dark` for no value or a value that is not a mode. */
async function readMode(orca: OrcaWorkerApi): Promise<Mode> {
  return (await orca.storage.get(MODE_KEY)) === 'light' ? 'light' : 'dark'
}

/** The host API version `orca.api` reports, or null when it gives none. */
function apiOf(orca: OrcaWorkerApi): { major: number; minor: number } | null {
  const api = (orca as { api?: { major?: unknown; minor?: unknown } }).api
  if (!api || typeof api.major !== 'number' || typeof api.minor !== 'number') {
    return null
  }
  return { major: api.major, minor: api.minor }
}

/**
 * Whether Tint sends `selectMode` to `appearance.apply`, by the host API version of this Orca. The
 * version does not prove that Orca takes it, and with no version to read Tint tries it too: an
 * `invalid_params` answer turns it off.
 */
function selectModeOf(orca: OrcaWorkerApi): boolean {
  const api = apiOf(orca)
  return api === null || api.major > 1 || (api.major === 1 && api.minor >= SELECT_MODE_MINOR)
}

/** The texts of an appearance, to compare two paints. */
const textOf = (appearance: Appearance): string => `${appearance.app}\n${appearance.terminal}`

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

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
 * Until the calm move (D20), a color saved by Tint 1.0.0 reads as its color now (`calmOf`). Until
 * the official move (D38), a calm library color reads as its official palette color (`officialOf`).
 *
 * The flags are read before the colors, one after the other: a paint can run beside the start-up
 * moves, and each move sets its flag after its colors, so a flag that is set here means colors that
 * have moved. Colors that moved under a flag still unset stay as they are.
 */
async function readColors(orca: OrcaWorkerApi): Promise<Colors> {
  const move = (await orca.storage.get(MOVED_KEY)) !== true
  const calm = (await orca.storage.get(CALM_KEY)) !== true
  const official = (await orca.storage.get(OFFICIAL_KEY)) !== true
  const value = await orca.storage.get(COLORS_KEY)
  const colors: Colors = {}
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, hex] of Object.entries(value)) {
      const parsed = typeof hex === 'string' ? parseHex(hex) : null
      if (parsed) {
        colors[id] =
          (move && appliedOfLight(parsed)) || (calm && calmOf(parsed)) || (official && officialOf(parsed)) || parsed
      }
    }
  }
  return colors
}

/**
 * The known workspaces (D55), or null when the key is not filled yet. A value that is not a list of
 * ids counts as not filled, so a broken value never makes every workspace look new.
 */
async function readKnown(orca: OrcaWorkerApi): Promise<ReadonlySet<string> | null> {
  const value: unknown = await orca.storage.get(KNOWN_KEY)
  return Array.isArray(value) && value.every((id): id is string => typeof id === 'string') ? new Set(value) : null
}

/**
 * The known workspaces, or null when a whole list must fill the key first: it is not filled yet, or
 * the Orca that filled it had a lower host API version than this one. A fill without a version is
 * lower than any version; an Orca that gives no version is not higher than any fill.
 */
async function readFilled(orca: OrcaWorkerApi): Promise<ReadonlySet<string> | null> {
  const known = await readKnown(orca)
  const now = apiOf(orca)
  if (known === null || now === null) {
    return known
  }
  const saved = (await orca.storage.get(KNOWN_API_KEY)) as { major?: unknown; minor?: unknown } | null | undefined
  const { major, minor } = saved ?? {}
  if (typeof major !== 'number' || typeof minor !== 'number') {
    return null
  }
  return now.major > major || (now.major === major && now.minor > minor) ? null : known
}

/** Adds `ids` to the known workspaces; a key that is not filled yet stays unset. */
async function markKnown(orca: OrcaWorkerApi, ids: readonly string[]): Promise<void> {
  const known = await readKnown(orca)
  if (known !== null && ids.some((id) => !known.has(id))) {
    await orca.storage.set(KNOWN_KEY, [...new Set([...known, ...ids])])
  }
}

/** The ids of an answer of `workspace.list`; `whole` is false when Orca says that it left some out. */
type Listed = { readonly ids: ReadonlySet<string>; readonly whole: boolean }

/** The workspaces Orca lists, or null when it gives no list within `LIST_TIMEOUT_MS`. */
async function listedWorkspaces(orca: OrcaWorkerApi): Promise<Listed | null> {
  const list = async (): Promise<Listed | null> => {
    try {
      const answer = await orca.host.call('workspace.list')
      // Since host API 1.11: the WSL hosts that are not running or did not answer. Their workspaces
      // are missing, and `truncated` does not say so.
      const { skippedHosts } = answer as { skippedHosts?: readonly unknown[] }
      return {
        ids: new Set(answer.workspaces.map(({ id }) => id)),
        whole: !answer.truncated && !skippedHosts?.length
      }
    } catch {
      // An older Orca, or a host that does not answer; also a failure after the time limit.
      return null
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), LIST_TIMEOUT_MS)
  })
  try {
    return await Promise.race([list(), limit])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Whether `listed` is the list of an Orca profile that Tint has not seen (D55): it has other
 * workspaces than `workspaceId` and Tint knows none of them. All profiles share the storage of a
 * plugin, and each profile has its own workspaces. No known workspace at all means that Orca had none
 * at the fill, so then it is not another profile.
 */
function isOtherProfile(known: ReadonlySet<string>, listed: Listed, workspaceId: string): boolean {
  const others = [...listed.ids].filter((id) => id !== workspaceId)
  return known.size > 0 && others.length > 0 && !others.some((id) => known.has(id))
}

/**
 * Marks the workspaces `ids` as known before their colors go (D55). When the active one is not known
 * yet and its profile is another one, the whole list becomes known too: `ids` alone would make that
 * profile look like one that Tint has seen.
 */
async function markCleared(orca: OrcaWorkerApi, ids: readonly string[], activeId: string | null): Promise<void> {
  const known = await readKnown(orca)
  const listed = activeId && known?.size && !known.has(activeId) ? await listedWorkspaces(orca) : null
  const profile = activeId && known && listed?.whole && isOtherProfile(known, listed, activeId) ? listed.ids : []
  await markKnown(orca, [...profile, ...ids])
}

/**
 * The colors of the other workspaces, for a random pick (D44): `colors` without `activeId` and
 * without the workspaces that Orca does not list any more. When Orca gives no whole list in time,
 * every other saved color counts. `read`: the list, when the caller has it already.
 */
async function usedColors(orca: OrcaWorkerApi, colors: Colors, activeId: string, read?: Listed): Promise<string[]> {
  const others = Object.entries(colors).filter(([id]) => id !== activeId)
  if (others.length === 0) {
    return []
  }
  const listed = read ?? (await listedWorkspaces(orca))
  return others.filter(([id]) => !listed?.whole || listed.ids.has(id)).map(([, hex]) => hex)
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

/**
 * Moves the calm library colors saved by Tint 1.1.0 to 1.3.0 to the official palette colors, once (D38).
 * The favorites keep their values, as a slot is the user's own color (D25).
 */
async function moveOfficialColors(orca: OrcaWorkerApi): Promise<void> {
  if ((await orca.storage.get(OFFICIAL_KEY)) === true) {
    return
  }
  const value = await orca.storage.get(COLORS_KEY)
  const saved = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  if (Object.values(saved).some((hex) => typeof hex === 'string' && officialOf(parseHex(hex) ?? '') !== undefined)) {
    await orca.storage.set(COLORS_KEY, await readColors(orca))
  }
  await orca.storage.set(OFFICIAL_KEY, true)
}

/** The 8 favorite slots; the 8 presets when the key holds no list yet (first start). */
async function readFavorites(orca: OrcaWorkerApi): Promise<FavoriteSlot[]> {
  return parseFavorites(await orca.storage.get(FAVORITES_KEY)) ?? [...DEFAULT_FAVORITES]
}

async function writeFavorites(orca: OrcaWorkerApi, favorites: readonly FavoriteSlot[]): Promise<void> {
  await orca.storage.set(FAVORITES_KEY, [...favorites])
}

/**
 * Applies colors to Orca's window, one change at a time, and skips an unchanged appearance.
 *
 * - An Orca that takes `selectMode` (no release yet): each paint publishes the theme of both modes
 *   (D27) with `selectMode: false`, the stored mode last, so Orca keeps the user's mode and shows
 *   the theme of that mode. A mode change with the same color applies only the stored mode's theme,
 *   since the other one is already published.
 * - Any other Orca selects the theme of each apply, so publishing the other mode first flashes it
 *   (D34). There each paint applies only the theme of the stored mode (D33 may correct the mode
 *   first): one apply per workspace switch or color change. The other mode's theme is applied only
 *   when the stored mode changes (the panel's `theme` event, the toggle, or the change D33 notices).
 */
class Painter {
  /** The texts applied last for each mode, or null before a full paint succeeded (`selectMode`). */
  private lastApplied: Record<Mode, string> | null = null
  /** The text applied last on an Orca without `selectMode` (D34), or null before one succeeded. */
  private lastSingle: string | null = null
  /** The mode applied last (the stored mode of the last paint that succeeded). */
  private lastMode: Mode | null = null
  /** True while Tint sends `selectMode: false`; off for the session after Orca refuses it. */
  private selectMode: boolean
  /** True when `orca.api` gave no version, so a refused `selectMode` turns it off. */
  private readonly apiUnknown: boolean
  /** The status item shown last (JSON of its fields), or undefined before the first update. */
  private lastStatus: string | undefined = undefined
  /** The workspace of the newest `workspace.changed` event, or undefined before the first one. */
  private current: string | null | undefined = undefined
  private queue: Promise<void> = Promise.resolve()
  /**
   * Orca's appearance revision kept after Tint's own apply has settled (D33), or null while
   * unknown (before the first settle, during a settle, after a failed apply or an exact mode).
   * Only on an Orca without `selectMode`.
   */
  private kept: string | null = null
  private settleTimer: ReturnType<typeof setTimeout> | undefined = undefined
  /**
   * Counts the applies `paintStored` starts. A settle read that waits in the paint queue keeps the
   * revision only while no newer apply started, so it never keeps a revision from before Orca's
   * answer to that apply (D33).
   */
  private settles = 0
  /**
   * The colored theme of the stored mode on screen now, that a fade starts from (D36), or null:
   * before the first paint, after the base theme or a failed apply.
   */
  private fadeFrom: Appearance | null = null
  /** The paints queued and not started yet; one waiting stops a fade (D36). */
  private waiting = 0
  /** The applies Orca took in the running paint and their read plus apply time, for the paint log. */
  private timing = { applies: 0, ms: 0 }

  /** True when a paint that selects the mode was held for a new workspace (D55): the next paint selects it. */
  private owedSelect = false

  /**
   * `steps`: the themes of a fade, `FADE_STEPS` outside tests; 1 turns the fade off. `isNew`:
   * whether a workspace waits for its first color (D55).
   */
  constructor(
    private readonly orca: OrcaWorkerApi,
    private readonly steps: number,
    private readonly isNew: (workspaceId: string) => Promise<boolean>
  ) {
    this.apiUnknown = apiOf(orca) === null
    this.selectMode = selectModeOf(orca)
  }

  /** Records the active workspace of a `workspace.changed` event and applies its color. */
  paint(workspaceId: string | null): Promise<void> {
    this.current = workspaceId
    return this.refresh(workspaceId)
  }

  /**
   * Applies the color of the active workspace again (the base theme for null or no saved
   * color). The active workspace is the one of the newest event when the paint runs, so a
   * command that read `fallback` before a switch never paints the old workspace. With `select`
   * (the toggle command) the stored mode's apply goes without `selectMode: false`, so Orca
   * switches to that mode on any version.
   */
  refresh(fallback: string | null, select = false): Promise<void> {
    this.waiting += 1
    const run = this.queue.then(() => {
      this.waiting -= 1
      return this.paintNow(this.current === undefined ? fallback : this.current, select)
    })
    this.queue = run.catch(() => undefined)
    return run
  }

  /**
   * The stored mode was set exactly (the panel's `theme` event or the toggle): the next paint
   * does not guess the mode from the revision (D33).
   */
  exactMode(): void {
    this.kept = null
  }

  private async paintNow(workspaceId: string | null, selectNow: boolean): Promise<void> {
    // D55: the window keeps its colors until the new workspace has its own, so the plain theme never
    // shows first. The worker paints again when that is settled.
    if (workspaceId && (await this.isNew(workspaceId))) {
      this.owedSelect ||= selectNow
      return
    }
    const select = selectNow || this.owedSelect
    this.owedSelect = false
    let color: string | null = null
    let origin: string | null = null
    let favorites: readonly FavoriteSlot[] = DEFAULT_FAVORITES
    let mode: Mode = 'dark'
    try {
      mode = await readMode(this.orca)
    } catch (error) {
      this.orca.log(`Tint: could not read the mode: ${errorText(error)}`)
    }
    // D33: on an Orca without selectMode, a revision that differs from the one kept after Tint's
    // own apply means the user changed Orca's light or dark setting, so Tint follows it.
    let revision: string | undefined
    if (!this.selectMode && this.kept !== null) {
      try {
        revision = (await this.orca.host.call('appearance.read')).revision
      } catch (error) {
        this.orca.log(`Tint: could not read the appearance revision: ${errorText(error)}`)
      }
      if (revision !== undefined && revision !== this.kept) {
        mode = otherMode(mode)
        this.kept = null
        try {
          await this.orca.storage.set(MODE_KEY, mode)
        } catch (error) {
          this.orca.log(`Tint: could not save the mode: ${errorText(error)}`)
        }
      }
    }
    if (workspaceId) {
      try {
        color = (await readColors(this.orca))[workspaceId] ?? null
        favorites = color ? await readFavorites(this.orca) : favorites
      } catch (error) {
        this.orca.log(`Tint: could not read the saved colors: ${errorText(error)}`)
      }
      try {
        origin = color && workspaceId ? await readOrigin(this.orca, workspaceId, color) : null
      } catch (error) {
        this.orca.log(`Tint: could not read the saved origins: ${errorText(error)}`)
      }
    }
    this.timing = { applies: 0, ms: 0 }
    const start = Date.now()
    try {
      if (this.selectMode && !(await this.paintBoth(color, origin, mode, select))) {
        return
      }
      // Also after paintBoth, when Orca refused selectMode on its first apply.
      if (!this.selectMode && !(await this.paintStored(appearanceOf(color, mode, origin), color !== null, mode, select, revision))) {
        return
      }
    } finally {
      const { applies, ms } = this.timing
      if (applies > 0) {
        this.orca.log(
          `${PAINT_LOG} ${applies} steps in ${Date.now() - start} ms (read+apply ${Math.round(ms / applies)} ms each)`
        )
      }
    }
    await this.showStatus(color ? (colorNameOf(color, favorites) ?? color) : null)
  }

  /**
   * Publishes the theme of both modes with `selectMode: false`, the stored mode last (D27); with
   * both already published and the same mode, nothing. False when the window keeps its old colors.
   * When Orca refuses `selectMode` on the first apply, nothing is applied without it here: the
   * paint goes on with `paintStored`, so the other mode never flashes (D34).
   */
  private async paintBoth(color: string | null, origin: string | null, mode: Mode, select: boolean): Promise<boolean> {
    const other = otherMode(mode)
    const texts = { [mode]: textOf(appearanceOf(color, mode, origin)), [other]: textOf(appearanceOf(color, other, origin)) } as Record<
      Mode,
      string
    >
    const last = this.lastApplied
    const published = last !== null && last.light === texts.light && last.dark === texts.dark
    if (published && this.lastMode === mode && !select) {
      return true
    }
    const stored = appearanceOf(color, mode, origin)
    // D36: the stored mode fades first (selectMode false), then the full paint as before.
    const steps = this.fadeSteps(stored, color !== null, mode, select)
    if (steps.length > 0 && this.waiting > 0) {
      return false
    }
    if (!(await this.between(steps, mode))) {
      if (last !== null && this.fadeFrom !== null) {
        this.lastApplied = { ...last, [mode]: textOf(this.fadeFrom) }
      }
      return false
    }
    // The other mode first, the stored mode last; with both already published, the stored one only.
    if (!published && !(await this.apply(appearanceOf(color, other, origin), other, false))) {
      // The window keeps its old colors, so the status bar keeps its old text. A refused
      // selectMode turned it off: the caller paints the stored mode only.
      return !this.selectMode
    }
    if (!(await this.apply(stored, mode, select)) && !(await this.apply(stored, mode, select))) {
      if (!published) {
        this.orca.log(`Tint: the window may be left in the ${other} theme.`)
      }
      this.lastApplied = null
      this.lastMode = null
      this.fadeFrom = null
      return false
    }
    this.lastApplied = texts
    this.lastMode = mode
    this.fadeFrom = color !== null ? stored : null
    this.settle()
    return true
  }

  /**
   * On an Orca without `selectMode`: applies only the theme of the stored mode, once (D34), at the
   * revision read for D33 when there is one. Skips an unchanged appearance in the same mode. False
   * when the window keeps its old colors. A fade (D36) applies its in-between themes first, each
   * of the stored mode only; the D33 revision is used by the first apply and kept again only after
   * the last one.
   */
  private async paintStored(
    stored: Appearance,
    colored: boolean,
    mode: Mode,
    select: boolean,
    revision?: string
  ): Promise<boolean> {
    const text = textOf(stored)
    if (this.lastSingle === text && this.lastMode === mode && !select) {
      return true
    }
    const steps = this.fadeSteps(stored, colored, mode, select)
    // A newer paint waits: it paints the newest workspace, so this fade does not start.
    if (steps.length > 0 && this.waiting > 0) {
      return false
    }
    // Tint's own apply changes the revision; it is kept again once it settles. A settle read that
    // is due or already queued belongs to the last apply, so it is dropped.
    this.kept = null
    this.settles += 1
    clearTimeout(this.settleTimer)
    this.lastApplied = null
    if (!(await this.between(steps, mode, revision))) {
      // Stopped by a newer paint: the window shows an in-between theme, which that paint fades from.
      this.lastSingle = this.fadeFrom !== null ? textOf(this.fadeFrom) : null
      this.lastMode = mode
      this.settle()
      return false
    }
    const first = steps.length === 0 ? revision : undefined
    if (!(await this.apply(stored, mode, select, first)) && !(await this.apply(stored, mode, select))) {
      this.lastSingle = null
      this.lastMode = null
      this.fadeFrom = null
      return false
    }
    this.lastSingle = text
    this.lastMode = mode
    this.fadeFrom = colored ? stored : null
    this.settle()
    return true
  }

  /**
   * The in-between themes of a fade to `to` (D36), or none: no fade for the base theme (`colored`
   * false, or the base theme on screen), the first paint, a mode change or the toggle (`select`).
   */
  private fadeSteps(to: Appearance, colored: boolean, mode: Mode, select: boolean): Appearance[] {
    const from = this.fadeFrom
    if (this.steps <= 1 || !colored || from === null || select || this.lastMode !== mode || from.app === to.app) {
      return []
    }
    return Array.from({ length: this.steps - 1 }, (_, index) => blendAppearance(from, to, (index + 1) / this.steps))
  }

  /**
   * Applies the in-between themes of a fade in `mode`, each about `FADE_MS / (steps - 1)`
   * after the one before, the first at `revision` when given. False when a newer paint is waiting:
   * the fade stops there and that paint ends on its exact theme.
   */
  private async between(steps: readonly Appearance[], mode: Mode, revision?: string): Promise<boolean> {
    const gap = FADE_MS / Math.max(1, this.steps - 1)
    for (const [index, step] of steps.entries()) {
      if (this.waiting > 0) {
        return false
      }
      const start = Date.now()
      if (await this.apply(step, mode, false, index === 0 ? revision : undefined)) {
        this.fadeFrom = step
      }
      await pause(Math.max(0, gap - (Date.now() - start)))
    }
    return steps.length === 0 || this.waiting === 0
  }

  /**
   * After `REVISION_SETTLE_MS` with no other apply, keeps Orca's revision (D33). Runs in the paint
   * queue, so it never reads in the middle of a paint; a read queued behind a newer apply does
   * nothing.
   */
  private settle(): void {
    clearTimeout(this.settleTimer)
    if (this.selectMode) {
      return
    }
    const settles = this.settles
    this.settleTimer = setTimeout(() => {
      this.queue = this.queue.then(async () => {
        if (settles !== this.settles) {
          return
        }
        try {
          this.kept = (await this.orca.host.call('appearance.read')).revision
        } catch {
          this.kept = null
        }
      })
    }, REVISION_SETTLE_MS)
  }

  /**
   * One `appearance.read` and one `appearance.apply` at that revision (`revision`: one read at the
   * start of the paint, used by the first try only). A `conflict` reads again and
   * applies once more. `select` sends no `selectMode`, so Orca selects the theme's mode. An
   * `invalid_params` answer about `selectMode` (its message names it, or the host API version was
   * unknown) means this Orca does not know it: Tint does not send it again in this session and
   * returns false, so the theme of a mode that is not the stored one never selects that mode (D34);
   * a caller's next apply of the stored mode goes without it. Each apply that
   * Orca takes writes one log line (mode, revision, selectMode), so the applies of a switch can be
   * counted in `orca plugin logs`.
   */
  private async apply(
    appearance: Appearance,
    mode: Mode,
    select: boolean,
    revision?: string
  ): Promise<boolean> {
    for (let conflicts = 0, read = revision; ; read = undefined) {
      const selectMode = this.selectMode && !select
      const start = Date.now()
      try {
        const expectedRevision = read ?? (await this.orca.host.call('appearance.read')).revision
        const params: ApplyParams = {
          expectedRevision,
          app: appearance.app,
          terminal: appearance.terminal,
          ...(selectMode ? { selectMode: false } : {})
        }
        await this.orca.host.call('appearance.apply', params)
        this.timing.applies += 1
        this.timing.ms += Date.now() - start
        this.orca.log(
          `${APPLY_LOG} ${mode} theme (revision ${expectedRevision.slice(0, 12)}, selectMode ${selectMode ? 'false' : 'not sent'}).`
        )
        return true
      } catch (error) {
        const code = errorCode(error)
        if (code === 'invalid_params' && selectMode && (this.apiUnknown || errorText(error).includes('selectMode'))) {
          this.selectMode = false
          this.orca.log('Tint: this Orca does not take selectMode, so Tint applies only the theme of its mode.')
          return false
        }
        if (code === 'conflict' && conflicts === 0) {
          conflicts += 1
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
  let mode: Mode = 'dark'
  try {
    favorites = await readFavorites(orca)
    color = workspaceId ? ((await readColors(orca))[workspaceId] ?? null) : null
  } catch (error) {
    orca.log(`Tint: could not read the saved colors: ${errorText(error)}`)
  }
  // A mode of its own, so a failed read of the colors never reports `dark` to the panel.
  try {
    mode = await readMode(orca)
  } catch (error) {
    orca.log(`Tint: could not read the mode: ${errorText(error)}`)
  }
  if (!workspaceId) {
    return { workspaceId: null, workspaceName: null, color: null, colorName: null, favorites, mode }
  }
  return {
    workspaceId,
    workspaceName,
    color,
    colorName: color ? colorNameOf(color, favorites) : null,
    favorites,
    mode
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

/**
 * Saves `hex` for `workspaceId` (null removes it) into `colors`, read now when not given, with
 * `origin` (D31): the library color a Lighten or Darken came from; any other change has none.
 *
 * A workspace is known before its color is removed (D55), so it never looks new after that. Saving a
 * color marks nothing: a workspace with a color is not new, and `greet` marks it when it is opened.
 */
async function writeColor(
  orca: OrcaWorkerApi,
  workspaceId: string,
  hex: string | null,
  read?: Colors,
  origin?: string
): Promise<void> {
  const colors = read ?? (await readColors(orca))
  if (hex) {
    colors[workspaceId] = hex
  } else {
    await markCleared(orca, [workspaceId], workspaceId)
    delete colors[workspaceId]
  }
  await orca.storage.set(COLORS_KEY, colors)
  const origins = await readOrigins(orca)
  if (hex && origin) {
    origins[workspaceId] = { hex, origin }
  } else if (workspaceId in origins) {
    delete origins[workspaceId]
  } else {
    return
  }
  await orca.storage.set(ORIGINS_KEY, origins)
}

/**
 * What a change did: the result line, whether it saved something, and whether the paint selects
 * the stored mode in Orca (the toggle command, D27).
 */
type Result = { readonly line: string; readonly changed: boolean; readonly select?: boolean }

const done = (line: string): Result => ({ line, changed: true })
const same = (line: string): Result => ({ line, changed: false })

/** The active workspace of a command or request. */
type Active = { readonly id: string; readonly name: string }

export default function activate(orca: OrcaWorkerApi): void {
  start(orca, FADE_STEPS)
}

/** Starts the worker with `fadeSteps` themes per fade (D36); tests pass 1 to turn the fade off. */
export function start(orca: OrcaWorkerApi, fadeSteps: number): void {
  /**
   * The new workspaces that could get no color at their last opening (D55), because a write failed or
   * Orca gave no list: they show the plain theme until the next `workspace.changed` tries again.
   */
  const plain = new Set<string>()

  /** Whether `workspaceId` waits for its first color (D55): Tint does not know it and it has no color. */
  const isNew = async (workspaceId: string): Promise<boolean> => {
    if (plain.has(workspaceId)) {
      return false
    }
    try {
      const known = await readFilled(orca)
      return known !== null && !known.has(workspaceId) && (await readColors(orca))[workspaceId] === undefined
    } catch {
      return false
    }
  }

  const painter = new Painter(orca, fadeSteps, isNew)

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

  /** The active workspace of the newest `workspace.changed` event, and how many events came. */
  let newest: Active | null = null
  let switches = 0
  /** Each workspace that was active since the worker started, with the number of its newest event. */
  const opened = new Map<string, number>()

  /**
   * Posts the state of the workspace that is active now, read again when the user switches meanwhile.
   * Not for a workspace that waits for its first color (D55): `meet` posts it with the color.
   */
  const postActive = async (): Promise<void> => {
    for (;;) {
      const shown = newest
      if (shown && (await isNew(shown.id))) {
        return
      }
      const state = await stateOf(orca, shown?.id ?? null, shown?.name ?? null)
      if (shown?.id === newest?.id) {
        post(state, false)
        return
      }
    }
  }

  // Commands and panel requests run one at a time, so two quick changes never overwrite each
  // other's `colors` or `favorites`.
  let queue: Promise<unknown> = Promise.resolve()

  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work)
    queue = run.catch(() => undefined)
    return run
  }

  /**
   * Fills the known workspaces (D55) with every workspace there is now: the ones Orca lists, the ones
   * that were active until now and the ones known before. Not the other ones with a saved color: they
   * are not new while they have it, and one of another Orca profile would make that profile look like
   * one that Tint has seen. Without a whole list the key stays as it is, so no workspace gets a color
   * until a later start or switch fills it.
   * The version comes last: a stop between the two writes only means one more fill.
   */
  const fillKnown = async (): Promise<void> => {
    const listed = await listedWorkspaces(orca)
    if (!listed?.whole) {
      return
    }
    const active = (await orca.host.call('workspace.readContext'))?.workspaceId
    const before = (await readKnown(orca)) ?? []
    const ids = new Set([...before, ...listed.ids, ...opened.keys(), ...(active ? [active] : [])])
    await orca.storage.set(KNOWN_KEY, [...ids])
    await orca.storage.set(KNOWN_API_KEY, apiOf(orca))
  }

  /**
   * Gives the new workspace `workspaceId` its random color (D55), or only marks it as known: when it
   * has a color, or when a whole list does not have it. Orca never lists the workspaces of another
   * paired computer, so Tint cannot tell whether such a workspace is new, and gives none. False when
   * Orca gave no list that tells; the workspace then stays unknown.
   *
   * In a profile that Tint has not seen (`isOtherProfile`) the whole list becomes known, without a
   * color. A workspace that has a color is checked too, because marking only that one would hide that
   * the profile is another one.
   */
  const greet = async (workspaceId: string): Promise<boolean> => {
    const listed = await listedWorkspaces(orca)
    if (!listed) {
      return false
    }
    if (isOtherProfile((await readKnown(orca)) ?? new Set(), listed, workspaceId)) {
      if (listed.whole) {
        await markKnown(orca, [...listed.ids, workspaceId])
      }
      return listed.whole
    }
    const colors = await readColors(orca)
    if (colors[workspaceId] === undefined && listed.ids.has(workspaceId)) {
      const used = await usedColors(orca, colors, workspaceId, listed)
      await writeColor(orca, workspaceId, randomColor(null, Math.random, used), colors)
      try {
        await markKnown(orca, [workspaceId])
      } catch (error) {
        // The color is saved, so the workspace is not new; the next switch to it marks it.
        orca.log(`Tint: could not save the known workspaces: ${errorText(error)}`)
      }
      return true
    }
    if (!listed.whole) {
      return false
    }
    await markKnown(orca, [workspaceId])
    return true
  }

  /**
   * The work of `workspace.changed` number `event` in the queue (D55): fills the known workspaces when
   * they are not filled, else gives a new workspace its color, also when the user has left it since.
   * Then the window and the panels show the workspace that is active now.
   */
  const meet = async (workspaceId: string | null, event: number): Promise<void> => {
    const known = await readFilled(orca)
    if (known === null) {
      if (event === switches) {
        await fillKnown()
      }
      return
    }
    // A newer event of the same workspace does the work, so a list that never comes is waited for once.
    if (!workspaceId || known.has(workspaceId) || opened.get(workspaceId) !== event) {
      return
    }
    let settled = false
    try {
      settled = await greet(workspaceId)
    } catch (error) {
      orca.log(`Tint: could not give the new workspace a color: ${errorText(error)}`)
    }
    // With a newer event of this workspace the window waits on: that event can still give the color.
    if (!settled && opened.get(workspaceId) === event) {
      plain.add(workspaceId)
    }
    await painter.refresh(workspaceId)
    await postActive()
  }

  // On first start the favorites are the 8 presets. A library `light` color saved before D15
  // moves to the applied color of its name (D16); so does a library color saved by Tint 1.0.0 (D20) or
  // by Tint 1.1.0 to 1.3.0 (D38).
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
      await moveOfficialColors(orca)
    } catch (error) {
      orca.log(`Tint: could not move the calm library colors: ${errorText(error)}`)
    }
    try {
      if (parseFavorites(await orca.storage.get(FAVORITES_KEY)) === null) {
        await writeFavorites(orca, DEFAULT_FAVORITES)
      }
    } catch (error) {
      orca.log(`Tint: could not save the first favorites: ${errorText(error)}`)
    }
    try {
      // With an event already here, its own turn in the queue fills the key.
      if (switches === 0 && (await readFilled(orca)) === null) {
        await fillKnown()
      }
    } catch (error) {
      orca.log(`Tint: could not save the known workspaces: ${errorText(error)}`)
    }
  })

  orca.events.on('workspace.changed', async ({ context }) => {
    const workspaceId = context?.workspaceId ?? null
    newest = context && workspaceId ? { id: workspaceId, name: context.displayName } : null
    switches += 1
    if (workspaceId) {
      opened.set(workspaceId, switches)
      plain.delete(workspaceId)
    }
    // In the queue before any later command, so a command on a new workspace changes the color it got
    // (D55). The paint does not wait for it.
    const event = switches
    serial(() => meet(workspaceId, event)).catch((error: unknown) => {
      orca.log(`Tint: could not save the known workspaces: ${errorText(error)}`)
    })
    await painter.paint(workspaceId)
    await postActive()
  })

  /**
   * Runs `change` with the active workspace (null: none). After a change that saved something
   * it applies the color again and tells the panels. Returns the result line and the new state: the
   * one of the workspace that is active at the end, because the user can switch while `change` runs.
   * The change itself stays with the workspace it started in.
   */
  const run = (change: (active: Active | null) => Promise<Result>): Promise<{ line: string; state: TintState }> =>
    serial(async () => {
      const before = switches
      const context = await orca.host.call('workspace.readContext')
      const active = context?.workspaceId ? { id: context.workspaceId, name: context.displayName } : null
      const { line, changed, select } = await change(active)
      if (changed) {
        await painter.refresh(active?.id ?? null, select)
      }
      const activeNow = (): Active | null => (switches === before ? active : newest)
      let shown: Active | null
      let state: TintState
      do {
        shown = activeNow()
        state = await stateOf(orca, shown?.id ?? null, shown?.name ?? null)
      } while (shown?.id !== activeNow()?.id)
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

  /** A library color or any color at all, never the present one (D39) or one like another workspace's (D44). */
  const random: Change = async (active) => {
    const colors = await readColors(orca)
    const used = await usedColors(orca, colors, active.id)
    return setHex(randomColor(colors[active.id], Math.random, used))(active)
  }

  const randomFavorite: Change = async (active) => {
    const colors = await readColors(orca)
    const present = colors[active.id]
    const others = (await readFavorites(orca)).filter(
      (slot): slot is NonNullable<FavoriteSlot> => slot !== null && slot.hex !== present
    )
    if (others.length === 0) {
      return same('Tint: no favorite differs from the present color.')
    }
    const choices = clearOfUsed(others, (slot) => slot.hex, await usedColors(orca, colors, active.id))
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
      const origin = originOf(color, await readOrigin(orca, active.id, color))
      await writeColor(orca, active.id, hex, colors, origin)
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

  const clearAll = async (active: Active | null): Promise<Result> => {
    // Known first, so a cleared workspace never looks new (D55).
    await markCleared(orca, [...Object.keys(await readColors(orca)), ...(active ? [active.id] : [])], active?.id ?? null)
    await orca.storage.set(COLORS_KEY, {})
    await orca.storage.set(ORIGINS_KEY, {})
    return done('Tint: every workspace has no color now.')
  }

  /**
   * Stores `mode` (D27); the run then applies the theme of `mode` again, last. The same mode
   * changes nothing (the panel request drops the line).
   */
  const setMode =
    (mode: Mode) =>
    async (): Promise<Result> => {
      if ((await readMode(orca)) === mode) {
        return same(`Tint: ${mode} mode.`)
      }
      await orca.storage.set(MODE_KEY, mode)
      // The exact mode wins over the revision guess of D33.
      painter.exactMode()
      return done(`Tint: ${mode} mode.`)
    }

  /** Flips the stored mode and selects it in Orca at once, on any Orca version (D27). */
  const toggleMode = async (): Promise<Result> => ({
    ...(await setMode(otherMode(await readMode(orca)))()),
    select: true
  })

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
  orca.commands.register('tint.toggleMode', command(toggleMode))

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
  // The Tint panel reports the mode of Orca's theme (`orca.on('theme')`) when it differs from the
  // stored mode, for an Orca that has no `selectMode` (D27).
  orca.panels.handle('tint.setMode', async (input) => {
    const mode: unknown = (input as { mode?: unknown } | undefined)?.mode
    if (mode !== 'light' && mode !== 'dark') {
      throw invalidParams(`Tint: ${JSON.stringify(mode ?? null)} is not light or dark.`)
    }
    return request(setMode(mode))()
  })
  // The panel's light and dark button (D35): the command's toggle, answering the state with the new mode.
  orca.panels.handle('tint.toggleMode', request(toggleMode))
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
