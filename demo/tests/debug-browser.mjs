import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1}),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const check=async(name,fn)=>{await fn();checks.push(name);console.log(`PASS ${name}`);};
try{
  await page.goto('http://127.0.0.1:4173/?test=1');await page.waitForFunction(()=>window.__neka);await page.locator('#start').click();
  await page.keyboard.press('Escape');
  if(process.argv.includes('--before')){await page.screenshot({path:'evidence/debug-before-pause.png'});}
  else{
    await check('代码默认开启调试、无敌、无限专注、无冷却与判定显示',async()=>{
      for(const id of ['dev-mode','dev-invincible','dev-focus','dev-cooldowns','debug'])assert.equal(await page.locator('#'+id).isChecked(),true);
      assert.equal(await page.evaluate(()=>window.__neka.game.player.focus),100);
      await page.screenshot({path:'evidence/debug-after-pause.png'});
      await page.locator('#resume').click();assert.match(await page.locator('#debug-mode-badge').textContent(),/无敌.*无限专注.*无冷却/);
      await page.evaluate(()=>{const t=window.__neka,g=t.game;g.phase='combat';g.damage('debug-hit','test',8,true);t.render(0);});
      assert.equal(await page.evaluate(()=>window.__neka.game.phase),'combat');assert.equal(await page.evaluate(()=>window.__neka.game.player.guard),2);
      await page.screenshot({path:'evidence/debug-after-room.png'});
    });
    await check('暂停内切换即时生效且不重开，关闭无敌恢复受击',async()=>{
      await page.keyboard.press('Escape');const attempt=await page.evaluate(()=>window.__neka.game.attempt);
      await page.locator('#dev-invincible').uncheck();await page.locator('#dev-focus').uncheck();await page.locator('#dev-cooldowns').uncheck();
      assert.equal(await page.evaluate(()=>window.__neka.game.attempt),attempt);
      await page.locator('#resume').click();
      const out=await page.evaluate(()=>{const t=window.__neka,g=t.game;g.damage('normal-hit','test',8);g.player.action=null;t.advance(1,{focus:true});return {guard:g.player.guard,focus:g.player.focus,cd:g.player.focusCd};});
      assert.deepEqual(out,{guard:1,focus:50,cd:180});
    });
    await check('总开关关闭全部辅助，重新启用并切房、重试后保留设置',async()=>{
      await page.keyboard.press('Escape');await page.locator('#dev-mode').uncheck();assert.equal(await page.locator('#dev-invincible').isDisabled(),true);
      assert.equal(await page.locator('#debug-mode-badge').isVisible(),false);assert.equal(await page.evaluate(()=>window.__neka.renderer.debug),false);
      await page.locator('#dev-mode').check();for(const id of ['dev-invincible','dev-focus','dev-cooldowns'])await page.locator('#'+id).check();await page.locator('#resume').click();
      const out=await page.evaluate(async()=>{const t=window.__neka,s=t.session,g=t.game,{roomRoute}=await import('/tests/demo-route.mjs');
        const route=roomRoute(g);t.advance(1);for(let i=0;i<500&&t.game===g;i++)t.advance(1,{move:1,jump:i%65===0});
        return {success:route.success,changed:t.game!==g,room:s.run.room,debug:t.game.options.debug,focus:t.game.player.focus};});
      assert.ok(out.success&&out.changed);assert.equal(out.room,2);assert.equal(out.debug.invincible,true);assert.equal(out.focus,100);
      await page.keyboard.press('KeyR');await page.waitForFunction(()=>window.__neka.session.run.revives===1);assert.equal(await page.evaluate(()=>window.__neka.game.player.focus),100);
    });
    await check('1280×720调试控件可滚动操作；导出标记调试使用情况',async()=>{
      await page.setViewportSize({width:1280,height:720});await page.keyboard.press('Escape');await page.locator('#dev-mode').scrollIntoViewIfNeeded();
      const panel=await page.locator('.pause-panel').boundingBox(),stage=await page.locator('.stage').boundingBox();assert.ok(panel.y>=stage.y&&panel.y+panel.height<=stage.y+stage.height+1);
      await page.screenshot({path:'evidence/debug-small-pause.png'});
      const download=page.waitForEvent('download');await page.locator('#export').click();const dl=await download;await dl.saveAs('evidence/debug-export.json');
      assert.equal(await page.evaluate(()=>window.__neka.session.report().battles.at(-1).current.debugUsed),true);
    });
    await check('普通模式入口明确关闭调试，恢复初始资源和致命伤害',async()=>{
      await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);await page.locator('#training-start').click();
      const out=await page.evaluate(()=>{const t=window.__neka,g=t.game;g.damage('fatal','test',8,true);t.render(0);return {focus:g.player.focus,phase:g.phase,debug:g.options.debug.enabled};});
      assert.deepEqual(out,{focus:50,phase:'dead',debug:false});assert.equal(await page.locator('#debug-mode-badge').isVisible(),false);
    });
    assert.deepEqual(errors,[]);const report={date:'2026-12-07',browser:browser.version(),runtime:process.version,passed:checks.length,checks,errors};
    await writeFile('evidence/debug-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:checks.length,errors}));
  }
}finally{await browser.close();}
