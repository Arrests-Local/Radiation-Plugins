# Radiation Window Controls 0.2.0

**Windows x64 · Sunbird 0.8.6 · Native code · GPL-3.0-only**

> **Use at your own risk.** Native code runs with Discord's permissions. An incompatible build may affect window controls or cause crashes. Back up first and approve only code you trust. Provided without warranty under the [GPL](../LICENSE), sections 15–17.

## How it works

While Radiation Glass is active, the plugin hides the duplicate Windows caption and leaves the theme's clickable controls in place. Choose **Keep the original frame** to run just Auto Fit. Other themes keep their existing frame. An opt-in switch extends Auto Fit to other themes.

Auto Fit keeps a maximized Phoenix window one physical pixel inside the monitor's work area. This can preserve glass on Windows configurations where maximizing turns it gray. It uses the taskbar-aware work area and per-monitor DPI. Restored and minimized windows are left alone. After three rejected adjustments it pauses until the window is restored or its target changes.

The native worker targets the current Phoenix process's main window, backs off if it can't identify a single workspace and restores the caption on unload. Disabling Auto Fit stops further adjustments. Restore and maximize once to return to the OS bounds. No startup task, external helper or network access is needed for the window adjustment.

## Install or upgrade

Use the [Sunbird catalog](../README.md#add-the-catalog). Before enabling, disable earlier copies of Manic Window Controls and the separate Phoenix Fit startup helper. Existing Radiation users can use the migration ZIP to handle that step. To install a reviewed local build, stage the matching DLL using `Stage-Native.ps1 -SunbirdHome <path>` and import `radiation-window-controls.js`. Approve the native prompt only if you trust the library.

If you lose controls, use Alt+F4 and quit from the tray, then disable this plugin in Sunbird or move its JS file out of the plugins directory with Phoenix closed.

Build and test instructions are in the [project README](../README.md#build-and-publish).
