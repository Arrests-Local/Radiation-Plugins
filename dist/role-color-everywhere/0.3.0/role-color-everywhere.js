// @name RoleColorEverywhere
// @description Show role gradients in voice channels and role colors on @mentions.
// @version 0.3.0
// @platform windows-x86_64
// @permissions gateway native
// @enabled false
// SPDX-License-Identifier: GPL-3.0-only
// Native code. Use at your own risk. No warranty. See LICENSE sections 15-17.

function isRgb(value) {
    return Number.isInteger(value) && value >= 0 && value <= 0xffffff;
}

/**
 * Resolve a voice participant's display palette using roles from the same guild.
 * The caller supplies that guild's member record, or null when it is unavailable.
 */
function resolveVoiceUserColor(guild, member) {
    if (!guild?.id || !Array.isArray(guild.roles) || !Array.isArray(member?.roles)) {
        return null;
    }

    const assigned = new Set(member.roles);
    let highest = null;
    let primary = null;

    for (const role of guild.roles) {
        if (role.id === guild.id || !assigned.has(role.id)) continue;

        const color = role.colors?.primary_color ?? role.color;
        if (!isRgb(color) || color === 0) continue;

        if (highest && (role.position < highest.position ||
            (role.position === highest.position && BigInt(role.id) >= BigInt(highest.id)))) {
            continue;
        }

        highest = role;
        primary = color;
    }

    if (!highest) return null;

    const { secondary_color: secondary, tertiary_color: tertiary } = highest.colors ?? {};
    if (!guild.features?.includes("ENHANCED_ROLE_COLORS") || !isRgb(secondary)) {
        return { primary };
    }

    return isRgb(tertiary) ? { primary, secondary, tertiary } : { primary, secondary };
}

const participantQuery = `
    SELECT
        json_extract(CAST(guilds.v AS TEXT), '$.roles') AS guild_roles,
        coalesce(json_extract(CAST(guilds.v AS TEXT), '$.properties.features'), json_extract(CAST(guilds.v AS TEXT), '$.features')) AS guild_features,
        json_extract(CAST(members.v AS TEXT), '$.roles') AS member_roles
    FROM guilds
    JOIN members ON members.k = ?
    WHERE guilds.k = ?
`;

async function resolveCachedParticipant(stores, guildId, userId) {
    const guildKey = guildId.padStart(20, "0");
    const memberKey = guildKey + ":" + userId.padStart(20, "0");
    const [record] = await stores.sql(participantQuery, memberKey, guildKey);
    if (!record) return null;

    const roles = JSON.parse(record.guild_roles);
    const assignedRoles = JSON.parse(record.member_roles);
    return resolveVoiceUserColor({ id: guildId, roles, features: JSON.parse(record.guild_features ?? "[]") }, { roles: assignedRoles });
}



// ID-only adapters for future native surfaces. Never match by display name.
async function resolveSurfaceColor(stores, surface, guildId, targetId) {
    if (![guildId,targetId].every(id => typeof id === "string" && /^[1-9]\d{0,19}$/.test(id))) return null;
    if (["userMention","composerUserMention","reactor","pollVoter"].includes(surface))
        return resolveCachedParticipant(stores,guildId,targetId);
    if (!["roleHeader","roleMention","composerRoleMention"].includes(surface)) return null;
    const [row] = await stores.sql("SELECT json_extract(CAST(v AS TEXT),'$.roles') AS roles, coalesce(json_extract(CAST(v AS TEXT),'$.properties.features'),json_extract(CAST(v AS TEXT),'$.features')) AS features FROM guilds WHERE k = ?",guildId.padStart(20,"0"));
    if (!row) return null;
    return resolveVoiceUserColor({id:guildId,roles:JSON.parse(row.roles),features:JSON.parse(row.features ?? "[]")},{roles:[targetId]});
}

// Input is one parsed inline token. Plain text and message authors have no color override.
async function mentionForeground(stores, guildId, token) {
    if (typeof token !== "string") return null;
    const match = /^<@([!&]?)([1-9][0-9]{0,19})>$/.exec(token);
    if (!match || match[0] !== token) return null;
    const surface = match[1] === "&" ? "roleMention" : "userMention";
    const palette = await resolveSurfaceColor(stores,surface,guildId,match[2]);
    return palette ? 0xff000000 + palette.primary : null;
}

