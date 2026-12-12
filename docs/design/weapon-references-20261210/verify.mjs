import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const base = new URL('.', import.meta.url);
const evidence = new URL('../../../evidence/weapon-references-20261210/', base);
const hash = data => createHash('sha256').update(data).digest('hex');
const characterPath = new URL('../character-references-20261210/revision3/native-scale.svg', base);
const charactersBefore = hash(await readFile(characterPath));
function pixels(boxes,w,h) {
  const data=Array(w*h).fill(null);
  for(const r of boxes) for(let y=r.y;y<r.y+r.h;y++) for(let x=r.x;x<r.x+r.w;x++) data[y*w+x]=r.color;
  return data;
}
const generate = () => execFileSync(process.execPath, [fileURLToPath(new URL('draw.mjs', base))]);
generate();
const manifest = JSON.parse(await readFile(new URL('assets.json', base), 'utf8'));
assert.equal(manifest.weapons.length, 6);
assert.equal(manifest.heroes.length, 3);
assert.equal(manifest.fits.length, 18);
assert.equal(new Set(manifest.weapons.map(w => hash(JSON.stringify(w.boxes)))).size, 6);
for (const weapon of manifest.weapons) {
  assert.ok(weapon.colors >= 5 && weapon.colors <= 13);
  assert.ok(weapon.bounds[2] <= 36 && weapon.bounds[3] <= 62);
  for (const r of weapon.boxes) {
    assert.ok([r.x,r.y,r.w,r.h].every(Number.isInteger));
    assert.ok(r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 && r.x+r.w <= 64 && r.y+r.h <= 72);
  }
  const grid=pixels(weapon.boxes,64,72);
  assert.equal(weapon.colors,new Set(grid.filter(Boolean)).size,weapon.id+' visible color count');
  if(weapon.tip) assert.ok(grid[weapon.tip[1]*64+weapon.tip[0]],weapon.id+' tip follows blade');
  if(weapon.id==='bow') {
    assert.equal(grid[weapon.support[1]*64+weapon.support[0]],'#e2d9c9','Visible inner drawstring');
    assert.ok(weapon.aim[0]<weapon.grip[0]&&weapon.grip[0]<weapon.stringEnds[0][0]&&weapon.stringEnds[0][0]<weapon.support[0],'Bow points outward and string draws inward');
    for(const [x,y] of weapon.stringEnds) {
      assert.equal(grid[y*64+x],'#e2d9c9','String reaches both tips');
      assert.ok([-2,-1,0,1,2].some(dy=>[-2,-1,0,1,2].some(dx=>['#5b4c45','#947555','#648570','#9fb390'].includes(grid[(y+dy)*64+x+dx]))),'Cord end meets bow limb');
    }
  }
}
for (const fit of manifest.fits) {
  assert.ok(fit.grips.length >= 1);
  assert.equal(fit.holding,'implied');
  assert.equal(fit.eyePixelsPreserved, true, fit.id + ' eyes');
  assert.ok(fit.weaponBounds[1]+fit.weaponBounds[3] <= 72, fit.id + ' floor clearance');
  const grid=pixels(fit.boxes,96,88);
  const hero=manifest.heroes.find(h=>h.id===fit.hero), original=pixels(hero.boxes,72,72);
  const body=Array(96*88).fill(null), weapon=pixels(fit.weaponBoxes,96,88);
  for(let y=0;y<72;y++) for(let x=0;x<72;x++) {
    const color=original[y*72+x];
    const hand=y>=48&&y<=54&&((x>=20&&x<=26)||(x>=46&&x<=53))&&color==='#e2d9c9';
    body[(y+8)*96+x+20]=hand?hero.cloth:color;
  }
  for(let i=0;i<grid.length;i++) assert.equal(grid[i],weapon[i]||body[i],fit.id+' original pose without added arms or palms');
  const [gx,gy]=fit.grips[0];
  assert.ok([-2,-1,0,1,2].some(dy=>[-2,-1,0,1,2].some(dx=>body[(gy+dy)*96+gx+dx])),fit.id+' grip stays by body');
  if(fit.weapon==='longblade') {
    assert.equal(fit.pose,'ground-drag');
    assert.equal(fit.weaponBounds[1]+fit.weaponBounds[3],72,fit.id+' blade rests on floor');
    assert.ok(fit.weaponBoxes.some(r=>r.y===71&&r.x<gx-20),fit.id+' blade trails away from body');
  }
  if(fit.weapon==='bow') {
    const bow=manifest.weapons.find(w=>w.id==='bow'), nx=gx+bow.support[0]-bow.grip[0], ny=gy+bow.support[1]-bow.grip[1];
    assert.equal(weapon[ny*96+nx],'#b99a6d',fit.id+' arrow nock meets string');
    assert.ok(nx>gx,fit.id+' string stays on character side');
  }
  for(let i=0;i<original.length;i++) if(['#82ced7','#c4e8e0'].includes(original[i])) assert.equal(grid[(Math.floor(i/72)+8)*96+i%72+20],original[i],fit.id+' original bright details');
}
const files = ['weapons.svg','fits.svg','native-scale.svg', ...manifest.weapons.map(w => w.id + '.svg')];
const first = await Promise.all(files.map(file => readFile(new URL(file, base))));
generate();
const second = await Promise.all(files.map(file => readFile(new URL(file, base))));
assert.deepEqual(first, second);
assert.equal(hash(await readFile(characterPath)), charactersBefore);
for (const svg of first) assert.doesNotMatch(svg.toString(), /<image|<script|data:image/);
await mkdir(evidence, {recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const errors = [];
const exports = [];
try {
  const page = await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if(m.type()==='error') errors.push(m.text()); });
  page.on('requestfailed', r => errors.push(r.url()));
  for (const file of files) {
    await page.setContent('<style>html,body{margin:0;background:transparent}svg{display:block}</style>' + await readFile(new URL(file,base),'utf8'));
    await page.evaluate(() => document.fonts.ready);
    const png = await page.locator('svg').screenshot({omitBackground:true,animations:'disabled'});
    const repeated = await page.locator('svg').screenshot({omitBackground:true,animations:'disabled'});
    assert.equal(hash(png),hash(repeated));
    if(!['weapons.svg','fits.svg'].includes(file)) {
      const alpha=await page.evaluate(data=>new Promise(resolve=>{
        const image=new Image();image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);resolve(ctx.getImageData(0,0,1,1).data[3]);};image.src=data;
      }),'data:image/png;base64,'+png.toString('base64'));
      assert.equal(alpha,0,file+' transparent background');
    }
    const name = file.replace('.svg','.png');
    await writeFile(new URL(name,base),png);
    exports.push({file:name,sha256:hash(png),width:png.readUInt32BE(16),height:png.readUInt32BE(20)});
  }
  await page.goto(pathToFileURL(fileURLToPath(new URL('index.html',base))).href);
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode())); });
  for (const hero of manifest.heroes) for (const weapon of manifest.weapons) {
    await page.getByRole('button',{name:hero.name,exact:true}).click();
    await page.getByRole('button',{name:weapon.name,exact:true}).click();
    assert.equal(await page.locator('#fit-stage').getAttribute('data-fit'), hero.id + ':' + weapon.id);
    assert.ok(await page.locator('#weapon-note').textContent());
  }
  for (const scale of [1,3,6]) {
    await page.getByRole('button',{name:scale + '×',exact:true}).click();
    const size = await page.locator('#fit-stage').evaluate(el => [el.clientWidth,el.clientHeight]);
    assert.deepEqual(size,[96*scale,88*scale]);
  }
  await page.getByRole('button',{name:'看剪影',exact:true}).click();
  assert.equal(await page.locator('#silhouette').getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'看剪影',exact:true}).click();
  await page.getByRole('button',{name:manifest.heroes[0].name,exact:true}).click();
  await page.getByRole('button',{name:manifest.weapons[0].name,exact:true}).click();
  for (const viewport of [{width:1440,height:1000},{width:390,height:844}]) {
    await page.setViewportSize(viewport);
    await page.reload();
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode())); });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({path:fileURLToPath(new URL('preview-' + viewport.width + '.png',evidence)),fullPage:true});
  }
  assert.deepEqual(errors,[]);
  const result = {browser:browser.version(),node:process.version,deviceScaleFactor:1,weaponCount:6,fitCount:18,holding:'implied',posePreservedOutsideWeapon:true,integerScales:[1,3,6],regenerationIdentical:true,pngRepeatIdentical:true,charactersSourceUnchanged:true,errors,exports};
  await writeFile(new URL('acceptance.json',evidence),JSON.stringify(result,null,2)+String.fromCharCode(10));
  console.log(JSON.stringify(result,null,2));
} finally { await browser.close(); }
