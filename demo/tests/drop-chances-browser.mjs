import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:1280,height:720}}),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
const ready=async()=>{await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);};
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
async function floorRooms(){for(let i=0;i<3;i++){const result=await page.evaluate(async()=>{const t=window.__neka,g=t.game,{roomRoute}=await import('/tests/demo-route.mjs'),out=roomRoute(g);t.advance(1);for(let n=0;n<500&&t.game===g&&!g.paused;n++)t.advance(1,{move:1,jump:n%65===0});return out.success;});assert.equal(result,true);}}
const chances=()=>page.evaluate(async()=>{const {weaponDropChances}=await import('/src/progression.js');return weaponDropChances(window.__neka.session.run.profile);});
try{
  await ready();
  await check('实际两层奖励不提前解锁；撤离保存后下一趟按新收藏重新抽取',async()=>{
    await page.evaluate(()=>{Math.random=()=>.2;});await page.locator('#start').click();await floorRooms();assert.match(await page.locator('#node-reward').textContent(),/普通.*坠星长刀/);const before=await chances();assert.ok(Math.abs(before.glaive-11/60)<1e-12);
    await page.locator('#continue-run').click();await floorRooms();assert.match(await page.locator('#node-reward').textContent(),/普通.*坠星长刀/);assert.deepEqual(await chances(),before);await page.locator('#withdraw').click();assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')).collection.glaive.common),200);
    await ready();await page.evaluate(()=>{Math.random=()=>.2;});await page.locator('#start').click();await floorRooms();assert.match(await page.locator('#node-reward').textContent(),/普通.*林弦弓/);assert.ok(Math.abs((await chances()).glaive-1/12)<1e-12);
  });
  await check('最后一把未解锁获得58.33%份额，实际带出后全部恢复均分',async()=>{
    await page.evaluate(async()=>{const {defaultProfile}=await import('/src/progression.js'),p=defaultProfile();for(const [w,row]of Object.entries(p.collection))row.common=w==='hammer'?0:100;localStorage.setItem('forestbound-collection-v1',JSON.stringify(p));});await ready();await page.evaluate(()=>{Math.random=()=>.45;});await page.locator('#start').click();await floorRooms();assert.match(await page.locator('#node-reward').textContent(),/普通.*裂岩重锤/);assert.ok(Math.abs((await chances()).hammer-7/12)<1e-12);await page.locator('#withdraw').click();await ready();await page.locator('#start').click();for(const p of Object.values(await chances()))assert.ok(Math.abs(p-1/6)<1e-12);
  });
  await check('首次赠送与旧档在浏览器载入后正确识别，页面无概率宣传内容',async()=>{
    await page.evaluate(()=>localStorage.setItem('forestbound-collection-v1',JSON.stringify({version:1,glaivePoints:1150})));await ready();await page.locator('#start').click();const p=await chances();assert.ok(Math.abs(p.blade-1/12)<1e-12);assert.ok(Math.abs(p.glaive-1/12)<1e-12);assert.ok(Math.abs(p.hammer-5/24)<1e-12);
    assert.equal(await page.locator('#menu').textContent().then(text=>/概率减半|58.33|18.33|补齐/.test(text)),false);
  });
  assert.deepEqual(errors,[]);await writeFile('evidence/drop-chances-browser-report.json',JSON.stringify({checks,passed:checks.length,errors},null,2));
}finally{await browser.close();}
