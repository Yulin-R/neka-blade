import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
const ready=async()=>{await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);await page.evaluate(()=>window.__neka.renderer.assetsReady);};
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
async function fixture(){await page.evaluate(()=>{const t=window.__neka;t.clock(true);t.input.clear();t.input.pause=false;Object.assign(t.game.options,{weapon:'rapier',quality:'common',room:{enemies:[['chaser',8.4,1],['chaser',6.2,1],['chaser',7.3,1]]}});t.game.reset();t.game.phase='combat';t.game.player.x=5;t.game.enemies.forEach(e=>{e.ai=false;e.hp=e.maxHp=10;});t.renderer.shake=false;t.render(0);});}
try{
  await ready();
  await check('新武器入口、旧收藏迁移和随机带出后解锁',async()=>{
    assert.equal(await page.locator('#weapon-select option').count(),6);
    await page.locator('#weapon-select').selectOption('rapier');assert.match(await page.locator('#weapon-light').textContent(),/0.05秒/);assert.match(await page.locator('#weapon-heavy').textContent(),/0.2秒.*4/);assert.match(await page.locator('#weapon-status').textContent(),/未解锁/);assert.equal(await page.locator('#start').isDisabled(),true);assert.equal(await page.locator('#training-start').isDisabled(),true);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1'))?.loadout?.weapon??'blade'),'blade');
    await page.locator('#weapon-select').selectOption('blade');assert.equal(await page.locator('#start').isDisabled(),false);
    await page.evaluate(()=>{Math.random=()=>.81;});await page.locator('#start').click();
    for(let room=0;room<3;room++){const out=await page.evaluate(async()=>{const t=window.__neka,g=t.game,{roomRoute}=await import('/tests/demo-route.mjs');const result=roomRoute(g);t.advance(1);for(let i=0;i<500&&t.game===g&&!g.paused;i++)t.advance(1,{move:1,jump:i%65===0});return {success:result.success,stage:t.session.run.stage};});assert.equal(out.success,true);}
    assert.match(await page.locator('#node-reward').textContent(),/风针细剑/);assert.match(await page.locator('#node-loot .loot-icon').textContent(),/➝/);
    await page.locator('#withdraw').click();await page.locator('#back-title').click();await page.locator('#camp-open').click();
    await page.locator('[data-weapon=rapier][data-quality=fine]').click();await page.locator('#camp-close').click();await ready();
    assert.equal(await page.locator('#weapon-select').inputValue(),'rapier');assert.match(await page.locator('#loadout-summary').textContent(),/精良风针细剑/);
  });
  await check('1280×720主菜单、营地的武器下拉框可见可操作',async()=>{
    await page.setViewportSize({width:1280,height:720});
    const bounds=await page.locator('#weapon-select').boundingBox();assert.ok(bounds&&bounds.y>=0&&bounds.y+bounds.height<=720);
    await page.screenshot({path:'evidence/rapier-menu-1280.png'});await page.locator('#camp-open').click();
    await page.locator('[data-weapon=rapier][data-quality=fine]').scrollIntoViewIfNeeded();assert.equal(await page.locator('[data-weapon=rapier][data-quality=fine]').isVisible(),true);
    await page.screenshot({path:'evidence/rapier-camp-1280.png'});await page.locator('#camp-close').click();await page.setViewportSize({width:1440,height:1000});
  });
  await page.locator('#training-start').click();
  await check('真实K键起手12帧、窄直刺贯穿多个同线敌人，HUD显示直刺',async()=>{
    await fixture();await page.keyboard.down('k');await page.waitForFunction(()=>window.__neka.input.read().heavy);
    await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());});await page.keyboard.up('k');await page.evaluate(()=>window.__neka.advance(11));
    assert.deepEqual(await page.evaluate(()=>window.__neka.game.enemies.map(e=>e.hp)),[10,10,10]);
    await page.evaluate(()=>window.__neka.advance(1));assert.deepEqual(await page.evaluate(()=>window.__neka.game.enemies.map(e=>e.hp)),[9,9,9]);
    assert.equal(await page.locator('#action-state').textContent(),'贯穿直刺');assert.match(await page.locator('.heavy-icon').evaluate(e=>e.nextElementSibling.textContent),/直刺/);
    await page.evaluate(()=>window.__neka.advance(8));assert.deepEqual(await page.evaluate(()=>window.__neka.game.enemies.map(e=>e.hp)),[9,9,9]);
    await page.screenshot({path:'evidence/rapier-thrust-room.png'});
  });
  await check('真实鼠标右键仅触发一次直刺，暂停冻结动作',async()=>{
    await fixture();const b=await page.locator('#game').boundingBox();await page.mouse.move(b.x+b.width*.4,b.y+b.height*.5);await page.mouse.down({button:'right'});
    await page.waitForFunction(()=>window.__neka.input.read().heavy);await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.game.paused=true;});
    await page.mouse.up({button:'right'});await page.evaluate(()=>window.__neka.advance(10));assert.equal(await page.evaluate(()=>window.__neka.game.player.action.t),0);
    await page.evaluate(()=>{const t=window.__neka;t.game.paused=false;t.advance(60);});assert.equal(await page.evaluate(()=>window.__neka.game.log.actions.heavy),1);
  });
  await check('三角色左右直刺关键帧、轻劈和跳劈绘制一致且无状态修改',async()=>{
    const png=await page.evaluate(async()=>{const {Game}=await import('/src/combat.js'),{heroPose,drawHero}=await import('/src/hero.js');
      const samples=[['idle',null,0],['light','light1',3],['air','air',4],['wind','heavy',11],['thrust','heavy',14],['recover','heavy',39]];
      const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=1080;const c=canvas.getContext('2d');c.imageSmoothingEnabled=false;c.fillStyle='#203d49';c.fillRect(0,0,1440,1080);
      let row=0;for(const character of ['wanderer','warden','mystic'])for(const dir of [1,-1]){for(const [col,[label,kind,t]]of samples.entries()){
        const g=new Game({weapon:'rapier',character}),p=g.player;p.dir=dir;if(kind){g.begin(kind);p.action.t=t;}if(kind==='air')p.grounded=false;
        const before=JSON.stringify(g),pose=heroPose(p,120);c.save();c.translate(col*240+(dir===1?67:173),row*180+145);c.scale(dir*2.6,2.6);drawHero(c,pose,kind==='heavy');c.restore();assertFinite(pose);
        if(JSON.stringify(g)!==before)throw Error('render mutated state');c.fillStyle='#eee6c9';c.font='12px monospace';c.fillText(character+' '+dir+' '+label,col*240+8,row*180+18);
      }row++;}function assertFinite(p){if(Object.values(p).some(v=>typeof v==='number'&&!Number.isFinite(v)))throw Error('non-finite pose');}return canvas.toDataURL().split(',')[1];
    });await writeFile('evidence/rapier-animation-sheet.png',Buffer.from(png,'base64'));
  });
  await check('细剑普通品质用正常战斗输入完成六层20场并带出600点',async()=>{
    await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('forestbound-collection-v1'));p.collection.rapier.common=100;p.loadout={character:'wanderer',weapon:'rapier',quality:'common'};localStorage.setItem('forestbound-collection-v1',JSON.stringify(p));});await ready();await page.locator('#start').click();
    let battles=0,nodes=0;
    for(let guard=0;guard<40;guard++){
      const stage=await page.evaluate(()=>window.__neka.session.run.stage);
      if(stage==='result')break;
      if(stage==='node'){nodes++;await page.locator('#continue-run').click();continue;}
      if(stage==='checkpoint'){await page.locator('#continue-run').click();continue;}
      const result=await page.evaluate(async()=>{const t=window.__neka,g=t.game,{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');const out=g.boss?bossRoute(g):roomRoute(g);t.advance(1);for(let i=0;i<500&&t.game===g&&!g.paused;i++)t.advance(1,{move:1,jump:i%65===0});return {success:out.success,stage:t.session.run.stage};});assert.equal(result.success,true);battles++;
    }
    const run=await page.evaluate(()=>window.__neka.session.run.report());assert.equal(run.stage,'result');assert.equal(run.result.kept,600);assert.equal(battles,20);assert.equal(nodes,6);
    await page.screenshot({path:'evidence/rapier-six-floor-victory.png'});
  });
  assert.deepEqual(errors,[]);
  await writeFile('evidence/rapier-browser-report.json',JSON.stringify({version:'0.5.1',checks,passed:checks.length,errors},null,2));
}finally{await browser.close();}
