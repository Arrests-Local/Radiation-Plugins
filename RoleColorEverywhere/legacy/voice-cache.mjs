import { resolveVoiceUserColor } from "./role-colors.mjs";

const participantQuery = `
    SELECT
        json_extract(CAST(guilds.v AS TEXT), '$.roles') AS guild_roles,
        coalesce(json_extract(CAST(guilds.v AS TEXT), '$.properties.features'), json_extract(CAST(guilds.v AS TEXT), '$.features')) AS guild_features,
        json_extract(CAST(members.v AS TEXT), '$.roles') AS member_roles
    FROM guilds
    JOIN members ON members.k = ?
    WHERE guilds.k = ?
`;

export async function resolveCachedParticipant(stores, guildId, userId) {
    const guildKey = guildId.padStart(20, "0");
    const memberKey = guildKey + ":" + userId.padStart(20, "0");
    const [record] = await stores.sql(participantQuery, memberKey, guildKey);
    if (!record) return null;

    const roles = JSON.parse(record.guild_roles);
    const assignedRoles = JSON.parse(record.member_roles);
    return resolveVoiceUserColor({ id: guildId, roles, features: JSON.parse(record.guild_features ?? "[]") }, { roles: assignedRoles });
}



// ID-only adapters for future native surfaces. Never match by display name.
export async function resolveSurfaceColor(stores, surface, guildId, targetId) {
    if (![guildId,targetId].every(id => typeof id === "string" && /^[1-9]\d{0,19}$/.test(id))) return null;
    if (["userMention","composerUserMention","reactor","pollVoter"].includes(surface))
        return resolveCachedParticipant(stores,guildId,targetId);
    if (!["roleHeader","roleMention","composerRoleMention"].includes(surface)) return null;
    const [row] = await stores.sql("SELECT json_extract(CAST(v AS TEXT),'$.roles') AS roles, coalesce(json_extract(CAST(v AS TEXT),'$.properties.features'),json_extract(CAST(v AS TEXT),'$.features')) AS features FROM guilds WHERE k = ?",guildId.padStart(20,"0"));
    if (!row) return null;
    return resolveVoiceUserColor({id:guildId,roles:JSON.parse(row.roles),features:JSON.parse(row.features ?? "[]")},{roles:[targetId]});
}

// Input is one parsed inline token. Plain text and message authors have no color override.
export async function mentionForeground(stores, guildId, token) {
    if (typeof token !== "string") return null;
    const match = /^<@([!&]?)([1-9][0-9]{0,19})>$/.exec(token);
    if (!match || match[0] !== token) return null;
    const surface = match[1] === "&" ? "roleMention" : "userMention";
    const palette = await resolveSurfaceColor(stores,surface,guildId,match[2]);
    return palette ? 0xff000000 + palette.primary : null;
}

const validId = id => typeof id === "string" && /^[1-9][0-9]{0,19}$/.test(id);

// Use the primary key in a known channel. Older shells may only give us message IDs.
export async function messageTags(stores, ids, affected = new Set(), channel, missing = new Set()) {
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
