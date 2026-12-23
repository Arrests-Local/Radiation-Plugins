import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import test from "node:test";
const script = new Function("phoenix","Date",readFileSync(new URL("radiation-members.js",import.meta.url),"utf8"));
const fields=["radiation_online","radiation_total","radiation_voice"];
const flush=()=>new Promise(r=>setImmediate(r));
const key=id=>String(id).padStart(20,"0");
async function setup({get,enabled=true}={}){
    const db=new DatabaseSync(":memory:");
    const f={id:"55",values:[-1,-1,-1],calls:0,writes:0,handlers:{},warnings:0};
    for(const name of ["channels","guilds"]) db.exec("CREATE TABLE "+name+" (k TEXT PRIMARY KEY, v BLOB)");
    for(const [id,channel,total] of [["11",55,133],["12",56,0]]){
        db.prepare("INSERT INTO guilds VALUES(?,?)").run(key(id),Buffer.from(JSON.stringify({member_count:total})));
        db.prepare("INSERT INTO channels VALUES(?,?)").run(key(id)+":"+key(channel),Buffer.from(JSON.stringify({guild_id:id})));
    }
    const rows=[{id:"11",approximate_member_count:130,approximate_presence_count:32},{id:"12",approximate_member_count:12,approximate_presence_count:0}];
    const phoenix={
        gateway:new Proxy({},{get:(_,k)=>k}), on(k,h){f.handlers[k]=h;},
        themes:{list:()=>[{id:"t",name:"Radiation Glass",active:enabled}],
        params:()=>fields.map((name,i)=>({name,kind:"number",value:f.values[i]})),
        setParam(t,k,n){assert.equal(t,"t");f.writes++;f.values[fields.indexOf(k)]=n;}},
        here:()=>({channelId:f.id}),onUnload(h){f.stop=h;},onAccountSwitch(h){f.reset=h;},
        sleep:()=>new Promise(r=>{f.next=r;}),
        stores:{sql:async(q,...args)=>db.prepare(q).all(...args)},
        discord:{get:async p=>{f.calls++; assert.match(p,/^\/users\/@me\/guilds\?with_counts=true&limit=200/); return get?get(p):{ok:true,json:()=>rows};}},
        log:{warn(){f.warnings++;}}
    };
    f.now=Date.now();
    script(phoenix,{now:()=>f.now}); await flush();
    assert.equal(f.calls,0,"wait for the account HTTP session");
    f.now+=2600;
    f.tick=async()=>{f.now+=400;f.next();await flush();};
    await f.tick();
    f.close=()=>{f.stop();db.close();};
    return f;
}
test("local total, online estimate and voice snapshot with moves and disconnects",async()=>{
    const f=await setup(), h=f.handlers;
    await f.tick();
    assert.deepEqual(f.values,[32,133,-1]);
    h.voiceStateUpdate({guild_id:"11",user_id:"88",channel_id:"8"});
    await f.tick();assert.equal(f.values[2],-1);
    const states=Array.from({length:10},(_,i)=>({user_id:String(i+1),channel_id:"7"}));
    h.readySupplemental({guilds:[{id:"11",voice_states:states},{id:"12",voice_states:[]}]});
    await f.tick();assert.deepEqual(f.values,[32,133,10]);
    const old=f.writes;
    h.voiceStateUpdate({guild_id:"11",user_id:"2",channel_id:"8"});
    await f.tick();assert.equal(f.writes,old);
    h.passiveUpdateV2({guild_id:"11",removed_voice_states:["2"]});
    await f.tick();assert.equal(f.values[2],9);
    h.voiceStateUpdateBatch({guild_id:"11",voice_states:[{user_id:"1",channel_id:null}]});
    await f.tick();assert.equal(f.values[2],8);
    f.id="56";await f.tick();assert.deepEqual(f.values,[0,0,0]);
    f.id="57";await f.tick();assert.deepEqual(f.values,[-1,-1,-1]);
    assert.equal(f.calls,1);assert.equal(f.warnings,0);f.close();
});
test("does not request guild data on unrelated themes",async()=>{
    const f=await setup({enabled:false});await f.tick();assert.equal(f.calls+f.writes,0);f.close();
});
test("Glass reserves exactly three count parameters and unload restores the Members heading",async()=>{
    const css=readFileSync(new URL("../RadiationGlass/RadiationGlass.theme.css",import.meta.url),"utf8");
    assert.equal((css.match(/@param /g)||[]).length,16);
    for(const name of fields) {
        assert.ok(css.includes("@param "+name+" number -2 -2..1000000000"));
        assert.ok(css.includes("var(--param-"+name+", -2.0)\ue064"));
    }
    const f=await setup();
    f.handlers.initialGuild({id:"11",voice_states:[]});
    await f.tick();assert.deepEqual(f.values,[32,133,0]);
    f.close();assert.deepEqual(f.values,[-2,-2,-2]);
    await f.tick();assert.deepEqual(f.values,[-2,-2,-2]);
});
test("the initial guild survives the other 19 guilds arriving, including moves before READY",async()=>{
    const f=await setup(), h=f.handlers;
    const states=Array.from({length:10},(_,i)=>({user_id:String(i+1),channel_id:"7"}));
    const others=Array.from({length:19},(_,i)=>({id:String(i+12)}));
    h.initialGuild({id:"11",voice_states:states});
    h.voiceStateUpdate({guild_id:"11",user_id:"1",channel_id:"8"});
    h.ready({guilds:others});
    h.readySupplemental({guilds:others.map(g=>({...g,voice_states:[]}))});
    await f.tick();assert.deepEqual(f.values,[32,133,10]);
    h.voiceStateUpdate({guild_id:"11",user_id:"1",channel_id:null});
    f.id="56";await f.tick();assert.equal(f.values[2],0);
    f.id="55";await f.tick();assert.equal(f.values[2],9);
    h.initialGuild({guild:{id:"11"},voice_states:[]});
    h.ready({guilds:others});
    await f.tick();assert.equal(f.values[2],0);
    f.reset();await f.tick();assert.equal(f.values[2],-1);f.close();
});
test("a new connection clears absent rosters and counts each participant in their own guild once",async()=>{
    const f=await setup(), h=f.handlers;
    const user={user_id:"77",channel_id:"20",guild_id:"11"};
    h.readySupplemental([{voice_states:[user,user,{...user,guild_id:"12",user_id:"78"}]}]);
    await f.tick();assert.equal(f.values[2],1);
    h.ready({guilds:[{id:"11",unavailable:true}]});
    await f.tick();assert.equal(f.values[2],1);
    f.now+=15000;
    h.ready({guilds:[{id:"11",unavailable:true}]});
    await f.tick();assert.equal(f.values[2],-1);
    h.guildCreate({id:"11",voice_states:[]});
    h.voiceStateUpdateBatch([user,{...user,user_id:"78"}]);
    h.passiveUpdateV2({guild_id:"11",removed_voice_states:[{user_id:"77"}]});
    await f.tick();assert.equal(f.values[2],1);
    h.guildDelete({id:"11"});
    await f.tick();assert.equal(f.values[2],-1);f.close();
});
test("a failed request keeps the local total and does not retry on every tick",async()=>{
    const f=await setup({get:()=>({ok:false,status:429,json:()=>({retry_after:300})})});
    await f.tick();await f.tick();assert.equal(f.calls,1);assert.deepEqual(f.values,[-1,133,-1]);f.close();
});
test("late account results cannot repaint another session",async()=>{
    let finish;
    const f=await setup({get:()=>new Promise(r=>{finish=r;})});
    f.reset();f.id=null;
    finish({ok:true,json:()=>[{id:"11",approximate_presence_count:5}]});await f.tick();
    assert.deepEqual(f.values,[-1,-1,-1]);f.close();
});
