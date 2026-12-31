# Tint for Orca

![Tint: each Orca workspace gets its own color](assets/cover.png)

Tint gives each Orca workspace its own color. You see at a glance which workspace is open.

The idea comes from the Peacock extension for VS Code.

![Switching workspaces changes the window color](assets/demo.gif)

## What it does

- It saves one color for each workspace. The color stays after Orca starts again.
- A new workspace gets a random color the first time you open it, see [New workspaces](#new-workspaces).
- When you switch to a workspace, Tint colors the top bar (tab bar), the dividers at the window edge and the card of the active workspace in the sidebar. The tabs on the top bar are dark: the other tabs get the dark shade of the left sidebar, or a slightly lighter one on a dark color, so that they stand out from the bar. The active tab gets a darker shade of the color with white text. The left sidebar, the left top row, the status bar and the gutter around the center pane get a dark shade of the color. The status bar shows the color name (the favorite, preset or library name, else the hex value), for example `● Indigo`. A workspace with no color shows `● Tint`. Click the item to open the right sidebar, and click it again to close it.
- A workspace with no color shows the plain Tint base theme: Orca dark, or Orca light in light mode.
- A workspace switch or a color change fades the window from the old color to the new one in a few quick steps (about 300 ms). A switch made during a fade ends on the new workspace's color. The base theme, a light and dark switch and the first color after Orca starts change at once.
- Tint follows Orca's light or dark mode, see [Light mode](#light-mode).

## New workspaces

The first time you open a new project or worktree, Tint gives it a random color and saves it. It picks the color as `Tint: Random color` does, so it does not look like the color of another workspace.

- The workspaces that Orca lists when Tint first starts, or first starts after an update from 1.4.0 or older, do not change. One with no color stays plain.
- A workspace you make while Tint is off gets a color when you open it. After an Orca update Tint may read the list again first; then the workspaces in that list do not change.
- A workspace that was archived or hidden at that time can get a color when you bring it back.
- To remove a color for good, press `Mod+Alt+0`, run `Tint: Clear workspace color` or press **Clear** in the Tint panel. Tint does not give that workspace a new one by itself.
- Tint gives no new colors until Orca has given it the whole list of workspaces one time. Orca cannot do that with more than 500 workspaces, or while a WSL host does not run.
- A workspace on another paired computer gets no color, because Orca does not list it for plugins. Press **Random** to give it one.

## Favorites

Tint has 8 favorite slots. Each slot holds a name and a color, or is empty. On first start the slots hold the 8 preset colors:

| Slot | Name | Color |
| --- | --- | --- |
| 1 | Indigo | `#44419a` |
| 2 | Ocean | `#1a6e9c` |
| 3 | Forest | `#2b6a3a` |
| 4 | Plum | `#753c86` |
| 5 | Rust | `#a3431b` |
| 6 | Crimson | `#8b2b42` |
| 7 | Teal | `#0b6e6e` |
| 8 | Gold | `#8a6d0b` |

You edit, empty and reset the slots in the Tint panel, and you save the present color into a slot with `Tint: Save current color as favorite`.

## Color library

Tint has a library of 61 named colors from 17 popular palettes, for example `Catppuccin Mauve`:

- Ten editor palettes: Catppuccin (3), Gruvbox (5), Nord (5), Dracula (3), Tokyo Night (4), Rosé Pine (5), Solarized (5), One Dark (3), Everforest (3) and Kanagawa (4).
- Three more editor palettes, found through [Colorschemes for the discerning developer](https://nathan-long.com/blog/colorschemes-for-the-discerning-developer/): Tomorrow (3), Iceberg (2) and Oceanic Next (3).
- Four palettes from [the popular palettes of Coolors](https://coolors.co/palettes/popular): Ocean Blue Serenity (3), Fiery Red Sunset (3), Purple Raindrops (3) and Fresh Greens (4). Coolors names only the palettes, so the color names are Tint's.

Every two library colors differ clearly in the window: by at least 0.06 in OKLab distance. A palette color that is closer than that to another library color is left out. In the last seven palettes, so is one that is gray, nearly black or too pale for the window. A workspace with a color that was in an older library keeps it and shows its hex value.

Each color has two values from the palette's official source: the **accent**, the color of the palette's dark theme (Catppuccin Mocha Mauve `#cba6f7`), and the **deep** color, the same accent of the palette's light theme (Catppuccin Latte Mauve `#8839ef`; Gruvbox light, Dracula's light theme Alucard, Tokyo Night Day, Rosé Pine Dawn, One Light, Everforest light, Kanagawa Lotus, Tomorrow and the light Iceberg). Nord, Solarized, Oceanic Next and the four Coolors palettes have one set of colors, so their deep color is the accent.

`Tint: Random color` gives a library color half of the time, and any color at all the other half, as the Peacock extension does. A random color too pale for the window is made a little darker, so that its text stays readable. Random never gives the color the workspace has now, and it avoids a color that looks like the color of another workspace (closer than 0.06 in OKLab distance); `Tint: Random favorite` does the same. Only the workspaces that Orca lists count, not a removed one. When every library color or every favorite is too close to a used one, Random takes the one farthest from the used colors. A color you pick by hand has no such limit. A color that is a favorite, a preset or a library color shows its name, any other color its hex value.

For a library color, Tint colors the window with the deep color, exactly as the palette defines it: Catppuccin Mauve applies `#8839ef`. Only a color too pale for the window is made a little darker; today that is Nord Yellow alone, which applies `#e9c783` in place of `#ebcb8b`. The status bar shows the library name, for example `● Catppuccin Mauve`. The library name also names a color typed with its accent or deep value.

Favorites, custom hex values and the results of Darken and Lighten are applied as they are.

Tint 1.0.0 to 1.3.0 applied darker or calmer versions of the library colors. A workspace that has one of them moves to the official color once, at the first start after the update. A color that is no longer in the library stays as it is, and so do your favorites.

## Commands and shortcuts

Each command works in the active workspace. Type `Tint:` in the command palette to see them all. `Mod` is Cmd on macOS and Ctrl on other systems.

| Command | Shortcut | Does |
| --- | --- | --- |
| `Tint: Apply favorite 1` | `Mod+Alt+1` | sets the color of favorite 1; an empty slot changes nothing and says `Tint: favorite 1 is empty.` |
| `Tint: Apply favorite 2` | `Mod+Alt+2` | the same for favorite 2 |
| `Tint: Apply favorite 3` | `Mod+Alt+3` | the same for favorite 3 |
| `Tint: Apply favorite 4` | `Mod+Alt+4` | the same for favorite 4 |
| `Tint: Apply favorite 5` | `Mod+Alt+5` | the same for favorite 5 |
| `Tint: Apply favorite 6` | `Mod+Alt+6` | the same for favorite 6 |
| `Tint: Apply favorite 7` | `Mod+Alt+7` | the same for favorite 7 |
| `Tint: Apply favorite 8` | `Mod+Alt+8` | the same for favorite 8 |
| `Tint: Random color` | `Cmd+Ctrl+Shift+K` (macOS) | sets a random color: half of the time one of the color library, else any color; never the color the workspace has now |
| `Tint: Random favorite` | none | sets a random filled favorite that is not the color the workspace has now |
| `Tint: Save current color as favorite` | none | saves the color into the first empty slot, else into slot 8; the name is the preset name, the library name (`Dracula Purple`) or the hex value |
| `Tint: Darken color` | none | makes the color 10% darker (10 points of HSL lightness) |
| `Tint: Lighten color` | none | makes the color 10% lighter (10 points of HSL lightness) |
| `Tint: Copy current color` | none | shows the hex value of the color in the command result; Orca gives plugins no clipboard call, so copy it from there |
| `Tint: Clear workspace color` | `Mod+Alt+0` | removes the color; the workspace shows the plain base theme |
| `Tint: Clear all workspace colors` | none | removes the colors of every workspace |
| `Tint: Toggle light and dark` | `Mod+Alt+L` | switches Tint and Orca between light and dark at once; works in every Orca version, also with no workspace open |
| `Tint: Show color panel` | none | opens the right sidebar, or closes it when it is open; a click on the status bar item runs this command |

## The Tint panel

Click the Tint item in the status bar (`● Indigo` or `● Tint`), or run `Tint: Show color panel`. This opens the right sidebar. A second click closes it again.

The first time, select the panel **Tint** in the right sidebar (the palette icon in its activity bar). Orca remembers the panel that the right sidebar showed last, so the next clicks open the Tint panel directly. Orca has no call that opens one plugin panel, so if you select another panel in the right sidebar, the next click opens that panel: select **Tint** again.

![The Tint panel in the right sidebar](assets/screenshots/windows.png)

The panel shows each color as a color. One click applies a color. **Random** (on macOS), **Clear**, the light and dark button and the favorite tiles show their shortcut in a tooltip. From top to bottom:

- **Workspace and color.** The name of the active workspace, and a wide swatch in the workspace color with the color name and the hex value on it; for a library color it also shows the accent in smaller text, for example `#8839ef accent #cba6f7`. A workspace with no color shows `No color` and `Pick a swatch or press Random.`
- **Action row.** **Random** sets a random color, as `Tint: Random color` does: half of the time a library color, else any color. The 4 color buttons: **Darken** (circle with a minus) and **Lighten** (circle with a plus) move the color 10 points of lightness, as `Tint: Darken color` and `Tint: Lighten color` do; **Copy hex** copies the hex value to the clipboard and shows `Copied #1a6e9c` for 2 seconds; **Clear** (eraser) removes the color. The 4 color buttons are disabled when the workspace has no color. The last button switches Orca between light and dark, as `Tint: Toggle light and dark` does: a moon (**Switch to dark mode**) in light mode, a sun (**Switch to light mode**) in dark mode. It never changes the workspace color and works also with no workspace open.
- **Favorites.** The 8 favorite slots as color tiles in 4 columns, with the slot number (the number of the shortcut `Mod+Alt+1` to `Mod+Alt+8`) and the name below each tile. A click sets that color. A ring marks the tile of the workspace color. An empty slot is a dashed `+` tile: a click saves the workspace color into that slot.
- **Custom color.** The square picker button opens the system color picker; the color you pick is applied when the picker closes. Or type a hex value in the field (`#rgb` or `#rrggbb`, with or without `#`, any case): the picker button shows it while you type, and Enter or **Apply** sets it. The panel marks a value that is not a hex color with `Not a hex color. Use #rgb or #rrggbb.` and changes nothing.
- **Library.** The 61 library colors as round swatches, one row for each palette. Point at a swatch (or focus it) to see its name and hex value in the Library header. Each swatch shows the color the window gets (the deep color, see Color library above) with a thin ring in the palette's accent. A click sets that color. A ring marks the swatch of the workspace color.

**Edit mode.** Click **Edit** in the Favorites header to change the slots; the button then says **Done**.

- A click on a tile opens a form below the tiles for that slot, with **Name** and **Hex** (and a picker button). **Use current color** fills in the workspace color, **Save** (or Enter) saves the slot, **Cancel** (or Escape) closes the form. The form of an empty slot starts from the workspace color.
- The `×` button on a tile empties the slot (Delete or Backspace on a focused tile does the same).
- **Reset favorites** asks `Put the 8 presets back?`; **Reset** puts the 8 preset colors back into the 8 slots.
- **Done** closes the form and ends Edit mode.

**Keyboard.** Tab goes through the action row, **Edit**, the favorites, the custom color row and the library. The favorites and the library are each one Tab stop: the arrow keys move between the swatches, Home and End go to the ends of a row, and Enter or Space applies the color.

The panel changes the colors and the favorites through the plugin's worker, the same way as the commands, so the panel and the commands always show the same state. With no active workspace the panel shows `No workspace is active.` and its controls are disabled. The panel uses the colors of your Orca theme for its own surfaces and text.

## Light mode

![An Orca window in light mode, tinted Catppuccin Mauve](assets/screenshots/windows-light.png)

Tint has a light theme too: a white center pane, dark text, Orca's default light terminal colors, and a light shade of the workspace color for the tab bar and the other tabs; the sidebar and the status bar get a lighter shade of it. The active tab is white, like the center pane below it. A dark color gets a deeper shade than a bright one, and a vivid color a stronger one than a dusty one, so that two workspaces look different: the shades of every two library colors and presets differ by a step the eye can see (at least 0.02 in OKLab distance).

Tint follows the light or dark mode you pick in Orca. How it does that depends on your Orca version:

- **An Orca with the `selectMode` option of `appearance.apply`.** No Orca release has it yet ([stablyai/orca#68880](https://github.com/stablyai/orca/pull/68880) is open). On each color change Tint publishes both its light and its dark theme without touching Orca's mode, so Orca shows the Tint theme of the mode you picked: Light, Dark and System all work by themselves. Only `Tint: Toggle light and dark` changes Orca's mode. When Tint has not learned Orca's mode from the Tint panel, the first `Tint: Toggle light and dark` may select the mode Orca already shows; run it again.
- **Any other Orca (each release until now).** Each theme Tint applies also sets Orca's mode, so Tint applies only the theme of the mode it learned last, once per workspace switch or color change: the other mode never flashes in between. The theme of the other mode is applied only when the mode changes. Tint learns your mode from the Tint panel: open the Tint panel once after Orca starts. The panel then asks Orca to keep it loaded while it is hidden and tells Tint each time you switch Orca between light and dark. Orca may still close a hidden panel after a long time or to make room for another one; open the Tint panel again and it reports your mode again. Or run `Tint: Toggle light and dark` (`Mod+Alt+L`), or press the light and dark button at the end of the panel's action row, to switch Tint's mode at once. With the panel closed, Tint still notices a switch of Orca's mode and follows it at the next workspace switch or color change; until then the window shows the last light or dark colors Tint applied for that mode. A mode switch made within about 1.5 seconds after Tint applied its colors is missed until the panel or the toggle reports it.

Tint keeps the mode in its storage (`dark` on first start), so it stays after Orca starts again.

## Important: Tint replaces your theme

Tint applies its own light and dark themes as the app theme, the editor theme and the terminal theme. It replaces the theme you selected in Orca, and it does not put your theme back. To get your theme back, disable Tint and select your theme again in Settings.

The terminal colors do not change with the workspace color: Tint uses Orca's default dark or light terminal colors.

## Install

In Orca, open Settings > Plugins, find **Tint** in the Orca Community Plugins catalog and install it. Or run this command in a terminal:

```sh
orca plugin install anindosarker/Tint
```

Orca then asks you to approve the access the plugin needs: read your workspaces (`workspace:read`), run Orca's built-in command that opens the right sidebar (`workspace:write`), keep its own storage (`storage:own`) and publish app, editor and terminal colors (`appearance:write`). Approve it to start the plugin.

## Develop

Load your copy of the repository in development mode:

```sh
orca plugin dev load <path of the repository>
orca plugin types .        # writes the typings to .orca/types/
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
npx tsc -p .
```

## License

MIT, see [LICENSE](LICENSE).
