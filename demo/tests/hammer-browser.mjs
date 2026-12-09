import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:1440,height:1000}}),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
const ready=async()=>{await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);await page.evaluate(()=>window.__neka.renderer.assetsReady);};
const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
async function fixture(enemies=[['shield',7,1]],weapon='hammer'){await page.evaluate(({enemies,weapon})=>{const t=window.__neka;t.clock(true);t.input.clear();t.input.pause=false;Object.assign(t.game.options,{weapon,quality:'common',room:{enemies}});t.game.reset();t.game.phase='combat';t.game.player.x=5;t.game.enemies.forEach(e=>{e.ai=false;e.hp=e.maxHp=3;});t.renderer.shake=false;t.render(0);},{enemies,weapon});}
async function press(key){await page.keyboard.down(key);await page.waitForFunction(key=>window.__neka.input.read()[key],key==='j'?'light':'heavy');await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());});await page.keyboard.up(key);}
async function clearBattle(){const result=await page.evaluate(async()=>{const t=window.__neka,g=t.game,{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');const out=g.boss?bossRoute(g):roomRoute(g);t.advance(1);for(let i=0;i<500&&t.game===g&&!g.paused;i++)t.advance(1,{move:1,jump:i%65===0});return {success:out.success,stage:t.session.run.stage};});assert.equal(result.success,true);}
try{
  await ready();
  await check('六武器下拉框、新锤锁定介绍与细剑40帧4.6距离说明',async()=>{
    assert.equal(await page.locator('#weapon-select option').count(),6);await page.locator('#weapon-select').selectOption('hammer');assert.match(await page.locator('#weapon-heavy').textContent(),/一击破盾并击杀盾卫.*总时长1.4秒/);assert.match(await page.locator('#weapon-light').textContent(),/0.25秒/);assert.match(await page.locator('#weapon-boss').textContent(),/4/);assert.equal(await page.locator('#start').isDisabled(),true);
    await page.locator('#weapon-select').selectOption('rapier');assert.match(await page.locator('#weapon-heavy').textContent(),/无额外上限.*总时长0.67秒.*4.6/);
  });
  await check('正常清房随机获得重锤，撤离解锁稀有品质并存档装备',async()=>{
    await page.locator('#weapon-select').selectOption('blade');await page.evaluate(()=>{Math.random=()=>.9;});await page.locator('#start').click();for(let i=0;i<3;i++)await clearBattle();assert.match(await page.locator('#node-reward').textContent(),/稀有.*裂岩重锤/);assert.equal(await page.locator('#node-loot .loot-icon').textContent(),'⚒');await page.locator('#withdraw').click();await page.locator('#back-title').click();await page.locator('#weapon-select').selectOption('hammer');await ready();assert.equal(await page.locator('#weapon-select').inputValue(),'hammer');assert.match(await page.locator('#weapon-status').textContent(),/稀有.*1.35/);
  });
  await check('1440、1280、1024窗口武器说明无横向溢出，营地可触达重锤',async()=>{
    for(const [width,height]of [[1440,1000],[1280,720],[1024,768]]){await page.setViewportSize({width,height});await page.locator('#weapon-select').scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.menu-copy').scrollWidth<=document.querySelector('.menu-copy').clientWidth),true);await page.screenshot({path:'evidence/hammer-menu-'+width+'.png'});}
    await page.locator('#camp-open').click();await page.locator('[data-weapon=hammer][data-quality=rare]').scrollIntoViewIfNeeded();assert.equal(await page.locator('[data-weapon=hammer][data-quality=rare]').isDisabled(),false);await page.screenshot({path:'evidence/hammer-camp.png'});await page.locator('#camp-close').click();await page.setViewportSize({width:1440,height:1000});
  });
  await page.locator('#training-start').click();
  await check('真实J键15帧破盾不扣本体血，真实K键40帧击杀并只记一次',async()=>{
    await fixture();await press('j');await page.evaluate(()=>window.__neka.advance(14));assert.equal(await page.evaluate(()=>window.__neka.game.enemies[0].stun),0);await page.evaluate(()=>window.__neka.advance(1));assert.equal(await page.evaluate(()=>window.__neka.game.enemies[0].hp),3);assert.equal(await page.evaluate(()=>window.__neka.game.enemies[0].stun),90);
    await fixture();await press('k');await page.evaluate(()=>window.__neka.advance(39));assert.equal(await page.evaluate(()=>window.__neka.game.enemies[0].alive),true);assert.equal(await page.locator('#action-state').textContent(),'碎盾重砸');await page.evaluate(()=>window.__neka.advance(1));assert.equal(await page.evaluate(()=>window.__neka.game.enemies[0].alive),false);await page.evaluate(()=>window.__neka.advance(20));assert.equal(await page.evaluate(()=>window.__neka.game.log.kills.length),1);await page.screenshot({path:'evidence/hammer-smash-room.png'});
  });
  await check('真实右键只触发一次、暂停冻结；对首领普通品质伤害4',async()=>{
    await fixture();const b=await page.locator('#game').boundingBox();await page.mouse.move(b.x+b.width*.4,b.y+b.height*.5);await page.mouse.down({button:'right'});await page.waitForFunction(()=>window.__neka.input.read().heavy);await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.game.paused=true;t.advance(10);});assert.equal(await page.evaluate(()=>window.__neka.game.player.action.t),0);await page.mouse.up({button:'right'});await page.evaluate(()=>{const t=window.__neka;t.game.paused=false;t.advance(100);});assert.equal(await page.evaluate(()=>window.__neka.game.log.actions.heavy),1);
    await page.evaluate(()=>{const t=window.__neka;Object.assign(t.game.options,{weapon:'hammer',quality:'common',room:{boss:3}});t.game.reset();t.game.phase='combat';t.game.player.x=20;t.game.boss.x=23;t.game.boss.ai=false;t.input.clear();});await press('k');await page.evaluate(()=>window.__neka.advance(40));assert.equal(await page.evaluate(()=>window.__neka.game.boss.hp),14);
  });
  await check('三角色左右重锤及加长细剑关键帧绘制不改状态',async()=>{
    const sheets=await page.evaluate(async()=>{const {Game}=await import('/src/combat.js'),{heroPose,drawHero}=await import('/src/hero.js');const shots=[];
      for(const weapon of ['hammer','rapier']){const canvas=document.createElement('canvas');canvas.width=1560;canvas.height=1440;const c=canvas.getContext('2d');c.fillStyle='#203d49';c.fillRect(0,0,1560,1440);c.imageSmoothingEnabled=false;let row=0;
        for(const character of ['wanderer','warden','mystic'])for(const dir of [1,-1]){const g=new Game({weapon,character});g.player.dir=dir;const m=g.moves;const samples=[['idle',null,0],['light','light1',m.light1.start],['air','air',m.air.start],['wind','heavy',m.heavy.start-1],['active','heavy',m.heavy.start+m.heavy.active-1],['recover','heavy',m.heavy.end-1]];
          for(const [col,[label,kind,t]]of samples.entries()){g.player.action=null;g.player.grounded=kind!=='air';if(kind){g.begin(kind);g.player.action.t=t;}const before=JSON.stringify(g),pose=heroPose(g.player,120);c.save();c.translate(col*260+(dir===1?65:195),row*240+210);c.scale(dir*2.4,2.4);drawHero(c,pose,kind==='heavy');c.restore();if(JSON.stringify(g)!==before)throw Error('render mutated state');c.fillStyle='#eee6c9';c.font='12px monospace';c.fillText(character+' '+dir+' '+label,col*260+8,row*240+18);}row++;}
        shots.push({weapon,png:canvas.toDataURL().split(',')[1]});}return shots;});
    for(const s of sheets)await writeFile('evidence/hammer-'+s.weapon+'-animation.png',Buffer.from(s.png,'base64'));
  });
  await check('重锤普通品质正常输入完成六层20场、6节点并带出600点',async()=>{
    await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('forestbound-collection-v1'));p.collection.hammer.common=100;p.loadout={character:'wanderer',weapon:'hammer',quality:'common'};localStorage.setItem('forestbound-collection-v1',JSON.stringify(p));});await ready();await page.locator('#start').click();let battles=0,nodes=0;
    for(let i=0;i<40;i++){const stage=await page.evaluate(()=>window.__neka.session.run.stage);if(stage==='result')break;if(stage==='node'){nodes++;await page.locator('#continue-run').click();continue;}if(stage==='checkpoint'){await page.locator('#continue-run').click();continue;}await clearBattle();battles++;}
    const r=await page.evaluate(()=>window.__neka.session.run.report());assert.equal(r.stage,'result');assert.equal(r.result.kept,600);assert.equal(battles,20);assert.equal(nodes,6);await page.screenshot({path:'evidence/hammer-six-floor-victory.png'});
  });
  assert.deepEqual(errors,[]);await writeFile('evidence/hammer-browser-report.json',JSON.stringify({version:'0.5.1',checks,passed:checks.length,errors},null,2));
}finally{await browser.close();}
