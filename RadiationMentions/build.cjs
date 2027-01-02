const fs=require('node:fs'),crypto=require('node:crypto'),vm=require('node:vm');
process.chdir(__dirname);
const id='radiation-mentions.js';
const hash=crypto.createHash('sha256').update(fs.readFileSync('mentions.dll')).digest('hex');
const code=fs.readFileSync(id+'.in','utf8')
    .replace('@RESOLVER@',fs.readFileSync('role-colors.mjs','utf8').replace('export function','function'))
    .replace('@NATIVE_HASH@',hash);
new vm.Script(code);
fs.writeFileSync(id,code);
