# Radiation Members 0.1.0

See three server counts above the first role in the member list on Windows x64. The green dot shows approximately how many people are online, the ring shows the total membership and the microphone shows people in voice. A dash means the count is unavailable. An empty voice channel list with a confirmed roster shows zero.

## Setup

1. Use Discord Phoenix with Sunbird 0.8.7 or later. Select [Radiation Glass 1.3.0 or later](../RadiationGlass/README.md). If you already use Radiation Interface, select **Check for theme updates now** in its settings.
2. Refresh the [Radiation catalog](../README.md#add-the-catalog). Install **radiation-members** once and enable it under **Sunbird → Plugins**. Review the gateway and Discord read permissions. This plugin has no native library.
3. Fully quit and reopen Phoenix when you can leave voice. A restart loads the updated font and lets the plugin receive the initial voice roster. **Reload All** may miss that roster. Open a server text channel with the member list visible.

Glass uses the space Phoenix reserves for the Activity header. If your client omits the header entirely, there may be nowhere to display counts. The rule leaves member statuses, guild tags and the Friends view alone. Activity cards are controlled separately in Discord. With the plugin disabled Glass displays a Members heading in this row.

## Updates and troubleshooting

Use **Sunbird → Updater** for later plugin versions. If the icons look like boxes or the numbers show decimals, verify the Glass version and font installation, then completely restart Phoenix. An edited theme may need a manual update. Back up custom styles before replacing them.

## Data and limitations

The plugin reads the selected channel and member total from Phoenix's local cache. While a compatible theme and server are active, it requests Discord's server list with approximate counts about every five minutes, up to two pages per refresh. Cached estimates can lag. A missing total falls back to Discord's estimate.

Voice counts use Discord's initial rosters and later join, move and leave events. Participant IDs stay in memory and are cleared on account switch or unload. Sunbird stores the three displayed values as theme parameters. The plugin does not read message content or send data to a third party.

## Development

Run `node --test RadiationMembers/members.test.mjs` from the repository root using Node.js 24. With Python, fontTools and uharfbuzz installed, run `python RadiationMembers/build_font.py` to regenerate the SemiBold face from the archived Glass 1.2.1 font. Run `python RadiationMembers/test_font.py` to compare original glyphs and message shaping and test the counts. The private symbols U+E060 through U+E064 delimit the counter formatting.

## Credits and license

Inspired by [Vencord MemberCount](https://github.com/Vendicated/Vencord/tree/main/src/plugins/memberCount). This independent Sunbird plugin is licensed under [GPL-3.0-only](../LICENSE), without warranty. Review the [client modification warnings](../README.md) before installing. The modified Figtree font is distributed under the [SIL Open Font License](../RadiationGlass/fonts/radiation-glass/OFL-Figtree.txt).
