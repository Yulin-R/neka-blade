import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';

const base=process.env.NEKA_TEST_URL||'http://127.0.0.1:4173';
const key='forestbound-yulin-0.33-v1';
const profile=(extra={})=>({version:1,glaivePoints:0,challengeGlaivePoints:0,maxFloor:1,challengeMaxFloor:1,roomStars:{},floorBuilds:{},...extra});
await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
const errors=[],checks=[],routes=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
async function fresh(saved=profile()){
  await page.goto(base+'/?test=1');await page.waitForFunction(()=>window.__neka);
  await page.evaluate(({key,saved})=>{localStorage.clear();localStorage.setItem(key,JSON.stringify(saved));},{key,saved});
  await page.reload();await page.waitForFunction(()=>window.__neka);
}
const wallet=()=>page.evaluate(()=>{const p=window.__neka.profile;return {expedition:p.glaivePoints,challenge:p.challengeGlaivePoints,expeditionFloor:p.maxFloor,challengeFloor:p.challengeMaxFloor};});
const savedWallet=()=>page.evaluate(key=>{const p=JSON.parse(localStorage.getItem(key));return {expedition:p.glaivePoints,challenge:p.challengeGlaivePoints};},key);
async function setup(weapon='blade',build='swift'){
  await page.locator('#setup-dialog').waitFor({state:'visible'});
  if(await page.locator('#weapon-select').isVisible())await page.locator('#weapon-select').selectOption(weapon);
  if(await page.locator('#setup-build').isVisible())await page.locator('[data-build="'+build+'"]').click();
  await page.locator('#setup-confirm').click();
}
async function enterChallenge(floor=1,room=1,weapon='blade'){
  await page.locator('#nav-challenge').click();
  await page.locator('[data-floor="'+floor+'"][data-room="'+room+'"]').click();await setup(weapon);
}
async function clearRoom(){
  const route=await page.evaluate(async()=>{
    const t=window.__neka,g=t.game,{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');
    const result=g.boss?bossRoute(g):roomRoute(g);t.advance(1);
    return {success:result.success,frames:result.frames.length,room:g.options.room?.floor+'-'+(g.boss?'boss':g.options.room?.index),weapon:g.player.weapon};
  });assert.equal(route.success,true,JSON.stringify(route));routes.push(route);
  assert.equal(await page.locator('#retry-dialog').isVisible(),false,'清房仍可走动，不能提前显示结果弹窗');
}
async function portal(){
  await page.evaluate(()=>{const t=window.__neka,g=t.game;for(let n=0;n<650&&g===t.game&&!g.paused;n++)t.advance(1,{move:1,jump:n%65===0});});
}
async function firstFloor(weapon='blade'){
  await enterChallenge(1,1,weapon);
  for(let room=1;room<=3;room++){
    assert.equal(await page.evaluate(()=>window.__neka.session.room),room);
    await clearRoom();assert.equal(await page.locator('#node-dialog').isVisible(),false);
    await portal();
  }
  await page.locator('#node-dialog').waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>window.__neka.session.atRest),true);
}
async function withdraw(){
  await page.locator('#withdraw').click();await page.locator('#result-dialog').waitFor({state:'visible'});
}
async function resultBack(){await page.locator('#back-title').click();await page.locator('#menu').waitFor({state:'visible'});}
async function returnToSelection(){
  if(await page.locator('#retry-dialog').isVisible())await page.locator('#retry-return').click();
  else{await page.locator('#pause-button').click();await page.locator('#training-camp').click();}
}
let failure=null;
try{
  await check('远征旧收藏不解锁关卡长刀，缺失关卡点数字段从零开始',async()=>{
    const legacy=profile({glaivePoints:150,maxFloor:5});delete legacy.challengeGlaivePoints;
    await fresh(legacy);
    assert.equal((await wallet()).challenge,0);
    await page.locator('#start').click();assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),false);await page.locator('#setup-cancel').click();
    await page.locator('#nav-challenge').click();
    assert.match(await page.locator('#challenge-collection-progress').textContent(),/0\s*\/\s*100/);
    await page.locator('[data-floor="1"][data-room="1"]').click();assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),true);
    await page.locator('#setup-cancel').click();
    assert.deepEqual(await wallet(),{expedition:150,challenge:0,expeditionFloor:5,challengeFloor:1});
  });
  await check('关卡长刀收藏不解锁远征，独立点数刷新后仍隔离',async()=>{
    await fresh(profile({challengeGlaivePoints:125,challengeMaxFloor:2}));
    await page.locator('#nav-challenge').click();await page.locator('[data-floor="1"][data-room="1"]').click();
    assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),false);await page.locator('#setup-cancel').click();
    await page.locator('#nav-home').click();await page.locator('#start').click();assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),true);await page.locator('#setup-cancel').click();
    await page.reload();await page.waitForFunction(()=>window.__neka);
    assert.deepEqual(await wallet(),{expedition:0,challenge:125,expeditionFloor:1,challengeFloor:2});
  });
  await check('关卡首层三房走门整备，撤离带出100点并只解锁关卡长刀',async()=>{
    await fresh();await firstFloor();
    assert.equal(await page.evaluate(()=>window.__neka.session.ledger.pendingTotal),100);
    assert.deepEqual(await savedWallet(),{expedition:0,challenge:0});
    assert.match(await page.locator('#node-total').textContent(),/100/);
    assert.equal(await page.locator('#focus-border').evaluate(el=>el.classList.contains('active')),false,'凝神提示不能覆盖整备弹窗');
    assert.equal(await page.locator('#focus-border').evaluate(el=>getComputedStyle(el).opacity),'0');
    await page.waitForFunction(()=>!document.getElementById('toast').classList.contains('show'));
    await page.screenshot({path:'evidence/033-challenge-economy-rest-final.png'});
    await withdraw();assert.deepEqual(await savedWallet(),{expedition:0,challenge:100});
    assert.equal(await page.evaluate(()=>window.__neka.session.ledger.result.kept),100);
    assert.equal(await page.locator('#focus-border').evaluate(el=>el.classList.contains('active')),false,'凝神提示不能覆盖结算弹窗');
    await page.screenshot({path:'evidence/033-challenge-economy-settled-final.png'});
    // Repeated settlement requests must not duplicate a completed ledger.
    await page.evaluate(()=>window.__neka.session.withdraw());
    assert.deepEqual(await savedWallet(),{expedition:0,challenge:100});
    await resultBack();await page.reload();await page.waitForFunction(()=>window.__neka);
    assert.deepEqual(await wallet(),{expedition:0,challenge:100,expeditionFloor:1,challengeFloor:2});
    await page.locator('#nav-challenge').click();
    assert.match(await page.locator('#challenge-collection-progress').textContent(),/100\s*\/\s*100/);
    await page.locator('[data-floor="1"][data-room="1"]').click();assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),false);await page.locator('#setup-cancel').click();
    await page.locator('#nav-home').click();await page.locator('#start').click();assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),true);await page.locator('#setup-cancel').click();
  });
  await check('已通关首层可重新完整挑战并再次结算，单次账本不重复发奖',async()=>{
    await firstFloor('glaive');
    assert.equal(await page.evaluate(()=>window.__neka.session.ledger.pendingTotal),100);
    assert.deepEqual(await savedWallet(),{expedition:0,challenge:100});
    await withdraw();assert.deepEqual(await savedWallet(),{expedition:0,challenge:200});
    await page.evaluate(()=>{window.__neka.session.withdraw();window.__neka.advance(10);});
    assert.deepEqual(await savedWallet(),{expedition:0,challenge:200});await resultBack();
  });
  await check('选房仅重打末房仍保存星级和解锁，但不冒充本轮三房奖励',async()=>{
    await fresh(profile({roomStars:{'f1-r1':2,'f1-r2':2}}));await enterChallenge(1,3);await clearRoom();await portal();
    await page.locator('#node-dialog').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.__neka.session.ledger.pendingTotal),0);
    assert.equal((await wallet()).challengeFloor,2);await withdraw();assert.deepEqual(await savedWallet(),{expedition:0,challenge:0});await resultBack();
  });
  await check('关卡有限复起保留未结算点数，中途返回放弃待结算且保留解锁',async()=>{
    await fresh();await firstFloor();await page.locator('#continue-run').click();
    if(await page.locator('#setup-dialog').isVisible())await setup();
    assert.equal(await page.evaluate(()=>window.__neka.session.floor),2);
    await page.evaluate(()=>{const t=window.__neka;t.game.damage('economy-death','经济回归检查',8,true);t.advance(12);});
    await page.locator('#retry-dialog').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.__neka.session.ledger.pendingTotal),100);
    assert.equal(await page.evaluate(()=>window.__neka.session.remainingRevives),2);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'retry-revive');
    assert.deepEqual(await savedWallet(),{expedition:0,challenge:0});await page.locator('#retry-revive').click();
    assert.equal(await page.evaluate(()=>window.__neka.session.remainingRevives),1);
    assert.equal(await page.evaluate(()=>window.__neka.session.ledger.pendingTotal),100);
    assert.equal(await page.evaluate(()=>window.__neka.game.player.guard),2);
    await returnToSelection();await page.reload();await page.waitForFunction(()=>window.__neka);
    assert.deepEqual(await wallet(),{expedition:0,challenge:0,expeditionFloor:1,challengeFloor:2});
  });
  await check('练习可使用未收藏长刀，清房重打与复活不改变任一正式收藏',async()=>{
    await fresh(profile({glaivePoints:25,challengeGlaivePoints:40}));
    const before=await page.evaluate(key=>localStorage.getItem(key),key);
    await page.locator('#nav-practice').click();await page.locator('#room-practice').click();await page.locator('[data-floor="1"][data-room="1"]').click();await setup('glaive','base');
    await clearRoom();await portal();await page.locator('#retry-dialog').waitFor({state:'visible'});await page.locator('#retry-room').click();
    await page.evaluate(()=>{const t=window.__neka;t.game.damage('practice-economy-death','练习经济检查',8,true);t.advance(12);});
    await page.locator('#retry-dialog').waitFor({state:'visible'});await page.locator('#retry-room').click();await returnToSelection();
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),before);
    assert.deepEqual(await wallet(),{expedition:25,challenge:40,expeditionFloor:1,challengeFloor:1});
  });
  assert.deepEqual(errors,[]);
}catch(error){failure=error.stack||String(error);process.exitCode=1;console.error(failure);}
finally{
  await writeFile('evidence/challenge-economy-report.json',JSON.stringify({version:'0.33',date:'2026-12-08',checks,passed:checks.length,routes,errors,failure},null,2)+'\n');
  await browser.close();console.log(JSON.stringify({passed:checks.length,routes:routes.length,errors,failure},null,2));
}