const validId = id => typeof id === "string" && /^[1-9][0-9]{0,19}$/.test(id);

// Use the primary key in a known channel. Older shells may only give us message IDs.
async function messageTags(stores, ids, affected = new Set(), channel, missing = new Set()) {
    const scoped = validId(channel);
    const prefix = scoped ? channel.padStart(20,"0") + ":" : "";
    const keys = [...new Set(ids.filter(validId))].map(id => prefix + id.padStart(20,"0"));
    const groups = new Map();
    for (let i = 0; i < keys.length; i += 32) {
        const chunk = keys.slice(i, i+32);
        const rows = await stores.sql(`
            SELECT substr(m.k,22) AS mid,
                coalesce(json_extract(CAST(m.v AS TEXT),'$.guild_id'),
                         json_extract(CAST(c.v AS TEXT),'$.guild_id')) guild,
                instr(json_extract(CAST(m.v AS TEXT),'$.content'),'<@') has_tag,
                json_extract(CAST(m.v AS TEXT),'$.mentions') users,
                json_extract(CAST(m.v AS TEXT),'$.mention_roles') roles
            FROM messages m LEFT JOIN channels c ON substr(c.k,22)=substr(m.k,1,20)
            WHERE ${scoped ? "m.k" : "substr(m.k,22)"} IN (${chunk.map(()=>"?").join(",")})`,
            ...chunk);
        const found = new Set(rows.map(row => row.mid));
        for (const key of chunk) {
            const mid = key.slice(-20);
            if (!found.has(mid)) missing.add(mid.replace(/^0+/,""));
        }
        collectTargets(rows, groups, affected);
    }
    const tags = [];
    for (const [guildId, targets] of groups) {
        const key = guildId.padStart(20,"0");
        const [row] = await stores.sql(
            "SELECT json_extract(CAST(v AS TEXT),'$.roles') roles, coalesce(json_extract(CAST(v AS TEXT),'$.properties.features'),json_extract(CAST(v AS TEXT),'$.features')) features FROM guilds WHERE k = ?", key);
        const guild = {id:guildId, roles:JSON.parse(row?.roles ?? "[]"), features:JSON.parse(row?.features ?? "[]")};
        const members = new Map();
        const users = [...targets].filter(([,role]) => !role).map(([id]) => key + ":" + id.padStart(20,"0"));
        for (let i=0; i<users.length; i+=64) {
            const chunk = users.slice(i,i+64);
            const records = await stores.sql("SELECT substr(k,22) uid, json_extract(CAST(v AS TEXT),'$.roles') roles FROM members WHERE k IN (" + chunk.map(()=>"?").join(",") + ")", ...chunk);
            for (const member of records) members.set(member.uid.replace(/^0+/,""), JSON.parse(member.roles ?? "[]"));
        }
        for (const [id, role] of targets) {
            const color = resolveVoiceUserColor(guild,{roles:role ? [id] : members.get(id)});
            tags.push([id,guildId,color?.primary??0,(color?.secondary??-1)+1,(color?.tertiary??-1)+1].join(":"));
        }
    }
    return tags;
}

// Only Discord's parsed user/role references, never the message author or body.
function collectTargets(rows, groups, affected) {
    for (const row of rows) {
        if (!row.has_tag || !validId(row.guild)) continue;
        const targets = groups.get(row.guild) ?? new Map();
        for (const [role, raw] of [[false,row.users],[true,row.roles]]) {
            const list = JSON.parse(raw || "[]");
            if (!Array.isArray(list)) continue;
            for (const item of list) {
                const id = role ? item : item?.id;
                if (!validId(id)) continue;
                targets.set(id,role);
                affected.add(row.mid.replace(/^0+/, ""));
            }
        }
        if (targets.size) groups.set(row.guild,targets);
    }
}

