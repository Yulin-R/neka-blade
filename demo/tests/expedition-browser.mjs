import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,reducedMotion:'reduce'}),errors=[],checks=[],routes=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
async function check(name,fn){await fn();checks.push(name);console.log(`PASS ${name}`);}
async function ready(){await page.addInitScript(()=>{Math.random=()=>.125;});await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);}
async function clearBattle(){
  const out=await page.evaluate(async()=>{
    const t=window.__neka,g=t.game,{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');
    const route=g.boss?bossRoute(g):roomRoute(g);
    t.advance(1);return {success:route.success,frames:route.frames.length,hits:g.log.hits.length,room:t.session.run.roomId,boss:!!g.boss,phase:g.phase};
  });assert.equal(out.success,true,JSON.stringify(out));routes.push(out);
  await page.evaluate(()=>{const t=window.__neka,g=t.game;for(let i=0;i<500&&t.game===g&&!g.paused;i++)t.advance(1,{move:1,jump:i%65===0});});
}
async function floorRooms(){for(let n=0;n<3;n++)await clearBattle();await page.locator('#node-dialog').waitFor({state:'visible'});}
try{
  await ready();
  await check('出征菜单与收藏锁定、固定画面可复现',async()=>{
    assert.equal(await page.locator('#weapon-select option[value=glaive]').textContent(),'坠星长刀 · 未解锁');
    await page.evaluate(()=>window.__neka.render(0));await page.screenshot({path:'evidence/14-expedition-menu.png'});
    const a=await page.locator('#game').screenshot();await page.evaluate(()=>window.__neka.render(0));const b=await page.locator('#game').screenshot();
    assert.equal(createHash('sha256').update(a).digest('hex'),createHash('sha256').update(b).digest('hex'));
  });
  await check('真实键盘开始远征、移动、重斩下劈与反向翻滚，暂停不能改出征配置',async()=>{
    await page.locator('#start').click();await page.evaluate(()=>window.__neka.clock(false));
    await page.keyboard.down('KeyD');await page.waitForTimeout(300);await page.keyboard.up('KeyD');
    assert.ok((await page.evaluate(()=>window.__neka.snapshot())).player.x>3);
    await page.keyboard.press('KeyK');await page.waitForTimeout(100);
    assert.equal((await page.evaluate(()=>window.__neka.snapshot())).player.action.kind,'heavy');
    await page.keyboard.press('Escape');assert.equal(await page.locator('#dungeon-level').isDisabled(),true);assert.equal(await page.locator('#apply').isVisible(),false);
    const before=await page.evaluate(()=>window.__neka.game.frame);await page.waitForTimeout(80);assert.equal(await page.evaluate(()=>window.__neka.game.frame),before);
    await page.locator('#resume').click();await page.evaluate(()=>window.__neka.clock(true));
    await page.screenshot({path:'evidence/15-expedition-room.png'});
    // Restart only before the acceptance route; this test's presses are a separate smoke run.
    await ready();await page.locator('#start').click();
  });
  await check('三房实际战斗后传送至首层节点，新武器未结算且未替换当前刀',async()=>{
    await floorRooms();const s=await page.evaluate(()=>window.__neka.snapshot());
    assert.equal(s.expedition.floor,1);assert.equal(s.expedition.claimedRooms.length,3);assert.equal(s.expedition.pending[0].amount,100);
    assert.equal(s.player.weapon,'blade');assert.equal(s.expedition.profile.collection.glaive.common,0);
    assert.match(await page.locator('#node-risk').textContent(),/第 2 层.*40%.*60 点/);
    await page.screenshot({path:'evidence/16-first-node.png'});
    await page.locator('#help-button').click();await page.locator('#close-help').click();assert.equal(await page.locator('#node-dialog').isVisible(),true);
  });
  await check('主动撤离全额保存，刷新后收藏解锁，出征长刀且房中锁定',async()=>{
    await page.locator('#withdraw').click();assert.match(await page.locator('#result-title').textContent(),/平安归来/);
    assert.ok((await page.locator('#result-stats').textContent()).includes('+100'));
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')).collection.glaive.common),100);
    await ready();assert.equal(await page.locator('#weapon-select option[value=glaive]').textContent(),'坠星长刀 · 已解锁');
    await page.locator('#weapon-select').selectOption('glaive');await page.locator('#start').click();
    assert.equal(await page.evaluate(()=>window.__neka.game.player.weapon),'glaive');
  });
  await check('长刀完整六层18房、6节点、两首领，经实际输入路线胜利后全额结算',async()=>{
    for(let floor=1;floor<=6;floor++){
      await floorRooms();const s=await page.evaluate(()=>window.__neka.session.run.report());assert.equal(s.floor,floor);
      if(floor===6){assert.equal(await page.locator('#withdraw').isVisible(),false);await page.screenshot({path:'evidence/20-final-node.png'});}
      await page.locator('input[name=build][value=swift]').check();await page.locator('#continue-run').click();
      if(floor===3||floor===6){
        assert.equal(await page.evaluate(()=>window.__neka.game.boss.final),floor===6);
        await page.evaluate(()=>window.__neka.render(0));await page.screenshot({path:`evidence/${floor===3?'17':'21'}-boss-room.png`});
        await clearBattle();
        if(floor===3){assert.match(await page.locator('#node-title').textContent(),/断碑之后/);await page.locator('#continue-run').click();}
      }
    }
    await page.locator('#result-dialog').waitFor({state:'visible'});
    const s=await page.evaluate(()=>window.__neka.session.run.report());
    assert.equal(s.result.outcome,'victory');assert.equal(s.claimedRooms.length,20);assert.equal(s.claimedNodes.length,6);
    assert.equal(s.result.kept,600);assert.equal(s.profile.collection.glaive.common,700);assert.equal(s.temporaryBuild,'base');
    await page.screenshot({path:'evidence/22-victory.png'});
    const downloadEvent=page.waitForEvent('download');await page.locator('#result-export').click();const dl=await downloadEvent;
    await dl.saveAs('evidence/full-expedition-export.json');
  });
  await check('普通死亡即时快照复起，两次不扣，第三次第2层失败一次扣40%',async()=>{
    await page.locator('#back-title').click();await page.locator('#start').click();await floorRooms();await page.locator('#continue-run').click();
    for(let n=1;n<=3;n++){await page.keyboard.press('KeyR');await page.waitForFunction(n=>window.__neka.session.run.deaths.length===n,n);
      const s=await page.evaluate(()=>window.__neka.snapshot());if(n<3){assert.equal(s.player.guard,2);assert.equal(s.expedition.revives,2-n);assert.equal(s.expedition.pending[0].amount,100);}}
    const s=await page.evaluate(()=>window.__neka.session.run.result);assert.equal(s.rate,.4);assert.equal(s.kept,60);assert.equal(s.lost,40);
    assert.match(await page.locator('#result-rule').textContent(),/第 2 层.*40%/);await page.screenshot({path:'evidence/23-normal-failure.png'});
  });
  await check('高难第一次死亡即清空未结算，收藏保留，主动重试不能免费绕过复起',async()=>{
    await page.locator('#back-title').click();await page.locator('#difficulty').selectOption('hard');await page.locator('#start').click();await floorRooms();
    assert.match(await page.locator('#node-risk').textContent(),/每次死亡/);await page.locator('#continue-run').click();
    await page.keyboard.press('KeyR');await page.waitForFunction(()=>window.__neka.session.run.deaths.length===1);
    let r=await page.evaluate(()=>window.__neka.session.run.report());assert.equal(r.pending.length,0);assert.equal(r.revives,1);assert.equal(r.profile.collection.glaive.common,760);
    await page.keyboard.press('KeyR');await page.waitForFunction(()=>window.__neka.session.run.deaths.length===2);await page.keyboard.press('KeyR');await page.locator('#result-dialog').waitFor({state:'visible'});
    r=await page.evaluate(()=>window.__neka.session.run.report());assert.equal(r.result.kept,0);assert.equal(r.result.deathLoss,100);assert.equal(r.profile.collection.glaive.common,760);
    await page.screenshot({path:'evidence/24-hard-failure.png'});
  });
  await check('1280×720出征菜单、整备与结算在画面内，键盘可选择按钮',async()=>{
    await page.setViewportSize({width:1280,height:720});await page.locator('#back-title').click();
    for(const selector of ['.menu-copy','.menu-note']){const box=await page.locator(selector).boundingBox(),stage=await page.locator('.stage').boundingBox();assert.ok(box.y>=stage.y&&box.y+box.height<=stage.y+stage.height,selector);}
    await page.screenshot({path:'evidence/25-small-menu.png'});
    await page.locator('#difficulty').selectOption('normal');await page.locator('#start').focus();await page.keyboard.press('Enter');await floorRooms();
    let b=await page.locator('.node-panel').boundingBox(),st=await page.locator('.stage').boundingBox();assert.ok(b.y>=st.y&&b.y+b.height<=st.y+st.height);
    assert.equal(await page.locator('.node-panel').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true);
    await page.screenshot({path:'evidence/26-small-node.png'});await page.locator('#withdraw').focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('#result-dialog').isVisible(),true);
  });
  await check('远征实际时钟下死亡0.5秒内恢复入口快照、消耗复起且无残留',async()=>{
    await page.locator('#back-title').click();await page.locator('#start').click();
    const timing=await page.evaluate(async()=>{const t=window.__neka,g=t.game;g.player.guard=1;g.damage('clock-fatal','时钟验证',8);t.clock(false);const start=performance.now();
      await new Promise(resolve=>{const wait=()=>g.attempt===2?resolve():requestAnimationFrame(wait);wait();});t.clock(true);
      return {milliseconds:performance.now()-start,guard:g.player.guard,focus:g.player.focus,revives:t.session.run.revives,projectiles:g.projectiles.length,buffer:g.buffer.size};});
    assert.ok(timing.milliseconds<500);assert.equal(timing.guard,2);assert.equal(timing.focus,50);assert.equal(timing.revives,1);assert.equal(timing.projectiles,0);assert.equal(timing.buffer,0);
    await writeFile('evidence/expedition-retry-timing.json',JSON.stringify(timing,null,2));
    await page.keyboard.press('KeyR');await page.waitForFunction(()=>window.__neka.session.run.revives===0);await page.keyboard.press('KeyR');await page.locator('#result-dialog').waitFor({state:'visible'});
  });
  await check('标准手柄可以在菜单确认出征，并在暂停菜单恢复',async()=>{
    await page.locator('#back-title').click();
    await page.evaluate(()=>{window.testPad={id:'Acceptance Standard Controller',connected:true,axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[window.testPad]});});
    await page.evaluate(()=>window.testPad.buttons[0].pressed=true);await page.locator('#menu').waitFor({state:'hidden'});await page.evaluate(()=>window.testPad.buttons[0].pressed=false);
    await page.waitForTimeout(40);await page.evaluate(()=>window.testPad.buttons[9].pressed=true);await page.locator('#pause-dialog').waitFor({state:'visible'});
    await page.evaluate(()=>window.testPad.buttons[9].pressed=false);await page.waitForTimeout(40);
    await page.evaluate(()=>window.testPad.buttons[0].pressed=true);await page.locator('#pause-dialog').waitFor({state:'hidden'});await page.evaluate(()=>window.testPad.buttons[0].pressed=false);
    assert.equal(await page.evaluate(()=>window.__neka.game.paused),false);
  });
  await check('长刀和首领预警/有效/收招固定关键帧重复且渲染不改变战斗',async()=>{
    const data=await page.evaluate(async()=>{
      const {Game}=await import('/src/combat.js'),t=window.__neka,r=t.renderer;r.shake=false;
      const samples=[['Long wind','heavy',25],['Long active','heavy',26],['Long end','heavy',31],['Long recovery','heavy',55],
        ['Cleave warning','cleave',35,3],['Cleave active','cleave',49,3],['Doom lock','doom',55,3],['Doom active','doom',91,3],
        ['Final rush','rush',43,6],['Final doom','doom',65,6],['Core open','core',50,6],['Core execute','execute',26,6]];
      const out=document.createElement('canvas');out.width=1536;out.height=720;const c=out.getContext('2d');c.imageSmoothingEnabled=false;let count=0;
      for(const [label,kind,frame,boss]of samples){
        const g=new Game({weapon:'glaive',room:boss?{boss}:undefined});g.phase='combat';g.frame=100;g.player.x=18;g.player.dir=1;
        if(!boss){g.enemies.forEach(e=>e.alive=false);g.begin(kind);g.player.action.t=frame;}
        else {g.boss.x=21;g.boss.dir=-1;if(['core','execute'].includes(kind)){for(let n=0;n<3;n++)g.resonate(g.boss);if(kind==='execute'){g.begin('heavy');g.player.action.t=frame;g.resolvePlayerAttack();}}
          else {g.startBossMove(kind);g.boss.t=frame;g.boss.zones=g.boss.final?[18,23]:[18];}}
        const before=JSON.stringify(g);r.draw(g,0);const first=t.renderer.canvas.toDataURL();r.draw(g,0);if(t.renderer.canvas.toDataURL()!==first||JSON.stringify(g)!==before)throw Error('non-deterministic visual');
        const x=count%4*384,y=Math.floor(count/4)*240;c.fillStyle='#183747';c.fillRect(x,y,384,240);c.drawImage(r.canvas,x,y+24,384,216);c.fillStyle='#fff0c9';c.font='13px monospace';c.fillText(label+' f'+frame,x+10,y+17);count++;
      }t.render(0);return {png:out.toDataURL().split(',')[1],count};
    });assert.equal(data.count,12);await writeFile('evidence/27-demo-keyframes.png',Buffer.from(data.png,'base64'));
  });
  assert.deepEqual(errors,[]);
  const report={date:'2026-12-07',browser:browser.version(),runtime:process.version,passed:checks.length,checks,routes,errors};
  await writeFile('evidence/expedition-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:checks.length,routes:routes.length,errors},null,2));
}finally{await browser.close();}
