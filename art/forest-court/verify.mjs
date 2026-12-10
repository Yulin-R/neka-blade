import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const root = new URL('./', import.meta.url);
const evidence = new URL('../../evidence/forest-court-20261210/', root);
const previewUrl=process.env.COURT_URL??'http://127.0.0.1:8858/phaser/';
const json = async name => JSON.parse(await readFile(new URL(name, root), 'utf8'));
const build = () => execFileSync(process.execPath, [fileURLToPath(new URL('build.mjs',root))], {encoding:'utf8'});
build();
const manifest = await json('assets/manifest.json');
assert.equal(manifest.tileSize, 32);
assert.ok(manifest.tiles.length >= 40);
assert.ok(manifest.props.length >= 16);
const digests = {};
const first = new Map(await Promise.all([...manifest.files,'manifest.json'].map(async name=>[name,await readFile(new URL('assets/'+name,root))])));
build();
for(const [name,bytes] of first) assert.deepEqual(await readFile(new URL('assets/'+name,root)),bytes,name+' must rebuild identically');
const skill=process.env.PIXELCORE_DIR??path.join(homedir(),'.codex/skills/pixelcore');
const {decodePNG,encodePNG}=await import(pathToFileURL(path.join(skill,'scripts/lib/png.mjs')));
const images={};
for (const name of manifest.files) {
  const bytes = await readFile(new URL('assets/' + name, root));
  digests[name] = createHash('sha256').update(bytes).digest('hex');
  if (name.endsWith('.png')) {
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    assert.ok(bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0);
    if (name === 'terrain.png' || name === 'props.png') assert.equal(bytes[25], 6, name + ' must be RGBA');
    const img=decodePNG(bytes),colors=new Set();images[name]=img;
    for(let i=0;i<img.data.length;i+=4){if(name!=='sample-room-shadow.png')assert.ok(img.data[i+3]===0||img.data[i+3]===255,'hard alpha '+name);if(img.data[i+3])colors.add(img.data[i]*65536+img.data[i+1]*256+img.data[i+2]);}
    assert.ok(colors.size<=256,name+' palette budget');
  }
}
assert.equal(images['terrain.png'].width,256);assert.equal(images['terrain.png'].height,192);
assert.equal(images['sample-room-shadow.png'].width,1024);assert.equal(images['sample-room-shadow.png'].height,576);
assert.ok(manifest.roomLighting.shadowPx>100,'assembled props must cast a visible shadow');
const terrainNormals=decodePNG(await readFile(new URL('diagnostics/terrain-normal.png',root)));
const soilNormals=new Set();
for(let y=32;y<64;y++)for(let x=0;x<32;x++){const o=(y*256+x)*4;soilNormals.add(terrainNormals.data[o]*256+terrainNormals.data[o+1]);}
assert.ok(soilNormals.size>=3,'soil height field must retain multiple computed normal directions');
const atlas=await json('assets/props.json'),frames=Object.values(atlas.frames).map(f=>f.frame),propsImage=images['props.png'];
assert.equal(frames.length,24);
for(let i=0;i<frames.length;i++){
  const a=frames[i];assert.ok(a.x>=2&&a.y>=2&&a.x+a.w<=propsImage.width-2&&a.y+a.h<=propsImage.height-2);
  for(let j=i+1;j<frames.length;j++){const b=frames[j];assert.ok(a.x+a.w+2<=b.x||b.x+b.w+2<=a.x||a.y+a.h+2<=b.y||b.y+b.h+2<=a.y,'atlas frame gutters');}
  let drawn=0;for(let y=a.y;y<a.y+a.h;y++)for(let x=a.x;x<a.x+a.w;x++)if(propsImage.data[(y*propsImage.width+x)*4+3])drawn++;
  assert.ok(drawn>20,'empty prop');
}
// Join strips expose corner/center/bottom boundaries at 1x and 4x for visual review.
const strip={width:640,height:192,data:new Uint8Array(640*192*4)},terrain=images['terrain.png'];
for(let y=0;y<192;y++)for(let x=0;x<640;x++){const o=(y*640+x)*4,c=((Math.floor(x/8)+Math.floor(y/8))%2)?200:218;strip.data.set([c,c+7,c-3,255],o);}
const tileId=name=>manifest.tiles.find(t=>t.name===name).id;
const place=(name,dx,dy)=>{const id=tileId(name),sx=id%8*32,sy=Math.floor(id/8)*32;for(let y=0;y<32;y++)for(let x=0;x<32;x++){const si=((sy+y)*256+sx+x)*4;if(terrain.data[si+3])strip.data.set(terrain.data.subarray(si,si+4),((dy+y)*640+dx+x)*4);}};
for(let x=0;x<16;x++){place(x===0?'grass-left':x===15?'grass-right':['grass-top-a','grass-top-b','grass-top-c','grass-top-d'][x%4],x*32,0);place(['soil-a','soil-b','soil-c','soil-root'][x%4],x*32,32);place(x===0?'soil-bottom-left':x===15?'soil-bottom-right':'soil-bottom-a',x*32,64);}
for(let x=0;x<10;x++)place(x===0?'wood-left':x===9?'wood-right':x%2?'wood-a':'wood-b',x*32,128);
for(let x=0;x<8;x++){place(x===0?'stone-top-left':x===7?'stone-top-right':x%2?'stone-top-a':'stone-top-b',320+x*32,112);place(x===0?'stone-bottom-left':x===7?'stone-bottom-right':'stone-bottom',320+x*32,144);}
const room = await json('assets/sample-room.json');
assert.equal(room.tilewidth, 32); assert.equal(room.width, 32);
let shadowPixels=0;const shadow=images['sample-room-shadow.png'];
for(let y=0;y<576;y++)for(let x=0;x<1024;x++){
  const alpha=shadow.data[(y*1024+x)*4+3];if(!alpha)continue;shadowPixels++;
  const cell=Math.floor(y/32)*room.width+Math.floor(x/32);
  const receiver=room.layers.filter(l=>l.type==='tilelayer').some(l=>{const gid=l.data[cell];if(!gid)return false;const id=gid-1;return images['terrain.png'].data[((Math.floor(id/8)*32+y%32)*256+id%8*32+x%32)*4+3]>0;});
  assert.ok(receiver,'room shadow must stay on terrain, without darkening the air');
  assert.ok(alpha<=77,'room shadows keep terrain readable');
}
assert.ok(shadowPixels>100,'room shadow mask is nonempty');
const tileset=await json('assets/forest-court.tsj');
assert.deepEqual(room.tilesets[0].tiles,tileset.tiles,'inline and external tilesets agree');
const post=tileset.tiles.find(t=>t.properties.some(p=>p.name==='name'&&p.value==='wood-post'));
assert.equal(post.properties.find(p=>p.name==='collides').value,false,'support post is decoration');
assert.equal(post.properties.find(p=>p.name==='oneWay').value,false);
for (const layer of room.layers.filter(item => item.type === 'tilelayer')) {
  assert.equal(layer.data.length, room.width * room.height);
  for (const gid of layer.data) assert.ok(gid >= 0 && gid <= manifest.tiles.length);
}
await mkdir(evidence, { recursive: true });
await writeFile(new URL('join-strips.png',evidence),encodePNG(strip));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = []; let report;
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => { if (entry.type() === 'error') errors.push(entry.text()); });
  page.on('requestfailed', request => errors.push(request.url()));
  await page.goto(previewUrl);
  await page.waitForFunction(() => window.__court?.ready, null, { timeout: 30000 });
  report = await page.evaluate(() => window.__court.inspect());
  assert.equal(report.phaser, '4.2.1'); assert.equal(report.renderer, 'WebGL');
  assert.equal(report.missingTextures, 0); assert.equal(report.tileSize, 32); assert.ok(report.tileCount > 80);
  assert.deepEqual(report.normalMaps,{terrain:true,props:true,hero:true});
  assert.equal(report.sunlight.shafts,true);assert.equal(report.sunlight.selfShadow,true);
  assert.equal(report.sunlight.shadow,true);assert.ok(report.sunlight.shadowDepth<report.sunlight.shaftsDepth);
  assert.ok(report.sunlight.sources.every(p=>p.y>=180&&p.y<=240),'daylight enters below the upper frame');
  assert.ok(report.sunlight.direction[0]>.5&&report.sunlight.direction[1]>.5,'sunlight travels down-right');
  assert.ok(report.sunlight.shaftsDepth<20,'hero remains in front of sunlight');
  assert.equal(await page.evaluate(()=>window.__court.scene.artObjects.filter(o=>['sky','far','mid'].includes(o.texture.key)).some(o=>o.lighting)),false,'backgrounds keep their authored colours');
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => window.__court.player.body.blocked.down), true);
  await page.locator('canvas').screenshot({ path: fileURLToPath(new URL('phaser-scene.png', evidence)) });
  await page.screenshot({ path: fileURLToPath(new URL('preview-desktop.png', evidence)), fullPage: true });
  const firstFrame=await page.locator('canvas').screenshot();
  const repeatedFrame=await page.locator('canvas').screenshot();
  assert.deepEqual(firstFrame,repeatedFrame,'stationary render must be stable');
  await page.getByRole('button',{name:'二维光照',exact:true}).click();
  const unlit=await page.evaluate(()=>window.__court.inspect());
  assert.equal(unlit.lighting,false);assert.equal(unlit.sunlight.shafts,false);assert.equal(unlit.sunlight.selfShadow,false);
  assert.equal(unlit.sunlight.shadow,false);
  await page.locator('canvas').screenshot({path:fileURLToPath(new URL('lighting-off.png',evidence))});
  const unlitFrame=await page.locator('canvas').screenshot();
  assert.notDeepEqual(firstFrame,unlitFrame,'lighting switch changes the rendered frame');
  await page.getByRole('button',{name:'二维光照',exact:true}).click();
  await page.waitForTimeout(100);
  assert.deepEqual(await page.locator('canvas').screenshot(),firstFrame,'lighting switch restores the same frame');
  report.lightingTogglePassed=true;
  await page.getByRole('button',{name:'地形图集',exact:true}).click();
  await page.locator('#atlas-image').evaluate(img=>img.decode());
  await page.screenshot({path:fileURLToPath(new URL('terrain-catalog.png',evidence)),fullPage:true});
  await page.getByRole('button',{name:'物件图集',exact:true}).click();
  await page.locator('#atlas-image').evaluate(img=>img.decode());
  await page.screenshot({path:fileURLToPath(new URL('props-catalog.png',evidence)),fullPage:true});
  await page.getByRole('button',{name:'场景预览',exact:true}).click();
  await page.getByRole('button', { name: '碰撞轮廓' }).click();
  assert.equal(await page.evaluate(() => window.__court.inspect().debug), true);
  await page.getByRole('button', { name: '白模对照' }).click();
  assert.equal(await page.evaluate(() => window.__court.inspect().whitebox), true);
  assert.equal(await page.evaluate(() => window.__court.inspect().sunlight.shafts),false);
  assert.equal(await page.evaluate(() => window.__court.inspect().sunlight.shadow),false);
  await page.locator('canvas').screenshot({path:fileURLToPath(new URL('whitebox-collision.png',evidence))});
  await page.getByRole('button', { name: '白模对照' }).click();
  assert.equal(await page.evaluate(() => window.__court.inspect().sunlight.shafts),true);
  assert.equal(await page.evaluate(() => window.__court.inspect().sunlight.shadow),true);
  await page.getByRole('button', { name: '碰撞轮廓' }).click();
  await page.locator('canvas').click({position:{x:84,y:410}});
  await page.keyboard.press('Space'); await page.waitForTimeout(180);
  assert.equal(await page.evaluate(() => window.__court.player.body.blocked.down), false);
  await page.waitForTimeout(1100);
  assert.equal(await page.evaluate(() => window.__court.player.body.blocked.down), true);
  // Check a single-direction platform from above and through its underside.
  await page.evaluate(()=>{const p=window.__court.player;p.body.reset(336,338);p.setVelocity(0,0);});
  await page.waitForTimeout(650);
  const landing=await page.evaluate(()=>({down:window.__court.player.body.blocked.down,bottom:window.__court.player.body.bottom}));
  assert.equal(landing.down,true);assert.ok(Math.abs(landing.bottom-416)<1);
  await page.evaluate(()=>{const p=window.__court.player;p.body.reset(336,472);p.setVelocity(0,-384);});
  await page.waitForTimeout(380);
  assert.ok(await page.evaluate(()=>window.__court.player.body.bottom<416),'oneWay must allow ascent from below');
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(()=>window.__court.player.body.blocked.down),true);
  await page.evaluate(()=>window.__court.scene.resetPlayer());
  await page.waitForFunction(()=>window.__court.player.body.blocked.down);
  const walkTo=async x=>{await page.keyboard.down('KeyD');await page.waitForFunction(target=>window.__court.player.x>=target,x,{timeout:3000});await page.keyboard.up('KeyD');};
  const jumpTo=async(x,bottom)=>{
    await page.keyboard.down('KeyD');await page.keyboard.press('Space');
    await page.waitForFunction(target=>window.__court.player.x>=target,x,{timeout:3000});await page.keyboard.up('KeyD');
    await page.waitForFunction(target=>window.__court.player.body.blocked.down&&Math.abs(window.__court.player.body.bottom-target)<1,bottom,{timeout:3000});
  };
  await walkTo(205);await jumpTo(340,416);
  await walkTo(412);await jumpTo(560,352);
  await walkTo(600);await jumpTo(710,288);
  report.sampleRoutePassed=true;report.previewUrl=previewUrl;
  await page.evaluate(()=>window.__court.scene.resetPlayer());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: fileURLToPath(new URL('preview-mobile.png', evidence)), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []); report.browser = browser.version();
} finally { await browser.close(); }
await writeFile(new URL('acceptance.json', evidence), JSON.stringify({ ...report, errors, digests }, null, 2));
console.log(JSON.stringify({ status: 'PASS', tiles: manifest.tiles.length, props: manifest.props.length, files: manifest.files.length, ...report, errors }, null, 2));
