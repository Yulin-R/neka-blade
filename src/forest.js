import { ENEMY, PLATFORMS } from './combat.js';
import { heroPose, drawHero, impactPose } from './hero.js';
const S=48,H=768,X=x=>x*S,Y=y=>H-y*S;
const OUTLINE='#25313f';
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function poly(c,points,color){c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.closePath();c.fill();}
function oval(c,x,y,rx,ry,color){for(let row=-ry;row<=ry;row++){const width=Math.round(rx*Math.sqrt(Math.max(0,1-row*row/(ry*ry))));rect(c,x-width,y+row,width*2+1,1,color);}}
function flower(c,x,y,color='#ffe391'){rect(c,x,y-5,1,5,'#386a43');rect(c,x-2,y-5,5,2,color);rect(c,x,y-7,2,5,color);rect(c,x,y-5,1,1,'#fff4d5');}
function foliage(c,x,y,size,palette,seed){
  const random=rng(seed);
  for(let i=0;i<26;i++){
    const xx=x+(random()-.5)*size*1.6,yy=y+(random()-.5)*size*.7,r=4+random()*size*.22;
    const tone=Math.floor(random()*palette.length);oval(c,xx,yy,r,r*.55,palette[tone]);
    // Small stepped leaves break up each crown, with light along its upper edge.
    for(let j=0;j<r*2;j++){
      const dx=(random()*2-1)*r,dy=(random()*2-1)*r*.5;
      if(dx*dx/(r*r)+dy*dy/(r*r*.25)>.85)continue;
      const light=dy<0?Math.min(palette.length-1,tone+1):Math.max(0,tone-1);
      rect(c,xx+dx,yy+dy,2+random()*3,1,palette[light]);
      rect(c,xx+dx+1,yy+dy-1,2,1,palette[light]);
    }
  }
}
function tree(c,x,y,size,seed,back=false){
  const dark=back?'#689f8c':'#534c48',light=back?'#82b5a0':'#8b7154';
  const w=Math.max(6,size*.17);
  poly(c,[[x-w,y],[x-w*.55,y-size],[x+w*.6,y-size],[x+w,y]],dark);
  rect(c,x-w*.3,y-size+5,w*.35,size-5,light);
  poly(c,[[x-2,y-size*.55],[x-size*.47,y-size*.93],[x-size*.35,y-size*.98],[x+5,y-size*.63]],dark);
  poly(c,[[x,y-size*.62],[x+size*.32,y-size*.94],[x+size*.4,y-size*.88],[x+5,y-size*.52]],dark);
  foliage(c,x,y-size,size*.65,back?['#75b19c','#87bba0','#9bc9a7']:['#235e4a','#327d4d','#50a352','#8acb62'],seed);
  if(!back){
    for(let i=0;i<7;i++)rect(c,x-w*.5+(i%3)*3,y-size*.76+i*9,2,4,'#403e43');
    poly(c,[[x-w,y-15],[x-w-11,y],[x+w+13,y],[x+w,y-12]],dark);
    rect(c,x-w-6,y-2,w*2+12,2,'#4b8b4c');
  }
}
function terrain(c,x,y,w,depth,seed){
  const r=rng(seed);
  rect(c,x-1,y,w+2,depth,OUTLINE);rect(c,x,y+2,w,depth-3,'#494456');
  rect(c,x,y+2,w,6,'#945f64');
  for(let i=0;i<w*1.6;i++){const xx=x+Math.floor(r()*w),yy=y+5+Math.floor(r()*(depth-6));rect(c,xx,yy,1+r()*2,1+r()*2,['#b58079','#6f5863','#39394c'][Math.floor(r()*3)]);}
  rect(c,x-1,y,w+2,3,'#358853');rect(c,x,y,w,2,'#89db6b');
  for(let xx=x;xx<x+w;xx+=3){rect(c,xx,y+2,2,2+Math.floor(r()*3),'#49b464');if(r()>.45)rect(c,xx,y-2-Math.floor(r()*3),1,5,'#75d66a');}
}
function stone(c,x,y,w,h,seed){
  const r=rng(seed);rect(c,x,y,w,h,OUTLINE);rect(c,x+1,y+1,w-2,h-2,'#929a9d');rect(c,x+1,y+1,w-2,2,'#c3cac1');
  for(let yy=y+7;yy<y+h-2;yy+=8){rect(c,x+1,yy,w-2,1,'#687581');rect(c,x+4+(Math.floor(yy/8)%2)*5,yy-6,1,6,'#6e7c83');}
  for(let i=0;i<6;i++)rect(c,x+2+r()*(w-4),y+3+r()*(h-5),2,1,'#b1b8ae');
  rect(c,x,y,w,2,'#76ae61');rect(c,x+2,y+2,4,2,'#96c76b');
}
function character(c,kind,{step=0,action=null,wind=false,active=false,shield=true}={}){
  const player=kind==='hero',golem=kind==='shield',archer=kind==='archer';
  const blue=player?'#4c72bb':archer?'#bf7953':'#7c9460';
  const shade=player?'#2a416f':archer?'#774c4a':'#426848';
  const skin=player?'#f0c29c':golem?'#b3c0bd':'#9ac779';
  const stride=Math.round(step);
  // A broad head, short torso and strong outline keep the character readable at native pixel size.
  if(player)poly(c,[[-5,-19],[-10,-17-stride],[-10,-7],[-4,-5]],shade);
  rect(c,-5,-9,5,8+stride,OUTLINE);rect(c,1,-9,5,8-stride,OUTLINE);
  rect(c,-4,-8,3,5+stride,golem?'#7c8f99':'#5b715b');rect(c,2,-8,3,5-stride,golem?'#91a1a2':'#657d61');
  rect(c,-6,-3+stride,6,3,'#493f44');rect(c,1,-3-stride,7,3,'#493f44');
  rect(c,-6,-19,13,12,OUTLINE);rect(c,-5,-18,11,9,golem?'#8e9fa7':blue);rect(c,-5,-17,3,8,golem?'#bdc9bf':shade);
  rect(c,-3,-16,6,7,golem?'#aab7b5':'#b39266');rect(c,-5,-10,11,2,'#564747');rect(c,-1,-10,3,2,'#f1ce79');
  if(!golem&&!player){poly(c,[[-7,-23],[-11,-27],[-12,-23],[-7,-19]],OUTLINE);poly(c,[[6,-24],[11,-27],[10,-20],[6,-19]],OUTLINE);rect(c,-10,-24,3,2,skin);rect(c,7,-24,3,2,skin);}
  if(golem){
    rect(c,-7,-30,15,13,OUTLINE);rect(c,-6,-29,13,11,'#a8b8b5');rect(c,-6,-29,13,3,'#d3d7be');rect(c,-6,-24,13,1,'#738c98');
    rect(c,-2,-23,3,2,'#303b4a');rect(c,4,-23,3,2,'#303b4a');rect(c,-1,-23,1,1,'#f8df8e');rect(c,5,-23,1,1,'#f8df8e');
  }else{
    poly(c,[[-7,-27],[-4,-31],[4,-31],[8,-27],[8,-17],[-7,-17]],OUTLINE);
    poly(c,[[-6,-26],[-3,-30],[3,-30],[7,-26],[7,-18],[-6,-18]],blue);
    rect(c,-6,-25,4,7,shade);rect(c,0,-25,7,7,OUTLINE);rect(c,1,-24,6,5,skin);rect(c,5,-23,2,2,'#29313e');rect(c,6,-24,1,1,'#fff2cc');
    rect(c,-3,-29,6,2,player?'#7294ce':archer?'#dfad71':'#b4d587');rect(c,-5,-18,12,2,player?'#c9aa7a':'#d59b64');
    if(!player&&!archer){rect(c,-5,-32,2,3,'#548857');rect(c,-2,-33,3,4,'#6b9c59');}
  }
  rect(c,5,-17,4,6,OUTLINE);rect(c,6,-16,3,4,skin);
  if(golem&&shield){
    rect(c,7,-23,10,18,OUTLINE);rect(c,8,-22,8,16,'#637885');rect(c,8,-22,8,2,'#cad3bf');rect(c,8,-20,2,12,'#aab6a6');rect(c,11,-17,3,7,'#f1c97e');rect(c,9,-15,7,2,'#f1c97e');
  }
  if(archer){
    rect(c,7,-18,12,3,OUTLINE);rect(c,8,-17,11,1,'#dfb176');rect(c,12,-23,2,13,OUTLINE);rect(c,12,-21,1,9,'#c89868');rect(c,16,-18,7,1,'#e3ecce');
  }else{
    c.save();c.translate(8,-15);
    const angle=action?.kind==='parry'?-1.2:wind||action?.kind==='heavy'&&action.t<18?-2.1:active?-.35:.75;
    c.rotate(angle);rect(c,-2,-1,4,3,'#6b4d4b');rect(c,1,-3,2,6,'#dcb477');rect(c,3,-1,golem?12:17,2,OUTLINE);rect(c,4,-2,golem?11:16,2,'#f2eed7');rect(c,4,0,golem?10:15,1,'#9eb8b7');c.restore();
  }
}
export class Renderer{
  constructor(canvas){
    this.canvas=canvas;this.ctx=canvas.getContext('2d');this.debug=false;this.shake=true;
    this.background=document.createElement('canvas');this.background.width=512;this.background.height=288;this.paintBackground();
    this.arena=document.createElement('canvas');this.arena.width=512;this.arena.height=288;this.paintBackground(this.arena,true);
    this.hitSprite=document.createElement('canvas');this.hitSprite.width=80;this.hitSprite.height=48;
    this.heroSprite=document.createElement('canvas');this.heroSprite.width=192;this.heroSprite.height=128;
    const portrait=document.getElementById('portrait-sprite');
    if(portrait){const c=portrait.getContext('2d');rect(c,0,0,36,36,'#73a09d');c.translate(17,34);drawHero(c,heroPose({x:0,vx:0,dir:1,grounded:true},0));}
  }
  paintBackground(canvas=this.background,arena=false){
    const c=canvas.getContext('2d'),r=rng(90217);c.imageSmoothingEnabled=false;
    rect(c,0,0,512,288,'#70cddd');
    for(let i=0;i<18;i++)rect(c,0,i*10,512,10,`rgb(${92+i*6},${185+i*3},${219-i})`);
    for(const [x,y,w] of [[78,40,64],[236,25,49],[356,67,78],[435,21,52]]){
      rect(c,x,y,w,5,'#f7f5df');rect(c,x+8,y-6,w-20,6,'#f7f5df');rect(c,x+19,y-11,w-36,5,'#f7f5df');rect(c,x-7,y+5,w+20,3,'#d7e7d8');
    }
    poly(c,[[0,192],[0,125],[48,104],[76,121],[114,78],[148,92],[173,155],[224,116],[276,163],[324,92],[355,108],[397,78],[431,121],[480,91],[512,112],[512,288],[0,288]],'#88b8b8');
    poly(c,[[0,200],[80,150],[130,178],[178,129],[225,146],[281,184],[347,139],[402,162],[445,126],[512,168],[512,288],[0,288]],'#6fa99d');
    // A pale ruined arch echoes the scale and open-air fantasy of the reference.
    poly(c,[[223,155],[222,121],[231,90],[251,69],[283,56],[327,55],[365,68],[393,94],[411,129],[407,155],[392,130],[379,107],[355,88],[324,79],[288,79],[262,89],[246,108],[240,155]],'#85969e');
    poly(c,[[224,127],[229,100],[246,77],[275,61],[313,58],[350,65],[382,86],[403,118],[397,121],[377,95],[348,77],[314,70],[279,73],[255,86],[239,108],[235,128]],'#c3cdc3');
    stone(c,224,130,17,126,4);stone(c,394,140,17,124,6);
    rect(c,221,128,23,5,'#b8c6b8');rect(c,391,138,23,5,'#b8c6b8');
    for(let i=0;i<12;i++){const xx=243+i*13,yy=86-Math.sin(i/11*Math.PI)*15;rect(c,xx,yy,5,1,'#788f96');}
    // Soft distant forest and closer textured trees frame, rather than cover, the platforms.
    for(const [x,size] of [[16,106],[100,92],[167,115],[283,82],[359,106],[473,120]])tree(c,x,266,size,x*37,true);
    poly(c,[[0,265],[0,225],[70,232],[130,213],[179,226],[236,243],[292,220],[361,230],[410,207],[470,221],[512,212],[512,288],[0,288]],'#559e67');
    for(let x=0;x<512;x+=33)foliage(c,x,252+Math.sin(x)*8,31,['#4a975f','#69ad63','#77b866'],x+904);
    tree(c,61,272,203,320);tree(c,464,272,177,516);
    // Canopy clusters use a fixed low-resolution pixel grid, never smooth vector leaves.
    foliage(c,9,8,104,['#235e4a','#327d4d','#50a352','#8acb62'],22);
    foliage(c,504,6,85,['#2d704b','#43934e','#73bc59'],17);
    poly(c,[[171,50],[203,55],[139,272],[113,272]],'#fff7bf14');
    poly(c,[[352,40],[364,43],[305,272],[288,272]],'#fff7bf17');
    // Original grass/dirt tiles keep every collision edge visible.
    terrain(c,0,272,512,16,441);
    for(const [i,p] of (arena?[]:PLATFORMS).entries()){
      const x=p.left*16,y=288-p.y*16,w=(p.right-p.left)*16;terrain(c,x,y,w,12,200+i);
      for(let xx=x+5;xx<x+w-5;xx+=17){rect(c,xx,y+11,1,5+(xx%11),'#397554');rect(c,xx-1,y+15,3,2,'#62a45f');}
      flower(c,x+9,y,'#f2b7d5');flower(c,x+w-10,y,'#e7d06b');
    }
    if(!arena)stone(c,224,240,16,32,84);
    else {
      for(const x of [100,220,340]){stone(c,x,260,32,12,x);rect(c,x+10,262,3,7,'#8de1c4');rect(c,x+18,262,3,7,'#8de1c4');}
      for(const x of [3,495]){stone(c,x,218,14,54,x);rect(c,x+4,225,6,9,'#94e8da');}
    }
    for(const [x,y] of [[18,272],[103,272],[206,272],[246,272],[370,272],[425,272],[124,232],[344,192]]){
      if(!arena||y===272){flower(c,x,y);flower(c,x+5,y,'#d9bce8');}
    }
    for(const [x,y] of [[95,272],[217,272],[403,272],[192,232],[355,192]]){
      if(!arena||y===272){rect(c,x,y-4,3,4,'#d8c9a2');rect(c,x-3,y-7,9,4,'#793c57');rect(c,x-2,y-8,7,3,'#d9897d');rect(c,x,y-7,2,1,'#f3d0a6');}
    }
    // Trail marker, discarded pottery and blue waystone are environmental storytelling only.
    rect(c,44,255,2,17,'#715a4d');rect(c,40,252,17,7,OUTLINE);rect(c,41,253,15,5,'#bc9c6a');rect(c,47,255,7,1,'#655243');rect(c,51,254,2,3,'#655243');
    for(const x of [135,304,430]){rect(c,x,266,7,6,'#755a5b');rect(c,x+1,265,5,2,'#b28a73');rect(c,x+3,267,1,4,'#533f4f');}
    poly(c,[[62,269],[60,258],[64,250],[68,258],[66,269]],OUTLINE);poly(c,[[63,267],[62,258],[64,253],[66,258],[65,267]],'#99e7df');rect(c,63,256,1,7,'#e9f6d8');
    // Door frame is decorative; the real exit trigger remains x=30.5.
    stone(c,478,228,7,44,97);stone(c,499,228,7,44,98);stone(c,483,221,18,8,99);
    rect(c,485,229,14,43,'#25394e');rect(c,481,224,22,2,'#cbd2bc');
    for(let i=0;i<96;i++){const x=Math.floor(r()*512);rect(c,x,270-Math.floor(r()*4),1,3+Math.floor(r()*3),'#a0db72');}
  }
  draw(g,frame){
    const c=this.ctx;c.imageSmoothingEnabled=false;c.clearRect(0,0,1536,864);rect(c,0,768,1536,96,'#234554');rect(c,0,768,1536,3,'#83b3b5');c.save();c.beginPath();c.rect(0,0,1536,768);c.clip();
    const impact=g.events.findLast(e=>g.frame-e.frame<8&&['hit','hurt','break'].includes(e.type));
    if(this.shake&&impact){const age=g.frame-impact.frame,power=(impact.type==='hit'?2:4)*(1-age/8);c.translate(Math.round(Math.sin(g.frame*2.1)*power),Math.round(Math.cos(g.frame*1.7)*power*.4));}
    c.drawImage(g.boss?this.arena:this.background,0,-96,1536,864);
    if(g.options.room?.tint)rect(c,0,0,1536,768,g.options.room.tint);
    if(g.boss)this.bossTelegraph(g);
    this.exit(g,frame);
    if(g.phase==='observe'){
      c.fillStyle='#e3f5c5';c.strokeStyle=OUTLINE;c.font='bold 12px monospace';c.textAlign='center';c.lineWidth=4;c.strokeText('开始挑战 →',X(4),Y(3.6));c.fillText('开始挑战 →',X(4),Y(3.6));
    }
    for(const e of g.enemies)if(e.alive&&e.kind==='archer'&&e.state==='attack'&&e.t<36){
      c.setLineDash(e.t>=24?[]:[7,8]);c.strokeStyle=e.t>=24?'#ffb35bea':'#f2dfba88';c.lineWidth=e.t>=24?3:2;c.beginPath();c.moveTo(X(e.x),Y(e.y+1.1));
      const dx=e.aim.x-e.x,dy=e.aim.y-(e.y+1.1),len=Math.hypot(dx,dy)||1;c.lineTo(X(e.x+dx/len*32),Y(e.y+1.1+dy/len*32));c.stroke();c.setLineDash([]);
    }
    const actors=[...g.enemies.filter(e=>e.alive||e.impact&&g.frame-e.impact.frame<14).map(e=>({...e,enemy:true})),{...g.player,enemy:false}].sort((a,b)=>b.y-a.y);
    for(const a of actors)this.actor(g,a,frame);
    for(const a of g.projectiles){c.save();c.translate(X(a.x),Y(a.y));c.rotate(Math.atan2(-a.vy,a.vx));rect(c,-15,-2,23,4,OUTLINE);rect(c,-12,-1,22,2,a.owner==='player'?'#c5fff2':'#ffe1a3');poly(c,[[8,-5],[17,0],[8,5]],a.owner==='player'?'#e9fff3':'#fff2b8');c.restore();}
    this.effects(g);
    for(let i=0;i<24;i++){const x=(i*193+frame*.17)%1536,y=(i*89+Math.sin(frame/100+i)*19)%720;rect(c,x,y,3,3,'#f8f4c259');}
    for(let i=0;i<6;i++){const x=(i*291+frame*.5)%1536,y=(i*129+frame*.6)%730;rect(c,x,y,6,3,'#bde79a88');rect(c,x+3,y-3,3,3,'#bde79a88');}
    c.restore();if(this.debug)this.drawDebug(g);
  }
  exit(g,frame){
    const c=this.ctx,x=X(30.5),y=Y(1);
    if(g.exitOpen){
      c.fillStyle='#89e5d8aa';c.fillRect(x-9,y-126,36,126);c.fillStyle='#d6ffde';c.fillRect(x+3,y-120,6,114);
      for(let i=0;i<7;i++)rect(c,x-9+(i%3)*12,y-((frame*1.5+i*19)%120),3,3,'#e3ffcf');
    }
    c.font='bold 11px monospace';c.textAlign='center';c.strokeStyle=OUTLINE;c.lineWidth=4;c.strokeText(g.exitOpen?'入口开启':'遗迹入口',x+6,y-155);c.fillStyle=g.exitOpen?'#e2ffd7':'#d1ddcd';c.fillText(g.exitOpen?'入口开启':'遗迹入口',x+6,y-155);
  }
  actor(g,a,frame){
    if(a.kind==='boss'){this.bossActor(g,a,frame);return;}
    const c=this.ctx,x=X(a.x),y=Y(a.y),p=g.player,action=a.enemy?null:a.action,cfg=a.enemy?ENEMY[a.kind]:null;
    const wind=a.enemy&&a.state==='attack'&&a.t<cfg.start;
    const moving=a.enemy?a.state==='idle'&&Math.abs(p.x-a.x)<cfg.alert:Math.abs(a.vx)>.5;
    c.save();c.translate(Math.round(x/3)*3,Math.round(y/3)*3);
    oval(c,0,0,18,3,'#284e493f');
    const recoil=impactPose(a.impact,g.frame,a.enemy&&!a.alive);
    c.translate(recoil.x*3,recoil.y*3);c.globalAlpha=recoil.alpha;
    if(!a.enemy&&p.protection>0&&p.flashUntil<=g.frame&&Math.floor((Number.isFinite(p.protection)?p.protection:g.frame)/3)%2===0)c.globalAlpha=.45;
    c.scale(a.dir*3,3);
    c.rotate(recoil.angle*a.dir);
    const pose={step:moving?Math.sin(frame*.3)*1.5:0,action,wind,active:a.enemy?g.enemyActive(a):g.active(action),shield:a.enemy&&g.shielded(a)};
    if(!a.enemy){
      const hero=this.heroSprite.getContext('2d');hero.clearRect(0,0,192,128);hero.save();hero.translate(80,100);drawHero(hero,heroPose(a,frame),action?.kind==='heavy');hero.restore();
      if(a.flashUntil>g.frame){hero.save();hero.globalCompositeOperation='source-in';rect(hero,0,0,192,128,'#fff0e4');hero.restore();}
      c.drawImage(this.heroSprite,-80,-100);
    }else if(a.flashUntil>g.frame){
      const hit=this.hitSprite.getContext('2d');hit.clearRect(0,0,80,48);hit.save();hit.translate(40,44);character(hit,a.kind,pose);hit.restore();
      hit.save();hit.globalCompositeOperation='source-in';rect(hit,0,0,80,48,'#fffdf2');hit.restore();c.drawImage(this.hitSprite,-40,-44);
    }else character(c,a.kind,pose);c.restore();
    if(!a.enemy){
      if(action?.kind==='parry'&&g.active(action)){c.save();c.translate(x,Y(a.y+.9));c.scale(a.dir,1);c.lineWidth=5;c.strokeStyle='#e8fff8';
        c.beginPath();c.arc(0,0,68,-Math.PI/2,Math.PI/2);c.stroke();c.strokeStyle='#7af8dc';c.lineWidth=2;c.beginPath();c.arc(0,0,74,-1.3,1.3);c.stroke();c.restore();}
      c.textAlign='center';c.font='10px monospace';c.lineWidth=3;c.strokeStyle=OUTLINE;c.strokeText('冒险者',x,y-108);c.fillStyle='#e4f8da';c.fillText('冒险者',x,y-108);return;
    }
    if(!a.alive)return;
    if(a.elite){c.fillStyle='#ffe298';c.font='bold 17px monospace';c.textAlign='center';c.fillText('♛',x,y-150);}
    const top=Y(a.y+2.2);c.textAlign='center';c.font='10px monospace';c.strokeStyle=OUTLINE;c.lineWidth=3;
    const label={chaser:'林地斥候',archer:'遗迹弩手',shield:'石甲盾卫'}[a.kind];c.strokeText(label,x,top-4);c.fillStyle='#fff2d4';c.fillText(label,x,top-4);
    rect(c,x-21,top+2,42,5,OUTLINE);rect(c,x-19,top+3,38*a.hp/a.maxHp,3,'#ee9a87');
    if(wind){const t=a.t/cfg.start;rect(c,x-21,top-19,42,5,OUTLINE);rect(c,x-19,top-18,38*t,3,'#ffd47e');
      c.font='bold 18px monospace';c.strokeText('!',x,top-25);c.fillStyle=t>.67?'#fff0c4':'#ffcd79';c.fillText('!',x,top-25);}
    if(a.stun>0){
      rect(c,x-21,top-17,42,5,OUTLINE);rect(c,x-19,top-16,38*a.stun/a.stunMax,3,'#ffe2a0');
      c.fillStyle='#fff0b2';c.font='11px monospace';c.fillText('✦ 失衡',x,top-23);
    }
    if(this.debug){c.fillStyle='#fff';c.font='10px monospace';c.fillText(`${a.index+1} ${a.state} ${Math.floor(a.t)}`,x,top-48);}
  }
  bossTelegraph(g){
    const b=g.boss,c=this.ctx;if(!b.alive||b.state!=='attack')return;
    const m=b.move,active=b.t>=m.start;
    if(m.kind==='doom'){
      for(const xx of b.zones){
        const x=X(xx-1.55),y=Y(10),w=X(3.1),h=X(9);
        rect(c,x,y,w,h,active?'#ffe9dbea':'#bc315e35');rect(c,x,Y(1)-8,w,8,active?'#fff5cd':'#ed6985');
        c.strokeStyle=active?'#fff1c8':'#e96382';c.lineWidth=3;c.setLineDash(active?[]:[8,8]);c.strokeRect(x,y,w,h);c.setLineDash([]);
        c.textAlign='center';c.font='bold 14px monospace';c.strokeStyle=OUTLINE;c.lineWidth=4;
        const text=b.t<m.lock?'致命落雷 · 即将锁定':'已锁定 · 离开红区 / 闪避';c.strokeText(text,X(xx),y-13);c.fillStyle='#fff0e1';c.fillText(text,X(xx),y-13);
        rect(c,x,Y(1)-15,w*Math.min(1,b.t/m.start),4,'#ffb4bc');
      }
    }else if(m.kind!=='sigil'){
      const left=b.dir>0?b.x+.2:b.x-m.range;
      rect(c,X(left),Y(1)-9,X(m.range-.2),7,active?'#fff6cb':'#e9b86ba0');
      c.strokeStyle='#ffe7a7';c.lineWidth=2;c.strokeRect(X(left),Y(2.6),X(m.range-.2),X(1.6));
    }
  }
  bossActor(g,b,frame){
    const c=this.ctx,x=X(b.x),y=Y(b.y),recoil=impactPose(b.impact,g.frame,!b.alive);
    c.save();c.translate(x+recoil.x*3,y+recoil.y*3);c.globalAlpha=recoil.alpha;oval(c,0,1,39,7,'#24413f66');
    c.scale(b.dir*3,3);c.rotate(recoil.angle*.35*b.dir);
    const final=b.final,wood=final?'#725a66':'#7a8a91',light=final?'#ba9b89':'#bdc9bc',glow=b.state==='exposed'?'#ffeb99':final?'#f3b2c9':'#91eee4';
    const flash=b.flashUntil>g.frame,step=b.state==='idle'?Math.sin(g.frame*.16)*2:0;
    for(const [xx,yy]of [[-10,step],[6,-step]]){rect(c,xx,-18,8,18+yy,OUTLINE);rect(c,xx+1,-17,6,14+yy,wood);rect(c,xx-2,-4+yy,12,4,OUTLINE);}
    poly(c,[[-17,-41],[-10,-48],[11,-48],[18,-40],[13,-16],[-13,-16]],OUTLINE);
    poly(c,[[-15,-40],[-9,-46],[10,-46],[16,-39],[11,-18],[-11,-18]],flash?'#fff7e2':wood);
    rect(c,-10,-39,20,5,light);rect(c,-9,-28,18,3,light);
    poly(c,[[0,-38],[7,-31],[0,-23],[-7,-31]],OUTLINE);poly(c,[[0,-36],[5,-31],[0,-25],[-5,-31]],glow);
    rect(c,-9,-61,18,17,OUTLINE);rect(c,-8,-60,16,14,flash?'#fff7e2':light);rect(c,-7,-56,14,5,wood);rect(c,2,-54,5,3,glow);
    if(final){poly(c,[[-9,-59],[-18,-71],[-13,-70],[-7,-65],[-4,-78],[0,-74],[2,-64],[12,-73],[18,-73],[10,-60]],OUTLINE);poly(c,[[-7,-60],[-13,-68],[-6,-64],[-3,-74],[0,-64],[13,-70],[8,-60]],'#b49f78');}
    else {rect(c,-12,-64,24,5,OUTLINE);rect(c,-10,-63,20,3,'#b3c18d');rect(c,-6,-68,4,5,'#79a876');}
    rect(c,-21,-40,9,18,OUTLINE);rect(c,-20,-39,7,16,wood);rect(c,12,-40,9,18,OUTLINE);rect(c,13,-39,7,16,light);
    const m=b.move,t=b.t,wind=b.state==='attack'&&t<m.start;
    let angle=.6;if(wind)angle=.6-2.6*Math.min(1,t/Math.max(1,m.start-4));else if(b.state==='attack')angle=-2+3*Math.min(1,(t-m.start+1)/Math.max(1,m.active));
    if(b.state==='exposed')angle=1.2;
    c.save();c.translate(18,-30);c.rotate(angle);rect(c,-4,-2,13,4,'#715447');rect(c,7,-6,4,12,'#d6b67d');
    poly(c,[[11,-5],[39,-5],[46,0],[39,5],[11,5]],OUTLINE);poly(c,[[12,-4],[38,-4],[43,0],[12,2]],flash?'#fff':light);rect(c,14,2,25,2,glow);c.restore();
    for(let i=0;i<b.seals;i++){rect(c,-12+i*10,-83,5,5,glow);rect(c,-11+i*10,-84,3,7,glow);}
    c.restore();
  }
  effects(g){
    const c=this.ctx;
    for(const e of g.events){const age=g.frame-e.frame;if(age<0||age>27)continue;
      if(!['hit','kill','break','block','parry','hurt','evade'].includes(e.type))continue;
      const color={hit:'#fff4d7',kill:'#e7ffc7',break:'#ffe093',block:'#d9edff',parry:'#b7ffea',hurt:'#f59d98',evade:'#9be8ed'}[e.type];
      const random=rng(e.frame*199+e.x*17),x=X(e.x),y=Y(e.y);c.globalAlpha=Math.max(0,1-age/27);
      if(['hit','kill','hurt','break'].includes(e.type)&&age<7){
        const size=(e.type==='break'?25:18)*(1-age/8);c.save();c.translate(x,y);c.rotate(Math.PI/4);
        poly(c,[[-size,-2],[-3,-3],[-2,-size],[2,-size],[3,-3],[size,-2],[size,2],[3,3],[2,size],[-2,size],[-3,3],[-size,2]],color);
        rect(c,-3,-3,6,6,'#fffef1');c.restore();
      }
      for(let i=0;i<10;i++){const angle=random()*Math.PI*2,speed=2+random()*6;rect(c,x+Math.cos(angle)*age*speed*.45,y+Math.sin(angle)*age*speed*.45+age*.4,3,3,color);}
      if(['break','parry','block','evade'].includes(e.type)){c.font='bold 13px monospace';c.textAlign='center';c.lineWidth=3;c.strokeStyle=OUTLINE;const text={break:'破盾!',parry:'招架成功',block:'格挡',evade:'闪避成功'}[e.type],labelY=y-(e.type==='break'?102:86)-age*.8;c.strokeText(text,x,labelY);c.fillStyle=color;c.fillText(text,x,labelY);}
      c.globalAlpha=1;
    }
  }
  drawDebug(g){
    const c=this.ctx;c.lineWidth=1;c.strokeStyle='#89ffe6';c.strokeRect(X(g.player.x-.35),Y(g.player.y+1.8),X(.7),X(1.8));
    for(const e of g.enemies)if(e.alive){c.strokeStyle='#ffdb87';c.strokeRect(X(e.x-.4),Y(e.y+1.8),X(.8),X(1.8));}
    c.strokeStyle='#fff';c.strokeRect(X(g.wall.left),Y(g.wall.top),X(g.wall.right-g.wall.left),X(g.wall.top-g.wall.bottom));
  }
}
