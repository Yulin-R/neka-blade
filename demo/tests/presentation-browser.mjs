import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const before=process.argv.includes('--capture-before'),dir='evidence/design-'+(before?'before':'after');
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,reducedMotion:'reduce'}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
async function check(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
try{
  await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);
  await page.locator('#training-start').click();await page.evaluate(()=>window.__neka.renderer.assetsReady);
  const floors=await page.evaluate(async()=>{
    const {Game}=await import('/src/combat.js'),{FLOORS}=await import('/src/levels.js'),r=window.__neka.renderer;
    r.shake=false;return FLOORS.map((f,i)=>{const g=new Game({room:{floor:i+1,index:1,name:f.name,layout:'glade'}});g.frame=80;r.draw(g,80);return {floor:i+1,name:f.name,data:r.canvas.toDataURL()};});
  });
  for(const f of floors)await writeFile(`${dir}/floor-${f.floor}.png`,Buffer.from(f.data.split(',')[1],'base64'));
  const gallery=await page.evaluate(async floors=>{const sheet=document.createElement('canvas');sheet.width=1536;sheet.height=948;const c=sheet.getContext('2d');c.fillStyle='#203d49';c.fillRect(0,0,sheet.width,sheet.height);c.imageSmoothingEnabled=false;for(const [i,f]of floors.entries()){const im=new Image();im.src=f.data;await im.decode();const x=i%2*768,y=Math.floor(i/2)*316;c.drawImage(im,0,0,1536,768,x,y+24,768,288);c.fillStyle='#f1dba6';c.font='14px monospace';c.fillText('Floor '+f.floor,x+12,y+16);}return sheet.toDataURL();},floors);
  await writeFile(dir+'/floors.png',Buffer.from(gallery.split(',')[1],'base64'));
  await page.evaluate(()=>{window.__neka.game.frame=80;window.__neka.render(80);document.getElementById('toast').classList.remove('show');});
  await page.screenshot({path:dir+'/training.png'});
  if(!before){
    await check('两种近战武器六类动作交付起手、有效、收招和恢复四阶段',async()=>{
      const sheets=await page.evaluate(async()=>{const {Game}=await import('/src/combat.js'),{drawHero,heroPose}=await import('/src/hero.js');return ['blade','glaive'].map(weapon=>{const sheet=document.createElement('canvas');sheet.width=1280;sheet.height=1920;const c=sheet.getContext('2d');c.imageSmoothingEnabled=false;c.fillStyle='#203d49';c.fillRect(0,0,1280,1920);for(const [row,kind]of ['light1','light2','heavy','air','dodge','parry'].entries()){const g=new Game({weapon});g.begin(kind);const m=g.moves[kind],times=m.active?[m.start-1,m.start,m.start+m.active,m.end-1]:[0,4,10,m.end-1];for(const [col,t]of times.entries()){g.player.action.t=t;if(kind==='air')g.player.grounded=false;c.save();c.translate(col*320+150,row*320+200);c.scale(2,2);drawHero(c,heroPose(g.player,80),kind==='heavy');c.restore();c.fillStyle='#e6d5ad';c.font='12px monospace';c.fillText(weapon+' '+kind+' f'+t,col*320+8,row*320+18);c.fillText(['wind','active','recover','last'][col],col*320+8,row*320+34);}}return {weapon,data:sheet.toDataURL()};});});
      for(const s of sheets)await writeFile(dir+'/actions-'+s.weapon+'.png',Buffer.from(s.data.split(',')[1],'base64'));assert.equal(sheets.length,2);
    });
    await check('六层同一地形有六个独立地标，固定帧可重复且不改模拟',async()=>{
      assert.equal(new Set(floors.map(f=>createHash('sha256').update(f.data).digest('hex'))).size,6);
      const stable=await page.evaluate(async()=>{const {Game}=await import('/src/combat.js'),r=window.__neka.renderer,g=new Game({room:{floor:6,layout:'glade'}}),s=JSON.stringify(g);r.draw(g,1);const a=r.canvas.toDataURL();r.draw(g,999);return a===r.canvas.toDataURL()&&JSON.stringify(g)===s;});assert.ok(stable);
    });
    await check('整张战斗画面在命中停顿和暂停中冻结，恢复后继续',async()=>{
      const result=await page.evaluate(()=>{const t=window.__neka,g=t.game,r=t.renderer;g.reset();g.frame=80;g.begin('heavy');g.player.action.t=19;g.hitstop=2;r.draw(g,10);const first=r.canvas.toDataURL();g.tick();r.draw(g,200);const frozen=first===r.canvas.toDataURL();g.paused=true;g.tick({move:1});r.draw(g,400);const paused=first===r.canvas.toDataURL();g.paused=false;g.tick();g.tick();r.draw(g,600);return {frozen,paused,resumed:first!==r.canvas.toDataURL()};});assert.deepEqual(result,{frozen:true,paused:true,resumed:true});
    });
    await check('普通HUD收起调试文字，技能分别表达资源不足、冷却与动作限制',async()=>{
      await page.evaluate(()=>{const t=window.__neka,g=t.game;g.reset();g.player.focus=0;t.render();});
      assert.equal(await page.locator('#focus-ability').getAttribute('data-state'),'resource');assert.match(await page.locator('#focus-cd').textContent(),/专注不足/);
      assert.equal(await page.locator('#action-state').isVisible(),false);assert.equal(await page.locator('.level-info').isVisible(),false);
      await page.screenshot({path:dir+'/hud-resource.png'});
      await page.evaluate(()=>{const t=window.__neka,p=t.game.player;p.skillCds.focus=90;p.focusCd=90;t.render();});
      assert.equal(await page.locator('#focus-ability').getAttribute('data-state'),'cooldown');assert.match(await page.locator('#focus-cd').textContent(),/1.5/);
      await page.screenshot({path:dir+'/hud-cooldown.png'});
      await page.evaluate(()=>{const t=window.__neka,g=t.game;g.reset();g.begin('heavy');t.render();});
      assert.equal(await page.locator('#focus-ability').getAttribute('data-state'),'busy');
      await page.evaluate(()=>{const t=window.__neka,g=t.game;g.player.action=null;g.player.grounded=false;t.render();});
      assert.equal(await page.locator('#dodge-ability').getAttribute('data-state'),'airborne');
    });
    await check('1280×720技能格与清房条不遮出口和脚下落点',async()=>{
      await page.setViewportSize({width:1280,height:720});
      await page.evaluate(async()=>{const t=window.__neka,g=t.game,{baselineRoute}=await import('/tests/route.mjs');g.reset();if(!baselineRoute(g).success)throw Error('clear route failed');t.render(80);document.getElementById('toast').classList.remove('show');});
      const bounds=await page.evaluate(()=>{const s=document.querySelector('.stage').getBoundingClientRect(),c=document.getElementById('clear-card').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,clearBottom:(c.bottom-s.top)/s.height,slots:[...document.querySelectorAll('.abilities>div')].map(e=>{const b=e.getBoundingClientRect();return b.left>=s.left&&b.right<=s.right&&b.bottom<=s.bottom;})};});
      assert.equal(bounds.overflow,false);assert.ok(bounds.clearBottom<.6);assert.ok(bounds.slots.every(Boolean));await page.screenshot({path:dir+'/clear-720.png'});
      // Explicit UI fixture: six distinct collection rows exercise the largest result panel.
      await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);await page.locator('#start').click();
      await page.evaluate(()=>{const t=window.__neka,r=t.session.run;r.floor=6;r.pending=[['blade','common'],['blade','fine'],['glaive','common'],['glaive','rare'],['bow','common'],['staff','common']].map(([weapon,quality],i)=>({id:'visual-'+i,floor:i+1,weapon,quality,amount:100}));r.stage='boss-exit';r.advance();t.advance(1);document.querySelector('.result-panel').scrollTop=0;});
      assert.equal(await page.locator('#result-unlocks article').count(),6);await page.screenshot({path:dir+'/result-six-rewards-fixture-720.png'});
      for(const id of ['back-title','result-export']){await page.locator('#'+id).scrollIntoViewIfNeeded();assert.ok(await page.locator('#'+id).evaluate(e=>{const b=e.getBoundingClientRect(),p=e.closest('.dialog').getBoundingClientRect();return b.top>=p.top&&b.bottom<=p.bottom;}));}
    });
  }
  assert.deepEqual(errors,[]);const report={mode:before?'baseline fixtures':'presentation acceptance fixtures',browser:browser.version(),runtime:process.version,viewport:'1440×1000 / 1280×720',floorHashes:floors.map(f=>({floor:f.floor,hash:createHash('sha256').update(f.data).digest('hex')})),checks,passed:checks.length,errors};
  await writeFile(dir+'/presentation-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
