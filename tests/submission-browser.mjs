import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base=process.env.NEKA_TEST_URL||'http://127.0.0.1:4173';
const originalKey='forestbound-collection-v1',submissionKey='forestbound-yulin-0.33-v1';
const previousKey='forestbound-yulin-submission-v1';
const originalSave=JSON.stringify({version:1,glaivePoints:900,maxFloor:6,challengeMaxFloor:6,roomStars:{'f1-r1':2,'f1-r2':2,'f6-boss':2},floorBuilds:{2:'swift',6:'reflector'}});
const previousSave=JSON.stringify({version:1,glaivePoints:600,challengeGlaivePoints:500,maxFloor:6,challengeMaxFloor:6,roomStars:{'f1-r1':2,'f1-r2':2,'f6-boss':2},floorBuilds:{2:'swift',6:'reflector'}});
await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
const errors=[],checks=[],routes=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
async function originalUnchanged(){
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),originalKey),originalSave);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),previousKey),previousSave);
}
let failure=null;
try{
  await page.goto(base+'/?test=1');await page.waitForFunction(()=>window.__neka);
  await page.evaluate(({originalKey,originalSave,previousKey,previousSave})=>{localStorage.clear();localStorage.setItem(originalKey,originalSave);localStorage.setItem(previousKey,previousSave);},{originalKey,originalSave,previousKey,previousSave});
  await page.reload();await page.waitForFunction(()=>window.__neka);
  await check('0.33从零开始，不继承原版或0.31的两份收藏与通关存档',async()=>{
    assert.match(await page.title(),/0\.33/);
    assert.deepEqual(await page.evaluate(()=>window.__neka.profile),{version:1,glaivePoints:0,challengeGlaivePoints:0,maxFloor:1,challengeMaxFloor:1,roomStars:{},floorBuilds:{}});
    assert.match(await page.locator('#collection-progress').textContent(),/0 \/ 100/);
    await originalUnchanged();
    await page.locator('#nav-challenge').click();
    assert.match(await page.locator('#challenge-collection-progress').textContent(),/0 \/ 100/);
    assert.equal(await page.locator('[data-floor="1"][data-room="1"]').isDisabled(),false);
    for(const room of [2,3])assert.equal(await page.locator('[data-floor="1"][data-room="'+room+'"]').isDisabled(),true);
    assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    await page.screenshot({path:'evidence/033-yulin-clean-progress.png'});
    await page.locator('[data-floor="1"][data-room="1"]').click();
    assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),true);
    await page.locator('#setup-cancel').click();
  });
  await check('提交版新成绩正常保存，刷新保留逐房解锁且原版存档不变',async()=>{
    await page.locator('[data-floor="1"][data-room="1"]').click();
    await page.locator('#setup-confirm').click();
    const route=await page.evaluate(async()=>{
      const t=window.__neka,g=t.game,{roomRoute}=await import('/tests/demo-route.mjs');
      const result=roomRoute(g);t.advance(1);
      return {success:result.success,frames:result.frames.length,room:'f1-r1',hits:g.log.hits.length};
    });
    assert.equal(route.success,true,JSON.stringify(route));routes.push(route);
    assert.equal(await page.locator('#retry-dialog').isVisible(),false);
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),submissionKey);
    assert.ok(saved.roomStars['f1-r1']>0);
    assert.equal(saved.glaivePoints,0);assert.equal(saved.challengeGlaivePoints,0);assert.equal(saved.maxFloor,1);assert.equal(saved.challengeMaxFloor,1);
    await originalUnchanged();
    await page.reload();await page.waitForFunction(()=>window.__neka);
    assert.deepEqual(await page.evaluate(()=>window.__neka.profile),saved);
    await page.locator('#nav-challenge').click();
    assert.equal(await page.locator('[data-floor="1"][data-room="2"]').isDisabled(),false);
    assert.equal(await page.locator('[data-floor="1"][data-room="3"]').isDisabled(),true);
    assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    await originalUnchanged();
    await page.screenshot({path:'evidence/033-yulin-saved-progress.png'});
  });
  assert.deepEqual(errors,[]);
}catch(error){failure=error.stack||String(error);process.exitCode=1;console.error(failure);}
finally{
  await writeFile('evidence/submission-report.json',JSON.stringify({version:'0.33',date:'2026-12-08',checks,passed:checks.length,routes,errors,failure},null,2)+'\n');
  await browser.close();console.log(JSON.stringify({passed:checks.length,routes:routes.length,errors,failure},null,2));
}
