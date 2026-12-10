import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = new URL('./', import.meta.url);
const { decodePNG } = await import(pathToFileURL(path.join(process.env.PIXELCORE_DIR ?? path.join(homedir(), '.codex/skills/pixelcore'), 'scripts/lib/png.mjs')));
const data = JSON.parse(await readFile(new URL('assets/map-data.json', root)));
const { evaluateAccess } = await import('./access.mjs');
const checks = [];
function check(name, fn) { fn(); checks.push({ name, pass: true }); }
const stableFiles=[...data.files,'map-data.json','manifest.json'];
const before=await Promise.all(stableFiles.map(file=>readFile(new URL('assets/'+file,root))));
execFileSync(process.execPath,[fileURLToPath(new URL('build.mjs',root))],{stdio:'pipe'});
const after=await Promise.all(stableFiles.map(file=>readFile(new URL('assets/'+file,root))));
check('same seed rebuilds all ten files byte-identically',()=>before.forEach((bytes,i)=>assert.deepEqual(bytes,after[i],stableFiles[i])));
check('two maps without invented regions', () => {
  assert.deepEqual(Object.keys(data.views), ['world', 'forest']);
  assert.equal(data.views.world.nodes.length, 2);
  assert.equal(data.views.forest.nodes.filter(n => n.kind === 'dungeon').length, 1);
  assert.equal(data.views.forest.nodes.find(n => n.id === 'court-depths').availability, 'unreleased');
});
for (const [key, view] of Object.entries(data.views)) {
  check(key + ' nodes and routes stay inside 640×360', () => {
    for (const n of view.nodes) { assert.ok(n.x >= 32 && n.x <= 608); assert.ok(n.y >= 64 && n.y <= 264); }
    for (const r of view.routes) for (const [x, y] of r.points) assert.ok(x >= 0 && x < 640 && y >= 0 && y < 360);
  });
}
const hashes = {};
for (const file of data.files) {
  const bytes = await readFile(new URL('assets/' + file, root));
  hashes[file] = createHash('sha256').update(bytes).digest('hex');
  if (file.endsWith('.png')) {
    const image = decodePNG(bytes);
    check(file + ' resolution and transparency', () => {
      if (file.includes('base') || file.includes('routes')) { assert.equal(image.width, 640); assert.equal(image.height, 360); }
      else { assert.equal(image.width, 64); assert.equal(image.height, 64); }
      const alpha = Array.from({ length: image.width * image.height }, (_, i) => image.data[i * 4 + 3]);
      assert.ok(alpha.every(a => a === 0 || a === 255));
      if (!file.includes('base')) { assert.ok(alpha.includes(0)); assert.ok(alpha.includes(255)); }
      const colors=new Set();for(let i=0;i<image.data.length;i+=4)if(image.data[i+3])colors.add(image.data[i]*65536+image.data[i+1]*256+image.data[i+2]);
      assert.ok(colors.size<=256,'palette budget');
    });
  }
}
check('unreleased cannot turn into level lock', () => assert.equal(evaluateAccess({ availability: 'unreleased', requirements: { minLevel: 99 } }, { level: 1 }).code, 'unreleased'));
check('missing level is not silently admitted', () => assert.equal(evaluateAccess({ availability: 'available', requirements: { minLevel: 3 } }, {}).allowed, false));
check('level and story must both pass', () => {
  const entry = { availability: 'available', requirements: { minLevel: 3, story: ['a'] } };
  assert.equal(evaluateAccess(entry, { level: 2, story: ['a'] }).allowed, false);
  assert.equal(evaluateAccess(entry, { level: 3, story: [] }).allowed, false);
  assert.equal(evaluateAccess(entry, { level: 3, story: ['a'] }).allowed, true);
});
check('high difficulty also needs normal clear', () => assert.equal(evaluateAccess({ availability: 'available', requirements: { normalClear: 'd1' } }, { normalClears: [] }).allowed, false));
check('production thresholds not invented', () => {
  for (const view of Object.values(data.views)) for (const n of view.nodes) assert.equal(n.requirements.minLevel, null);
});
await mkdir(new URL('evidence/', root), { recursive: true });
const report = { checks, pass: checks.length, hashes, note: 'Asset/data checks only. Browser evidence is separate.' };
await writeFile(new URL('evidence/assets-check.json', root), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ pass: checks.length, files: data.files.length, hashes }, null, 2));
