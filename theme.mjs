// SPDX-License-Identifier: GPL-3.0-only
// Publish alongside the plugin index. Nothing in this file contacts GitHub.
import {readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {dirname} from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const check = process.argv.includes("--check");
const cssName = "RadiationGlass.theme.css";
const family = "fonts/radiation-glass/";
const fonts = ["Regular", "Medium", "SemiBold", "Bold", "ExtraBold"].map(w => family + "RadiationFit-" + w + ".ttf");
const names = [family+"OFL-Figtree.txt", ...fonts, cssName];
const source = "RadiationGlass/";
const css = readFileSync(source+cssName,"utf8");
const version = css.match(/^\s*\* @version (\d{1,4}\.\d{1,4}\.\d{1,4})\r?$/m)?.[1];
assert.ok(version && css.includes("@name Radiation Glass") && css.includes("MIT License"));
assert.ok(css.includes("https://github.com/MicaForEveryone/MicaForEveryone"));
assert.ok(!/@import|[A-Za-z]:[\\\/]Users[\\\/]|AppData|[0-9]{16,}|Radiation:photo|manic-glass-optimized-theme/i.test(css));
assert.ok((css.match(/@param /g) || []).length <= 16);
for (const key of ["dots","inbox","left","right"]) {
    assert.ok(css.includes("@param radiation_"+key+" select "));
    assert.ok(css.includes("var(--param-radiation_"+key+","));
}
const urls = Array.from(css.matchAll(/url\("([^"]+)"\)/g), m=>m[1]);
assert.deepEqual(urls.sort(),fonts.slice().sort());
assert.equal((css.match(/url\s*\(/gi) || []).length,fonts.length);
const release={schema:1, name:"Radiation Glass", version, files:[]};
const payload = names.map(path=>{
    const bytes=readFileSync(source+path);
    assert.ok(bytes.length>0 && bytes.length <= 1048576);
    if (path.endsWith(".ttf")) assert.equal(bytes.readUInt32BE(0),65536);
    if (path.endsWith(".txt")) assert.ok(bytes.toString().includes("SIL OPEN FONT LICENSE"));
    const sha256=createHash("sha256").update(bytes).digest("hex");
    release.files.push({path, size:bytes.length, sha256});
    return ["dist/radiation-glass/"+version+"/"+path,bytes];
});
// Sunbird's JS fetch API returns text. Use a data-only transport for fonts.
const archiveRoot = "dist/radiation-glass/";
const encoded = payload.map(([,bytes])=>bytes.toString("base64"));
const transport = Buffer.from(JSON.stringify(encoded)+"\n");
assert.ok(transport.length < 1048576);
payload.push([archiveRoot+version+"/assets.json",transport]);

// Only replace earlier published stylesheets. A custom edit or newer copy
// can't match a previous-release digest. Keep those folders immutable.
const prior = {};
for(const tag of (existsSync(archiveRoot) ? readdirSync(archiveRoot) : []).sort()){
    if(!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(tag) || tag===version) continue;
    const v=version.split(".").map(Number), old=tag.split(".").map(Number);
    const delta=old.map((n,i)=>n-v[i]).find(n=>n!==0);
    assert.ok(delta < 0, "The latest theme version cannot move backwards.");
    const original=readFileSync(archiveRoot+tag+"/"+cssName);
    assert.ok(original.toString().includes("@version "+tag));
    prior[tag]=createHash("sha256").update(original).digest("hex");
}
if(Object.keys(prior).length) release.previous=prior;
for (const [path,bytes] of payload) {
    if (check || existsSync(path)) assert.ok(readFileSync(path).equals(bytes),path+" differs. Bump the CSS version first.");
}
// Sunbird keys saved theme choices by the URL's final filename. Keep a stable
// alias for installations made with the original Radiation package.
const packagedAlias = "dist/radiation-glass/Radiation-Transparent-for-Sunbird.theme.css";
const stylesheet = readFileSync(source+cssName);
const manifest=Buffer.from(JSON.stringify(release,null,2)+"\n");
if (check) {
    assert.ok(readFileSync(packagedAlias).equals(stylesheet),"Theme import link needs rebuilding.");
    assert.ok(readFileSync(source+"release.json").equals(manifest),"Theme manifest needs rebuilding.");
} else {
    for(const [path,bytes] of payload) {
        if(existsSync(path)) continue;
        mkdirSync(dirname(path),{recursive:true});
        writeFileSync(path,bytes,{flag:"wx"});
    }
    writeFileSync(packagedAlias,stylesheet);
    writeFileSync(source+"release.json",manifest);
}
console.log("Verified Radiation Glass "+version+" with "+names.length+" fixed assets.");
