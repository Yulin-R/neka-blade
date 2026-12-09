import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../demo/',import.meta.url));
const manifest=JSON.parse(await readFile(path.join(root,'SNAPSHOT.json'),'utf8'));
assert.ok(manifest.files.length>0,'Demo snapshot manifest is empty');
for(const file of manifest.files){
  const target=path.resolve(root,file.path);
  assert.ok(target.startsWith(root),'Snapshot path must stay inside demo/');
  const data=await readFile(target);
  assert.equal(createHash('sha256').update(data).digest('hex'),file.sha256,`Frozen Demo changed: ${file.path}`);
}
console.log(`Demo ${manifest.version}: ${manifest.files.length} frozen files verified (SHA256).`);
