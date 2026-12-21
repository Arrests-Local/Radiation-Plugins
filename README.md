# Radiation Plugins for Sunbird

> [!WARNING]
> **Use at your own risk.** Both plugins run native code with Discord's access to your computer and account. A bad or incompatible build can cause crashes, data loss or exposure of private information. Client modifications can put your account at risk. Review [Discord's Terms](https://discord.com/terms), back up your settings and approve only builds you trust.
>
> **[GNU GPL version 3 only](LICENSE) · No warranty.** The software is provided as is. Sections 15–17 of the license disclaim warranties and limit the liability of copyright holders and contributors for damages, subject to applicable law and any written commitments. Those limits may not apply in every situation.

Two optional Discord Phoenix plugins for Windows x64. Each works independently with Sunbird. You can use any theme.

| Plugin | Version | What changes |
| --- | --- | --- |
| [AlwaysAnimate](AlwaysAnimate) | 0.1.6 | Animated server icons and banners play without hovering. Matching loops stay in sync. |
| [RoleColorEverywhere](RoleColorEverywhere) | 0.2.9 | Voice names and posted @mentions use role colors and gradients. Speaking brightens names. Regular messages keep their text color. |

Both builds support Phoenix **2.0.101652** and **2.0.101321**. The current pair was tested live on 2.0.101652 with Sunbird 0.8.6. New Phoenix builds can change the renderer. Check compatibility before updating.

RoleColorEverywhere uses gateway events and locally cached member, role and message data. AlwaysAnimate changes animation playback. Neither plugin needs a separate login.

## Add the catalog

1. In **User Settings → Sunbird → Plugin Catalog**, click **+ Repository**.
2. Paste the complete URL below. Use the raw index URL shown here, including `external.json`.

   ```text
   https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/external.json
   ```

3. Install the plugins you want from this catalog. If you imported a local copy before, reinstall it from this catalog once to connect it to updates. If your installer already linked this catalog, skip this step.
4. Enable **one plugin at a time** under **Plugins**. Review each native-code prompt. If a prompt disappears, quit Phoenix completely and open it through Sunbird again.

## Get updates

Use **Sunbird → Updater** to check for and apply published versions. **Reload All** reruns the copies already installed. A changed native library can require fresh approval. Restart Phoenix if the changes don't appear.

To roll back, disable the affected plugin and fully quit Phoenix. Restore a previous compatible build from your backup. Disabling both plugins and restarting leaves Discord's stock rendering in place.

## Build and publish

The source folders contain the Windows C sources, tests, build scripts, pinned binaries and local-only JavaScript bundles. Their setup instructions are for offline installations. The catalog copies under [dist](dist) use versioned GitHub URLs to fetch the matching DLL if it isn't already cached. Sunbird checks the script against the index and each DLL against its script's SHA-256.

1. Bump the plugin version in `AlwaysAnimate/always-animate.js` or `RoleColorEverywhere/role-color-everywhere.js.in`. Update the corresponding README. Use the plugin's `compile.ps1` with Zig 0.15.2 and the Windows SDK for a native rebuild. For role plugin JavaScript changes, regenerate its bundle with `node build.cjs` in that folder.
2. With Node.js 24, run `node --test RoleColorEverywhere/*.test.mjs` at the repository root. Test the native changes against each supported Phoenix build before publishing.
3. Run `node catalog.mjs` then `node catalog.mjs --check`. Review the new version directory and `external.json`. Published version directories should remain unchanged.
4. Commit the source, versioned files and updated index together on `main`. Verify the published URLs and hashes. Sunbird checks the script's version to decide when to offer an update.

## Credits and license

Inspired by [Vencord](https://github.com/Vendicated/Vencord). Built for [Sunbird](https://github.com/sunbird-tools/sunbird). See each plugin folder for implementation notes and credits. This is an independent community project.

Copyright © 2026 Arrests-Local and contributors. You may use, modify and redistribute this project under the [GNU General Public License version 3 only](LICENSE).
