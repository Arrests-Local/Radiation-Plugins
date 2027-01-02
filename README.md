# Radiation Plugins for Sunbird

> [!WARNING]
> **Use at your own risk.** AlwaysAnimate, Radiation Mentions, Radiation Window Controls and Radiation Interface run native code with Discord's access to your computer and account. RoleColorEverywhere 0.4.0 uses Sunbird's built-in role colors through WebAssembly. Radiation Members uses JavaScript and reads server counts and voice events. A bad or incompatible build can cause crashes, data loss or exposure of private information. Client modifications can put your account at risk. Review [Discord's Terms](https://discord.com/terms), back up your settings and approve only builds you trust.
>
> **[GNU GPL version 3 only](LICENSE) · No warranty.** The software is provided as is. Sections 15–17 of the license disclaim warranties and limit the liability of copyright holders and contributors for damages, subject to applicable law and any written commitments. Those limits may not apply in every situation.

Six optional Discord Phoenix plugins for Windows x64 with Sunbird. AlwaysAnimate, RoleColorEverywhere and Radiation Mentions work with any theme. The other three plugins extend [Radiation Glass](RadiationGlass), which can update automatically through Radiation Interface.

| Plugin | Version | What changes |
| --- | --- | --- |
| [AlwaysAnimate](AlwaysAnimate) | 0.1.7 | Animated server icons and banners play without hovering. Matching loops stay in sync. |
| [RoleColorEverywhere](RoleColorEverywhere) | 0.4.0 | Voice names and @mentions use role colors. Optional switches cover member list headings, reactions and poll voters. Regular messages keep their text color. |
| [Radiation Mentions](RadiationMentions) | 0.1.1 | Restores role colors and gradients on posted @mentions that all appear in one color. Requires Phoenix 2.0.102170 and a restart after native approval. |
| [Radiation Members](RadiationMembers) | 0.1.0 | Shows online, total and voice counts above the first role. Requires Glass 1.3.0 and Sunbird 0.8.7 or later. |
| [Radiation Window Controls](RadiationWindowControls) | 0.2.0 | Suppresses duplicate caption buttons on Radiation Glass and adds a one-pixel Auto Fit inset when maximized. |
| [Radiation Interface](RadiationInterface) | 0.2.2 | Hides Inbox during voice chat and the window dots over expanded images. Checks GitHub for Radiation Glass theme and font updates. |

**Upgrading from the older Radiation setup?** Use your Radiation migration ZIP once before relying on the catalog. The catalog cannot retire your old startup helpers or convert the two private theme files. Running duplicate window managers or layout plugins can cause conflicts. The migration links the four original plugins to this catalog. Add Radiation Members separately if you want counts.

AlwaysAnimate 0.1.7 and RoleColorEverywhere 0.4.0 were tested together on **Phoenix 2.0.102170** and **Sunbird 0.9.0** on Windows x64. RoleColorEverywhere requires Sunbird build 2026.12.31.0135 or later. AlwaysAnimate still checks for a supported Phoenix renderer. Check compatibility before updating.

## Radiation Glass

[Theme setup and credits](RadiationGlass/README.md) · [Changes](RadiationGlass/CHANGELOG.md) · [Windows package](dist/radiation-glass/Radiation-Glass.zip)

### Set up automatic updates once

1. Set up [Mica For Everyone](https://github.com/MicaForEveryone/MicaForEveryone) with Acrylic and enable Shader Background in Sunbird. [See the setup guide](RadiationGlass/README.md).
2. [Add the catalog](#add-the-catalog) and enable **Radiation Interface 0.2.2** or later. Review the native code and HTTP permission. If you used the migration package and already have Glass 1.2.0 or later with Interface 0.2.2 or later, you can skip the import.
3. Open **Sunbird → Themes → Install from URL**. For a fresh installation, paste the following address once and select **Radiation Glass**.

   ```text
   https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/RadiationGlass/RadiationGlass.theme.css
   ```

For an existing single-layout installation named `Radiation-Transparent-for-Sunbird.theme.css`, the [matching theme link](https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/radiation-glass/Radiation-Transparent-for-Sunbird.theme.css) preserves the original filename. Keep only one copy. The two-layout package and old Photo helper require the migration first.

Sunbird saves a local copy of the CSS. Interface checks the [release manifest](RadiationGlass/release.json) when Glass becomes active and every 30 minutes while Phoenix runs. It adds any missing fonts and installs published theme releases. You can turn off automatic updates or use **Check for theme updates now** in Interface settings. Local stylesheet edits pause automatic replacement. No repeated imports or scripts are needed.

For an offline installation, extract the [Windows package](dist/radiation-glass/Radiation-Glass.zip) and run **Install Radiation Glass.cmd**. Its manual update and restore commands work independently of Interface.

## Add the catalog

1. In **User Settings → Sunbird → Plugin Catalog**, click **+ Repository**.
2. Paste the complete URL below. Use the raw index URL shown here, including `external.json`.

   ```text
   https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/external.json
   ```

3. Install the plugins you want from this catalog. If you imported a local copy before, reinstall it from this catalog once to connect it to updates. If your installer already linked this catalog, skip this step.
4. Enable **one plugin at a time** under **Plugins**. Review each native-code prompt. If a prompt disappears, quit Phoenix completely and open it through Sunbird again.

## Get updates

### Restore colors on posted @mentions

On Phoenix 2.0.102170 with Sunbird 0.9.0, keep RoleColorEverywhere 0.4.0 for voice colors. If posted @mentions all appear in one color, refresh the [catalog](#add-the-catalog) and install **radiation-mentions** separately. Enable it, review the native-code prompt and restart Phoenix after approval. [Setup and compatibility](RadiationMentions#install).

### Add member counts to an existing setup

1. Use Sunbird 0.8.7 or later. Open **Sunbird → Plugins → Radiation Interface** and select **Check for theme updates now**. Confirm that Radiation Glass is active and at least version 1.3.0.
2. In **Sunbird → Plugin Catalog**, refresh the [catalog](#add-the-catalog), install **radiation-members** once and enable it under **Plugins**. The theme feed cannot install new plugins.
3. When you can disconnect from voice, fully quit and reopen Phoenix once to load the new font and voice roster. Open a server member list. The green dot shows estimated online members, the ring shows the total and the mic shows people in voice.

### Update installed plugins

**Upgrading from RoleColorEverywhere 0.3.0 or AlwaysAnimate 0.1.6?** Update Sunbird first. Choose the **Arrests-Local/Radiation-Plugins** source for `role-color-everywhere` if another catalog lists the same name. Apply both updates in **Sunbird → Updater** and restart Phoenix once when you can disconnect from voice. Only AlwaysAnimate needs a new native approval for this pair. If you trust that build, approve it when prompted.

Use **Sunbird → Updater** to check for and apply published **plugin** versions. Theme updates run separately through Radiation Interface. **Reload All** reruns the copies already installed. A changed native library can require fresh approval. Restart Phoenix if the changes don't appear.

To roll back, disable the affected plugin and fully quit Phoenix. Restore a previous compatible build from your backup. When downgrading the window plugins, restore the matching theme and previous helpers together.

## Build and publish

The catalog under [dist](dist) distributes RoleColorEverywhere as a single WebAssembly component. The four native plugins use versioned GitHub URLs to fetch the matching DLL if it isn't already cached. Sunbird checks the plugin against the index and each DLL against its script's SHA-256. See the [Radiation Mentions build and checks](RadiationMentions#offline-install-and-build) when releasing that plugin.

1. Bump the changed plugin's source version and update its README. Follow the [role plugin build instructions](RoleColorEverywhere#development) for WebAssembly. For AlwaysAnimate use its `compile.ps1` with Zig 0.15.2 and the Windows SDK. For the two window plugins use `compile-window.ps1` and `test-window.ps1` at the repository root.
2. Run `node --test window.test.mjs theme-update.test.mjs RoleColorEverywhere/*.test.mjs RoleColorEverywhere/legacy/*.test.mjs RadiationMembers/*.test.mjs` at the repository root with Node.js 22 or 24. Run the [font checks](RadiationMembers/README.md#development) for changes to the counter row and `pwsh -NoProfile -File test-theme-native.ps1` for the temporary-profile update and recovery checks. Test the native changes against each supported Phoenix build before publishing.
3. Run `node catalog.mjs` then `node catalog.mjs --check`. Review the new version directory and `external.json`. Published version directories should remain unchanged.
4. Commit the source, versioned files and updated index together on `main`. Verify the published URLs and hashes. Sunbird checks the plugin version to decide when to offer an update.

## Theme releases

Bump the version header in `RadiationGlass/RadiationGlass.theme.css` and update the changelog. Run `node theme.mjs`, `node theme.mjs --check`, then `pwsh -NoProfile -File package-glass.ps1` from the repository root. The package script tests a disposable install, simulated online updates and rollback before creating the download. Verify the release in Phoenix, then publish the source, manifest, versioned assets and package together. Keep released version directories immutable. The generator uses previous versions to recognize unchanged installations and writes `assets.json` for the in-plugin updater. The theme has no entry in `external.json`.

## Credits and license

Inspired by [Vencord](https://github.com/Vendicated/Vencord). Built for [Sunbird](https://github.com/sunbird-tools/sunbird). See each plugin folder for implementation notes and credits. This is an independent community project.

Copyright © 2026 Arrests-Local and contributors. Radiation code is available under the [GNU General Public License version 3 only](LICENSE). Bundled fonts and third-party contributions retain their [individual notices](RadiationGlass/README.md#credits-and-terms).
