import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';

const dir='evidence/design-after';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1,reducedMotion:'reduce',recordVideo:{dir:dir+'/video',size:{width:1280,height:720}}});
const page=await context.newPage(),errors=[],checks=[],runs=[];
page.on('pageerror',e=>errors.push(e.message));
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
async function capture(name){await page.screenshot({path:dir+'/'+name+'.png'});}
async function recordDwell(start,mapOpen=false){await page.evaluate(({seconds,mapOpen})=>window.__neka.session.recordTime(seconds,{mapOpen}),{seconds:(Date.now()-start)/1000,mapOpen});}
async function battle(record=true){
  const route=await page.evaluate(async()=>{const {Game}=await import('/src/combat.js'),{roomRoute,bossRoute}=await import('/tests/demo-route.mjs'),g=window.__neka.game,plan=new Game({...g.options,debug:null});const out=plan.boss?bossRoute(plan):roomRoute(plan);return {success:out.success,frames:out.frames,room:window.__neka.session.battleId};});
  assert.ok(route.success,'ordinary-input plan '+route.room);
  const out=await page.evaluate(async({frames,record})=>{
    const t=window.__neka,g=t.game,shots=[];let warning=false;
    for(let i=0;i<frames.length;i++){
      t.session.recordTime(1/60);t.advance(1,frames[i]);
      if(g.boss&&!warning&&g.boss.state==='attack'&&g.boss.t>=g.boss.move.lock&&g.boss.t<g.boss.move.start){warning=true;shots.push({name:'boss-'+g.options.room.floor+'-warning',data:t.renderer.canvas.toDataURL()});}
      if(record&&i%6===0)await new Promise(requestAnimationFrame);
    }
    const result={room:t.session.battleId,phase:g.phase,cleared:g.enemies.every(e=>!e.alive),hits:g.log.hits.length,frames:frames.length,debugUsed:g.log.debugUsed,shots};
    for(let i=0;i<500&&t.game===g&&!g.paused;i++){t.session.recordTime(1/60);t.advance(1,{move:1,jump:i%65===0});if(record&&i%6===0)await new Promise(requestAnimationFrame);}
    return result;
  },{frames:route.frames,record});
  assert.ok(out.cleared,'replay '+route.room);assert.equal(out.debugUsed,false);
  for(const s of out.shots)await writeFile(dir+'/'+s.name+'.png',Buffer.from(s.data.split(',')[1],'base64'));
  delete out.shots;return out;
}
async function fullRun(weapon){
  const route=[];
  for(let floor=1;floor<=6;floor++){
    for(let room=1;room<=3;room++)route.push(await battle());
    assert.ok(await page.locator('#node-dialog').isVisible());
    const nodeStart=Date.now();
    if(floor===1){assert.match(await page.locator('#node-progress').textContent(),/若全额带出.*不会自动结算/);await capture(weapon+'-node-720');
      const dimensions=await page.locator('.node-panel').evaluate(e=>({scroll:e.scrollHeight>e.clientHeight+1,inside:e.getBoundingClientRect().bottom<=document.querySelector('.stage').getBoundingClientRect().bottom}));assert.ok(dimensions.inside);assert.equal(dimensions.scroll,false);
    }
    await page.waitForTimeout(120);await recordDwell(nodeStart);await page.locator('#continue-run').click();
    if(floor===3||floor===6){route.push(await battle());if(floor===3)await page.locator('#continue-run').click();}
  }
  const report=await page.evaluate(()=>window.__neka.session.report());
  assert.equal(report.ledger.result.outcome,'victory');assert.equal(report.ledger.result.kept,600);assert.equal(report.pace.rooms.length,20);assert.equal(report.ledger.claimedNodes.length,6);
  assert.ok(report.pace.seconds.combat>0&&report.pace.seconds.boss>0&&report.pace.seconds.preparation>0&&report.pace.seconds.exit>0);
  assert.equal(report.ledger.deaths.length,0);await capture(weapon+'-victory-720');
  await writeFile(dir+'/'+weapon+'-journey.json',JSON.stringify({sampling:'Battle pace is deterministic 60 Hz input duration, video advances six simulation ticks per displayed frame. UI dwell is automation elapsed time; not human playtest.',route,report},null,2));runs.push({weapon,rooms:route.length,kept:600,hits:route.reduce((n,r)=>n+r.hits,0),activeSeconds:report.pace.activeSeconds});
}
try{
  await page.addInitScript(()=>{let n=0;Math.random=()=>n++%2===0?.32:.3;});
  await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);
  await page.locator('#camp-open').click();await capture('camp-720');await page.locator('#camp-close').click();
  await page.locator('#start').click();
  await page.evaluate(()=>{const label=document.createElement('div');label.textContent='自动输入路线 · 每画面6逻辑帧 · debug=0';label.style.cssText='position:fixed;bottom:2px;left:8px;font:10px monospace;color:#dfdbb4;z-index:100;pointer-events:none';document.body.append(label);});
  const mapStart=Date.now();await page.locator('#map-button').click();await page.waitForTimeout(180);await capture('map-720');await recordDwell(mapStart,true);await page.locator('#map-close').click();
  await check('巡行刀实际输入通过六层，六份奖励带出后首次解锁林弦弓',async()=>{
    await fullRun('blade');assert.match(await page.locator('#result-unlocks').textContent(),/新解锁.*林弦弓.*600/);assert.equal(await page.locator('#result-unlocks article').count(),1);
    await page.locator('#back-title').click();await page.locator('#weapon-select').selectOption('bow');assert.equal(await page.locator('#start').isDisabled(),false);
  });
  await check('下一趟从营地装备新弓，第二种定位完整六层，重复收藏合并展示',async()=>{
    await page.locator('#weapon-select').selectOption('bow');await page.locator('#start').click();assert.equal(await page.evaluate(()=>window.__neka.game.player.weapon),'bow');
    await fullRun('bow');assert.match(await page.locator('#result-unlocks').textContent(),/重复收藏.*林弦弓/);assert.doesNotMatch(await page.locator('#result-unlocks').textContent(),/新解锁/);
  });
  await check('普通第2层失败实际保留60点，未满100仍锁定，显示下一件差40点',async()=>{
    await page.locator('#back-title').click();await page.evaluate(()=>{Math.random=()=>.2;});await page.locator('#weapon-select').selectOption('blade');await page.locator('#start').click();
    for(let n=0;n<3;n++)await battle(false);await page.locator('#continue-run').click();
    for(let n=1;n<=3;n++){await page.keyboard.press('KeyR');await page.waitForFunction(n=>window.__neka.session.run.deaths.length===n,n);}
    assert.equal(await page.evaluate(()=>window.__neka.session.run.result.kept),60);assert.match(await page.locator('#result-unlocks').textContent(),/收集中.*坠星长刀.*60.*还差 40/);await capture('partial-collection-720');
    await page.locator('#back-title').click();await page.locator('#weapon-select').selectOption('glaive');assert.equal(await page.locator('#start').isDisabled(),true);await page.locator('#weapon-select').selectOption('blade');
  });
  await check('实时时钟分开记录地图/暂停，JSON导出带节奏字段且不修改存档结构',async()=>{
    await page.locator('#start').click();await page.evaluate(()=>window.__neka.clock(false));await page.waitForTimeout(180);
    await page.locator('#map-button').click();await page.waitForTimeout(180);await page.locator('#map-close').click();
    await page.keyboard.press('Escape');await page.waitForTimeout(180);
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);await download.saveAs(dir+'/realtime-pace-export.json');
    const pace=await page.evaluate(()=>window.__neka.session.report().pace);assert.ok(pace.seconds.exploration>.08&&pace.seconds.map>.08&&pace.seconds.pause>.08);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')).version),2);await page.evaluate(()=>window.__neka.clock(true));
  });
  assert.deepEqual(errors,[]);
}finally{
  const video=page.video();await context.close();if(video)await video.saveAs(dir+'/journey-input-replay.webm');await browser.close();
  await writeFile(dir+'/journey-report.json',JSON.stringify({browser:browser.version(),runtime:process.version,viewport:'1280×720',sampling:'Accelerated automatic input routes, not human playtest results',passed:checks.length,checks,runs,errors},null,2));
}
