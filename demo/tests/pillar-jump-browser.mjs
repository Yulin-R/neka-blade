import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const label=process.argv.includes('--before')?'before':'after';
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
try{
  await page.goto('http://127.0.0.1:4173/?test=1&debug=0');
  await page.waitForFunction(()=>window.__neka);
  await page.evaluate(()=>window.__neka.renderer.assetsReady);
  await page.evaluate(()=>window.__neka.clock(true));
  const result=await page.evaluate(async()=>{
    const {Game}=await import('/src/combat.js'),{MAPS}=await import('/src/maps.js');
    const {pillarRoute}=await import('/tests/exploration-route.mjs');
    const routes=[],shots=[];
    for(const layout of Object.keys(MAPS)){
      const options={room:{layout,enemies:[]},autoRetry:false};
      const g=new Game(options),out=pillarRoute(g);
      const again=pillarRoute(new Game(options));
      if(JSON.stringify(out)!==JSON.stringify(again))throw Error('route changed on repeat '+layout);
      routes.push({layout,success:out.success,frames:out.frames.length,takeoff:out.takeoff,apex:out.apex,landing:out.landing});
      if(layout==='glade')for(const [name,point]of Object.entries({takeoff:out.takeoff,apex:out.apex,landing:out.landing})){
        if(!point)continue;const replay=new Game(options);
        for(const c of out.frames.slice(0,point.frame))replay.tick(c);
        const before=JSON.stringify(replay);window.__neka.renderer.draw(replay,120);
        const data=window.__neka.renderer.canvas.toDataURL();window.__neka.renderer.draw(replay,120);
        if(data!==window.__neka.renderer.canvas.toDataURL()||JSON.stringify(replay)!==before)throw Error('render changed state');
        shots.push({name,data});
      }
    }return {routes,shots};
  });
  for(const shot of result.shots)await writeFile('evidence/pillar-jump-'+label+'-'+shot.name+'.png',Buffer.from(shot.data.split(',')[1],'base64'));
  await page.evaluate(async()=>{
    const {Game}=await import('/src/combat.js'),{pillarRoute}=await import('/tests/exploration-route.mjs');
    const options={room:{layout:'glade',enemies:[]},autoRetry:false},out=pillarRoute(new Game(options));
    const g=new Game(options);for(const c of out.frames.slice(0,out.takeoff.frame))g.tick(c);
    window.__pillar=g;window.__neka.input.clear();
  });
  await page.keyboard.down('d');await page.keyboard.down('Space');
  const keyboard=await page.evaluate(()=>{const g=window.__pillar,t=window.__neka,c=t.input.read();g.tick(c);t.input.consume();return {move:c.move,jump:c.jump,tookOff:!g.player.grounded};});
  await page.keyboard.up('Space');
  keyboard.landing=await page.evaluate(()=>{const g=window.__pillar,t=window.__neka;for(let i=0;i<90&&!g.player.grounded;i++){g.tick(t.input.read());t.input.consume();}return {y:g.player.y,grounded:g.player.grounded};});
  await page.keyboard.up('d');
  const checks=[{name:'三套地图柱顶站稳后起跳、路线与画面可重复',passed:result.routes.every(r=>r.success)},{name:'真实D与Space键经过输入层落上目标平台',passed:keyboard.move===1&&keyboard.jump&&keyboard.tookOff&&keyboard.landing.grounded&&keyboard.landing.y===6}];
  const report={date:new Date().toISOString(),fixture:'enemy-free traversal from spawn using ordinary movement and jump only',browser:browser.version(),runtime:process.version,viewport:{width:1440,height:1000},checks,passed:checks.filter(c=>c.passed).length,routes:result.routes,keyboard,errors};
  await writeFile('evidence/pillar-jump-'+label+'.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
  assert.deepEqual(errors,[]);assert.ok(result.routes.every(r=>r.success),'all pillar-to-upper-platform routes must land');
  assert.deepEqual(keyboard,{move:1,jump:true,tookOff:true,landing:{y:6,grounded:true}});
}finally{await browser.close();}
