// SPDX-License-Identifier: GPL-3.0-only
// Package already-tested plugins. No downloads or code execution from the catalog.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Script} from 'node:vm';
import assert from 'node:assert/strict';
import {inspectComponent} from './RoleColorEverywhere/component.mjs';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));

const check = process.argv.includes('--check');
const base = 'https://raw.githubusercontent.com/Arrests-Local/Radiation-Plugins/main/';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const plugins = [
  ['AlwaysAnimate', 'always-animate', 'always-animate.dll', 'localOnly'],
  ['RadiationWindowControls', 'radiation-window-controls', 'radiation-window-controls.dll', 'localOnly'],
  ['RadiationInterface', 'radiation-interface', 'radiation-interface.dll', 'localOnly'],
  ['RadiationMentions', 'radiation-mentions', 'mentions.dll', 'localOnly']
];

function output(path, data, immutable) {
  const bytes = Buffer.from(data);
  if (check || (immutable && existsSync(path))) {
    assert.ok(readFileSync(path).equals(bytes), path + ' differs. Bump the version for changed builds.');
  } else {
    writeFileSync(path, bytes);
  }
}

const index = plugins.map(([dir, name, dll, locator]) => {
  const binary = readFileSync(dir + '/' + dll);
  const sha = hash(binary);
  const original = readFileSync(dir + '/' + name + '.js', 'utf8');
  const version = original.match(/^\/\/ @version (\d+\.\d+\.\d+)\r?$/m)?.[1];
  assert.ok(version, 'Missing version for ' + name);
  assert.ok(original.includes('// @platform windows-x86_64'));
  assert.ok(original.includes('// @enabled false'));
  assert.ok(original.includes('"' + sha + '"'), 'DLL pin mismatch for ' + name);
  assert.ok(readFileSync(dir + '/Stage-Native.ps1', 'utf8').includes(sha));
  const directory = 'dist/' + name + '/' + version + '/';
  const url = base + directory;
  const local = 'https://' + name + '.invalid/' + dll;
  assert.ok(original.includes(local));
  const js = original.replace(local, url + dll)
    .replaceAll(locator, 'libraryUrl')
    .replace(/^[ \t]*\/\/ Sunbird requires an HTTPS locator.*\r?\n/m, '');
  new Script(js, {filename: name + '.js'});
  assert.ok(!js.includes('.invalid/') && js.includes('"' + url + dll + '"'));
  if (!check) mkdirSync(directory, {recursive:true});
  output(directory + dll, binary, true);
  output(directory + name + '.js', js, true);
  return {
    name, version, platform:['windows-x86_64'], format:'js',
    description:original.match(/^\/\/ @description (.+)$/m)[1].trim(),
    warning:(name === 'radiation-mentions' ? 'Only for Phoenix 2.0.102170 with Sunbird 0.9.0 on Windows x64. Reads cached mentions and roles. Restart after approval. ' : '') +
      'Native code runs inside Discord. Crashes, data loss and account restrictions are possible. Use at your own risk. GPL-3.0-only, no warranty. See LICENSE sections 15-17.',
    url:url + name + '.js', sha256:hash(js)
  };
});
// Keep the catalog name stable across the JS-to-WASM migration so updates
// replace the previous plugin and preserve its existing switch values.
{
  const name = 'role-color-everywhere';
  const bytes = readFileSync('RoleColorEverywhere/' + name + '.wasm');
  const {manifest} = inspectComponent(bytes);
  const {version, description, platform} = manifest;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.ok(description.startsWith('Radiation RoleColorEverywhere'));
  assert.equal(manifest.enabled, false);
  assert.deepEqual(platform, ['windows-x86_64']);
  assert.equal(manifest['min-sunbird'], '2026.12.31.0135');
  const dir = 'dist/' + name + '/' + version + '/';
  const path = dir + name + '.wasm';
  if (!check) mkdirSync(dir, {recursive:true});
  output(path, bytes, true);
  index.push({
    name, version, platform, format:'wasm', description,
    warning:"Requires Sunbird 0.9.0 (build 2026.12.31.0135) or newer. Replaces Radiation's older JS and DLL plugin. Restart Phoenix after upgrading from 0.3.0. GPL-3.0-only, no warranty.",
    url:base + path, sha256:hash(bytes)
  });
}
// Radiation Members is JavaScript-only. It has no DLL or external network permission.
{
  const name = 'radiation-members';
  const js = readFileSync('RadiationMembers/' + name + '.js', 'utf8');
  const version = js.match(/^\/\/ @version (\d+\.\d+\.\d+)\r?$/m)?.[1];
  assert.ok(version && js.includes('// @enabled false'));
  assert.match(js,/^\/\/ @permissions gateway discord-read\r?$/m);
  assert.ok(!js.includes('phoenix.native') && !js.includes('phoenix.fetch'));
  new Script(js, {filename:name + '.js'});
  const dir = 'dist/' + name + '/' + version + '/';
  const path = dir + name + '.js';
  if (!check) mkdirSync(dir,{recursive:true});
  output(path,js,true);
  index.push({
    name, version, platform:['windows-x86_64'], format:'js',
    description:js.match(/^\/\/ @description (.+)$/m)[1].trim(),
    warning:"Reads Discord server counts and voice events. Requires Radiation Glass 1.3.0. Restart Phoenix after enabling to load voice counts. GPL-3.0-only, no warranty.",
    url:base+path, sha256:hash(js)
  });
}
output('external.json', JSON.stringify(index, null, 2) + '\n', false);
console.log('Verified ' + index.map(entry => entry.name + ' ' + entry.version).join(', '));
