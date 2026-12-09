import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

await mkdir('evidence', {recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1,reducedMotion:'reduce'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const checks=[];
async function check(name,run){await run();checks.push(name);console.log(`PASS ${name}`);}
try {
  await page.goto('http://127.0.0.1:4173/?test=1&debug=0');
  await page.waitForFunction(()=>!!window.__neka);
  await check('初始画面与固定渲染可重复',async()=>{
    await page.evaluate(()=>window.__neka.render(0));
    await page.screenshot({path:'evidence/01-menu.png',animations:'disabled'});
    const first=await page.locator('#game').screenshot();
    await page.evaluate(()=>window.__neka.render(0));
    const second=await page.locator('#game').screenshot();
    assert.equal(createHash('sha256').update(first).digest('hex'),createHash('sha256').update(second).digest('hex'));
  });
  await check('开始与键鼠移动、跳跃、暂停',async()=>{
    await page.locator('#training-start').click();
    await page.evaluate(()=>window.__neka.clock(false));
    await page.keyboard.down('KeyD');await page.waitForTimeout(370);await page.keyboard.up('KeyD');
    let s=await page.evaluate(()=>window.__neka.snapshot());assert.ok(s.player.x>3.3);
    await page.keyboard.press('Space');await page.waitForTimeout(180);
    s=await page.evaluate(()=>window.__neka.snapshot());assert.ok(s.player.y>2);
    await page.keyboard.press('Escape');await page.waitForTimeout(50);
    const before=await page.evaluate(()=>({x:window.__neka.game.player.x,frame:window.__neka.game.frame}));
    await page.waitForTimeout(150);
    const after=await page.evaluate(()=>({x:window.__neka.game.player.x,frame:window.__neka.game.frame}));
    assert.deepEqual(after,before);assert.equal(await page.locator('#pause-dialog').isVisible(),true);
    await page.getByRole('button',{name:'继续 Esc'}).click();
    await page.evaluate(()=>window.__neka.clock(true));
  });
  await check('键盘反向翻滚取消攻击时，位移与角色朝向跟随输入且中途锁定',async()=>{
    for(const [key,opposite,dir] of [['KeyA','KeyD',-1],['KeyD','KeyA',1]]){
      await page.evaluate(dir=>{
        const t=window.__neka,g=t.game;t.input.clear();g.reset();g.enemies.forEach(e=>e.alive=false);
        g.player.x=20;g.player.dir=-dir;g.begin('heavy');g.player.action.t=33;
      },dir);
      await page.keyboard.down(key);await page.keyboard.down('ShiftLeft');
      const first=await page.evaluate(()=>{const t=window.__neka;t.game.tick(t.input.read());t.input.consume();t.render(0);return {x:t.game.player.x,dir:t.game.player.dir,action:t.game.player.action};});
      assert.equal(first.action.kind,'dodge');assert.equal(first.action.dir,dir);assert.equal(first.dir,dir);assert.ok((first.x-20)*dir>0);
      await page.keyboard.up(key);await page.keyboard.up('ShiftLeft');await page.keyboard.down(opposite);
      const second=await page.evaluate(()=>{const t=window.__neka;t.game.tick(t.input.read());t.input.consume();return {x:t.game.player.x,dir:t.game.player.dir};});
      assert.equal(second.dir,dir);assert.ok((second.x-first.x)*dir>0);
      await page.keyboard.up(opposite);
    }
    await page.evaluate(()=>{const t=window.__neka;t.input.clear();t.game.reset();t.render(0);});
  });
  await check('森林冒险主题、小地图与底部状态栏布局',async()=>{
    assert.equal(await page.title(),'林境远征 | 六层遗迹 Demo');
    assert.equal(await page.locator('#minimap').isVisible(),true);
    const map=await page.locator('#minimap').boundingBox(),stage=await page.locator('.stage').boundingBox();
    const vitals=await page.locator('.vitals').boundingBox(),abilities=await page.locator('.abilities').boundingBox();
    assert.ok(map.y<stage.y+stage.height*.2&&map.x<stage.x+stage.width*.2);
    assert.ok(vitals.y>stage.y+stage.height*.85&&abilities.x>stage.x+stage.width*.5);
    assert.ok(vitals.x+vitals.width<abilities.x,'状态条与技能格应分离');
    const colors=await page.evaluate(()=>{const c=document.querySelector('#game').getContext('2d');const data=c.getImageData(0,0,1536,768).data;let green=0,bright=0;for(let i=0;i<data.length;i+=4){const [r,g,b]=data.subarray(i,i+3);if(g>110&&g>r*1.1&&g>b*1.1)green++;if(r+g+b>400)bright++;}return {green,bright};});
    assert.ok(colors.green>50000&&colors.bright>200000,'场景需要明亮天空和大面积绿色森林');
  });
  await check('低等级武器命中闪亮，破盾显示可用窗口',async()=>{
    const result=await page.evaluate(()=>{
      const t=window.__neka,g=t.game;
      g.options.weaponLevel=15;g.reset();g.phase='combat';g.enemies.forEach(e=>e.ai=false);g.player.x=6.5;
      const c=document.getElementById('game').getContext('2d');
      const whites=()=>{const data=c.getImageData(320,570,180,160).data;let count=0;for(let i=0;i<data.length;i+=4)if(data[i]===255&&data[i+1]===253&&data[i+2]===242)count++;return count;};
      t.render(0);const before=whites();t.advance(6,{light:true});const during=whites(),hp=g.enemies[0].hp;
      return {before,during,hp};
    });
    assert.equal(result.hp,2,'闪亮对应一次有效命中');
    await page.screenshot({path:'evidence/08-hit-feedback.png',animations:'disabled'});
    assert.ok(result.during>600&&result.during>result.before,`后仰中的受击角色也必须大面积闪亮 ${JSON.stringify(result)}`);
    const after=await page.evaluate(()=>{window.__neka.advance(22);const data=document.getElementById('game').getContext('2d').getImageData(320,570,180,160).data;let count=0;for(let i=0;i<data.length;i+=4)if(data[i]===255&&data[i+1]===253&&data[i+2]===242)count++;return count;});
    assert.equal(after,result.before,'短暂闪亮结束后恢复敌人配色');
    const shield=await page.evaluate(()=>{
      const t=window.__neka,g=t.game;g.reset();g.phase='combat';g.enemies.forEach(e=>e.ai=false);g.player.x=15.4;
      t.advance(19,{heavy:true});const e=g.enemies[4];return {hp:e.hp,stun:e.stun,max:e.stunMax,shielded:g.shielded(e)};
    });
    assert.equal(shield.hp,3);assert.equal(shield.stun,90);assert.equal(shield.max,90);assert.equal(shield.shielded,false);
    await page.screenshot({path:'evidence/09-break-window.png',animations:'disabled'});
    await page.evaluate(()=>{const g=window.__neka.game;g.options.weaponLevel=20;g.reset();window.__neka.render(0);});
  });
  await check('鼠标按住不重复攻击',async()=>{
    await page.keyboard.press('KeyR');await page.waitForTimeout(50);
    await page.mouse.move(600,600);await page.mouse.down();
    await page.evaluate(()=>{const t=window.__neka;for(let i=0;i<60;i++)t.game.tick(t.input.read());});
    await page.mouse.up();const actions=await page.evaluate(()=>window.__neka.game.log.actions);assert.equal(actions.light1,1);
  });
  await check('暂停配置、单类训练、等级与强化',async()=>{
    await page.keyboard.press('Escape');
    await page.locator('#weapon-level').fill('15');await page.locator('#boon').selectOption('breaker');await page.locator('#training').selectOption('shield');
    await page.getByRole('button',{name:'应用配置并重开'}).click();
    const state=await page.evaluate(()=>({options:window.__neka.game.options,hp:window.__neka.game.enemies.filter(e=>e.alive).map(e=>e.hp)}));
    assert.equal(state.options.weaponLevel,15);assert.equal(state.options.boon,'breaker');assert.deepEqual(state.hp,[3,3]);
  });
  await check('指南可打开关闭，导出记录包含配置和尝试历史',async()=>{
    await page.keyboard.press('Tab');await page.waitForTimeout(50);assert.equal(await page.locator('#help-dialog').isVisible(),true);
    await page.getByRole('button',{name:'记住了'}).click();
    await page.keyboard.press('Escape');
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
    const file=await download.path();const data=JSON.parse(await readFile(file,'utf8'));
    const {version}=JSON.parse(await readFile('package.json','utf8'));
    assert.equal(data.version,version);assert.ok((await page.locator('.menu-version').textContent()).includes(version));
    assert.equal(data.stage,'W0');assert.ok(data.history.length>=2);assert.equal(data.current.config.weaponLevel,15);
    await writeFile('evidence/playtest-export.json',JSON.stringify(data,null,2));
    await page.locator('#weapon-level').fill('20');await page.locator('#boon').selectOption('base');await page.locator('#training').selectOption('all');
    await page.getByRole('button',{name:'应用配置并重开'}).click();
  });
  await check('固定帧的房间与战斗截图',async()=>{
    await page.evaluate(()=>{window.__neka.game.reset();window.__neka.render(0);document.getElementById('toast').classList.remove('show');});
    await page.screenshot({path:'evidence/02-room.png',animations:'disabled'});
    await page.evaluate(()=>{window.__neka.advance(52,{move:1});window.__neka.render(52);document.getElementById('toast').classList.remove('show');});
    await page.screenshot({path:'evidence/03-combat.png',animations:'disabled'});
    await page.evaluate(()=>{window.__neka.advance(120);window.__neka.render(172);});
    await page.screenshot({path:'evidence/04-later.png',animations:'disabled'});
  });
  await check('浏览器中的完整六敌通关与出口',async()=>{
    const result=await page.evaluate(async()=>{
      const {baselineRoute}=await import('/tests/route.mjs');const t=window.__neka;t.game.reset();
      const route=baselineRoute(t.game);t.render(449);
      return {success:route.success,frames:route.frames.length,log:t.game.log,phase:t.game.phase};
    });
    assert.equal(result.success,true);assert.equal(result.log.kills.length,6);assert.equal(result.phase,'clear');
    await page.screenshot({path:'evidence/06-clear.png',animations:'disabled'});
    await writeFile('evidence/baseline-route.json',JSON.stringify(result,null,2));
    await page.evaluate(()=>{const t=window.__neka;t.advance(120,{move:1});});
    assert.equal(await page.evaluate(()=>window.__neka.game.phase),'complete');
  });
  await check('模拟手柄可完成移动、跳跃与暂停输入',async()=>{
    await page.evaluate(()=>{
      const t=window.__neka;t.game.reset();
      window.testPad={id:'Synthetic standard gamepad',connected:true,axes:[1,0],buttons:Array.from({length:16},()=>({pressed:false}))};
      window.originalGetGamepads=navigator.getGamepads.bind(navigator);
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[window.testPad]});
      for(let i=0;i<10;i++)t.game.tick(t.input.read());
      window.testPad.buttons[0].pressed=true;t.game.tick(t.input.read());t.render(10);
    });
    const p=await page.evaluate(()=>window.__neka.snapshot().player);assert.ok(p.x>2.5&&p.y>1);
    await page.evaluate(()=>window.testPad.buttons[9].pressed=true);
    await page.waitForTimeout(60);assert.equal(await page.locator('#pause-dialog').isVisible(),true);
    await page.evaluate(()=>Object.defineProperty(navigator,'getGamepads',{configurable:true,value:window.originalGetGamepads}));
    await page.locator('#resume').click();
  });
  await check('实际渲染时钟下死亡后0.5秒内恢复可操作',async()=>{
    const start=await page.evaluate(()=>{
      const t=window.__neka;t.game.reset();t.game.phase='combat';t.game.player.guard=1;
      t.game.projectiles.push({id:t.game.id(),source:'enemy-3',owner:'enemy',x:2.4,y:1.9,vx:-12,vy:0,life:150});
      t.game.tick();t.render();const state={attempt:t.game.attempt,time:performance.now(),phase:t.game.phase,objective:document.getElementById('objective').textContent};t.clock(false);return state;
    });
    assert.equal(start.phase,'dead');
    assert.equal(start.objective,'势尽 · 即将重置房间');
    await page.waitForFunction(attempt=>window.__neka.game.attempt>attempt,start.attempt,{timeout:650,polling:'raf'});
    const result=await page.evaluate(()=>({time:performance.now(),phase:window.__neka.game.phase,guard:window.__neka.game.player.guard,arrows:window.__neka.game.projectiles.length}));
    assert.ok(result.time-start.time<500);assert.equal(result.phase,'observe');assert.equal(result.guard,2);assert.equal(result.arrows,0);
    await writeFile('evidence/retry-timing.json',JSON.stringify({elapsedMs:result.time-start.time,targetMs:500,passed:true},null,2));
    await page.evaluate(()=>window.__neka.clock(true));
  });
  await check('离开窗口后暂停，返回后可继续',async()=>{
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.waitForTimeout(60);
    assert.equal(await page.evaluate(()=>window.__neka.game.paused),true);
    await page.locator('#resume').click();
  });
  await check('较小桌面窗口无横向溢出',async()=>{
    await page.setViewportSize({width:1024,height:800});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.keyboard.press('Tab');await page.waitForTimeout(50);
    await page.screenshot({path:'evidence/05-guide-1024.png',animations:'disabled'});
    const box=await page.locator('.help-panel').boundingBox();const stage=await page.locator('.stage').boundingBox();
    assert.ok(box.y>=stage.y&&box.y+box.height<=stage.y+stage.height+1,'指南必须位于游戏区域内');
  });
  await check('1280×720 窗口的完整场景和指南均可见',async()=>{
    await page.setViewportSize({width:1280,height:720});
    const guide=await page.locator('.help-panel').boundingBox(),stage=await page.locator('.stage').boundingBox();
    assert.ok(guide.y>=stage.y&&guide.y+guide.height<=stage.y+stage.height+1);
    assert.ok(await page.evaluate(()=>document.querySelector('footer').getBoundingClientRect().bottom<=innerHeight));
    await page.screenshot({path:'evidence/07-guide-720.png',animations:'disabled'});
  });
  assert.deepEqual(errors,[]);
  const report={date:'2026-12-06',browser:await browser.version(),runtime:process.version,viewport:'1440×1000 / 1024×800 / 1280×720',passed:checks.length,checks,errors};
  await writeFile('evidence/browser-report.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}