if (phoenix.native && phoenix.stores) {
    const native = phoenix.native;
    const libraryUrl = "https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/role-color-everywhere/0.3.0/voice-color.dll";
    let active = true;
    let accountGeneration = 0;
    let library;
    const queue = new Map(), processed = new Map();
    const voiceUsers = new Set(), mentionUsers = new Set();
    let epoch = 0, removeMentions, channel, guild, refreshAt = 0;
    let refreshVoice = false, refreshMentions = false;

    function resetMentions() {
        epoch++;
        queue.clear();
        processed.clear();
        mentionUsers.clear();
        channel = guild = undefined;
        if (library !== undefined) native.call(library, "mention_set", "");
    }
    function resetVoice() {
        accountGeneration++;
        voiceUsers.clear();
        if (library !== undefined) native.call(library, "role_reset");
    }
    function observe(name, callback) {
        const sig = phoenix.gateway?.[name];
        if (sig) phoenix.on(sig, event => { if (active && event) callback(event); });
    }
    // Coalesce gateway bursts and let Phoenix commit the updated cache first.
    function roleChange(event, user) {
        const id = event.guild_id;
        if (!validId(id)) return;
        if (user ? voiceUsers.has(id + ":" + user) : [...voiceUsers].some(k => k.startsWith(id + ":")))
            refreshVoice = true;
        if (id === guild && (!user || mentionUsers.has(user))) refreshMentions = true;
        if ((refreshVoice || refreshMentions) && !refreshAt) refreshAt = Date.now() + 350;
    }
    for (const name of ["guildRoleUpdate", "guildRoleCreate", "guildRoleDelete"])
        observe(name, event => roleChange(event));
    observe("guildMemberUpdate", event => {
        if (Array.isArray(event.roles) && validId(event.user?.id)) roleChange(event, event.user.id);
    });
    observe("messageUpdate", event => {
        if (!settings.mentions || (!processed.has(event.id) && !queue.has(event.id))) return;
        if (event.content !== undefined || event.mentions || event.mention_roles)
            queue.set(event.id, {attempt:0});
    });
    function refreshChangedRoles() {
        if (!refreshAt || Date.now() < refreshAt) return;
        if (refreshVoice) resetVoice();
        if (refreshMentions && settings.mentions) {
            for (const [id, item] of processed) {
                if (item.tagged) queue.set(id, {attempt:0});
            }
        }
        refreshVoice = refreshMentions = false;
        refreshAt = 0;
    }
    const currentChannel = () => phoenix.here?.()?.channelId;
    async function switchChannel(id) {
        const gen = epoch;
        let next = phoenix.here?.()?.guildId;
        if (!validId(next) && validId(id)) {
            const [row] = await phoenix.stores.sql(
                "SELECT json_extract(CAST(v AS TEXT),'$.guild_id') guild FROM channels WHERE substr(k,22)=? LIMIT 1",
                id.padStart(20,"0"));
            next = row?.guild;
        }
        if (!active || epoch !== gen || currentChannel() !== id) return;
        // The native palette is keyed by target ID. A user may have different
        // colors in two servers, and a DM must never inherit a server palette.
        if (channel !== undefined && guild !== next) {
            resetMentions();
            removeMentions?.update?.();
        }
        guild = next;
        channel = id;
    }
    function retry(id, job) {
        if (queue.get(id) !== job) return;
        queue.delete(id);
        if (++job.attempt <= 2) queue.set(id, job);
    }
    async function observeMentions() {
        removeMentions = phoenix.ui.addMessageAccessory({placement:"content", render(ctx) {
            const id = ctx.messageId;
            if (active && settings.mentions && validId(id) && !queue.has(id)
                && !(processed.get(id)?.until > Date.now())) {
                // Bound stale work when scrolling quickly. Prefer the latest viewport.
                if (queue.size >= 1024) queue.delete(queue.keys().next().value);
                queue.set(id, {attempt:0});
            }
            return null;
        }});
        removeMentions?.update?.();
        let warned = false;
        while (active) {
            await phoenix.sleep(200);
            if (!active) break;
            refreshChangedRoles();
            if (!settings.mentions) continue;
            const gen = epoch, here = currentChannel();
            const stale = () => !active || gen !== epoch || !settings.mentions || here !== currentChannel();
            let batch = [];
            try {
                if (channel !== here) await switchChannel(here);
                if (stale() || !queue.size) continue;
                batch = [...queue].slice(0,32);
                const affected = new Set(), missing = new Set();
                const tags = await messageTags(phoenix.stores, batch.map(([id]) => id), affected, here, missing);
                if (stale()) continue;
                for (let i = 0; i < tags.length; i++) {
                    if (i && i % 64 === 0) {
                        await phoenix.sleep(16);
                        if (stale()) break;
                    }
                    const [target, server] = tags[i].split(":");
                    if (guild && server !== guild) continue;
                    if (mentionUsers.size >= 256) mentionUsers.delete(mentionUsers.values().next().value);
                    mentionUsers.add(target);
                    native.call(library, "mention_set", tags[i]);
                }
                if (stale()) continue;
                for (const [id, job] of batch) {
                    if (queue.get(id) !== job) continue; // edited while resolving
                    if (missing.has(id)) { retry(id, job); continue; }
                    queue.delete(id);
                    const tagged = affected.has(id);
                    const hadTag = processed.get(id)?.tagged;
                    if (processed.size >= 1024) processed.delete(processed.keys().next().value);
                    processed.set(id, {until:Date.now()+60000, tagged});
                    if (tagged || hadTag) removeMentions?.update?.(id);
                }
                warned = false;
            } catch {
                if (stale()) continue;
                for (const [id, job] of batch) retry(id, job);
                if (!warned) phoenix.log.warn("Could not resolve inline mentions.");
                warned = true;
            }
        }
    }
    const settings = phoenix.settings.define({
        mentions:{type:"switch",title:"Chat Mentions",default:true,
            description:"Apply role gradients to @mentions only.",
            onChange(){resetMentions();removeMentions?.update?.();}},
        voiceUsers: {
            type:"switch", title:"Voice Users", default:true,
            description:"Show role colors and gradients in voice channels. Speaking brightens the name.",
            onChange:resetVoice
        }
    });


    phoenix.onUnload(() => {
        active = false;
        resetMentions();
        resetVoice();
        removeMentions?.();
    });

    phoenix.onAccountSwitch?.(() => {
        resetMentions();
        resetVoice();
        refreshVoice = refreshMentions = false;
        refreshAt = 0;
        removeMentions?.update?.();
    });

    async function run() {
        library = await native.load(libraryUrl, "9991ded263d20a7ced3287580233741f86ad30c76f36c3acee20fec74a00d8e8");
        if(!active)return; observeMentions().catch(()=>phoenix.log.warn("Mention tracking unavailable."));
        let reportedColor = false;
        let reportedCacheError = false;

        while (active) {
            if (!settings.voiceUsers) { await phoenix.sleep(450); continue; }
            const request = native.call(library, "role_next");
            if (request && /^[1-9]\d{0,19}:[1-9]\d{0,19}:[1-9]\d{0,19}$/.test(request)) {
                const [guildId, userId] = request.split(":");
                if (voiceUsers.size >= 128) voiceUsers.delete(voiceUsers.values().next().value);
                voiceUsers.add(guildId + ":" + userId);
                const generation = accountGeneration;
                let color = null;
                try {
                    color = await resolveCachedParticipant(phoenix.stores, guildId, userId);
                } catch {
                    if (!reportedCacheError) {
                        reportedCacheError = true;
                        phoenix.log.warn("RoleColorEverywhere could not read the Phoenix role cache.");
                    }
                }

                if (active && settings.voiceUsers && generation === accountGeneration) {
                    const accepted = native.call(library, "role_set", [request, color?.primary ?? 0, (color?.secondary ?? -1)+1, (color?.tertiary ?? -1)+1].join(":"));
                    if (accepted === "1" && color && !reportedColor) {
                        reportedColor = true;
                        phoenix.log.info("RoleColorEverywhere resolved a sidebar voice participant’s role color.");
                    }
                }
            }
            await phoenix.sleep(request ? 100 : 450);
        }
    }

    run().catch(error => {
        if (active) phoenix.log.error("RoleColorEverywhere could not load.", String(error));
    });
}








