# Radiation Glass 1.3.0

A Windows 11 glass theme for Discord Phoenix with Sunbird 0.8.6 or later. It uses a single layout for text and voice chat, green controls, translucent panels and five local font weights. Radiation Interface 0.2.2 adds automatic theme updates and context-sensitive controls. Window Controls keeps the glass effect when maximized.

> **Before installing** · Only run copies you trust. Client modifications can cause compatibility problems. Back up any custom CSS and review changes before installing.

## First install

1. Launch your chosen Phoenix client through Sunbird once. If you already use the older Radiation two-layout package or separate Photo helper, run your Radiation migration package first. It includes this theme.
2. Enable Windows transparency effects. Install [Mica For Everyone](https://github.com/MicaForEveryone/MicaForEveryone) and keep it running. Add a process rule for the Phoenix executable, usually `Discord.exe`. Set the backdrop preference to **Acrylic**, use rounded corners and enable **Extend frame into client area** and **Blur behind**. The original reference setup uses a light title bar. Avoid changing global rules. A process rule can affect other clients using the same executable name.
3. In Sunbird enable **Shader Background**. If you have **Desktop Themes**, set its preset to **Off**.
4. Add the [Radiation Plugins catalog](https://github.com/Arrests-Local/Radiation-Plugins#add-the-catalog) in Sunbird and enable **Radiation Interface 0.2.2** or later. Review its HTTP and native-code permissions. If you already migrated and have this theme and plugin, you are done.
5. For a fresh install, paste the following link once in **Sunbird → Themes → Install from URL**, then select **Radiation Glass**.

   ```text
   https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/RadiationGlass/RadiationGlass.theme.css
   ```

Keep one copy of the theme. For an existing single-layout file named `Radiation-Transparent-for-Sunbird.theme.css`, use the [matching filename](https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/radiation-glass/Radiation-Transparent-for-Sunbird.theme.css) if you need to import it again. Interface installs missing fonts at the first successful check. A full Phoenix restart may be needed to see new fonts and will disconnect voice.

## Member list

Glass replaces the Activity header with a Members heading. To show online, total and voice counts there, install [Radiation Members](https://github.com/Arrests-Local/Radiation-Plugins/tree/main/RadiationMembers) from the plugin catalog on Sunbird 0.8.7 or later. Enable it and fully restart Phoenix once after the theme and fonts finish updating. This disconnects voice. If you see boxes or decimal numbers, check that the new font files were installed before restarting.

## Future updates

Sunbird saves imported CSS locally. Radiation Interface checks the public GitHub feed at activation and every 30 minutes while the theme is active. It downloads published CSS and font releases, verifies their hashes, backs up changed files and installs the CSS last. Repeated imports and manual reloads are unnecessary. To check immediately or turn off automatic updates, open **Sunbird → Plugins → Radiation Interface**. Plugin releases still use **Sunbird → Updater**.

Keep personal colors in the theme gear or Quick CSS. The automatic updater leaves edited or unrecognized stylesheets alone. The CSS, fonts and hashes share a publisher, so enable updates only if you trust the repository. The theme feed cannot install new plugins or scripts.

## Offline installation and manual updates

Extract the entire theme ZIP and double-click **Install Radiation Glass.cmd**. Select **Radiation Glass** in Sunbird. If you use the plugin's automatic updates, no further commands are needed. Without Interface, run **Update Radiation Glass.cmd** whenever you want to check for a release. Back up local edits before a manual update.

## Restore or remove

**Automatic updates** — turn off automatic checks, quit Phoenix and open the latest applicable folder in `RadiationGlassBackups` inside the Sunbird data folder. Restore the original CSS filename in `themes` and any backed-up font files and license in `themes/fonts/radiation-glass`. Only replaced files have backups.

**Manual installs and updates** — double-click **Restore Previous Theme.cmd** to undo the last change made by that launcher. Switch to the default theme before undoing a first install. The command checks that files still match its backup record under `RadiationBackups` beside your Sunbird data folder. If files are locked, quit Phoenix first. For a combined installation, undo later theme updates before running the migration package's rollback command.

## Credits and terms

The Phoenix panel styling builds on [Midnight by refact0r](https://github.com/refact0r/midnight-discord/tree/master/phoenix). Its MIT notice is retained inside the stylesheet. The glass palette draws inspiration from [Discord Mica by Coolkie](https://github.com/PL7963/Discord-Mica). The modified [Figtree](https://github.com/erikdkennedy/figtree) font family includes the [SIL Open Font License](fonts/radiation-glass/OFL-Figtree.txt).

Radiation's updater code is provided under GNU GPL version 3 only, without warranty. See LICENSE, sections 15–17. Third-party notices and license terms remain with their respective components.
