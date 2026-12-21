// SPDX-License-Identifier: GPL-3.0-only
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

function runtime(windowControls = false) {
    let now = 0, resolve, delay = 0;
    const state = {active:true, compatible:true, channel:"1", type:0, photo:"normal",
        sets:[], calls:[], settings:{}, lists:0, reads:0, sql:0, values:{}};
    const fields = {
        radiation_dots:["14px","-200px"], radiation_inbox:["21px","-200px"],
        radiation_left:["48px","14px"], radiation_right:["202px","162px"]
    };
    for (const [name,[value]] of Object.entries(fields)) state.values[name] = value;
    const phoenix = {
        native:{
            load:async () => { if (state.denied) throw Error(); return 1; },
            call:(handle,fn,cmd) => {
                state.calls.push(cmd);
                if (fn === "radiation_viewer") return state.photo;
                return cmd === "status" ? "applied" : cmd === "fit-status" ? "inset" : "queued";
            }
        },
        settings:{define(schema){
            for (const [key,spec] of Object.entries(schema)) state.settings[key] = spec.default;
            return state.settings;
        }},
        storage:{set:(_,s)=>state.status=s},
        log:{warn(){},error(...args){throw Error(args.join(" "));}},
        sleep:ms=>new Promise(done=>{delay = ms;resolve = done;}),
        onUnload:f=>state.unload=f, onAccountSwitch:f=>state.switch=f,
        here:()=>({channelId:state.channel}),
        stores:{async sql(query,id){
            assert.match(query,/FROM channels/);
            assert.equal(id,"%:"+state.channel.padStart(20,"0"));
            state.sql++;
            if(state.change) state.channel = state.change;
            return [{kind:state.type}];
        }},
        themes:{
            list(){ state.lists++; return [{id:"layout",name:"Radiation Glass",active:state.active}]; },
            params(){state.reads++; return state.compatible ? Object.entries(fields).map(([name,options]) =>
                ({name,options,kind:"select",value:state.values[name]})) : [];},
            setParam(id,name,value){
                assert.equal(id,"layout");
                assert.ok(fields[name].includes(value));
                assert.notEqual(state.values[name],value);
                state.sets.push([name,value]);
                state.values[name] = value;
            }
        }
    };
    const path = windowControls ? "RadiationWindowControls/radiation-window-controls.js" : "RadiationInterface/radiation-interface.js";
    runInNewContext(readFileSync(new URL(path,import.meta.url),"utf8"),{phoenix, Date:{now:()=>now}});
    state.tick = async (ms=1) => {
        const end = now + ms;
        do {
            await new Promise(done=>setImmediate(done));
            now += delay;
            const done=resolve; resolve=null;
            assert.ok(done, "plugin stopped");
            done();
            await new Promise(done=>setImmediate(done));
        } while (now < end);
    };
    return state;
}

test("idle fast path has zero parameter writes, one lookup and no theme file scanning per frame", async () => {
    const r=runtime();
    await r.tick(4550);
    assert.equal(r.sql,1);
    assert.equal(r.sets.length,0);
    assert.equal(r.lists,1);
    assert.equal(r.reads,1);
    assert.equal(r.status,"normal/normal");
});
test("voice and expanded images do not interfere, including return from video",async()=>{
    const r=runtime();
    r.type=2;
    await r.tick(1450);
    assert.equal(r.values.radiation_inbox,"-200px");
    assert.equal(r.values.radiation_left,"14px");
    assert.equal(r.values.radiation_right,"162px");
    r.photo="image"; await r.tick();
    assert.equal(r.values.radiation_dots,"-200px");
    assert.equal(r.sets.length,4);
    r.photo="normal"; await r.tick();
    assert.equal(r.values.radiation_dots,"14px");
    assert.equal(r.values.radiation_inbox,"-200px");
    r.channel=null; await r.tick(500);
    assert.equal(r.values.radiation_inbox,"21px");
    assert.equal(r.sets.length,8);
});
test("stale lookup, account switch, settings, unload and inactive themes restore defaults",async()=>{
    const r=runtime();
    r.type=2; r.change="2";
    await r.tick(1050);
    assert.equal(r.sets.length,0);
    r.change=null; r.photo="image"; await r.tick(600);
    assert.equal(r.status,"voice/image");
    r.switch(); assert.equal(r.values.radiation_inbox,"21px");
    r.settings.hidePhoto=false;
    await r.tick(700);
    assert.equal(r.status,"voice/off");
    r.active=false; await r.tick(4500);
    assert.equal(r.values.radiation_inbox,"21px");
    r.active=true; r.settings.hidePhoto=true;
    await r.tick(4500);
    assert.equal(r.status,"voice/image");
    r.unload();
    assert.deepEqual(Object.values(r.values),["14px","21px","48px","202px"]);
    assert.equal(r.calls.at(-1),"stop");
});
test("unknown themes opt out and stale image position recovers if native approval is missing",async()=>{
    const r=runtime();
    r.compatible=false;
    await r.tick(1600);
    assert.equal(r.calls.length+r.sets.length+r.sql,0);
    r.denied=true; r.compatible=true; r.type=2; r.values.radiation_dots="-200px";
    await r.tick(4800);
    assert.equal(r.values.radiation_inbox,"-200px");
    assert.equal(r.values.radiation_dots,"14px");
    r.settings.hideInbox=false; await r.tick(500);
    assert.equal(r.values.radiation_inbox,"21px");
});
test("caption and Auto Fit are independent and restored on unload",async()=>{
    const r=runtime(true);
    await r.tick();
    assert.ok(r.calls.includes("caption+fit"));
    r.settings.autoFit=false; await r.tick();
    assert.equal(r.calls.at(-3),"caption");
    r.settings.autoFit=true; r.settings.frame="off"; await r.tick();
    assert.equal(r.calls.at(-3),"off+fit");
    r.active=false; await r.tick();
    assert.equal(r.calls.at(-3),"off");
    r.unload(); assert.equal(r.calls.at(-1),"off");
});
