import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';

const base=process.env.NEKA_TEST_URL||'http://127.0.0.1:4173';
await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
const errors=[],checks=[],routes=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const saved=(extra={})=>({version:1,glaivePoints:100,challengeGlaivePoints:100,maxFloor:6,challengeMaxFloor:6,roomStars:{},floorBuilds:{2:'swift',3:'breaker',4:'reflector',5:'swift',6:'breaker'},...extra});
async function fresh(profile=saved()){
  await page.goto(base+'/?test=1');await page.waitForFunction(()=>window.__neka);
  await page.evaluate(p=>{localStorage.clear();localStorage.setItem('forestbound-yulin-0.33-v1',JSON.stringify(p));},profile);
  await page.reload();await page.waitForFunction(()=>window.__neka);
}
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
async function setup(weapon='blade',build='swift'){
  await page.locator('#setup-dialog').waitFor({state:'visible'});
  if(await page.locator('#weapon-select').isVisible())await page.locator('#weapon-select').selectOption(weapon);
  if(await page.locator('#setup-build').isVisible())await page.locator('[data-build="'+build+'"]').click();
  await page.locator('#setup-confirm').click();
}
async function enter(practice,floor,index,weapon='blade'){
  await page.locator(practice?'#nav-practice':'#nav-challenge').click();
  if(practice)await page.locator('#room-practice').click();
  await page.locator('[data-floor="'+floor+'"][data-room="'+index+'"]').click();await setup(weapon);
}
async function clearRoom(){
  const out=await page.evaluate(async()=>{
    const t=window.__neka,g=t.game,{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');
    const r=g.boss?bossRoute(g):roomRoute(g);t.advance(1);
    return {success:r.success,frames:r.frames.length,room:g.options.room?.floor+'-'+(g.boss?'boss':g.options.room?.index)};
  });assert.equal(out.success,true,JSON.stringify(out));routes.push(out);
}
async function exitPortal(){await page.evaluate(()=>{const t=window.__neka,g=t.game;for(let n=0;n<650&&g===t.game&&!g.paused;n++)t.advance(1,{move:1,jump:n%65===0});});}
async function fail(){await page.evaluate(()=>{const t=window.__neka;t.game.damage('flow-death','流程检查',8,true);t.advance(12);});await page.locator('#retry-dialog').waitFor({state:'visible'});}
async function camp(){
  if(await page.locator('#retry-dialog').isVisible())await page.locator('#retry-return').click();
  else if(await page.locator('#result-dialog').isVisible())await page.locator('#back-title').click();
  else{await page.locator('#pause-button').click();await page.locator('#training-camp').click();}
}
let failure=null;
try{
  await check('远征难度框44像素且关卡移除难度并隔离高难残留',async()=>{
    await fresh();await page.locator('#start').click();
    for(const viewport of [{width:1440,height:1000},{width:1280,height:720},{width:1024,height:768}]){
      await page.setViewportSize(viewport);
      const b=await page.locator('#difficulty').boundingBox();assert.ok(b.height>=44&&b.width>=180,JSON.stringify(b));
      const css=await page.locator('#difficulty').evaluate(el=>{const c=getComputedStyle(el);return {font:parseFloat(c.fontSize),padding:parseFloat(c.paddingTop)+parseFloat(c.paddingBottom),height:el.clientHeight};});
      assert.ok(css.height-css.padding>=css.font+4,JSON.stringify(css));
    }
    await page.locator('#difficulty').selectOption('hard');await page.screenshot({path:'evidence/033-refined-difficulty.png'});
    await page.locator('#setup-cancel').click();await page.locator('#nav-challenge').click();await page.locator('[data-floor="1"][data-room="1"]').click();
    assert.equal(await page.locator('#difficulty').isVisible(),false);assert.equal(await page.locator('#difficulty').isDisabled(),true);
    await setup();assert.equal(await page.evaluate(()=>window.__neka.session.difficulty),'normal');await camp();
    await page.locator('#nav-practice').click();await page.locator('#expedition-practice').click();assert.equal(await page.locator('#difficulty').isVisible(),true);await page.locator('#setup-cancel').click();
    await page.locator('#room-practice').click();await page.locator('[data-floor="3"][data-room="boss"]').click();assert.equal(await page.locator('#difficulty').isVisible(),false);await page.locator('#setup-cancel').click();
  });
  await check('关卡从第1层独立解锁完整20房，走门推进且远征进度始终不变',async()=>{
    await fresh(saved({maxFloor:1,challengeMaxFloor:1,roomStars:{'f1-r1':2},floorBuilds:{}}));await enter(false,1,1,'glaive');
    for(let index=0;index<20;index++){
      const before=await page.evaluate(()=>({floor:window.__neka.session.floor,room:window.__neka.session.room}));
      await clearRoom();assert.equal(await page.locator('#retry-dialog').isVisible(),false);
      assert.equal(await page.evaluate(()=>window.__neka.game.paused),false);
      const progress=await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-yulin-0.33-v1')));
      const layerEnd=before.room==='boss'||before.room===3&&![3,6].includes(before.floor);
      assert.equal(progress.maxFloor,1,'关卡成功不得推进远征');
      assert.equal(progress.glaivePoints,100,'关卡奖励不得写入远征收藏');
      assert.equal(progress.challengeGlaivePoints,100,'未撤离或完成全程前不得结算关卡收藏');
      assert.equal(progress.challengeMaxFloor,Math.min(6,before.floor+(layerEnd?1:0)));
      if(before.floor===3&&before.room===3)assert.equal(progress.challengeMaxFloor,3,'必须先击败第3层首领才解锁第4层');
      if(index===0)await page.screenshot({path:'evidence/033-refined-portal.png'});
      await exitPortal();
      if(await page.locator('#node-dialog').isVisible()){
        assert.equal(await page.evaluate(()=>window.__neka.session.atRest),true);
        await page.locator('#continue-run').click();
      }
      if(await page.locator('#setup-dialog').isVisible())await setup('glaive','reflector');
      if(index<19){assert.equal(await page.evaluate(()=>window.__neka.game.player.guard),2);assert.equal(await page.evaluate(()=>window.__neka.game.player.focus),50);}
    }
    await page.locator('#result-dialog').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.__neka.session.ledger.result.kept),600);
    await page.locator('#back-title').click();assert.equal(await page.locator('#menu').isVisible(),true);
    const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-yulin-0.33-v1')));
    assert.equal(Object.keys(p.roomStars).length,20);assert.equal(p.roomStars['f1-r1'],2);assert.equal(p.glaivePoints,100);assert.equal(p.challengeGlaivePoints,700);assert.equal(p.maxFloor,1);assert.equal(p.challengeMaxFloor,6);
    await page.reload();await page.waitForFunction(()=>window.__neka);await page.locator('#nav-challenge').click();
    assert.equal(await page.locator('[data-floor="6"][data-room="boss"]').isDisabled(),false);
    assert.equal(await page.evaluate(()=>window.__neka.profile.maxFloor),1);
  });
  await check('关卡失败优先复起，消耗有限次数并恢复房间且不降低最佳星',async()=>{
    await fresh(saved({roomStars:{'f2-r1':2,'f2-r2':2}}));await enter(false,2,2,'glaive');await fail();
    assert.equal(await page.locator('#retry-room').isVisible(),false);assert.equal(await page.locator('#retry-next').isVisible(),false);
    assert.match(await page.locator('#retry-revive').textContent(),/剩余 2 \/ 总复起 2/);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'retry-revive');
    assert.equal(await page.locator('#retry-unconstrained').isVisible(),false);
    await page.screenshot({path:'evidence/033-refined-revive.png'});await page.locator('#retry-revive').click();
    const s=await page.evaluate(()=>{const t=window.__neka;return {floor:t.session.floor,room:t.session.room,guard:t.game.player.guard,focus:t.game.player.focus,weapon:t.game.player.weapon,build:t.game.options.boon};});
    assert.deepEqual(s,{floor:2,room:2,guard:2,focus:50,weapon:'glaive',build:'swift'});
    assert.equal(await page.evaluate(()=>window.__neka.session.remainingRevives),1);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-yulin-0.33-v1')).roomStars['f2-r2']),2);await camp();
  });
  await check('远征未推进时关卡末房可解锁下一层，构筑取消和刷新都保留独立进度',async()=>{
    await fresh(saved({maxFloor:1,challengeMaxFloor:1,roomStars:{'f1-r2':1},floorBuilds:{}}));await enter(false,1,3,'glaive');await clearRoom();
    assert.deepEqual(await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('forestbound-yulin-0.33-v1'));return {expedition:p.maxFloor,challenge:p.challengeMaxFloor};}),{expedition:1,challenge:2});
    await exitPortal();
    await page.locator('#node-dialog').waitFor({state:'visible'});await page.locator('#continue-run').click();
    await page.locator('#setup-dialog').waitFor({state:'visible'});assert.equal(await page.locator('#difficulty').isVisible(),false);
    await page.locator('#setup-cancel').click();assert.equal(await page.locator('#menu').isVisible(),true);
    assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),false);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-yulin-0.33-v1')).floorBuilds[2]),undefined);
    await page.reload();await page.waitForFunction(()=>window.__neka);
    assert.deepEqual(await page.evaluate(()=>({expedition:window.__neka.profile.maxFloor,challenge:window.__neka.profile.challengeMaxFloor})),{expedition:1,challenge:2});
    await page.locator('#nav-challenge').click();await page.screenshot({path:'evidence/033-independent-progress.png'});
    await enter(false,1,3,'glaive');await clearRoom();await exitPortal();
    await page.locator('#node-dialog').waitFor({state:'visible'});await page.locator('#continue-run').click();await setup('glaive','reflector');
    assert.equal(await page.evaluate(()=>window.__neka.session.floor),2);assert.equal(await page.evaluate(()=>window.__neka.game.options.boon),'reflector');assert.equal(await page.evaluate(()=>window.__neka.game.player.weapon),'glaive');await camp();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-yulin-0.33-v1')).maxFloor),1);
  });
  await check('旧存档保留原已开放层，迁移后远征高进度不会覆盖独立关卡进度',async()=>{
    const legacy=saved({maxFloor:4,floorBuilds:{}});delete legacy.challengeMaxFloor;
    await fresh(legacy);await page.locator('#nav-challenge').click();
    assert.equal(await page.evaluate(()=>window.__neka.profile.challengeMaxFloor),4);
    assert.equal(await page.locator('[data-floor="4"][data-room="1"]').isDisabled(),false);
    assert.equal(await page.locator('[data-floor="5"][data-room="1"]').isDisabled(),true);
    await fresh(saved({maxFloor:6,challengeMaxFloor:1,floorBuilds:{}}));await page.locator('#nav-challenge').click();
    assert.equal(await page.locator('[data-floor="1"][data-room="1"]').isDisabled(),false);
    assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    assert.equal(await page.evaluate(()=>window.__neka.profile.challengeMaxFloor),1);
    assert.doesNotMatch(await page.locator('#hub-content').textContent(),/正式远征抵达本层后解锁|先推进远征/);
  });
  await check('关卡训练清房后走传送门才弹窗，默认下一房、次选重复本房',async()=>{
    await fresh(saved({glaivePoints:0,challengeGlaivePoints:0,maxFloor:1,challengeMaxFloor:1,floorBuilds:{}}));const before=await page.evaluate(()=>localStorage.getItem('forestbound-yulin-0.33-v1'));
    await enter(true,3,3,'glaive');await clearRoom();
    assert.equal(await page.locator('#retry-dialog').isVisible(),false);await exitPortal();
    await page.locator('#retry-dialog').waitFor({state:'visible'});
    assert.match(await page.locator('#retry-room').textContent(),/重复本房/);assert.match(await page.locator('#retry-next').textContent(),/下一房间/);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'retry-next');
    assert.equal(await page.locator('#retry-next').evaluate(el=>el.classList.contains('primary')),true);
    assert.equal(await page.locator('#retry-room').evaluate(el=>el.classList.contains('primary')),false);
    await page.screenshot({path:'evidence/033-refined-practice-clear.png'});await page.locator('#retry-room').click();assert.equal(await page.evaluate(()=>window.__neka.session.room),3);
    await clearRoom();await exitPortal();await page.locator('#retry-next').click();await setup('glaive');assert.equal(await page.evaluate(()=>window.__neka.game.boss?.name),'断碑守卫');
    await fail();assert.match(await page.locator('#retry-room').textContent(),/本房复活/);assert.equal(await page.locator('#retry-next').isVisible(),false);
    await page.locator('#retry-room').click();assert.equal(await page.evaluate(()=>window.__neka.game.boss.hp),18);await camp();
    assert.equal(await page.evaluate(()=>localStorage.getItem('forestbound-yulin-0.33-v1')),before);
  });
  await check('单房训练清房后走传送门才弹重复本房，不能跳不存在的下一房',async()=>{
    await fresh();await page.locator('#nav-practice').click();await page.locator('#single-practice').click();await setup();await clearRoom();
    assert.equal(await page.locator('#retry-dialog').isVisible(),false);await exitPortal();
    await page.locator('#retry-dialog').waitFor({state:'visible'});
    assert.match(await page.locator('#retry-room').textContent(),/重复本房/);assert.equal(await page.locator('#retry-next').isVisible(),false);
    await page.locator('#retry-room').click();await fail();assert.match(await page.locator('#retry-room').textContent(),/本房复活/);await camp();
  });
  await check('同层必须通关前房才解锁下一房，失败零星不解锁且刷新保留成功解锁',async()=>{
    await fresh(saved({glaivePoints:0,challengeGlaivePoints:0,maxFloor:1,challengeMaxFloor:1,roomStars:{},floorBuilds:{}}));
    await page.locator('#nav-challenge').click();
    assert.equal(await page.locator('[data-floor="1"][data-room="1"]').isDisabled(),false);
    for(const room of [2,3])assert.equal(await page.locator('[data-floor="1"][data-room="'+room+'"]').isDisabled(),true);
    await enter(false,1,1);await fail();await page.locator('#retry-return').click();
    assert.equal(await page.evaluate(()=>window.__neka.profile.roomStars['f1-r1']),0);
    assert.equal(await page.locator('[data-floor="1"][data-room="2"]').isDisabled(),true,'失败不能解锁房间2');
    assert.equal(await page.locator('[data-floor="1"][data-room="3"]').isDisabled(),true);
    await enter(false,1,1);await clearRoom();await camp();
    await page.reload();await page.waitForFunction(()=>window.__neka);await page.locator('#nav-challenge').click();
    assert.ok(await page.evaluate(()=>window.__neka.profile.roomStars['f1-r1']>0));
    assert.equal(await page.locator('[data-floor="1"][data-room="2"]').isDisabled(),false,'房间1成功后开放房间2');
    assert.equal(await page.locator('[data-floor="1"][data-room="3"]').isDisabled(),true,'房间2未通关不能提前开放房间3');
    await page.screenshot({path:'evidence/033-room-unlocks.png'});
    await enter(false,1,2);await clearRoom();await camp();
    assert.equal(await page.locator('[data-floor="1"][data-room="3"]').isDisabled(),false);
    assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    const p=await page.evaluate(()=>window.__neka.profile);assert.equal(p.maxFloor,1);assert.equal(p.challengeMaxFloor,1);
  });
  await check('两层首领均须通关本层房间3，练习仍开放全部房间且不改正式进度',async()=>{
    for(const floor of [3,6]){
      const roomStars={['f'+floor+'-r1']:2,['f'+floor+'-r2']:1,['f'+floor+'-r3']:0};
      await fresh(saved({maxFloor:1,challengeMaxFloor:floor,roomStars,floorBuilds:{[floor]:'reflector'}}));
      await page.locator('#nav-challenge').click();
      assert.equal(await page.locator('[data-floor="'+floor+'"][data-room="3"]').isDisabled(),false);
      assert.equal(await page.locator('[data-floor="'+floor+'"][data-room="boss"]').isDisabled(),true,'房间3失败不开放首领');
      await enter(false,floor,3,'glaive');await clearRoom();await camp();
      await page.reload();await page.waitForFunction(()=>window.__neka);await page.locator('#nav-challenge').click();
      assert.equal(await page.locator('[data-floor="'+floor+'"][data-room="boss"]').isDisabled(),false);
      assert.equal(await page.evaluate(()=>window.__neka.profile.challengeMaxFloor),floor,'普通房3成功不能跳过首领解锁新层');
      assert.equal(await page.evaluate(()=>window.__neka.profile.maxFloor),1);
    }
    await fresh(saved({glaivePoints:0,challengeGlaivePoints:0,maxFloor:1,challengeMaxFloor:1,roomStars:{},floorBuilds:{}}));
    const before=await page.evaluate(()=>localStorage.getItem('forestbound-yulin-0.33-v1'));
    await page.locator('#nav-practice').click();await page.locator('#room-practice').click();
    assert.equal(await page.locator('[data-room]').count(),20);
    assert.equal(await page.locator('[data-room]:disabled').count(),0);
    await page.locator('[data-floor="6"][data-room="boss"]').click();await setup('glaive');await camp();
    assert.equal(await page.evaluate(()=>localStorage.getItem('forestbound-yulin-0.33-v1')),before);
  });
  await check('森林像素前端恢复蓝绿配色、方角边框且小窗口无溢出',async()=>{
    for(const viewport of [{width:1440,height:1000},{width:1280,height:720},{width:1024,height:768},{width:800,height:650}]){
      await page.setViewportSize(viewport);await page.locator('#nav-home').click();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      const colors=await page.locator('.atlas-rail').evaluate(el=>{const c=getComputedStyle(el);return {background:c.backgroundColor,radius:parseFloat(c.borderRadius)};});assert.equal(colors.radius,0);
      await page.screenshot({path:'evidence/033-refined-home-'+viewport.width+'.png'});
      await page.locator('#nav-challenge').click();await page.locator('[data-floor="6"][data-room="boss"]').scrollIntoViewIfNeeded();await page.screenshot({path:'evidence/033-refined-atlas-'+viewport.width+'.png'});
    }
  });
  assert.deepEqual(errors,[]);
}catch(error){failure=error.stack||String(error);process.exitCode=1;console.error(failure);await page.screenshot({path:'evidence/033-refined-failure.png'}).catch(()=>{});}
finally{await writeFile('evidence/flow-report.json',JSON.stringify({version:'0.33',date:'2026-12-08',checks,passed:checks.length,routes,errors,failure},null,2));await browser.close();console.log(JSON.stringify({passed:checks.length,routes:routes.length,errors,failure},null,2));}
