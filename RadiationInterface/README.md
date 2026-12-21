# Radiation Interface 0.2.2

**Windows x64 · Sunbird 0.8.6 · Native code, HTTP and gateway permissions · GPL-3.0-only**

> **Use at your own risk.** Native code runs with Discord's permissions. Incompatible builds can cause crashes or leave controls hidden. Back up your layout and review the source before approving. Provided without warranty under the [GPL](../LICENSE), sections 15–17.

## What it does

**Voice Inbox** reads the selected channel ID and queries its type in Phoenix's local channel cache. Opening a voice channel hides Inbox and adjusts the header spacing. Staying connected to a call while visiting text channels keeps Inbox in place. No message text is needed.

**Photo** uses Windows UI Automation on a background thread in Phoenix. It checks the active workspace for zoom and viewer Close controls. The toolbar must also include Save Image or the combination of Favorites, Forward and Open in Browser used by embedded images. Play, Pause and Save Video disqualify the toolbar. It relies on English button names. Localized clients or future control changes may leave the dots visible. The plugin never clicks, downloads images, captures screenshots or starts a separate program.

Each feature has its own switch. The fast timer reads a cached viewer state. The viewer and voice features use Sunbird's theme parameters and never rewrite CSS.

## Automatic theme updates

With **Automatically update Radiation Glass** enabled (the default), Interface checks at activation and every 30 minutes while that theme is active. A failed download is retried after five minutes. **Check for theme updates now** runs a single check, even with automatic checks turned off. See [one-time setup](../README.md#set-up-automatic-updates-once).

The HTTP permission lets Interface fetch the release manifest and versioned bundle from `raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/`. Redirects are blocked. Requests contain no local paths, user IDs, Discord tokens or local hashes. GitHub receives the network request. The bundle carries only CSS, five fonts and their license. SHA-256 checks catch mismatches, but the manifest and files come from the same repository. Enable automatic updates only if you trust its publisher. Plugin updates still go through Sunbird.

The Windows worker checks fixed filenames in the same Sunbird profile. It skips legacy layouts, unrecognized stylesheets, local edits and newer versions. Changed files are staged and verified before installation. The worker copies originals to `RadiationGlassBackups` under the Sunbird folder, replaces CSS last for the file watcher and attempts rollback if a replacement fails. Saved colors remain in Sunbird. Changing themes or disabling the feature cancels an outstanding check. New fonts may need a restart.

To revert a successful automatic update, disable automatic checks and quit Phoenix. In the newest applicable backup, copy the saved CSS to `themes` under its original name and any saved fonts and license to `themes/fonts/radiation-glass`. Only previously existing files that were replaced have backup copies. The standalone theme launcher's restore command covers that launcher's operations only.

## Theme compatibility

The [catalog](../README.md#add-the-catalog) supplies the plugin. [Radiation Glass 1.2.0](../RadiationGlass) ships all four parameters. It needs a theme that declares all four select parameters below and uses their CSS variables. Each must list the resting option first. With an unsupported theme the plugin stays inactive. Existing Radiation Glass users should use the migration ZIP once to convert their layout and retire the separate Voice Inbox and Photo components.

| Select parameter | Options | Target |
| --- | --- | --- |
| `radiation_dots` | `14px\|-200px` | Vertical offset of the three window controls |
| `radiation_inbox` | `21px\|-200px` | Vertical offset of Inbox |
| `radiation_left` | `48px\|14px` | Start padding of the thread header |
| `radiation_right` | `202px\|162px` | End padding of the thread header |

To install a reviewed local build, stage the matching DLL using `Stage-Native.ps1 -SunbirdHome <path>` and import `radiation-interface.js`. Enable one native plugin at a time.

## Recovery and testing

Unload restores the resting values. A crash can interrupt restoration. If a button stays hidden, restart with the plugin active or disable it and select the first option for each of these four settings in the theme's gear menu. ESC should still close the viewer.

The [project tests](../README.md#build-and-publish) exercise synthetic Windows controls and simulated theme, navigation and plugin lifecycles. Confirm normal chat, voice side chat, images, video, maximize and restore in the actual client before rollout.
