// SPDX-License-Identifier: GPL-3.0-only
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {test} from "node:test";
import assert from "node:assert/strict";
import {messageTags} from "./voice-cache.mjs";

const plugin = new Function("phoenix",readFileSync(new URL("./role-color-everywhere.js",import.meta.url),"utf8"));
const key = id => String(id).padStart(20,"0");
const flush = () => new Promise(r => setImmediate(r));
function setup(t) {
    const db = new DatabaseSync(":memory:");
    for (const name of ["channels","members","guilds","messages"])
        db.exec("CREATE TABLE "+name+"(k TEXT PRIMARY KEY,v BLOB)");
    const put = (table,k,v) => db.prepare("INSERT OR REPLACE INTO "+table+" VALUES(?,?)")
        .run(k,Buffer.from(JSON.stringify(v)));
    const member = (id, guild=11) => put("members", key(guild)+":"+key(id),{roles:["15"]});
    const server = (id,primary) => put("guilds",key(id),{features:["ENHANCED_ROLE_COLORS"],
        roles:[{id:"15",position:1,colors:{primary_color:primary,secondary_color:33,tertiary_color:66}}]});
    function message(id,ids,channel=55) {
        put("messages",key(channel)+":"+key(id),{
            content:ids.map(u=>"<@"+u+">").join(" ")||"plain text",
            mentions:ids.map(u=>({id:String(u)})),author:{id:"1000"}});
    }
    for (const guild of [11,12]) {
        server(guild, guild*100);
        put("channels",key(guild)+":"+key(guild+44),{guild_id:String(guild)});
        member(99,guild);
    }
    put("channels",key(0)+":"+key(57),{});
    const f = {db,put,member,server,message,channel:"55",calls:[],queries:[],events:{},updates:[],warnings:[],waits:[]};
    const stores = {async sql(q,...args) {
        f.queries.push(q);
        if (f.fail) { f.fail--; throw new Error("busy"); }
        if (f.block && q.includes("FROM messages")) await f.block;
        return db.prepare(q).all(...args);
    }};
    const api = {
        stores, gateway:new Proxy({},{get:(_,key)=>key}),on:(k,h)=>{ f.events[k]=h; },
        here:()=>({channelId:f.channel,guildId:null}),
        settings:{define(spec){f.spec=spec;return f.settings={mentions:true,voiceUsers:true};}},
        ui:{addMessageAccessory(opts){
            f.render=id=>opts.render({messageId:String(id),channelId:null});
            return Object.assign(()=>{f.render=undefined;},{update(id){
                f.updates.push(id);
                if (id) f.render(id);
                else if (f.visible) f.visible.forEach(f.render);
            }});
        }},
        native:{async load(){return 1;},call(_,method,argument) {
            f.calls.push([method,argument]);
            if (method==="role_next") return f.voiceRequest;
            return "1";
        }},
        log:{warn:s=>f.warnings.push(s),error:assert.fail,info(){}},
        onAccountSwitch:h=>{f.reset=h;},onUnload:h=>{f.stop=h;},
        sleep(ms){return new Promise(resolve=>f.waits.push({ms,resolve}));}
    };
    f.step=async(ms=200)=>{
        const i=f.waits.findIndex(w=>w.ms===ms);
        assert(i>=0,"missing timer "+ms);
        f.waits.splice(i,1)[0].resolve();
        await flush();
    };
    f.tags=()=>f.calls.filter(([m,arg])=>m==="mention_set"&&arg).map(x=>x[1]);
    f.stores=stores;
    f.start=async()=>{plugin(api);await flush();f.updates=[];};
    t.after(()=>{f.stop?.();db.close();});
    return f;
}

