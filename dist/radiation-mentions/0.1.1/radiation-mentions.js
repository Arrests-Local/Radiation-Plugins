// SPDX-License-Identifier: GPL-3.0-only
// @name Radiation Mentions
// @description Restore role colors and gradients on posted server @mentions in Phoenix 2.0.102170. Restart Phoenix after approval.
// @version 0.1.1
// @platform windows-x86_64
// @permissions gateway native
// @enabled false
// Native code runs inside Phoenix. Use at your own risk. No warranty.
// See LICENSE sections 15-17. Only enable builds you trust.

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


if (phoenix.native && phoenix.stores && phoenix.ui?.addMessageAccessory) {
    const {native, stores} = phoenix;
    let live=true, library, observer, current, generation=0, refresh=0, errors=0;
    const queue=new Map(), seen=new Map(), colors=new Map();
    const valid=id=>typeof id==='string' && /^[1-9]\d{0,19}$/.test(id);
    const key=id=>id.padStart(20,'0');
    const here=()=>phoenix.here?.() || {};
    const idOf=h=>[h.userId,h.guildId,h.channelId].join('/');
    const stale=(epoch,where)=>!live || epoch!==generation || where!==idOf(here());
    function reset(){
        generation++;
        queue.clear();seen.clear();colors.clear();
        refresh=0;current=undefined;
        if(library!==undefined) native.call(library,'mention_set','');
    }
    function enroll(id,attempt=0,delay=0) {
        if(!valid(id))return;
        if(queue.size>=512)queue.delete(queue.keys().next().value);
        queue.set(id,{attempt,when:Date.now()+delay});
    }
    function watch(name,fn) {
        const signal=phoenix.gateway?.[name];
        if(signal)phoenix.on(signal,e=>{if(live && e)fn(e)});
    }
    for(const name of ['guildRoleUpdate','guildRoleCreate','guildRoleDelete','guildMemberUpdate']){
        watch(name,e=>{
            if(e.guild_id===here().guildId && (!e.user?.id || colors.has(e.user.id))) {
                if(!refresh)refresh=Date.now()+5200;
            }
        });
    }
    watch('messageUpdate',e=>{
        if(seen.has(e.id) || queue.has(e.id)) {
            seen.delete(e.id);enroll(e.id,0,1100);
        }
    });
    phoenix.onUnload(()=>{live=false;observer?.();reset()});
    phoenix.onAccountSwitch?.(()=>{reset();observer?.update?.()});
    async function readBatch(batch,channel,guildId,epoch,where){
        const params=batch.map(([id])=>key(channel)+':'+key(id));
        // Use parsed user IDs and role IDs only. Never fetch message text or names.
        const records=await stores.sql(
            "SELECT substr(m.k,22) mid, "+
            "(SELECT json_group_array(CAST(json_extract(u.value,'$.id') AS TEXT)) "+
            "FROM json_each(CAST(m.v AS TEXT),'$.mentions') u) users, "+
            "json_extract(CAST(m.v AS TEXT),'$.mention_roles') roles "+
            "FROM messages m WHERE m.k IN ("+params.map(()=>'?').join(',')+")", ...params);
        if(stale(epoch,where))return;
        const perRow=new Map(),targets=new Map();
        for(const record of records) {
            const id=String(record.mid).replace(/^0+/,'');
            const ids=[];
            for(const [isRole,raw] of [[false,record.users],[true,record.roles]]) {
                const list=JSON.parse(raw || '[]');
                if(Array.isArray(list))for(const target of list){
                    if(valid(target)){targets.set(target,isRole);ids.push(target)}
                }
            }
            perRow.set(id,ids);
        }
        const changed=new Set();
        const missing=new Set();
        if(targets.size){
            const prefix=key(guildId);
            const [record]=await stores.sql("SELECT json_extract(CAST(v AS TEXT),'$.roles') roles, coalesce(json_extract(CAST(v AS TEXT),'$.properties.features'),json_extract(CAST(v AS TEXT),'$.features')) features FROM guilds WHERE k = ?",prefix);
            if(stale(epoch,where))return;
            const raw=JSON.parse(record?.roles || '[]');
            const guild={id:guildId,roles:Array.isArray(raw)?raw:Object.values(raw||{}),features:JSON.parse(record?.features || '[]')};
            const members=new Map();
            const users=[...targets].filter(pair=>!pair[1]).map(([id])=>prefix+':'+key(id));
            for(let start=0;start<users.length;start+=48){
                const keys=users.slice(start,start+48);
                const rows=await stores.sql("SELECT substr(k,22) uid, json_extract(CAST(v AS TEXT),'$.roles') roles FROM members WHERE k IN ("+keys.map(()=>'?').join(',')+")",...keys);
                if(stale(epoch,where))return;
                for(const row of rows)members.set(row.uid.replace(/^0+/,''),JSON.parse(row.roles||'[]'));
            }
            for(const [id,role] of targets){
                if(!guild.roles.length || (!role&&!members.has(id))){missing.add(id);continue}
                const palette=resolveVoiceUserColor(guild,{roles:role?[id]:members.get(id)});
                const entry=[id,guildId,palette?.primary??0,(palette?.secondary??-1)+1,(palette?.tertiary??-1)+1].join(':');
                if(colors.get(id)===entry)continue;
                if(native.call(library,'mention_set',entry)!=='1')throw Error('Rejected palette');
                if(colors.size>=256)colors.delete(colors.keys().next().value);
                colors.set(id,entry);
                changed.add(id);
            }
        }
        for(const [id,job] of batch){
            if(job!==queue.get(id))continue;
            queue.delete(id);
            const ids=perRow.get(id);
            if((!ids||ids.some(target=>missing.has(target))) && job.attempt<3){
                enroll(id,job.attempt+1,[800,1900,3400][job.attempt]);
            }else{
                if(seen.size>=512)seen.delete(seen.keys().next().value);
                seen.set(id,Boolean(ids?.length));
            }
        }
        if(changed.size){
            // Reevaluate tagged rows on their own. Avoid evicting all the
            // other plugins' accessory results after each small batch.
            const ids=[...perRow].filter(([,targets])=>targets.some(t=>changed.has(t))).map(([id])=>id);
            if(ids.length>8)observer.update();
            else for(const id of ids) observer.update(id);
        }
    }
    async function poll(){
        const h=here(),where=idOf(h);
        if(where!==current) {
            reset(); current=where;
            observer.update();
        }
        if(!valid(h.channelId))return;
        if(refresh && Date.now()>=refresh){
            refresh=0;
            for(const [id,tagged] of seen)if(tagged)enroll(id);
        }
        const now=Date.now();
        const batch=[...queue].filter(([,job])=>job.when<=now).slice(0,32);
        if(!batch.length)return;
        const epoch=generation;
        let guild=h.guildId;
        if(!valid(guild)){
            const [row]=await stores.sql("SELECT substr(k,1,20) guild FROM channels WHERE substr(k,22)=? LIMIT 1",key(h.channelId));
            if(stale(epoch,where))return;
            guild=row?.guild?.replace(/^0+/,'');
        }
        if(valid(guild))await readBatch(batch,h.channelId,guild,epoch,where);
        else for(const [id] of batch)queue.delete(id);
    }
    async function start(){
        const libraryUrl="https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/radiation-mentions/0.1.1/mentions.dll";
        library=await native.load(libraryUrl,"26f3db186f477c96bd7966d7cabed40ba719ec0a8ad7c2b4a016839357ae0ecf");
        if(!live)return;
        observer=phoenix.ui.addMessageAccessory({placement:'content',render(ctx){
            const id=ctx.messageId;
            if(live && !seen.has(id) && !queue.has(id))enroll(id);
            return null;
        }});
        while(live) {
            try{await poll()}
            catch(e){errors++;if(errors===1)phoenix.log.warn("Radiation Mentions could not refresh a batch.")}
            if(live)await phoenix.sleep(errors>2?2400:queue.size?190:400);
        }
    }
    start().catch(()=>phoenix.log.warn("Radiation Mentions is inactive."));
}
