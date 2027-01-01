# AlwaysAnimate for Sunbird 0.1.7

> [!WARNING]
> This plugin runs native code inside Discord. Client changes can cause crashes, data loss or account restrictions. Review the source, back up your settings and enable only builds you trust.
>
> Copyright © 2026 Arrests-Local and contributors. [GNU GPL v3 only](LICENSE). Provided as is, without warranty. See sections 15–17 for limits on liability and the effect of applicable law.

This Windows x64 preview requests animated assets for user avatars, user profile banners, and group DM icons. It keeps the native player for animated server icons and banners and bypasses their hover checks. Animated icons and banners for the same server use a shared clock when their decoded loop durations match. Each animation keeps its own frame delays. Phoenix still controls playback for the other surfaces. This version supports Discord Phoenix 2.0.100825, 2.0.101321, 2.0.101652 and 2.0.102170. It validates the executable and animation entry points before attaching hooks.

Status emoji, gradient roles, nameplates, and general GIF or sticker autoplay need separate rendering hooks. This plugin has no access to account settings or messages.

## Install

### Radiation catalog

Use [the Radiation catalog](../README.md#add-the-catalog) to install **always-animate**. Existing users can apply **0.1.7** in **Sunbird → Updater**. It adds support for Phoenix 2.0.102170. Restart Phoenix once when you can disconnect from voice. Sunbird asks for a fresh native-code approval because the DLL changed. Approve it only if you trust this build.

### Offline copy

1. Extract the ZIP, open PowerShell in the extracted folder, and run `./Stage-Native.ps1` to stage the library in the local Sunbird cache.
2. Open Discord **Settings → Sunbird**, install the included `always-animate.js` from a file, and turn it on.
3. Approve Sunbird’s native-code prompt if you want to run the preview. Reopen the view displaying the asset to check playback.

To remove it, disable or uninstall AlwaysAnimate in Sunbird. The loader detaches its hooks. Each file can be inspected locally. The JavaScript bundle pins the DLL’s SHA-256 and uses a reserved `.invalid` host so there is no remote library fallback.

## Sources

The behaviors are based on [Vencord AlwaysAnimate](https://github.com/Vendicated/Vencord/tree/main/src/plugins/alwaysAnimate). The Windows picture-builder ABI and signatures were checked against [Phoecord’s picture hooks](https://github.com/Nanda070/phoecord/blob/ff02279d6d753f1e67c9b426770244092d8f527b/crates/phoecord-loader/src/hooks/cdn.rs). The plugin uses [Sunbird’s native library API](https://github.com/sunbird-tools/sunbird/blob/2282a20fd/crates/runtime/src/native.rs).