test("batches 130 distinct users, retaining gradients and all affected rows",async t=>{
    const f=setup(t);
    const ids=Array.from({length:130},(_,i)=>String(i+1));
    ids.forEach(id=>f.member(id));
    f.message(1,ids); f.message(2,[5]); f.message(3,[]);
    const affected=new Set();
    const tags=await messageTags(f.stores,["1","2","3"],affected,"55");
    assert.equal(tags.length,130);
    assert.deepEqual(affected,new Set(["1","2"]));
    assert(tags.every(s=>s.endsWith(":11:1100:34:67")));
    assert.equal(f.queries.length,5);
    assert.match(f.queries[0],/WHERE m\.k IN/);
    await f.start();
    [1,2,3].forEach(f.render);
    await f.step(); assert.equal(f.tags().length,64);
    await f.step(16); assert.equal(f.tags().length,128);
    await f.step(16); assert.equal(f.tags().length,130);
    assert.deepEqual(f.updates,["1","2"]);
    await f.step();assert.equal(f.tags().length,130);
});
test("drains more than 256 rows, retries cache misses and SQL errors, skips untagged redraws",async t=>{
    const f=setup(t);await f.start();
    for(let id=1;id<=270;id++){
        if(id!==1) f.message(id,id%10===0?[99]:[]);
        f.render(id);
    }
    await f.step();
    f.message(1,[99]);f.fail=1;
    for(let i=0;i<13;i++) await f.step();
    assert.equal(f.warnings.length,1);
    assert.equal(f.updates.length,28);
    assert(f.updates.includes("1")&&f.updates.includes("270"));
    f.render("997");
    for(let i=0;i<4;i++)await f.step();
    const queries=f.queries.length;
    await f.step();assert.equal(f.queries.length,queries);
});
test("server switch clears conflicting colors, a DM has none and unrelated users do not trigger redraws",async t=>{
    const f=setup(t);await f.start();
    f.message(1,[99]);f.render("1");await f.step();
    assert.deepEqual(f.tags(),["99:11:1100:34:67"]);
    f.message(2,[99],56);f.channel="56";f.visible=["2"];f.render("2");
    await f.step();await f.step();
    assert(f.calls.some(([m,v])=>m==="mention_set"&&v===""));
    assert.equal(f.tags().at(-1),"99:12:1200:34:67");
    f.events.guildMemberUpdate({guild_id:"12",user:{id:"7"},roles:[]});
    await f.step();assert.equal(f.tags().length,2);
    f.message(3,[99],57);f.visible=["3"];f.channel="57";f.render("3");
    await f.step();await f.step();assert.equal(f.tags().length,2);
});
test("role change, member reassignment and editing away a mention update the affected message only",async t=>{
    const f=setup(t);await f.start();
    const now=Date.now;
    let stamp=now();
    t.mock.method(Date,"now",()=>stamp);
    f.message(1,[99]);f.message(2,[]);f.render("1");f.render("2");await f.step();
    f.server(11,4422);
    for(let i=0;i<8;i++) f.events.guildRoleUpdate({guild_id:"11"});
    stamp+=400;await f.step();
    assert.deepEqual(f.tags(),["99:11:1100:34:67","99:11:4422:34:67"]);
    f.put("members",key(11)+":"+key(99),{roles:[]});
    f.events.guildMemberUpdate({guild_id:"11",user:{id:"99"},roles:[]});
    stamp+=400;await f.step();
    assert.equal(f.tags().at(-1),"99:11:0:0:0");
    f.message(1,[]);f.events.messageUpdate({id:"1",content:"edited"});
    await f.step();assert.equal(f.tags().length,3);
    assert.deepEqual(f.updates,["1","1","1","1"]);
});
test("account changes, disabling mentions and unloading cancel pending results",async t=>{
    for(const action of ["switch","disable","unload"]){
        const f=setup(t);await f.start();
        f.message(1,[99]);f.render("1");
        let done;f.block=new Promise(r=>{done=r;});await f.step();
        if(action==="switch")f.reset();
        if(action==="disable"){f.settings.mentions=false;f.spec.mentions.onChange();}
        if(action==="unload")f.stop();
        done();await flush();
        assert.deepEqual(f.tags(),[]);
    }
});
