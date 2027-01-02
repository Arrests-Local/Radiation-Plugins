# Radiation Mentions

**0.1.1 · Windows x64 · Phoenix 2.0.102170 · Sunbird 0.9.0**

Restores role colors and gradients on @mentions in posted server messages when everyone appears in one color. The plugin changes the mention text only. Your theme still controls the background. Drafts and voice names stay with Sunbird and [RoleColorEverywhere](../RoleColorEverywhere).

> [!WARNING]
> This optional plugin runs native code inside Discord with the same access as the client. An incompatible build can cause crashes or data loss. Client modifications can put your account at risk. Review the code, back up your settings and approve only builds you trust.
>
> [GNU GPL version 3 only](LICENSE). Use at your own risk. No warranty. See sections 15–17.

## Install

1. Confirm that you use the Phoenix and Sunbird versions above. In Discord, set **User Settings → Accessibility → Role Colors** to **In names**. If mentions already look right, you can skip this plugin.
2. [Add the Radiation catalog](../README.md#add-the-catalog) or refresh it. In **Sunbird → Plugin Catalog**, install **radiation-mentions** from **Arrests-Local/Radiation-Plugins**. This is a separate entry. Keep Radiation RoleColorEverywhere 0.4.0 enabled for voice colors. Retire any older 0.3.x native version before enabling this add-on.
3. Enable **Radiation Mentions** under **Plugins**. Review the native-code prompt. If you trust this build, select **Allow Native Code**.
4. **Restart Phoenix after approval.** This disconnects voice. The restart lets the plugin identify mentions before Phoenix caches the messages. If no restart prompt appears, fully quit Phoenix and reopen it.
5. Open a server message that mentions members with different colored roles. Their names should use their respective colors. Uncolored or uncached roles may keep the theme's default.

Use **Sunbird → Updater** for future versions. To remove the behavior, disable **radiation-mentions** and fully restart Phoenix. The Chat Mentions switch in RoleColorEverywhere controls Sunbird's own feature independently.

## How it works

The native library checks the client build and the expected text rendering functions before registering callbacks through Sunbird. On approved restarts it tags the text runs for user and role mentions early. Later it applies colors as the text is drawn. Unsupported client builds fail the compatibility checks.

The JavaScript requests `gateway` and `native`. It uses the local Phoenix cache to match posted mentions with server roles, and listens for edits and role changes. The lookup queries select identifiers and role data without retrieving message bodies. The plugin clears its palette cache on channel and account changes. The catalog copy loads its SHA-256 pinned DLL from this repository. It does not upload chat data or write diagnostic logs of mentions.

## Offline install and build

For offline use, fully quit Phoenix and run `Stage-Native.ps1` from this folder to stage the verified DLL. Import the adjacent `radiation-mentions.js` through Sunbird, then follow the approval and restart steps above. The catalog version already includes the library URL, so it needs no staging script.

From this directory, use Windows x64, Zig 0.15.2, the Windows SDK, PowerShell 7 and Node.js 22.13+ or 24. Adjust the client and SDK paths for your installation.

```powershell
./compile.ps1 -Client "$env:LOCALAPPDATA/DiscordPhoenix/app/Discord.exe"
node build.cjs
node --test mentions.test.cjs
```

The native tests map the client file read-only and simulate startup, cached messages, gradients, UTF-8, accessibility flags and reloads. The JavaScript tests use a synthetic in-memory database. Only `mentions.dll` ships as the plugin library. The test library stays local.

The color resolver and text rendering code derive from Radiation's [earlier role plugin](../RoleColorEverywhere/legacy). See [the release workflow](../README.md#build-and-publish) for catalog checks.
