// Offline integration checks with fictional IDs and an in-memory Phoenix store.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync(':memory:');
const code=fs.readFileSync(process.env.RADIATION_MENTIONS_JS || __dirname+'/radiation-mentions.js','utf8');
assert(!code.includes('phoenix.storage') && !code.includes('mention_stats'));
assert(code.includes('// @enabled false'));
const sha=require('node:crypto').createHash('sha256').update(fs.readFileSync(__dirname+'/mentions.dll')).digest('hex');
const key=s=>s.padStart(20,'0'),pair=(a,b)=>key(a)+':'+key(b);
for(const table of ['channels','guilds','members','messages'])db.exec('CREATE TABLE '+table+'(k TEXT PRIMARY KEY,v TEXT)');
const put=(table,k,obj)=>db.prepare('INSERT OR REPLACE INTO '+table+' VALUES (?,?)').run(k,JSON.stringify(obj));
const msg=(ch,id,mentions,mention_roles=[])=>put('messages',pair(ch,id),{mentions:mentions.map(id=>({id})),mention_roles});
const green={id:'81',position:2,colors:{primary_color:0x369876,secondary_color:0x71ff9e}};
const purple={id:'82',position:1,colors:{primary_color:0x9e6bff,secondary_color:0x9fc1ff}};
put('guilds',key('11'),{roles:[green,purple],properties:{features:['ENHANCED_ROLE_COLORS']}});
put('guilds',key('12'),{roles:[{id:'83',color:0xffffff,position:1}]});
put('channels',pair('11','22'),{});
put('channels',pair('0','24'),{});
for(const id of ['51','52','53'])put('members',pair('11',id),{roles:id==='51'?['81','82']:['82']});
put('members',pair('12','51'),{roles:['83']});
msg('22','31',[]);msg('22','33',['51','52','53']);msg('23','34',['51']);msg('24','35',['51']);
let now=10000, sleep, unload, account, cb, warnings=[], records=[], paints=0, clears=0, onQuery;
const redrawn=[];
const events={};
let here={userId:'90',channelId:'22',guildId:'11'};
const api={
    onUnload:f=>unload=f,onAccountSwitch:f=>account=f, here:()=>here, sleep:()=>new Promise(r=>sleep=r),
    gateway:new Proxy({},{get:(_,k)=>k}), on:(name,fn)=>events[name]=fn,
    log:{warn:t=>warnings.push(t)},
    ui:{addMessageAccessory:({render})=>{cb=render;const off=()=>{cb=undefined};off.update=id=>{
        paints++;
        if(id){redrawn.push(id);assert.equal(render({messageId:id}),null)}
    };return off}},
    stores:{sql:async(q,...params)=>{
        assert(!q.includes('$.content')&&!q.includes('$.username'));
        const rows=db.prepare(q).all(...params);
        if(onQuery)onQuery(q);
        return rows;
    }},
    native:{load:async(url,pin)=>{
        assert.equal(pin,sha);
        assert(['https://radiation-mentions.invalid/mentions.dll',
            'https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/dist/radiation-mentions/0.1.1/mentions.dll'].includes(url));
        return 1;
    },call:(_,action,s)=>{
        assert.equal(action,'mention_set');
        if(s)records.push(s);else{clears++;records=[]}
        return '1';
    }}
};
const pause=()=>new Promise(r=>setImmediate(r));
const tick=async(ms=500)=>{now+=ms;assert(sleep);sleep();await pause();assert.deepEqual(warnings,[])};
const display=id=>assert.equal(cb({messageId:id}),null);
(async()=>{
    new Function('phoenix','Date',code)(api,{now:()=>now});
    await pause();assert(cb);
    display('31');await tick();assert.deepEqual(records,[]);assert.deepEqual(redrawn,[]);
    display('33');await tick();
    const a=':11:'+0x369876+':'+(0x71ff9e + 1)+':0',b=':11:'+0x9e6bff+':'+(0x9fc1ff + 1)+':0';
    assert.deepEqual(records,['51'+a,'52'+b,'53'+b]);
    assert.deepEqual(redrawn,['33']);
    display('33');await tick();assert.equal(records.length,3);
    msg('22','31',[],['82']);events.messageUpdate({id:'31'});
    await tick(1400);assert.equal(records.at(-1),'82'+b);
    assert.deepEqual(redrawn,['33','31']);
    put('members',pair('11','51'),{roles:['82']});events.guildMemberUpdate({guild_id:'11',user:{id:'51'},roles:['82']});
    await tick(5500);assert.equal(records.at(-1),'51'+b);
    here={...here,channelId:'24',guildId:null};await tick();display('35');await tick();assert.deepEqual(records,[]);
    here={...here,channelId:'22'};await tick();display('33');await tick();assert.equal(records.length,3);
    msg('22','39',['54']);put('members',pair('11','54'),{roles:['81']});
    display('39');onQuery=q=>{if(q.includes('FROM members'))here={...here,channelId:'23',guildId:'12'}};
    await tick();assert.equal(records.length,3);onQuery=null;
    await tick();assert.deepEqual(records,[]);display('34');await tick();
    assert.deepEqual(records,['51:12:16777215:0:0']);
    await tick(310000);assert.equal(records.length,1);
    account();assert.deepEqual(records,[]);unload();assert(!cb);
    assert(clears>=5&&paints>=4);
    console.log('PASS library pin, plain messages, gradients and priority, duplicates, edits, role changes, DMs, channel lookup, mid-query server switch, account switch and unload');
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>db.close());
