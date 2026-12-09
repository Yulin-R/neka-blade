import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const label=process.argv.includes('--before')?'before':'after',browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],checks=[],routes=[];
page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
const check=async(name,fn)=>{try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(e){const diagnostic=await page.evaluate(()=>({frame:window.__neka.game.frame,paused:window.__neka.game.paused,input:window.__neka.input.read(),overlays:[...document.querySelectorAll('.overlay:not(.hidden)')].map(el=>el.id)}));checks.push({name,passed:false,error:e.message,diagnostic});console.log('FAIL '+name+': '+e.message+' '+JSON.stringify(diagnostic));}};
const setup=async weapon=>page.evaluate(weapon=>{const t=window.__neka;t.clock(true);t.input.clear();t.input.pause=false;t.game.paused=false;Object.assign(t.game.options,{weapon,room:{layout:'glade',enemies:[['chaser',3,1]]}});t.game.reset();Object.assign(t.game.player,{x:16,y:6,grounded:true});t.renderer.shake=false;t.advance(1,{});},weapon);
const point=async(x,y)=>{const b=await page.locator('#game').boundingBox();await page.mouse.move(b.x+x/32*b.width,b.y+(16-y)/18*b.height);};
try{
 await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);await page.evaluate(()=>window.__neka.renderer.assetsReady);await page.locator('#training-start').click();
 const sheets=await page.evaluate(async()=>{
   const {Game}=await import('/src/combat.js'),{drawHero,heroPose}=await import('/src/hero.js'),shots=[];
   for(const active of [false,true]){const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=570;const c=canvas.getContext('2d');c.imageSmoothingEnabled=false;c.fillStyle='#203d49';c.fillRect(0,0,2400,570);
     for(const [row,character]of ['wanderer','warden','mystic'].entries())for(const [wi,weapon]of ['blade','glaive','bow','staff','rapier','hammer'].entries())for(const [di,dir]of [1,-1].entries()){
       const g=new Game({character,weapon,room:{enemies:[]}}),p=g.player;p.dir=dir;p.x=16;p.y=6;if(active){p.aimTarget={x:16+dir*8,y:11};g.begin('light1');p.action.t=g.moves.light1.start;}
       const pose=heroPose(p,120),before=JSON.stringify(p),x=(wi*2+di)*200,y=row*190;
       c.save();c.translate(x+100,y+151);c.scale(dir*3,3);drawHero(c,pose);c.restore();if(JSON.stringify(p)!==before)throw Error('pose mutated player');
       c.fillStyle='#eee6c9';c.font='12px monospace';c.fillText(character+' / '+weapon,x+5,y+17);c.fillText(dir===1?'facing right':'facing left',x+5,y+34);
     }shots.push({name:active?'attacks':'grips',data:canvas.toDataURL()});
   }return shots;
 });
 for(const shot of sheets)await writeFile('evidence/mouse-aim-'+label+'-'+shot.name+'.png',Buffer.from(shot.data.split(',')[1],'base64'));
 await check('三种视窗按Canvas实际缩放换算鼠标世界坐标',async()=>{
   for(const viewport of [{width:1440,height:1000},{width:1024,height:800},{width:1280,height:720}]){await page.setViewportSize(viewport);await setup('bow');await point(22,9);const target=await page.evaluate(()=>window.__neka.input.read().aimTarget);assert.ok(target,'pointer target missing');assert.ok(Math.abs(target.x-22)<.04&&Math.abs(target.y-9)<.04,JSON.stringify(target));}
   await page.setViewportSize({width:1440,height:1000});
 });
 await check('弓与法杖真实鼠标四象限、正上正下发射；瞄准线与弹道同向',async()=>{
   for(const weapon of ['bow','staff'])for(const [x,y]of [[24,10],[8,10],[24,3],[8,3],[16,14],[16,1]]){
     await setup(weapon);await point(x,y);await page.mouse.down();
     const result=await page.evaluate(()=>{const t=window.__neka,g=t.game,c=t.input.read();t.advance(g.moves.light1.start+1,c);t.input.consume();const s=g.projectiles.find(s=>s.owner==='player'),lines=[],ctx=t.renderer.ctx,begin=ctx.beginPath,move=ctx.moveTo,line=ctx.lineTo,stroke=ctx.stroke;let path=[];
       ctx.beginPath=function(){path=[];return begin.call(this);};ctx.moveTo=function(x,y){path.push([x,y]);return move.call(this,x,y);};ctx.lineTo=function(x,y){path.push([x,y]);return line.call(this,x,y);};
       const set=ctx.setLineDash;let dashed=false;ctx.setLineDash=function(d){dashed=d.length===2&&d[0]===9;return set.call(this,d);};ctx.stroke=function(){if(dashed&&path.length===2)lines.push([...path]);return stroke.call(this);};
       t.render(120);ctx.beginPath=begin;ctx.moveTo=move;ctx.lineTo=line;ctx.stroke=stroke;ctx.setLineDash=set;return {target:c.aimTarget,shot:s?{x:s.x,y:s.y,vx:s.vx,vy:s.vy}:null,dir:g.player.dir,lines};
     });await page.mouse.up();routes.push({weapon,x,y,...result});assert.ok(result.target&&result.shot);const s=result.shot,dx=result.target.x-s.x,dy=result.target.y-s.y;assert.ok(Math.abs(s.vx*dy-s.vy*dx)<1e-6);assert.ok(s.vx*dx+s.vy*dy>0);assert.equal(result.lines.length,1);
     const [[x0,y0],[x1,y1]]=result.lines[0],lx=x1-x0,ly=y0-y1;assert.ok(Math.abs(lx*s.vy-ly*s.vx)<1e-6);
   }
 });
 await check('移动方向不覆盖鼠标瞄准，蓄势期间跨身换边生效',async()=>{
   await setup('bow');await point(8,11);await page.keyboard.down('d');const strafe=await page.evaluate(()=>{const t=window.__neka;t.advance(3,t.input.read());t.input.consume();return {dir:t.game.player.dir,vx:t.game.player.vx};});await page.keyboard.up('d');assert.equal(strafe.dir,-1);assert.ok(strafe.vx>0);
   await page.mouse.down();await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.input.consume();});await page.mouse.up();await point(25,12);const s=await page.evaluate(()=>{const t=window.__neka;t.advance(t.game.moves.light1.start,t.input.read());t.input.consume();return t.game.projectiles.find(s=>s.owner==='player');});assert.ok(s.vx>0&&s.vy>0);
   await page.screenshot({path:'evidence/mouse-aim-'+label+'-hud.png'});
 });
 await check('W/S和手柄仍可瞄准，离开画布与失焦清理鼠标目标',async()=>{
   await setup('staff');await point(8,11);await page.keyboard.down('w');const k=await page.evaluate(()=>window.__neka.input.read());await page.keyboard.up('w');assert.equal(k.aim,1);assert.ok(!k.aimTarget);
   const pad=await page.evaluate(()=>{const original=navigator.getGamepads;Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{connected:true,id:'test-pad',axes:[0,0,0,-.8],buttons:Array.from({length:16},()=>({pressed:false}))}]});try{return window.__neka.input.read();}finally{Object.defineProperty(navigator,'getGamepads',{configurable:true,value:original});}});assert.equal(pad.aim,.8);assert.ok(!pad.aimTarget);
   await page.mouse.move(0,0);assert.ok(!await page.evaluate(()=>window.__neka.input.read().aimTarget));await point(20,8);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));assert.ok(!await page.evaluate(()=>window.__neka.input.read().aimTarget));
   await page.waitForFunction(()=>window.__neka.game.paused&&!document.getElementById('pause-dialog').classList.contains('hidden'));await page.keyboard.press('Escape');await page.waitForFunction(()=>!window.__neka.game.paused&&document.getElementById('pause-dialog').classList.contains('hidden'));
 });
 await check('暂停时瞄准与动作冻结，鼠标移动本身不会开火',async()=>{
   await setup('bow');await point(23,10);const before=await page.evaluate(()=>{const t=window.__neka;t.advance(1,t.input.read());t.input.consume();t.game.paused=true;return JSON.stringify(t.game.player);});await point(8,3);const after=await page.evaluate(()=>{const t=window.__neka;t.advance(30,t.input.read());t.input.consume();return {player:JSON.stringify(t.game.player),shots:t.game.events.filter(e=>e.type==='shot').length};});assert.equal(after.player,before);assert.equal(after.shots,0);
 });
 await check('正常实时时钟下，弓与法杖的真实右键蓄力按鼠标方向释放',async()=>{
   for(const weapon of ['bow','staff']){
     await setup(weapon);await point(8,11);await page.evaluate(()=>window.__neka.clock(false));
     let result;try{await page.mouse.down({button:'right'});await page.waitForFunction(()=>window.__neka.game.events.some(e=>e.type==='shot'),null,{timeout:4000});result=await page.evaluate(()=>({shots:window.__neka.game.projectiles.filter(s=>s.owner==='player').map(s=>({vx:s.vx,vy:s.vy})),count:window.__neka.game.events.filter(e=>e.type==='shot').length}));}
     finally{await page.mouse.up({button:'right'});await page.evaluate(()=>window.__neka.clock(true));}
     assert.equal(result.count,1);assert.equal(result.shots.length,weapon==='staff'?3:1);assert.ok(result.shots.every(s=>s.vx<0&&s.vy>0));
   }await page.screenshot({path:'evidence/mouse-aim-'+label+'-live.png'});
 });
 const report={date:new Date().toISOString(),fixture:'isolated input/pose scenes with explicit initial positions, not ordinary battle routes',browser:browser.version(),runtime:process.version,checks,passed:checks.filter(c=>c.passed).length,routes,errors};await writeFile('evidence/mouse-aim-'+label+'.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({passed:report.passed,total:checks.length,routes:routes.length,errors}));assert.deepEqual(errors,[]);assert.ok(checks.every(c=>c.passed));
}finally{await browser.close();}
