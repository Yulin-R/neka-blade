import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
const ready=async()=>{await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);await page.evaluate(()=>window.__neka.renderer.assetsReady);};
try{
 await ready();await page.locator('#start').click();await page.evaluate(()=>window.__neka.clock(true));
 await check('M打开六层路线并冻结模拟，Esc恢复；暂停打开地图后仍返回暂停',async()=>{
   await page.keyboard.press('m');await page.waitForSelector('#map-dialog:not(.hidden)');assert.equal(await page.locator('.atlas-floor').count(),6);
   const frame=await page.evaluate(()=>{const t=window.__neka;const f=t.game.frame;t.advance(60,{move:1,light:true});return [f,t.game.frame];});assert.equal(frame[0],frame[1]);
   await page.screenshot({path:'evidence/exploration-atlas.png'});await page.keyboard.press('Escape');await page.waitForSelector('#map-dialog',{state:'hidden'});assert.equal(await page.evaluate(()=>window.__neka.game.paused),false);
   await page.keyboard.press('Escape');await page.locator('#map-button').click();await page.locator('#map-close').click();assert.equal(await page.locator('#pause-dialog').evaluate(e=>e.classList.contains('hidden')),false);await page.locator('#resume').click();
 });
 await check('六武器正常模式通过实际三种地图的18房和两首领，零状态覆盖',async()=>{
   const results=await page.evaluate(async()=>{const {Game}=await import('/src/combat.js'),{Expedition}=await import('/src/expedition.js'),{battleOptions}=await import('/src/levels.js'),{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');const results=[];
     for(const weapon of ['blade','glaive','bow','staff','rapier','hammer'])for(let floor=1;floor<=6;floor++)for(let room=1;room<=3;room++){const r=new Expedition();Object.assign(r,{floor,room});const g=new Game({...battleOptions(r),weapon});const out=roomRoute(g);results.push({weapon,floor,room,layout:g.options.room.layout,success:out.success,frames:out.frames.length,hits:g.log.hits});}
     for(const weapon of ['blade','glaive','bow','staff','rapier','hammer'])for(const floor of [3,6]){const g=new Game({weapon,room:{boss:floor},autoRetry:false}),out=bossRoute(g);results.push({weapon,boss:floor,success:out.success,frames:out.frames.length});}return results;
   });await writeFile('evidence/exploration-routes.json',JSON.stringify(results,null,2));assert.deepEqual(results.filter(r=>!r.success),[]);assert.equal(results.length,120);
 });
 await check('三套地图、三种新敌人预警与角色武器固定画面可重复且渲染不改模拟',async()=>{
   const frames=await page.evaluate(async()=>{const t=window.__neka,{Game}=await import('/src/combat.js'),{MAPS}=await import('/src/maps.js');const shots=[];
     for(const layout of Object.keys(MAPS)){const g=new Game({room:{layout,enemies:[['lancer',8,1],['shaman',20,6],['boar',26,1]]},weapon:'glaive'});g.enemies.forEach(e=>{e.state='attack';e.t=20;e.aim={x:6,y:2};});const before=JSON.stringify(g);t.renderer.draw(g,80);const a=t.renderer.canvas.toDataURL();t.renderer.draw(g,80);if(a!==t.renderer.canvas.toDataURL()||JSON.stringify(g)!==before)throw Error('non deterministic '+layout);shots.push({layout,data:a});}t.render(0);return shots;});
   for(const f of frames)await writeFile('evidence/exploration-'+f.layout+'.png',Buffer.from(f.data.split(',')[1],'base64'));
   const image=await page.evaluate(async()=>{const {drawHero,heroPose}=await import('/src/hero.js'),canvas=document.createElement('canvas');canvas.width=1680;canvas.height=600;const c=canvas.getContext('2d');c.fillStyle='#203d49';c.fillRect(0,0,1680,600);c.imageSmoothingEnabled=false;
     for(const [r,character]of ['wanderer','warden','mystic'].entries())for(const [col,weapon]of ['blade','glaive','bow','staff','rapier','hammer'].entries()){c.save();c.translate(col*280+90,r*200+157);c.scale(3.5,3.5);drawHero(c,heroPose({character,weapon,grounded:true,x:0,vx:0,dir:1},60));c.restore();c.fillStyle='#e9d7ac';c.font='14px monospace';c.fillText(character+' / '+weapon,col*280+13,r*200+187);}return canvas.toDataURL();});await writeFile('evidence/exploration-heroes.png',Buffer.from(image.split(',')[1],'base64'));
 });
 await check('三套地图星泉用普通跑跳抵达；键盘G进入输入层，领取只有一次',async()=>{
   await page.keyboard.down('g');const shot=await page.evaluate(async()=>{const t=window.__neka,{Game}=await import('/src/combat.js'),{MAPS}=await import('/src/maps.js'),{shrineRoute}=await import('/tests/exploration-route.mjs');const results=[];
     for(const layout of Object.keys(MAPS)){const g=new Game({room:{layout,enemies:[]},autoRetry:false}),out=shrineRoute(g);const count=g.log.shrines;g.tick(t.input.read());g.tick();g.tick(t.input.read());results.push({layout,success:out.success,frames:out.frames.length,count:g.log.shrines,keyboard:t.input.read().interact});if(count!==1)throw Error('shrine count');t.renderer.draw(g,120);}return {results,data:t.renderer.canvas.toDataURL()};});await page.keyboard.up('g');const results=shot.results;
   assert.ok(results.every(r=>r.success&&r.count===1&&r.keyboard));await writeFile('evidence/exploration-shrine-routes.json',JSON.stringify(results,null,2));
   await writeFile('evidence/exploration-shrine.png',Buffer.from(shot.data.split(',')[1],'base64'));
 });
 await check('1280×720地图可见、按钮可达；新敌人训练可实际进入',async()=>{
   await page.setViewportSize({width:1280,height:720});await page.locator('#map-button').click();await page.locator('#map-close').scrollIntoViewIfNeeded();assert.ok(await page.locator('#map-close').isVisible());assert.ok(await page.locator('#atlas-title').evaluate(e=>{const r=e.getBoundingClientRect(),p=e.closest('.dialog').getBoundingClientRect();return r.top>=p.top;}));await page.screenshot({path:'evidence/exploration-small-map.png'});await page.locator('#map-close').click();
   await ready();await page.locator('#training-start').click();await page.keyboard.press('Escape');await page.locator('#training').selectOption('shaman');await page.locator('#apply').click();
   assert.deepEqual(await page.evaluate(()=>window.__neka.game.enemies.filter(e=>e.alive).map(e=>e.kind)),['shaman','shaman']);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 });
 assert.deepEqual(errors,[]);const report={version:'0.5.1',browser:browser.version(),runtime:process.version,checks,passed:checks.length,routes:120,traversalRoutes:3,errors};await writeFile('evidence/exploration-browser-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
