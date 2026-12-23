// @name Radiation Members
// @description Show online, total and in-voice counts in the server member list. Requires Radiation Glass 1.3.0 and Sunbird 0.8.7 or newer.
// @version 0.1.0
// @platform windows-x86_64
// @permissions gateway discord-read
// @enabled false
// SPDX-License-Identifier: GPL-3.0-only

(() => {
    const api = phoenix.themes;
    const fields = ["radiation_online", "radiation_total", "radiation_voice"];
    const snowflake = s => typeof s === "string" && /^[1-9][0-9]{0,19}$/.test(s);
    const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e9 ? n : -1;
    const voices = new Map();
    const estimates = new Map();
    const ttl = 300000;
    let active = true, generation = 0, channel, guild, localTotal = -1;
    // The account cache is available a little before Discord's HTTP session.
    let theme, picked = {}, inspectAt = 0, lookupAt = 0, fetchAt = Date.now()+2500, fetching = false;
    let initialAt = null, supplementalAt = null, reported = false;
    let warned = false;
    function warn() {
        if (warned) return;
        warned = true;
        phoenix.log.warn("Radiation Members could not refresh a count. Missing values use a dash.");
    }

    // A single join/leave after hot reload is not evidence of the whole roster.
    // Wait for a full snapshot before applying incremental updates.
    function delta(state, fallback) {
        const set = voices.get(state?.guild_id ?? fallback);
        if (!set || !snowflake(state?.user_id)) return;
        if (state.channel_id === null) set.delete(state.user_id);
        else if (snowflake(state.channel_id)) set.add(state.user_id);
    }
    function snapshot(g) {
        if (g?.unavailable || !Array.isArray(g?.voice_states)) return;
        const id = [g.id, g.guild_id, g.voice_states[0]?.guild_id].find(snowflake);
        if (!snowflake(id)) return;
        const users = new Set();
        for (const state of g.voice_states) {
            if (state?.guild_id && state.guild_id !== id) continue;
            if (snowflake(state?.user_id) && snowflake(state.channel_id)) users.add(state.user_id);
        }
        voices.set(id, users);
    }
    function roster(event) {
        const groups = Array.isArray(event) ? event : event.guilds;
        if (Array.isArray(groups)) groups.forEach(snapshot);
        else snapshot(event);
    }
    function on(name, listener) {
        const sig = phoenix.gateway?.[name];
        if (sig) phoenix.on(sig, payload => { if (active && payload) listener(payload); });
    }
    // When launching into a channel, its guild travels separately BEFORE READY
    // and is omitted from both of the subsequent guild lists.
    on("initialGuild", event => {
        voices.clear();
        initialAt = Date.now();
        supplementalAt = null;
        reported = false;
        const data = event.guild ?? event;
        snapshot({id:data.id ?? event.guild_id, unavailable:data.unavailable,
                  voice_states:data.voice_states ?? event.voice_states});
        if (voices.size) phoenix.log.info?.("Radiation Members received the initial server's roster.");
    });
    on("ready", event => {
        const now = Date.now();
        // Drop the previous session, preserving an initial roster or an
        // out-of-order supplemental event received during this login.
        const recent = time => time !== null && now-time < 10000;
        if (!recent(initialAt) && !recent(supplementalAt)) voices.clear();
        initialAt = null;
        roster(event);
        if (!estimates.size) fetchAt = now + 1800;
    });
    on("readySupplemental", event => {
        roster(event);
        supplementalAt = Date.now();
        reported = false;
        if (voices.size) phoenix.log.info?.("Radiation Members received the voice roster.");
    });
    on("guildCreate", snapshot);
    on("guildDelete", event => {
        voices.delete(event.id);
        estimates.delete(event.id);
        if (guild === event.id) lookupAt = 0;
    });
    on("voiceStateUpdate", state => delta(state));
    on("voiceStateUpdateBatch", event => {
        const updates = Array.isArray(event) ? event : event.voice_states ?? [event];
        if (Array.isArray(updates)) updates.forEach(state => delta(state, event.guild_id));
    });
    on("passiveUpdateV2", event => {
        const id = event.guild_id;
        if (!voices.has(id)) return;
        if (Array.isArray(event.updated_voice_states))
            for (const state of event.updated_voice_states) delta(state, id);
        if (Array.isArray(event.removed_voice_states))
            for (const user of event.removed_voice_states) voices.get(id).delete(String(user?.user_id ?? user));
    });

    // Same read-only, paged count source as Sunbird's member-count tooltip.
    // Do not keep server profiles or persist a list of servers or participants.
    async function refreshCounts(gen) {
        fetching = true;
        const next = new Map();
        let suffix = "";
        try {
            for (let page = 0; page < 2; ++page) {
                const r = await phoenix.discord.get("/users/@me/guilds?with_counts=true&limit=200" + suffix);
                if (!active || generation !== gen) return;
                const records = r.ok && r.json();
                if (!Array.isArray(records)) {
                    const delay = r.status === 429 ? Number(r.json()?.retry_after) * 1000 : 0;
                    fetchAt = Date.now() + Math.max(60000, delay || 0);
                    warn();
                    return;
                }
                for (const row of records) {
                    if (snowflake(row.id)) next.set(row.id, {
                        total: count(row.approximate_member_count),
                        online: count(row.approximate_presence_count),
                        time: Date.now()
                    });
                }
                const last = records[records.length - 1]?.id;
                if (records.length < 200 || !snowflake(last)) break;
                suffix = "&after=" + last;
            }
            estimates.clear();
            for (const [id, item] of next) estimates.set(id, item);
            fetchAt = Date.now() + ttl;
            warned = false;
        } catch {
            if (active && gen === generation) {
                fetchAt = Date.now() + 60000;
                warn();
            }
        } finally {
            if (gen === generation) fetching = false;
        }
    }

    function inspect() {
        const t = api.list().find(t => t.active);
        theme = undefined;
        if (!t || t.name !== "Radiation Glass") return;
        const params = api.params(t.id);
        if (!fields.every(key => params.some(p => p.name === key && p.kind === "number"))) return;
        picked = Object.fromEntries(params.map(p => [p.name,p.value]));
        theme = t.id;
    }
    function paint(online = -1, total = -1, voice = -1) {
        if (!theme) return;
        const values = [online,total,voice];
        fields.forEach((key,i) => {
            if (picked[key] === values[i]) return;
            api.setParam(theme, key, values[i]);
            picked[key] = values[i];
        });
    }
    function reset() {
        generation++;
        voices.clear();
        initialAt = supplementalAt = null;
        reported = false;
        estimates.clear();
        channel = guild = undefined;
        localTotal = -1;
        fetching = false;
        inspectAt = lookupAt = 0;
        fetchAt = Date.now()+2500;
        try {
            if (active) paint();
            else paint(-2,-2,-2);
        } catch {}
        theme = undefined;
    }
    phoenix.onAccountSwitch(() => {
        reset();
        phoenix.log.info?.("Radiation Members cleared the roster on account switch.");
    });
    phoenix.onUnload(() => { active = false; reset(); });

    async function tick() {
        const now = Date.now();
        if (now >= inspectAt) {
            inspectAt = now + 4000;
            inspect();
        }
        if (!theme) return;
        const here = phoenix.here();
        const id = here?.channelId;
        if (!snowflake(id)) {
            channel = guild = undefined;
            paint();
            return;
        }
        if (channel !== id || now >= lookupAt) {
            const gen = generation;
            const changed = channel !== id;
            channel = id;
            lookupAt = now + 3000;
            if (changed) { guild = undefined; localTotal = -1; }
            // Desktop can leave here().guildId empty even in a server.
            const [row] = await phoenix.stores.sql(
                "SELECT json_extract(CAST(c.v AS TEXT),'$.guild_id') AS guild, " +
                "json_extract(CAST(g.v AS TEXT),'$.member_count') AS total " +
                "FROM channels c LEFT JOIN guilds g ON g.k=substr(c.k,1,20) WHERE substr(c.k,22)=? LIMIT 1",
                id.padStart(20,"0"));
            if (!active || gen !== generation || phoenix.here()?.channelId !== id) {
                lookupAt = 0;
                return;
            }
            guild = snowflake(here.guildId) ? here.guildId : row?.guild;
            localTotal = count(row?.total);
            if (row) lookupAt = now + 60000;
        }
        if (!snowflake(guild)) { paint(); return; }
        if (!fetching && now >= fetchAt) refreshCounts(generation);
        const cached = estimates.get(guild);
        const stats = cached && now - cached.time < 2 * ttl ? cached : null;
        const inVoice = voices.get(guild)?.size ?? -1;
        paint(stats?.online ?? -1, localTotal >= 0 ? localTotal : stats?.total ?? -1, inVoice);
        if (!reported && inVoice >= 0) {
            reported = true;
            phoenix.log.info?.("Radiation Members applied the current voice count.");
        }
    }
    async function run() {
        while (active) {
            try { await tick(); }
            catch { warn(); try { paint(); } catch {} }
            await phoenix.sleep(theme ? 400 : 2000);
        }
    }
    if (api?.params && api?.setParam && phoenix.discord?.get && phoenix.stores?.sql) run();
})();
