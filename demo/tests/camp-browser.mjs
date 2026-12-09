import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,reducedMotion:'reduce'});
const checks=[],errors=[],routes=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const check=async(name,fn)=>{await fn();checks.push(name);console.log(`PASS ${name}`);};
const ready=async()=>{await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);};
async function clearBattle(){
  const result=await page.evaluate(async()=>{const t=window.__neka,g=t.game,{roomRoute,bossRoute}=await import('/tests/demo-route.mjs');const out=g.boss?bossRoute(g):roomRoute(g);t.advance(1);
    for(let i=0;i<500&&t.game===g&&!g.paused;i++)t.advance(1,{move:1,jump:i%65===0});return {success:out.success,frames:out.frames.length,weapon:g.player.weapon,character:g.player.character,room:t.session.run.roomId,hits:g.log.hits.length};});
  assert.equal(result.success,true,JSON.stringify(result));routes.push(result);
}
async function allGear(){await page.evaluate(async()=>{const {defaultProfile}=await import('/src/progression.js'),p=defaultProfile();for(const w of Object.keys(p.collection))for(const q of Object.keys(p.collection[w]))p.collection[w][q]=100;localStorage.setItem('forestbound-collection-v1',JSON.stringify(p));});await ready();}
try{
  await ready();await page.evaluate(()=>localStorage.setItem('forestbound-collection-v1',JSON.stringify({version:1,glaivePoints:1150})));await ready();
  await check('旧1150点长刀迁移到营地，初始巡行刀1件，刷新无损且不重复补发',async()=>{
    assert.match(await page.locator('#collection-title').textContent(),/巡行刀 ×1.*坠星长刀 ×11/);await page.locator('#camp-open').click();
    assert.match(await page.locator('[data-weapon=glaive][data-quality=common]').textContent(),/普通 ×11.*50[/]100/);
    await page.screenshot({path:'evidence/camp-migration.png'});await page.locator('#camp-close').click();await ready();
    const p=await page.evaluate(()=>JSON.parse(localStorage.getItem('forestbound-collection-v1')));assert.equal(p.version,2);assert.equal(p.collection.glaive.common,1150);assert.equal(p.collection.blade.common,100);
  });
  await check('三角色切换、技能去重换位、天赋前置与重置、整备存档刷新保持',async()=>{
    await page.locator('#camp-open').click();await page.locator('[data-character=warden]').click();
    assert.equal(await page.locator('#talent-points').textContent(),'可用 3 点');assert.equal(await page.locator('[data-talent=mastery]').isDisabled(),true);
    await page.locator('[data-talent=stride]').click();await page.locator('[data-talent=endurance]').click();assert.match(await page.locator('#talent-points').textContent(),/1 点/);
    await page.locator('#talent-reset').click();assert.match(await page.locator('#talent-points').textContent(),/3 点/);
    await page.locator('[data-talent=flow]').click();await page.locator('[data-talent=stride]').click();await page.locator('[data-talent=endurance]').click();
    await page.locator('#skill-slot-0').selectOption('tremor');assert.equal(await page.locator('#skill-slot-1').inputValue(),'bulwark');
    await page.screenshot({path:'evidence/camp-warden.png'});await page.locator('#camp-close').click();await ready();await page.locator('#start').click();
    const out=await page.evaluate(()=>{const t=window.__neka;t.advance(1);return {p:t.game.player,skills:t.game.build.skills};});assert.equal(out.p.character,'warden');assert.equal(out.p.maxGuard,4);assert.equal(out.p.focus,60);assert.deepEqual(out.skills,['tremor','bulwark']);
    assert.equal(await page.locator('#guard-slots i').count(),4);assert.match(await page.locator('#character-name').textContent(),/林卫/);
    await page.keyboard.press('Escape');assert.equal(await page.locator('#camp-dialog').isVisible(),false);assert.equal(await page.locator('#dungeon-level').isDisabled(),true);
  });
  await check('首层真实清房抽到巡行刀，重复推进不重抽，撤离后数量增长并保留旧长刀',async()=>{
    await ready();await page.locator('#camp-open').click();await page.locator('[data-character=wanderer]').click();await page.locator('#camp-close').click();
    await page.evaluate(()=>{Math.random=()=>0;});await page.locator('#start').click();for(let i=0;i<3;i++)await clearBattle();
    assert.match(await page.locator('#node-reward').textContent(),/普通.*巡行刀/);assert.equal(await page.locator('#node-loot').isVisible(),true);
    const pending=await page.evaluate(()=>{const t=window.__neka;t.session.run.advance();t.session.run.advance();return t.session.run.report().pending;});assert.equal(pending.length,1);
    await page.screenshot({path:'evidence/camp-random-loot.png'});await page.locator('#withdraw').click();
    assert.match(await page.locator('#result-collection').textContent(),/巡行刀 [+]100点.*天赋点 [+]1/);await page.locator('#back-title').click();assert.match(await page.locator('#collection-title').textContent(),/巡行刀 ×2.*坠星长刀 ×11/);
    await ready();assert.match(await page.locator('#collection-title').textContent(),/巡行刀 ×2.*坠星长刀 ×11/);
  });
  await check('四武器品质可装备，真实键盘W瞄准／J射击和E／F技能进入模拟，HUD匹配',async()=>{
    await allGear();await page.locator('#camp-open').click();await page.locator('[data-character=mystic]').click();await page.locator('[data-weapon=bow][data-quality=rare]').click();
    await page.locator('#skill-slot-0').selectOption('frost');await page.locator('#camp-close').click();await page.locator('#start').click();
    await page.keyboard.down('KeyW');await page.keyboard.down('KeyJ');await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.input.consume();});await page.keyboard.up('KeyW');await page.keyboard.up('KeyJ');
    await page.evaluate(()=>window.__neka.advance(12,{aim:1}));assert.ok(await page.evaluate(()=>window.__neka.game.projectiles.some(p=>p.owner==='player'&&p.vy>0)));
    await page.evaluate(()=>window.__neka.advance(20));await page.keyboard.down('KeyE');await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.input.consume();});await page.keyboard.up('KeyE');
    assert.equal(await page.evaluate(()=>window.__neka.game.player.slow),90);assert.equal(await page.locator('#skill1-name').textContent(),'霜时');
    await page.keyboard.down('KeyF');await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.input.consume();});await page.keyboard.up('KeyF');
    assert.equal(await page.evaluate(()=>window.__neka.game.log.actions.starburst||0),0);assert.match(await page.locator('#skill2-cd').textContent(),/专注不足/);
    await page.screenshot({path:'evidence/camp-ranged-hud.png'});await page.evaluate(()=>window.__neka.advance(7));
    await page.keyboard.press('Escape');await page.locator('#pause-dialog').waitFor({state:'visible'});await page.locator('#dev-mode').check();await page.locator('#resume').click();
    await page.evaluate(()=>window.__neka.advance(1));await page.keyboard.down('KeyF');await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.input.consume();});await page.keyboard.up('KeyF');

    assert.equal(await page.evaluate(()=>window.__neka.game.log.actions.starburst),1);assert.equal(await page.evaluate(()=>window.__neka.game.player.focus),100);assert.equal(await page.evaluate(()=>window.__neka.game.player.skillCds.starburst),0);
  });
  await check('双远程武器在普通模式通过完整六层，包含两首领和随机品质奖励存档',async()=>{
    for(const weapon of ['bow','staff']){await allGear();await page.locator('#weapon-select').selectOption(weapon);await page.evaluate(()=>{let seed=19;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});await page.locator('#start').click();
      for(let floor=1;floor<=6;floor++){for(let n=0;n<3;n++)await clearBattle();assert.equal(await page.locator('#node-loot').isVisible(),true);await page.locator('#continue-run').click();if(floor===3||floor===6){await clearBattle();if(floor===3)await page.locator('#continue-run').click();}}
      const r=await page.evaluate(()=>window.__neka.session.run.report());assert.equal(r.result.outcome,'victory');assert.equal(r.result.kept,600);assert.equal(r.settled.length,6);assert.equal(r.result.talentPoints,6);assert.equal(r.profile.characters.wanderer.points,9);assert.equal(r.claimedRooms.length,20);
      if(weapon==='staff'){await page.screenshot({path:'evidence/camp-staff-victory.png'});const download=page.waitForEvent('download');await page.locator('#result-export').click();await(await download).saveAs('evidence/camp-expedition-export.json');}
    }
  });
  await check('1280×720营地可滚动触达全部天赋、品质和返回；技能与人物画面固定可重现',async()=>{
    await allGear();await page.setViewportSize({width:1280,height:720});await page.locator('#camp-open').click();
    const panel=await page.locator('.camp-panel').boundingBox(),stage=await page.locator('.stage').boundingBox();assert.ok(panel.y>=stage.y&&panel.y+panel.height<=stage.y+stage.height+1);
    await page.locator('[data-character=mystic]').click();await page.screenshot({path:'evidence/camp-small-top.png'});await page.locator('[data-weapon=staff][data-quality=epic]').scrollIntoViewIfNeeded();await page.locator('[data-weapon=staff][data-quality=epic]').click();await page.screenshot({path:'evidence/camp-small-armory.png'});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.locator('#camp-close').scrollIntoViewIfNeeded();await page.keyboard.press('Escape');await page.locator('#menu').waitFor({state:'visible'});
    await page.evaluate(()=>window.__neka.render(12));const a=await page.locator('#game').screenshot();await page.evaluate(()=>window.__neka.render(12));const b=await page.locator('#game').screenshot();assert.equal(createHash('sha256').update(a).digest('hex'),createHash('sha256').update(b).digest('hex'));
  });
  await check('三人物六武器关键姿态与九技能效果截图，不修改模拟且重复帧一致',async()=>{
    await page.setViewportSize({width:1440,height:1000});
    const data=await page.evaluate(async()=>{const {Game}=await import('/src/combat.js'),{CHARACTERS}=await import('/src/characters.js'),{WEAPONS}=await import('/src/weapons.js'),t=window.__neka,r=t.renderer;r.shake=false;
      const out=document.createElement('canvas');out.width=1536;out.height=1512;const c=out.getContext('2d');c.imageSmoothingEnabled=false;let count=0;
      for(const character of Object.keys(CHARACTERS))for(const weapon of Object.keys(WEAPONS)){const g=new Game({character,weapon});g.player.x=11;g.player.y=3.5;g.begin('heavy');g.player.action.t=g.moves.heavy.start-1;
        const before=JSON.stringify(g);r.draw(g,40);const first=r.canvas.toDataURL();r.draw(g,40);if(first!==r.canvas.toDataURL()||before!==JSON.stringify(g))throw Error('visual mutated state');const x=count%4*384,y=Math.floor(count/4)*216;c.drawImage(r.canvas,x,y,384,216);c.fillStyle='#f5e6bb';c.font='12px monospace';c.fillText(CHARACTERS[character].name+' / '+WEAPONS[weapon].name,x+10,y+18);count++;}
      for(const [character,ch]of Object.entries(CHARACTERS))for(const skill of ch.skills){const g=new Game({character,characterConfig:{skills:[skill,ch.skills.find(s=>s!==skill)]}});g.player.x=10;g.player.focus=100;g.player.guard=1;g.tick({focus:true});r.draw(g,0);const x=count%4*384,y=Math.floor(count/4)*216;c.drawImage(r.canvas,x,y,384,216);c.fillStyle='#f5e6bb';c.font='12px monospace';c.fillText(skill,x+10,y+18);count++;}
      const keys=document.createElement('canvas');keys.width=1536;keys.height=432;const kc=keys.getContext('2d');kc.imageSmoothingEnabled=false;let index=0;
      for(const weapon of ['bow','staff']){const g=new Game({weapon,character:'mystic'});g.player.x=12;g.player.y=3.5;g.begin('heavy');for(const frame of [0,g.moves.heavy.start-1,g.moves.heavy.start,g.moves.heavy.end-1]){g.player.action.t=frame;const before=JSON.stringify(g);r.draw(g,0);const first=r.canvas.toDataURL();r.draw(g,0);if(first!==r.canvas.toDataURL()||before!==JSON.stringify(g))throw Error('ranged keyframe changed');const x=index%4*384,y=Math.floor(index/4)*216;kc.drawImage(r.canvas,x,y,384,216);kc.fillStyle='#fff1bc';kc.font='12px monospace';kc.fillText(weapon+' heavy f'+frame,x+10,y+18);index++;}}
      t.render(0);return {png:out.toDataURL().split(',')[1],keys:keys.toDataURL().split(',')[1],count,keyframes:index};});assert.equal(data.count,27);assert.equal(data.keyframes,8);await writeFile('evidence/camp-characters-skills.png',Buffer.from(data.png,'base64'));await writeFile('evidence/camp-ranged-keyframes.png',Buffer.from(data.keys,'base64'));
  });
  assert.deepEqual(errors,[]);await writeFile('evidence/camp-browser-report.json',JSON.stringify({date:'2026-12-07',browser:browser.version(),runtime:process.version,passed:checks.length,checks,routes,errors},null,2));console.log(JSON.stringify({passed:checks.length,routes:routes.length,errors}));
}finally{await browser.close();}
