// SPDX-License-Identifier: GPL-3.0-only
// Exercise the released component against a minimal offline Sunbird WIT host.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {inspectComponent} from './component.mjs';

const wasm = readFileSync(new URL('./role-color-everywhere.wasm', import.meta.url));
const {mod, manifest} = inspectComponent(wasm);
assert.equal(manifest.enabled,false);
assert.equal(manifest.version,'0.4.0');
assert.equal(manifest['min-sunbird'],'2026.12.31.0135');
const imports={}, settings=[], reads=[];
let context=0, success=false;
const mem=()=>Buffer.from(instance.exports.memory.buffer);
const str=(ptr,len)=>mem().toString('utf8',ptr,ptr+len);
const slice=(a)=>str(mem().readUInt32LE(a), mem().readUInt32LE(a+4));
for(const {module,name} of WebAssembly.Module.imports(mod)) {
  if (!module.startsWith('[export]') && module!=='$root') {
    assert.equal(module, 'sunbird:plugin/settings@0.1.0');
    assert.ok(['define','get'].includes(name));
  }
  (imports[module]??={})[name]=(...args)=>{
    const [p,n,out]=args;
    if(name==='[context-get-0]') return context;
    if(name==='[context-set-0]') {context=p;return;}
    if(name==='[task-return]init') {assert.equal(p,0);success=true;return;}
    if(name==='get') { reads.push(str(p,n)); mem()[out]=3; return; }
    if(name==='define') {
      assert.equal(n,5);
      // WIT settings.spec on wasm32 holds key, title, description and a switch.
      for(let i=0;i<n;i++) {
        const a=p+64*i;
        assert.equal(mem()[a+32],0,'expected switch');
        assert.equal(mem()[a+44],1,'expected a hold');
        assert.equal(mem()[a+48],0,'expected a Sunbird tweak');
        settings.push([slice(a),mem()[a+40],slice(a+52)]);
      }
      return;
    }
    throw Error('Unexpected runtime call '+module+' '+name);
  };
}
const instance=new WebAssembly.Instance(mod,imports);
instance.exports['[async-lift]sunbird:plugin/lifecycle@0.1.0#init']();
assert.ok(success);
assert.deepEqual(settings,[
  ['voiceUsers',1,'role-color-voice-users'],
  ['mentions',1,'role-color-mentions'],
  ['memberList',0,'role-color-member-list'],
  ['reactors',0,'role-color-reactors'],
  ['pollVoters',0,'role-color-poll-voters'],
]);
assert.ok(reads.every(key=>settings.some(row=>row[0]===key)));
console.log('PASS: settings-only plugin, five mappings, two defaults on, three off.', settings);
