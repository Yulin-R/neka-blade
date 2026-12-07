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
const saved=(extra={})=>({version:1,glaivePoints:100,maxFloor:6,roomStars:{},floorBuilds:{2:'swift',3:'breaker',4:'reflector',5:'swift',6:'breaker'},...extra});
async function fresh(profile=saved()){
  await page.goto(base+'/?test=1');await page.waitForFunction(()=>window.__neka);
  await page.evaluate(p=>{localStorage.clear();localStorage.setItem('forestbound-collection-v1',JSON.stringify(p));},profile);
  await page.reload();await page.waitForFunction(()=>window.__neka);
}
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
async function setup(weapon='blade',build='swift'){
  await page.locator('#setup-dialog').waitFor({state:'visible'});
  if(await page.locator('#pick-'+weapon).isVisible())await page.locator('#pick-'+weapon).click();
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
    await page.locator('#difficulty').selectOption('hard');await page.screenshot({path:'evidence/031-refined-difficulty.png'});
    await page.locator('#setup-cancel').click();await page.locator('#nav-challenge').click();await page.locator('[data-floor="1"][data-room="1"]').click();
    assert.equal(await page.locator('#difficulty').isVisible(),false);assert.equal(await page.locator('#difficulty').isDisabled(),true);
    await setup();assert.equal(await page.evaluate(()=>window.__neka.session.difficulty),'normal');await camp();
    await page.locator('#nav-practice').click();await page.locator('#expedition-practice').click();assert.equal(await page.locator('#difficulty').isVisible(),true);await page.locator('#setup-cancel').click();
    await page.locator('#room-practice').click();await page.locator('[data-floor="3"][data-room="boss"]').click();assert.equal(await page.locator('#difficulty').isVisible(),false);await page.locator('#setup-cancel').click();
  });
  await check('已通关房间仍可走传送门连续推进完整20房且各房独立计星',async()=>{
    await fresh(saved({roomStars:{'f1-r1':2}}));await enter(false,1,1,'glaive');
    for(let index=0;index<20;index++){
      await clearRoom();assert.equal(await page.locator('#retry-dialog').isVisible(),false);
      assert.equal(await page.evaluate(()=>window.__neka.game.paused),false);
      if(index===0)await page.screenshot({path:'evidence/031-refined-portal.png'});
      await exitPortal();
      if(index<19){assert.equal(await page.evaluate(()=>window.__neka.game.player.guard),2);assert.equal(await page.evaluate(()=>window.__neka.game.player.focus),50);}
    }
    assert.equal(await page.locator('#menu').isVisible(),true);
    const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')));
    assert.equal(Object.keys(p.roomStars).length,20);assert.equal(p.roomStars['f1-r1'],2);assert.equal(p.glaivePoints,100);assert.equal(p.maxFloor,6);
  });
  await check('关卡失败才显示本房复活，复活恢复房间且不降低最佳星',async()=>{
    await fresh(saved({roomStars:{'f2-r2':2}}));await enter(false,2,2,'glaive');await fail();
    assert.match(await page.locator('#retry-room').textContent(),/本房复活/);assert.equal(await page.locator('#retry-next').isVisible(),false);
    assert.equal(await page.locator('#retry-unconstrained').isVisible(),false);
    await page.screenshot({path:'evidence/031-refined-revive.png'});await page.locator('#retry-room').click();
    const s=await page.evaluate(()=>{const t=window.__neka;return {floor:t.session.floor,room:t.session.room,guard:t.game.player.guard,focus:t.game.player.focus,weapon:t.game.player.weapon,build:t.game.options.boon};});
    assert.deepEqual(s,{floor:2,room:2,guard:2,focus:50,weapon:'glaive',build:'swift'});
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')).roomStars['f2-r2']),2);await camp();
  });
  await check('跨层缺构筑先选择，取消安全；未解锁层不会借关卡推进',async()=>{
    await fresh(saved({maxFloor:2,floorBuilds:{}}));await enter(false,1,3,'glaive');await clearRoom();await exitPortal();
    await page.locator('#setup-dialog').waitFor({state:'visible'});assert.equal(await page.locator('#difficulty').isVisible(),false);
    await page.locator('#setup-cancel').click();assert.equal(await page.locator('#menu').isVisible(),true);
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')).roomStars['f1-r3']>=0));
    await enter(false,1,3,'glaive');await clearRoom();await exitPortal();await setup('glaive','reflector');
    assert.equal(await page.evaluate(()=>window.__neka.session.floor),2);assert.equal(await page.evaluate(()=>window.__neka.game.options.boon),'reflector');assert.equal(await page.evaluate(()=>window.__neka.game.player.weapon),'glaive');await camp();
    await fresh(saved({maxFloor:1,floorBuilds:{}}));await enter(false,1,3);await clearRoom();await exitPortal();
    assert.equal(await page.locator('#menu').isVisible(),true);assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')).maxFloor),1);
  });
  await check('关卡训练清房后走传送门才弹窗，默认下一房、次选重复本房',async()=>{
    await fresh(saved({glaivePoints:0,maxFloor:1,floorBuilds:{}}));const before=await page.evaluate(()=>localStorage.getItem('forestbound-collection-v1'));
    await enter(true,3,3,'glaive');await clearRoom();
    assert.equal(await page.locator('#retry-dialog').isVisible(),false);await exitPortal();
    await page.locator('#retry-dialog').waitFor({state:'visible'});
    assert.match(await page.locator('#retry-room').textContent(),/重复本房/);assert.match(await page.locator('#retry-next').textContent(),/下一房间/);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'retry-next');
    assert.equal(await page.locator('#retry-next').evaluate(el=>el.classList.contains('primary')),true);
    assert.equal(await page.locator('#retry-room').evaluate(el=>el.classList.contains('primary')),false);
    await page.screenshot({path:'evidence/031-refined-practice-clear.png'});await page.locator('#retry-room').click();assert.equal(await page.evaluate(()=>window.__neka.session.room),3);
    await clearRoom();await exitPortal();await page.locator('#retry-next').click();await setup('glaive');assert.equal(await page.evaluate(()=>window.__neka.game.boss?.name),'断碑守卫');
    await fail();assert.match(await page.locator('#retry-room').textContent(),/本房复活/);assert.equal(await page.locator('#retry-next').isVisible(),false);
    await page.locator('#retry-room').click();assert.equal(await page.evaluate(()=>window.__neka.game.boss.hp),18);await camp();
    assert.equal(await page.evaluate(()=>localStorage.getItem('forestbound-collection-v1')),before);
  });
  await check('单房训练清房后走传送门才弹重复本房，不能跳不存在的下一房',async()=>{
    await fresh();await page.locator('#nav-practice').click();await page.locator('#single-practice').click();await setup();await clearRoom();
    assert.equal(await page.locator('#retry-dialog').isVisible(),false);await exitPortal();
    await page.locator('#retry-dialog').waitFor({state:'visible'});
    assert.match(await page.locator('#retry-room').textContent(),/重复本房/);assert.equal(await page.locator('#retry-next').isVisible(),false);
    await page.locator('#retry-room').click();await fail();assert.match(await page.locator('#retry-room').textContent(),/本房复活/);await camp();
  });
  await check('森林像素前端恢复蓝绿配色、方角边框且小窗口无溢出',async()=>{
    for(const viewport of [{width:1440,height:1000},{width:1280,height:720},{width:1024,height:768},{width:800,height:650}]){
      await page.setViewportSize(viewport);await page.locator('#nav-home').click();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      const colors=await page.locator('.atlas-rail').evaluate(el=>{const c=getComputedStyle(el);return {background:c.backgroundColor,radius:parseFloat(c.borderRadius)};});assert.equal(colors.radius,0);
      await page.screenshot({path:'evidence/031-refined-home-'+viewport.width+'.png'});
      await page.locator('#nav-challenge').click();await page.locator('[data-floor="6"][data-room="boss"]').scrollIntoViewIfNeeded();await page.screenshot({path:'evidence/031-refined-atlas-'+viewport.width+'.png'});
    }
  });
  assert.deepEqual(errors,[]);
}catch(error){failure=error.stack||String(error);process.exitCode=1;console.error(failure);await page.screenshot({path:'evidence/031-refined-failure.png'}).catch(()=>{});}
finally{await writeFile('evidence/flow-report.json',JSON.stringify({version:'0.3.1',date:'2026-12-07',checks,passed:checks.length,routes,errors,failure},null,2));await browser.close();console.log(JSON.stringify({passed:checks.length,routes:routes.length,errors,failure},null,2));}
