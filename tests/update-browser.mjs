import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';

const base=process.env.NEKA_TEST_URL||'http://127.0.0.1:4173';
await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
const errors=[],checks=[],routes=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
const profile=(extra={})=>({version:1,glaivePoints:0,challengeGlaivePoints:0,maxFloor:1,challengeMaxFloor:1,roomStars:{},floorBuilds:{},...extra});
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
async function fresh(saved=null){
  await page.goto(base+'/?test=1');await page.waitForFunction(()=>!!window.__neka);
  await page.evaluate(saved=>{localStorage.clear();if(saved)localStorage.setItem('forestbound-yulin-0.33-v1',JSON.stringify(saved));},saved);
  await page.reload();await page.waitForFunction(()=>!!window.__neka);
}
const wallet=()=>page.evaluate(()=>localStorage.getItem('forestbound-yulin-0.33-v1'));
async function setup(weapon='blade',build=null){
  await page.locator('#setup-dialog').waitFor({state:'visible'});
  await page.locator('#weapon-select').selectOption(weapon);
  if(build&&await page.locator('#setup-build').isVisible())await page.locator('[data-build="'+build+'"]').click();
  await page.locator('#setup-confirm').click();
  await page.locator('#setup-dialog').waitFor({state:'hidden'});
}
async function room(practice,floor,index,weapon='blade',build='swift'){
  await page.locator(practice?'#nav-practice':'#nav-challenge').click();
  if(practice)await page.locator('#room-practice').click();
  await page.locator('[data-floor="'+floor+'"][data-room="'+index+'"]').click();
  await setup(weapon,build);
}
async function fight(exit=false){
  const result=await page.evaluate(async()=>{
    const t=window.__neka,g=t.game,{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');
    const route=g.boss?bossRoute(g):roomRoute(g);t.advance(1);
    return {success:route.success,frames:route.frames.length,hits:g.log.hits.length,room:g.options.room,boss:!!g.boss};
  });assert.equal(result.success,true,JSON.stringify(result));routes.push(result);
  const practice=await page.evaluate(()=>window.__neka.mode.endsWith('practice'));
  if(practice){
    assert.equal(await page.locator('#retry-dialog').isVisible(),false,'练习清房尚未进入入口，不应自动弹窗');
    assert.equal(await page.evaluate(()=>window.__neka.game.paused),false);
  }
  if(exit)await page.evaluate(()=>{const t=window.__neka,g=t.game;for(let i=0;i<600&&t.game===g&&!g.paused;i++)t.advance(1,{move:1,jump:i%65===0});});
  if(exit&&practice){
    await page.locator('#retry-dialog').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.__neka.game.phase),'complete');
    const buttons=await page.locator('#retry-dialog').evaluate(el=>[...el.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>b.id));
    assert.deepEqual(buttons.slice(0,2),['retry-next','retry-room']);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'retry-next');
    assert.match(await page.locator('#retry-room').textContent(),/重复本房/);
    await page.keyboard.press('Enter');
  }
}
async function camp(){
  if(await page.locator('#retry-dialog').isVisible())await page.locator('#retry-return').click();
  else if(await page.locator('#result-dialog').isVisible())await page.locator('#back-title').click();
  else if(await page.locator('#node-dialog').isVisible())await page.locator('#node-camp').click();
  else{if(!await page.locator('#pause-dialog').isVisible())await page.locator('#pause-button').click();await page.locator('#training-camp').click();}
}
async function adjust(id,value){await page.locator('#'+id).evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));},value);}
let failure=null;
try{
  await fresh();
  await check('新版营地、三级选房和正式锁定规则',async()=>{
    assert.match(await page.title(),/0.33/);
    assert.equal(await page.locator('.forest-map').count(),0,'已删除远征路线首图');
    assert.equal(await page.locator('#start').isVisible(),true);
    await page.screenshot({path:'evidence/033-home.png'});
    await page.locator('#nav-challenge').click();
    assert.equal(await page.locator('[data-room]').count(),20);
    assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    assert.equal(await page.locator('[data-floor="1"][data-room="2"]').isDisabled(),true);
    assert.equal(await page.locator('[data-floor="1"][data-room="3"]').isDisabled(),true);
    assert.equal(await page.locator('[data-reset="1"]').count(),0);
    assert.equal(await page.locator('#hub-content .dungeon-summary,#hub-content .floor-score').count(),0);
    assert.match(await page.locator('#challenge-points').textContent(),/0/);
    assert.match(await page.locator('#hub-content h2').textContent(),/关卡图鉴/);
    assert.match(await page.locator('#challenge-collection-progress').textContent(),/0\s*\/\s*100/);
    await page.locator('[data-floor="1"][data-room="1"]').click();
    assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),true);
    assert.equal(await page.locator('#setup-build').isVisible(),false);
    await page.locator('#setup-cancel').click();
    await page.screenshot({path:'evidence/033-challenge-locked.png'});
  });
  await check('正式关卡真实输入清房记两星、刷新保留且未撤离不结算收藏',async()=>{
    await room(false,1,1);await fight();
    assert.equal(await page.locator('#retry-dialog').isVisible(),false);
    assert.equal(await page.evaluate(()=>window.__neka.game.paused),false);
    await page.evaluate(()=>{const t=window.__neka,g=t.game;for(let i=0;i<600&&t.game===g&&!g.paused;i++)t.advance(1,{move:1});});
    assert.equal(await page.evaluate(()=>window.__neka.session.room),2);
    const saved=JSON.parse(await wallet());assert.equal(saved.roomStars['f1-r1'],2);assert.equal(saved.glaivePoints,0);assert.equal(saved.challengeGlaivePoints,0);
    await camp();await page.reload();await page.waitForFunction(()=>!!window.__neka);
    await page.locator('#nav-challenge').click();assert.match(await page.locator('[data-floor="1"][data-room="1"]').textContent(),/★★/);
  });
  await check('一星与零星四态、较低成绩不覆盖最佳',async()=>{
    await room(false,1,2);
    await page.evaluate(()=>window.__neka.game.damage('one-hit','验收受击',8));await fight();
    assert.equal(JSON.parse(await wallet()).roomStars['f1-r2'],1);
    await camp();
    await room(false,1,3);await page.evaluate(()=>{window.__neka.game.damage('fatal','验收落雷',8,true);window.__neka.advance(1);});
    assert.equal(JSON.parse(await wallet()).roomStars['f1-r3'],0);
    await page.locator('#retry-return').click();
    await room(false,1,1);await page.keyboard.press('KeyR');
    await page.locator('#retry-dialog').waitFor({state:'visible'});assert.equal(JSON.parse(await wallet()).roomStars['f1-r1'],2);
    await page.locator('#retry-return').click();await page.screenshot({path:'evidence/033-stars.png'});
  });
  await check('按层构筑选择、沿用、取消重置与确认清空',async()=>{
    await fresh(profile({maxFloor:1,challengeMaxFloor:6,glaivePoints:100,challengeGlaivePoints:100,roomStars:{'f2-r1':2,'f2-r2':1}}));
    await room(false,2,2,'glaive','breaker');assert.equal(await page.evaluate(()=>window.__neka.game.options.boon),'breaker');
    await camp();await page.locator('#nav-challenge').click();
    await page.locator('[data-reset="2"]').click();await page.locator('#confirm-cancel').click();
    assert.equal(JSON.parse(await wallet()).floorBuilds[2],'breaker');
    await page.locator('[data-floor="2"][data-room="3"]').click();assert.equal(await page.locator('#setup-build').isVisible(),false);await setup('blade');
    assert.equal(await page.evaluate(()=>window.__neka.game.options.boon),'breaker');await camp();
    await page.locator('#nav-challenge').click();await page.locator('[data-reset="2"]').click();await page.locator('#confirm-ok').click();
    assert.equal(JSON.parse(await wallet()).floorBuilds[2],undefined);
    await page.locator('[data-floor="2"][data-room="2"]').click();assert.equal(await page.locator('#setup-build').isVisible(),true);
    await setup('blade','reflector');await camp();await page.reload();await page.waitForFunction(()=>!!window.__neka);
    assert.equal(JSON.parse(await wallet()).floorBuilds[2],'reflector');
  });
  await check('独立首领房可玩、最佳星统计与未撤离的两种收藏隔离',async()=>{
    await fresh(profile({maxFloor:1,challengeMaxFloor:6,glaivePoints:100,challengeGlaivePoints:100,roomStars:{'f6-r3':2}}));
    await room(false,6,'boss','glaive','breaker');await fight();
    assert.equal(JSON.parse(await wallet()).roomStars['f6-boss'],2);assert.equal(JSON.parse(await wallet()).glaivePoints,100);assert.equal(JSON.parse(await wallet()).challengeGlaivePoints,100);
    await camp();await page.screenshot({path:'evidence/033-atlas.png'});
  });
  await check('单房训练双武器、配置、死亡弹窗与无存档',async()=>{
    await fresh(profile());const before=await wallet();
    await page.locator('#nav-practice').click();await page.locator('#single-practice').click();
    assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(),false);assert.match(await page.locator('#weapon-lock').textContent(),/练习/);
    await setup('glaive');await page.locator('#pause-button').click();
    await page.locator('#weapon-level').fill('15');await page.locator('#boon').selectOption('breaker');await page.locator('#training').selectOption('shield');await page.locator('#apply').click();
    assert.equal(await page.evaluate(()=>window.__neka.game.options.weaponLevel),15);
    assert.equal(await page.evaluate(()=>window.__neka.game.options.weapon),'glaive');
    await page.evaluate(()=>{window.__neka.game.damage('fatal','验收',8,true);window.__neka.advance(12);});
    await page.locator('#retry-dialog').waitFor({state:'visible'});assert.equal(await page.locator('#retry-unconstrained').isVisible(),true);
    await page.locator('#retry-room').click();assert.equal(await page.evaluate(()=>window.__neka.game.player.guard),2);
    await camp();assert.equal(await wallet(),before);
  });
  await check('关卡训练自由跳层、无约束生效并恢复默认',async()=>{
    const before=await wallet();await room(true,6,'boss','glaive','reflector');
    await page.locator('#pause-button').click();await page.locator('#pause-unconstrained').click();
    await page.locator('#practice-enabled').check();await page.locator('#practice-invincible').check();
    await adjust('tune-focusCost',0);assert.equal(await page.locator('#tune-bossHp,#tune-resonanceCount').count(),0);
    await page.locator('#practice-close').click();
    if(await page.locator('#pause-dialog').isVisible())await page.locator('#resume').click();
    const state=await page.evaluate(()=>{const g=window.__neka.game;g.damage('invincible','验收',8,true);return {guard:g.player.guard,enabled:g.practice.enabled,hp:g.boss.maxHp,cost:g.practice.focusCost,seals:g.boss.seals};});
    assert.deepEqual(state,{guard:2,enabled:true,hp:26,cost:0,seals:0});
    await page.locator('#pause-button').click();await page.locator('#pause-unconstrained').click();
    await page.screenshot({path:'evidence/033-practice-tuning.png'});
    await page.locator('#practice-defaults').click();await page.locator('#practice-close').click();
    assert.equal(await page.evaluate(()=>window.__neka.game.practice.enabled),false);assert.equal(await page.evaluate(()=>window.__neka.game.boss.maxHp),26);
    await camp();assert.equal(await wallet(),before);
    await page.locator('#nav-home').click();await page.locator('#start').click();await setup();await page.locator('#pause-button').click();
    assert.equal(await page.locator('#pause-unconstrained').isVisible(),false);assert.equal(await page.evaluate(()=>window.__neka.game.practice.enabled),false);await camp();
  });
  await check('远征训练有限复起，成功走进入口后默认继续，完整六层无收益',async()=>{
    await fresh(profile());const before=await wallet();
    await page.locator('#nav-practice').click();await page.locator('#expedition-practice').click();await setup('glaive','swift');
    await page.evaluate(()=>{window.__neka.game.damage('fatal','验收',8,true);window.__neka.advance(12);});
    await page.locator('#retry-dialog').waitFor({state:'visible'});assert.match(await page.locator('#retry-room').textContent(),/本房复活/);
    assert.equal(await page.locator('#retry-next').isVisible(),false);assert.equal(await page.evaluate(()=>document.activeElement?.id),'retry-revive');
    await page.locator('#retry-revive').click();assert.equal(await page.evaluate(()=>window.__neka.game.player.guard),2);
    for(let floor=1;floor<=6;floor++){
      for(let i=0;i<3;i++)await fight(true);
      await page.locator('#node-dialog').waitFor({state:'visible'});assert.equal(await page.locator('#withdraw').isVisible(),false);
      assert.match(await page.locator('#node-risk').textContent(),/训练|收益/);
      await page.locator('#continue-run').click();
      if(floor===3||floor===6){await fight(true);if(floor===3)await page.locator('#continue-run').click();}
    }
    await page.locator('#result-dialog').waitFor({state:'visible'});assert.match(await page.locator('#result-title').textContent(),/训练结束/);
    assert.match(await page.locator('#result-dialog').textContent(),/无收益/);assert.equal(await wallet(),before);
    await page.screenshot({path:'evidence/033-practice-complete.png'});await camp();
  });
  await check('正式远征升级不改变关卡进度，原收藏结算与高难死亡保留',async()=>{
    await fresh(profile());await page.locator('#start').click();await setup();
    for(let i=0;i<3;i++)await fight(true);
    assert.equal(await page.locator('#withdraw').isVisible(),true);await page.locator('#continue-run').click();
    assert.equal(JSON.parse(await wallet()).maxFloor,2);assert.equal(JSON.parse(await wallet()).challengeMaxFloor,1);assert.equal(JSON.parse(await wallet()).glaivePoints,0);assert.equal(JSON.parse(await wallet()).challengeGlaivePoints,0);
    for(let i=0;i<3;i++){await page.keyboard.press('KeyR');await page.waitForTimeout(30);}
    await page.locator('#result-dialog').waitFor({state:'visible'});assert.equal(JSON.parse(await wallet()).glaivePoints,60);assert.equal(JSON.parse(await wallet()).challengeGlaivePoints,0);await camp();
    await page.locator('#nav-home').click();await page.locator('#start').click();await page.locator('#difficulty').selectOption('hard');await setup();
    for(let i=0;i<3;i++)await fight(true);await page.locator('#continue-run').click();await page.keyboard.press('KeyR');
    await page.waitForFunction(()=>window.__neka.session.run.deaths.length===1);
    assert.equal(await page.evaluate(()=>window.__neka.session.run.pendingTotal),0);assert.equal(JSON.parse(await wallet()).glaivePoints,60);await camp();
    await page.locator('#nav-challenge').click();assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    await page.reload();await page.waitForFunction(()=>!!window.__neka);await page.locator('#nav-challenge').click();
    assert.equal(await page.locator('[data-floor="2"][data-room="1"]').isDisabled(),true);
    assert.equal(await page.evaluate(()=>window.__neka.profile.maxFloor),2);assert.equal(await page.evaluate(()=>window.__neka.profile.challengeMaxFloor),1);
  });
  await check('改键实时生效、刷新保留、冲突交换与恢复默认',async()=>{
    await page.locator('#menu-help').click();
    await page.locator('[data-binding="dodge"]').click();await page.keyboard.press('KeyL');
    assert.equal(await page.evaluate(()=>window.__neka.input.bindings.dodge),'KeyL');
    await page.locator('#close-help').click();await page.reload();await page.waitForFunction(()=>!!window.__neka);
    assert.equal(await page.evaluate(()=>window.__neka.input.bindings.dodge),'KeyL');
    await page.locator('#nav-practice').click();await page.locator('#single-practice').click();await setup();
    await page.keyboard.down('KeyL');
    const action=await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());return t.game.player.action?.kind;});await page.keyboard.up('KeyL');assert.equal(action,'dodge');
    await page.locator('#help-button').click();await page.locator('#reset-bindings').click();assert.equal(await page.evaluate(()=>window.__neka.input.bindings.dodge),'ShiftLeft');
    await page.locator('#close-help').click();await camp();
  });
  await check('实时时钟键鼠移动跳跃、暂停、手柄与指南反复开关',async()=>{
    await fresh();await page.locator('#help-button').click();await page.locator('#help-button').click();
    assert.equal(await page.locator('#help-dialog').isVisible(),false);
    await page.locator('#nav-practice').click();await page.locator('#single-practice').click();await setup();
    assert.equal(await page.evaluate(()=>window.__neka.game.options.boon),'base');
    await page.evaluate(()=>window.__neka.clock(false));
    await page.keyboard.down('KeyD');await page.waitForTimeout(330);await page.keyboard.up('KeyD');
    assert.ok(await page.evaluate(()=>window.__neka.game.player.x>3));
    await page.keyboard.press('Space');await page.waitForTimeout(140);assert.ok(await page.evaluate(()=>window.__neka.game.player.y>1.5));
    await page.keyboard.press('Escape');await page.locator('#pause-dialog').waitFor({state:'visible'});
    const before=await page.evaluate(()=>window.__neka.game.frame);await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.__neka.game.frame),before);
    await page.locator('#resume').click();await page.evaluate(()=>window.__neka.clock(true));
    await page.evaluate(()=>{window.originalPads=navigator.getGamepads.bind(navigator);window.testPad={id:'Synthetic standard controller',connected:true,axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false}))};Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[window.testPad]});window.testPad.buttons[9].pressed=true;});
    await page.locator('#pause-dialog').waitFor({state:'visible'});await page.evaluate(()=>window.testPad.buttons[9].pressed=false);await page.waitForTimeout(50);
    await page.evaluate(()=>window.testPad.buttons[0].pressed=true);await page.locator('#pause-dialog').waitFor({state:'hidden'});
    await page.evaluate(()=>Object.defineProperty(navigator,'getGamepads',{configurable:true,value:window.originalPads}));
    await page.screenshot({path:'evidence/033-gameplay.png'});await camp();
  });
  await check('新页面常用桌面尺寸无横向溢出、菜单和设置可滚动',async()=>{
    for(const viewport of [{width:1280,height:720},{width:1024,height:768},{width:800,height:650}]){
      await page.setViewportSize(viewport);await page.locator('#nav-challenge').click();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      const last=page.locator('[data-floor="6"][data-room="boss"]');await last.scrollIntoViewIfNeeded();
      await page.screenshot({path:'evidence/033-atlas-'+viewport.width+'.png'});
      await page.locator('#menu-help').click();await page.locator('#close-help').scrollIntoViewIfNeeded();await page.locator('#close-help').click();
    }
  });
  assert.deepEqual(errors,[]);
}catch(error){failure=error.stack||String(error);await page.screenshot({path:'evidence/033-failure.png'}).catch(()=>{});console.error(failure);process.exitCode=1;}
finally{
  const report={date:'2026-12-08',version:'0.33',browser:browser.version(),runtime:process.version,passed:checks.length,checks,routes,errors,failure};
  await writeFile('evidence/update-report.json',JSON.stringify(report,null,2));await browser.close();
  console.log(JSON.stringify({passed:checks.length,routes:routes.length,errors,failure},null,2));
}
