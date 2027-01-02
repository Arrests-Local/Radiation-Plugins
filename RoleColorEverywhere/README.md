# Radiation RoleColorEverywhere

**0.4.0 · Windows x64 · Sunbird 0.9.0 (build 2026.12.31.0135) or later**

Radiation asks Sunbird to apply role colors to voice names and @mentions. Regular message text keeps its normal color. Under **Sunbird → Plugins → role-color-everywhere**, you can also turn on colors for member list headings, reaction lists and poll voters. Those three settings start off.

> [!WARNING]
> This community plugin modifies how Discord looks. Updates can break compatibility. Client modifications can put your account at risk. Back up your settings, review [Discord's Terms](https://discord.com/terms) and install only builds you trust. Use at your own risk.

## Install or update

1. Update Sunbird. If you're new to Radiation, [add its catalog](../README.md#add-the-catalog). Choose **role-color-everywhere** from **Arrests-Local/Radiation-Plugins**. The description starts with “Radiation RoleColorEverywhere”. Sunbird also lists another plugin under the same name.
2. Already using Radiation 0.3.0 from this catalog? Use **Sunbird → Updater**. The plugin name and the two original switch keys stay the same. The update replaces the old JavaScript plugin with a WebAssembly component. This version needs no separate DLL or native approval.
3. Check that the plugin is enabled. When upgrading from the old native version, fully quit and relaunch Phoenix once to unload the previous library. This disconnects voice.
4. Open a server with colored roles. Look for colored voice names and a colored @mention surrounded by ordinary text. You can turn either feature off independently.

If posted @mentions still appear in one color on Phoenix 2.0.102170, check **Accessibility → Role Colors → In names**. The optional [Radiation Mentions](../RadiationMentions) add-on handles posted mentions separately. It requires native approval and a restart. RoleColorEverywhere itself remains WebAssembly-only.

For an offline install, fully quit Phoenix. Back up any previous `role-color-everywhere.js` or `role-color-everywhere.wasm` outside Sunbird's plugins directory. Place only the [new component](role-color-everywhere.wasm) there and enable it under Plugins after launching Phoenix. Use the catalog for future updates.

## What changed

Sunbird handles role lookup, drawing and refreshing through its [role-color support](https://github.com/sunbird-tools/sunbird/tree/v0.9.0/crates/runtime-desktop/src/role_colors). The plugin registers five switches. It asks for no gateway, message, database, network or native permissions. Exact colors and gradients depend on Sunbird, the member's roles and available server data.

The [legacy sources](legacy) preserve the 0.3.0 native implementation for older builds. Keep only one version enabled.

## Development

The [switch definitions](role-color-everywhere/src/lib.rs) and [Cargo lockfile](Cargo.lock) use the Sunbird v0.9.0 SDK pinned to commit `b0b1c56af6d7c29420aead0377376f0e408c689f`. For a release, update the version in the plugin attribute, package manifest, lockfile and test together. Build from this directory using rustup with the included toolchain and Binaryen 134.a. Put `wasm-opt` on PATH or set `WASM_OPT` to its executable. The following commands use a separate SDK checkout next to the Radiation repository.

```powershell
git clone --depth 1 --branch v0.9.0 https://github.com/sunbird-tools/sunbird.git ../../sunbird-sdk
git -C ../../sunbird-sdk rev-parse HEAD
Push-Location ../../sunbird-sdk
cargo +nightly-2026-11-20-x86_64-pc-windows-gnu build --locked -p plugin-pack
Pop-Location
../../sunbird-sdk/target/debug/plugin-pack.exe ./role-color-everywhere --out .
node --test settings.test.mjs
```

Use a Windows GNU host toolchain for those commands. The test runs the packaged settings module against a small in-memory host. It checks the actual imports, five setting keys, corresponding Sunbird features and initial values.

## Credits and license

Inspired by [Vencord's RoleColorEverywhere](https://github.com/Vendicated/Vencord/tree/main/src/plugins/roleColorEverywhere). This independent Radiation plugin uses the [Sunbird SDK](https://github.com/sunbird-tools/sunbird/tree/v0.9.0/crates/sdk).

Copyright © 2026 Arrests-Local and contributors. [GNU GPL version 3 only](LICENSE). Provided as is, without warranty. See sections 15–17 for warranty and liability terms. [Third-party notices](THIRD-PARTY.txt).
