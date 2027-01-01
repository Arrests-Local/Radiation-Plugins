// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';

// Sunbird's plugin-pack retains the SDK manifest in a core module. Inspect
// that module without evaluating any plugin code when building the catalog.
export function inspectComponent(bytes) {
  assert.deepEqual([...bytes.subarray(0, 8)], [0,97,115,109,13,0,1,0], 'Expected a WASM component');
  let offset = 8;
  while (offset < bytes.length) {
    const section = bytes.readUInt8(offset++);
    let length = 0;
    for (let shift = 0; ; shift += 7) {
      assert.ok(shift < 35, 'Invalid component section length');
      const byte = bytes.readUInt8(offset++);
      length += (byte & 127) * 2 ** shift;
      if (byte < 128) break;
    }
    const start = offset;
    offset += length;
    assert.ok(offset <= bytes.length, 'Incomplete component section');
    if (section !== 1) continue;
    const mod = new WebAssembly.Module(bytes.subarray(start, offset));
    const [data] = WebAssembly.Module.customSections(mod, 'sunbird:manifest');
    if (data) return {mod, manifest:JSON.parse(Buffer.from(data).toString('utf8'))};
  }
  throw new Error('Missing sunbird:manifest');
}
