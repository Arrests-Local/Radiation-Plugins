// SPDX-License-Identifier: GPL-3.0-only
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const js=read("RadiationInterface/radiation-interface.js");
const base="https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/";
const current=JSON.parse(read("RadiationGlass/release.json"));
const data=JSON.parse(read("dist/radiation-glass/"+current.version+"/assets.json"));
const latest=current.files.map(f=>f.sha256).join("");
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const older=hash("previous release");
const fields={radiation_dots:["14px","-200px"],radiation_inbox:["21px","-200px"],
    radiation_left:["48px","14px"],radiation_right:["202px","162px"]};
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function profile(options={}) {
    const s={now:0,id:"RadiationGlass.theme.css",hashes:latest,log:[],requests:[],writes:[],jobs:[],
        manifest:structuredClone(current),payload:data.slice(),status:{},timers:[],settings:{},...options};
    let reply;
    const phoenix={
        settings:{define(spec){
            s.spec=spec;
            for(const [k,v] of Object.entries(spec)) s.settings[k]??=v.default;
            return s.settings;
        }},
        ui:{toast:m=>s.log.push(m)},log:{warn(){}},
        storage:{get:k=>s.status[k],set:(k,v)=>s.status[k]=v},
        onAccountSwitch:f=>s.switch=f,onUnload:f=>s.stop=f,
        sleep:ms=>new Promise(resolve=>s.timers.push({time:s.now+ms,resolve})),
        native:{load:async()=>{if(s.denied) throw Error();return 1;},call:(handle,fn,cmd)=>{
            if(fn==="radiation_viewer") return "normal";
            s.jobs.push(cmd.slice(0,6));
            if(cmd==="poll") return reply;
            if(cmd==="cancel") return "cancelled";
            if(cmd[0]==="P") reply=s.hashes;
            if(cmd[0]==="W") {s.writes.push(cmd);reply="updated";}
            return "pending";
        }},
        themes:{
            list:()=>[{id:s.id,active:true}],
            params:()=>Object.entries(fields).map(([name,options])=>({name,options,value:options[0],kind:"select"})),
            setParam(){s.paramsChanged=true;}
        },
        fetch:async(url,init)=>{
            s.requests.push([url,JSON.stringify(init)]);
            if(s.hold) await new Promise(resolve=>s.release=resolve);
            const manifest=url.endsWith("release.json");
            if(!manifest && s.beforeWrite) s.beforeWrite();
            return {ok:!s.offline,text:()=>s.broken ? "bad JSON" : JSON.stringify(manifest?s.manifest:s.payload)};
        }
    };
    runInNewContext(js,{phoenix,Date:{now:()=>s.now}});
    s.advance=async(ms=1600)=>{
        const end=s.now+ms;
        await settle();
        while(s.timers.length) {
            s.timers.sort((a,b)=>a.time-b.time);
            if(s.timers[0].time>end) break;
            const t=s.timers.shift();s.now=t.time;t.resolve();await settle();
        }
        s.now=end;
    };
    s.auto=on=>{s.settings.autoUpdate=on;s.spec.autoUpdate.onChange(on);};
    return s;
}
test("first URL import fetches missing fonts with Photo disabled, with no parameter edits",async()=>{
    const s=profile({settings:{hidePhoto:false},hashes:"0".repeat(384)+latest.slice(-64)});
    await s.advance();
    assert.deepEqual(s.requests,["RadiationGlass/release.json","dist/radiation-glass/"+current.version+"/assets.json"]
        .map(path=>[base+path,'{"redirectHosts":[]}']));
    assert.equal(s.writes.length,1);
    assert.equal(s.writes[0],"W0"+s.hashes+latest+data.join("\n")+"\n");
    assert.ok(!s.paramsChanged);
    assert.match(s.status.themeUpdate,/Updated/);
    assert.deepEqual(s.log,[]);
});
test("each published Glass version upgrades with only the changed assets plus CSS",async()=>{
    for (const [tag, digest] of Object.entries(current.previous)) {
        const previous=current.files.map(({path})=>
            hash(readFileSync(new URL("dist/radiation-glass/"+tag+"/"+path,import.meta.url))));
        assert.equal(previous.at(-1),digest);
        const s=profile({hashes:previous.join("")});
        await s.advance();
        const changed=current.files.map((f,i)=>f.sha256===previous[i] ? "" : data[i]);
        assert.equal(s.writes.length,1,tag);
        assert.equal(s.writes[0],"W0"+s.hashes+latest+changed.join("\n")+"\n",tag);
        assert.ok(!s.paramsChanged);
    }
});
test("no writes on startup for matching release, automatic check after 30 minutes",async()=>{
    const s=profile(); await s.advance();
    assert.equal(s.requests.length,1);assert.equal(s.writes.length,0);
    await s.advance(29*60000);assert.equal(s.requests.length,1);
    s.hashes=latest.slice(0,384)+older;
    s.manifest.previous={"1.1.90":older};
    await s.advance(64000);
    assert.equal(s.requests.length,3);
    assert.equal(s.writes[0],"W0"+s.hashes+latest+"\n".repeat(6)+data[6]+"\n");
});
test("disabled mode stays offline, Check now works, both migration filenames match",async()=>{
    for(const [i,p] of ["Radiation","Manic"].entries()){
        const s=profile({settings:{autoUpdate:false},id:p+"-Transparent-for-Sunbird.theme.css",
            hashes:"0".repeat(64)+latest.slice(64)});
        await s.advance();assert.equal(s.requests.length,0);
        s.spec.checkNow.onPress();s.spec.checkNow.onPress();await s.advance();
        assert.equal(s.writes.length,1);
        assert.ok(s.writes[0].startsWith("W"+(i+1)));
        assert.match(s.log.at(-1),/Updated/);
    }
});
test("local CSS, unknown or newer builds are never overwritten",async()=>{
    for(const previous of [undefined,{"9.0.0":older},{[current.version]:older},{"1.0.0":hash("other")}]){
        const s=profile({hashes:latest.slice(0,384)+older});
        s.manifest.previous=previous;await s.advance();
        assert.equal(s.requests.length,1); assert.equal(s.writes.length,0);
        assert.match(s.status.themeUpdate,/Kept/);
    }
});
test("unrelated theme, native denial and legacy helpers stay offline",async()=>{
    for(const opt of [{id:"Custom.theme.css"},{denied:true},{hashes:"unsupported"}]){
        const s=profile(opt);await s.advance();assert.deepEqual(s.requests,[]);
    }
});
test("late network results are ignored on theme, account, off-switch or lifecycle changes",async()=>{
    for(const action of [s=>s.id="Custom.theme.css",s=>s.switch(),s=>s.stop(),s=>s.auto(false)]){
        const s=profile({hold:true,hashes:"0".repeat(384)+latest.slice(-64)});
        await s.advance();action(s);s.hold=false;s.release();await s.advance(200);
        assert.equal(s.writes.length,0,action.toString()+" "+s.jobs.join(","));
        if(s.jobs.includes("cancel") && s.settings.autoUpdate) {
            await s.advance(9500);
            if(s.writes.length) assert.equal(s.jobs.filter(cmd=>cmd==="P0").length,2);
        }
    }
    const s=profile({hashes:"0".repeat(384)+latest.slice(-64)});
    s.beforeWrite=()=>s.id="Custom.theme.css";
    await s.advance();assert.equal(s.writes.length,0);
});
test("bad release format, paths, checksums, payloads and HTTP failure leave files alone",async()=>{
    for(const m of [s=>s.manifest.version="../../other",s=>s.manifest.files[0].path="../x",
        s=>s.manifest.files[1].sha256="bogus",s=>s.payload[4]="short",s=>s.broken=true,s=>s.offline=true]){
        const s=profile({hashes:"0".repeat(384)+latest.slice(-64)});
        m(s);await s.advance();
        assert.equal(s.writes.length,0);
        assert.match(s.status.themeUpdate,/Could not/);
    }
});
test("offline at startup retries after five minutes",async()=>{
    const s=profile({offline:true});await s.advance();
    s.offline=false;await s.advance(290000);assert.equal(s.requests.length,1);
    await s.advance(16000);assert.equal(s.requests.length,2);
    assert.match(s.status.themeUpdate,/Up to date/);
});
