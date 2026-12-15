// The contract between the Tint panel (src/panel.ts) and the worker (src/worker.ts),
// declared once: both files read it.
import type { FavoriteSlot } from './colors'
import type { Mode } from './theme'

/** The color of the active workspace and the favorites, as the panel shows them. */
export interface TintState {
  readonly workspaceId: string | null
  readonly workspaceName: string | null
  /** `#rrggbb`, or null when the workspace has no color */
  readonly color: string | null
  /** The name of the color: a favorite's name, a preset name or a library name; null for another color or no color */
  readonly colorName: string | null
  /** The 8 favorite slots, in order; null is an empty slot. Present also with no active workspace. */
  readonly favorites: readonly FavoriteSlot[]
  /** The light or dark mode Tint applies last (storage key `mode`, D27). */
  readonly mode: Mode
}

declare module 'orca' {
  interface PluginRequests {
    /** The state of the active workspace. */
    'tint.state': { output: TintState }
    /** Saves `hex` for the active workspace; fails with `invalid_params` for a value `parseHex` refuses. */
    'tint.set': { input: { hex: string }; output: TintState }
    /** Removes the color of the active workspace. */
    'tint.clear': { output: TintState }
    /** Makes the color of the active workspace 10 points darker; with no color it changes nothing. */
    'tint.darken': { output: TintState }
    /** Makes the color of the active workspace 10 points lighter; with no color it changes nothing. */
    'tint.lighten': { output: TintState }
    /**
     * Stores the light or dark mode of Orca's theme, as the panel sees it, and applies both themes
     * again with that mode last (D27); fails with `invalid_params` for another value.
     */
    'tint.setMode': { input: { mode: Mode }; output: TintState }
    /**
     * Flips the stored light or dark mode and selects it in Orca, as the command
     * `Tint: Toggle light and dark` does (D35); never changes a workspace color. Works also with
     * no active workspace.
     */
    'tint.toggleMode': { output: TintState }
    /** Saves a random color that differs from the present color. */
    'tint.random': { output: TintState }
    /**
     * Sets favorite `slot` (1 to 8) to `name` and `hex`; fails with `invalid_params` for a slot
     * out of range or a value `parseHex` refuses.
     */
    'tint.editFavorite': { input: { slot: number; name: string; hex: string }; output: TintState }
    /** Empties favorite `slot` (1 to 8). */
    'tint.emptyFavorite': { input: { slot: number }; output: TintState }
    /** Puts the 8 presets back into the 8 slots. */
    'tint.resetFavorites': { output: TintState }
  }
  interface PluginPanelEvents {
    /** Posted after each change of the color, of the favorites or of the active workspace. */
    'tint.changed': TintState
  }
}
