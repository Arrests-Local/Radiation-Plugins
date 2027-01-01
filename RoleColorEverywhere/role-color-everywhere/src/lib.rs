// SPDX-License-Identifier: GPL-3.0-only
// Preserve Radiation's existing settings keys. Sunbird owns rendering, role
// resolution, invalidation on guild changes, and cleanup when switched off.
#[derive(sunbird_sdk::Settings)]
#[allow(dead_code)]
struct RadiationColors {
    #[setting(
        key = "voiceUsers",
        title = "Voice Users",
        description = "Use role colors for names in server voice channels.",
        default = true,
        tweak = RoleColorVoiceUsers
    )]
    voice_users: bool,

    #[setting(
        key = "mentions",
        title = "Chat Mentions",
        description = "Color @mentions by role. Regular message text keeps its usual color.",
        default = true,
        tweak = RoleColorMentions
    )]
    mentions: bool,

    #[setting(
        key = "memberList",
        title = "Member list headings",
        description = "Color each role heading in the server member list.",
        default = false,
        tweak = RoleColorMemberList
    )]
    member_list: bool,

    #[setting(
        key = "reactors",
        title = "Reaction list",
        description = "Color names in the list of people who reacted.",
        default = false,
        tweak = RoleColorReactors
    )]
    reactors: bool,

    #[setting(
        key = "pollVoters",
        title = "Poll voters",
        description = "Color names when viewing a poll's voters.",
        default = false,
        tweak = RoleColorPollVoters
    )]
    poll_voters: bool,
}

struct RadiationRoleColorEverywhere;

#[sunbird_sdk::plugin(
    platform: "windows-x86_64",
    settings: RadiationColors,
    grants: [],
    description: "Radiation RoleColorEverywhere adds role colors to voice names and @mentions, with optional colors for headings, reactions and polls.",
    version: "0.4.0",
    min_sunbird: "2026.12.31.0135",
    author: "Arrests-Local",
    enabled: false,
)]
impl Plugin for RadiationRoleColorEverywhere {}
