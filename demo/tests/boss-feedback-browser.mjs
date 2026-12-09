import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

const suffix=process.argv.includes('--before')?'before':'after';
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
  await page.goto('http://127.0.0.1:4173/?test=1&debug=0');await page.waitForFunction(()=>window.__neka);
  const result=await page.evaluate(async()=>{
    const {Game}=await import('/src/combat.js'),{Renderer}=await import('/src/forest.js');
    const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=864;
    const r=new Renderer(canvas);r.shake=false;const c=r.ctx,failures=[],checks=[];let samples=0;
    const expect=(ok,message)=>{if(!ok)failures.push(message);};
    function scene(floor=3,dir=-1,height=1,t=20){
      const g=new Game({room:{boss:floor},autoRetry:false});g.phase='combat';g.frame=100;
      g.player.x=g.boss.x+dir*5;g.player.y=height;g.startBossMove('sigil');g.boss.t=t;return g;
    }
    function trace(g,full=false){
      let points=[];const lines=[],boxes=[],original={};
      for(const name of ['beginPath','moveTo','lineTo','stroke','strokeRect'])original[name]=c[name];
      c.beginPath=function(...a){points=[];return original.beginPath.apply(this,a);};
      for(const name of ['moveTo','lineTo'])c[name]=function(x,y){points.push([x,y]);return original[name].call(this,x,y);};
      c.stroke=function(...a){if(points.length===2)lines.push({points:points.map(p=>[...p]),dash:this.getLineDash(),width:this.lineWidth});return original.stroke.apply(this,a);};
      c.strokeRect=function(...a){boxes.push(a);return original.strokeRect.apply(this,a);};
      try{full?r.draw(g,0):r.bossTelegraph(g);}finally{Object.assign(c,original);}
      return {lines:lines.filter(l=>Math.hypot(l.points[1][0]-l.points[0][0],l.points[1][1]-l.points[0][1])>1000),boxes};
    }
    for(const floor of [3,6])for(const dir of [-1,1])for(const height of [1,5])for(const t of [0,35,36,53]){
      const g=scene(floor,dir,height,t),b=g.boss,before=JSON.stringify(g),lines=trace(g).lines;
      const label=`${floor}/${dir}/${height}/f${t}`;expect(lines.length===1,`${label}: missing aim line`);
      if(lines.length===1){
        const line=lines[0],[[x0,y0],[x1,y1]]=line.points,dx=b.aim.x-b.x,dy=b.aim.y-(b.y+1.3),len=Math.hypot(dx,dy);
        expect(Math.abs(x0-b.x*48)<1e-6&&Math.abs(y0-(768-(b.y+1.3)*48))<1e-6,`${label}: wrong origin`);
        expect(Math.abs(x1-(b.x+dx/len*32)*48)<1e-6&&Math.abs(y1-(768-(b.y+1.3+dy/len*32)*48))<1e-6,`${label}: wrong direction`);
        expect(t<36?line.dash.length>0:line.dash.length===0,`${label}: wrong lock style`);
        if(t===53){g.updateBoss(1);const shot=g.projectiles[0];expect(shot&&Math.abs(shot.vx*dy-shot.vy*dx)<1e-6,`${label}: projectile leaves warning trajectory`);}
      }
      if(t!==53)expect(JSON.stringify(g)===before,`${label}: drawing changes simulation`);samples++;
    }checks.push('两首领左右高低角度，跟踪/锁定/发射前直线与实际弹道一致');
    for(const t of [54,80,108])expect(trace(scene(3,-1,1,t)).lines.length===0,`f${t}: stale warning after firing`);
    for(const state of ['idle','exposed','dead']){const g=scene();g.boss.state=state;g.boss.alive=state!=='dead';expect(trace(g).lines.length===0,`${state}: stale warning`);}
    checks.push('发射后、核心暴露、死亡与待机不残留瞄准线');
    const slow=scene(6,-1,1,20);slow.player.slow=50;const old=slow.boss.t;slow.tick();
    expect(Math.abs(slow.boss.t-old-.4)<1e-6,'focus: warning uses wrong clock');
    const follow={...slow.boss.aim};slow.player.x-=1;slow.tick();expect(slow.boss.aim.x!==follow.x,'tracking: aim does not follow player');
    slow.boss.t=36;const locked={...slow.boss.aim};slow.player.x-=1;slow.tick();expect(JSON.stringify(slow.boss.aim)===JSON.stringify(locked),'locked: aim drifts with player');
    slow.paused=true;const paused=JSON.stringify(slow);slow.tick({move:1});expect(JSON.stringify(slow)===paused,'pause: simulation drifts');
    trace(slow,true);const a=r.canvas.toDataURL();trace(slow,true);expect(r.canvas.toDataURL()===a,'pause: warning drawing is not repeatable');
    checks.push('凝神沿用敌方时钟，锁定后不再追踪，暂停冻结');
    r.debug=true;const debug=scene(),box=trace(debug,true).boxes;
    expect(box.some(([x,y,w,h])=>Math.abs(x-(debug.boss.x-1.1)*48)<1e-6&&Math.abs(y-(768-(debug.boss.y+3.85)*48))<1e-6&&Math.abs(w-2.2*48)<1e-6&&Math.abs(h-3.85*48)<1e-6),'debug: boss hurtbox differs from collision');
    r.debug=false;expect(trace(scene(),true).lines.length===1,'full draw: boss warning missing');
    const normal=new Game();normal.enemies.forEach(e=>e.alive=false);const archer=normal.enemies.find(e=>e.kind==='archer');
    Object.assign(archer,{alive:true,state:'attack',t:23,aim:{x:5,y:2}});
    expect(trace(normal,true).lines[0]?.dash.length>0,'archer: tracking line regressed');archer.t=24;expect(trace(normal,true).lines[0]?.dash.length===0,'archer: locked line regressed');
    checks.push('整帧绘制包含首领瞄准线，调试受击框一致，普通弩手预警保持');
    const sheet=document.createElement('canvas');sheet.width=1536;sheet.height=1080;const sc=sheet.getContext('2d');sc.imageSmoothingEnabled=false;
    const poses=[['Boss body / debug','body',3,-1,1,0],['Sigil tracking f0','sigil',3,-1,1,0],['Sigil tracking f35','sigil',3,-1,1,35],
      ['Sigil locked f36','sigil',3,-1,1,36],['Sigil prefire f53','sigil',3,-1,1,53],['Sigil fired f54','sigil',3,-1,1,54],
      ['Final upward / left','sigil',6,-1,5,36],['Final downward / right','sigil',6,1,1,36],['Head slash hit','head',6,-1,1,0]];
    for(const [i,[label,kind,floor,dir,height,t]]of poses.entries()){
      const g=scene(floor,dir,height,t);
      if(kind==='body'){g.boss.state='idle';g.boss.t=0;r.debug=true;}
      if(kind==='head'){g.boss.state='idle';g.player.x=g.boss.x-1.5;g.player.y=g.boss.y+3.5;g.player.dir=1;g.begin('light1');g.player.action.t=5;g.resolvePlayerAttack();}
      const before=JSON.stringify(g);r.draw(g,0);const first=r.canvas.toDataURL();r.draw(g,0);
      expect(r.canvas.toDataURL()===first&&JSON.stringify(g)===before,`${label}: nondeterministic scene`);r.debug=false;
      const x=i%3*512,y=Math.floor(i/3)*360;sc.fillStyle='#203842';sc.fillRect(x,y,512,360);
      sc.drawImage(canvas,820,290,650,434,x,y+18,512,342);sc.fillStyle='#fff0d7';sc.font='14px monospace';sc.fillText(label,x+8,y+15);
    }
    checks.push('9个固定关键帧重复渲染一致且不改变模拟');
    r.draw(scene(6,-1,5,36),0);return {failures,checks,samples,keyframes:poses.length,sheet:sheet.toDataURL(),frame:canvas.toDataURL()};
  });
  for(const key of ['sheet','frame'])await writeFile(`evidence/boss-feedback-${suffix}-${key}.png`,Buffer.from(result[key].split(',')[1],'base64'));
  const {sheet,frame,...data}=result;const report={date:'2026-12-07',browser:browser.version(),runtime:process.version,...data,errors};
  await writeFile(`evidence/boss-feedback-${suffix}.json`,JSON.stringify(report,null,2));
  console.log(JSON.stringify({checks:data.checks.length,samples:data.samples,keyframes:data.keyframes,failures:data.failures,errors},null,2));
  assert.deepEqual(data.failures,[]);assert.deepEqual(errors,[]);
}finally{await browser.close();}
