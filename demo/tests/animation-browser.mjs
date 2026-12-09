import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

await mkdir('evidence',{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
  await page.goto('http://127.0.0.1:4173/?test=1&debug=0');
  await page.waitForFunction(()=>window.__neka);
  const result=await page.evaluate(async()=>{
    const {heroPose}=await import('/src/hero.js');
    const t=window.__neka,g=t.game,r=t.renderer;t.clock(true);r.shake=false;
    const hero=[['Idle',null,0],['Run A','run',0],['Run B','run',1],['Jump rise','up',0],['Jump fall','down',0],['Run left','run',2,-1]];
    for(const [name,kind,frames] of [['Light','light1',[0,4,5,6,7,17]],['Heavy','heavy',[0,9,17,18,20,21]],['Combo','light2',[5,6,8]],['Air','air',[4,5,8]],['Roll','dodge',[0,4,8,12,17]],['Guard','parry',[3]]])
      for(const frame of frames)hero.push([`${name} f${frame}`,kind,frame]);
    hero.push(['Slash left','light1',6,-1],['Heavy recover','heavy',41]);
    for(const frame of [0,4,8,12,17])hero.push([`Roll left f${frame}`,'dodge',frame,-1]);
    const feedback=[['Enemy hit','hit',0],['Enemy recoil','hit',4],['Enemy recovered','hit',14],['Hit from right','right',1],
      ['Shield block','block',0],['Shield break','break',0],['Enemy lethal','kill',0],['Enemy falling','kill',8],
      ['Hero hit left','hurt',0],['Hero recoil','hurt',6],['Hero hit right','hurt-right',0],['Lethal gone','kill',14]];
    const failures=[];let samples=0;
    function scene([label,kind,frame,dir=1]){
      g.reset();g.phase='combat';g.frame=100;g.enemies.forEach(e=>{e.alive=false;e.ai=false;});
      const p=g.player;p.x=10;p.dir=dir;let subject=p;
      if(kind==='run'){p.x+=frame*.35;p.vx=dir*7;}
      else if(kind==='up'||kind==='down'){p.grounded=false;p.vy=kind==='up'?8:-8;}
      else if(['hit','right','kill','block','break'].includes(kind)){
        const e=g.enemies[kind==='block'||kind==='break'?4:0];e.alive=true;e.x=11.5;e.dir=-1;e.hp=kind==='kill'?1:3;e.maxHp=3;
        g.hitEnemy(e,e.x+(kind==='right'?2:-2),kind==='break'?'heavy':'light1','visual-hit');g.frame+=frame;subject=e;
      }else if(kind==='hurt'||kind==='hurt-right'){
        g.damage('visual-hit','test',p.x+(kind==='hurt'?2:-2));g.frame+=frame;p.action.t=frame;
      }else if(kind){g.begin(kind);p.action.t=frame;if(kind==='air')p.grounded=false;}
      const before=JSON.stringify(g);r.draw(g,0);
      const first=r.canvas.toDataURL();r.draw(g,0);
      if(first!==r.canvas.toDataURL())failures.push(`${label}: non-repeatable`);
      if(before!==JSON.stringify(g))failures.push(`${label}: mutated simulation`);
      samples++;return subject;
    }
    function sheet(list,columns){
      const c=document.createElement('canvas');c.width=columns*256;c.height=Math.ceil(list.length/columns)*252;const ctx=c.getContext('2d');
      ctx.imageSmoothingEnabled=false;ctx.fillStyle='#203842';ctx.fillRect(0,0,c.width,c.height);
      list.forEach((sample,i)=>{
        const subject=scene(sample),x=i%columns*256,y=Math.floor(i/columns)*252;
        ctx.drawImage(r.canvas,subject.x*48-126,520,252,224,x+2,y+25,252,224);
        ctx.fillStyle='#e5f4d9';ctx.font='13px monospace';ctx.fillText(sample[0],x+9,y+17);
      });return c.toDataURL();
    }
    const heroSheet=sheet(hero,6),hitSheet=sheet(feedback,4);
    const rolls=document.createElement('canvas');rolls.width=1920;rolls.height=504;const rc=rolls.getContext('2d');
    rc.imageSmoothingEnabled=false;rc.fillStyle='#203842';rc.fillRect(0,0,rolls.width,rolls.height);
    for(const [row,dir] of [[0,1],[1,-1]]){
      g.reset();g.enemies.forEach(e=>e.alive=false);g.player.x=20;g.player.dir=-dir;g.begin('heavy');g.player.action.t=33;
      g.tick({move:dir,dodge:true});
      for(const [column,frame] of [0,4,8,12,17].entries()){
        while(g.player.action.t<frame)g.tick({move:-dir});
        if(g.player.action.dir!==dir||g.player.dir!==dir||(g.player.x-20)*dir<=0)failures.push(`roll ${dir} f${frame}: wrong direction`);
        r.draw(g,0);const x=column*384,y=row*252;
        rc.drawImage(r.canvas,20*48-(dir===1?96:288),520,384,224,x,y+25,384,224);
        rc.fillStyle='#e5f4d9';rc.font='13px monospace';rc.fillText(`${dir===1?'Right >>>':'<<< Left'} f${frame} x=${g.player.x.toFixed(2)}`,x+9,y+17);
      }
    }
    scene(['freeze','heavy',19]);g.hitstop=2;
    const a=JSON.stringify(heroPose(g.player,0));g.tick();const b=JSON.stringify(heroPose(g.player,0));
    g.paused=true;g.tick({move:1});const c=JSON.stringify(heroPose(g.player,0));
    return {heroSheet,hitSheet,rollSheet:rolls.toDataURL(),samples,failures,hitstopFrozen:a===b,pausedFrozen:b===c};
  });
  assert.deepEqual(result.failures,[]);assert.ok(result.hitstopFrozen&&result.pausedFrozen);assert.deepEqual(errors,[]);
  for(const [key,path] of [['heroSheet','evidence/10-hero-animation.png'],['hitSheet','evidence/11-impact-animation.png'],['rollSheet','evidence/13-roll-direction.png']])
    await writeFile(path,Buffer.from(result[key].split(',')[1],'base64'));
  const report={date:'2026-12-06',browser:await browser.version(),runtime:process.version,passed:4,samples:result.samples,
    checks:['关键帧重复渲染一致，且不修改模拟状态','命中停顿冻结刀斩姿态','暂停冻结刀斩姿态','左右反向翻滚取消与中途方向锁定，固定位置逐帧截图'],errors};
  await writeFile('evidence/animation-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
