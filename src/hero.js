import { movesFor } from './weapons.js';
const clamp=n=>Math.max(0,Math.min(1,n));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};

// Pose time follows the simulation action, so hitstop and pause freeze the blade.
export function heroPose(p,frame){
  const long=p.weapon==='glaive',rest=long?-.45:.65;
  const speed=Math.min(1,Math.abs(p.vx||0)/7),phase=p.x*4.6*p.dir,step=Math.sin(phase);
  const pose={bodyX:0,bodyY:Math.sin(frame/22)*.45,lean:0,head:0,
    frontFootX:3,frontFootY:0,backFootX:-3,backFootY:-1,
    handX:8,handY:-14,backHandX:-7,backHandY:-12,sword:rest,cape:Math.sin(frame/14),swing:false,roll:0,tuck:0,weapon:p.weapon||'blade'};
  if(p.grounded&&speed>.08){
    Object.assign(pose,{bodyY:-Math.abs(Math.cos(phase))*1.4*speed,lean:.15*Math.sign(p.vx)*p.dir*speed,
      frontFootX:3+step*7*speed,frontFootY:-Math.max(0,Math.cos(phase))*5*speed,
      backFootX:-3-step*7*speed,backFootY:-Math.max(0,-Math.cos(phase))*5*speed,
      handX:8-step*3*speed,handY:-14+step*2*speed,backHandX:-7+step*5*speed,
      backHandY:-13-step*2*speed,cape:3*speed+Math.sin(phase-.8)*2*speed,sword:.25+step*.12*speed});
  }else if(p.grounded===false){
    const rising=p.vy>0;
    Object.assign(pose,{bodyY:0,lean:rising?.1:-.08,head:rising?-.06:.08,
      frontFootX:rising?7:5,frontFootY:rising?-7:-1,backFootX:-5,backFootY:rising?-1:-5,
      handX:9,handY:rising?-18:-15,backHandX:-9,backHandY:rising?-18:-13,
      sword:rising?-.25:.45,cape:rising?4:-2});
  }
  if(long){pose.sword=rest;pose.backHandX=pose.handX-6;pose.backHandY=pose.handY+3;}
  const a=p.action,m=a&&movesFor(p.weapon)[a.kind];
  if(!m)return pose;
  if(m.range){
    const t=a.t,raised=-2.05,down=long?.5:a.kind==='heavy'?1:.85;
    let wind=0,cut=0,recover=0;
    if(t<m.start)wind=ease(t/Math.max(1,m.start-1));
    else {wind=1;cut=1-(1-clamp((t-m.start+1)/m.active))**3;recover=ease((t-(m.start+m.active))/(m.end-m.start-m.active-1));}
    pose.swing=t>=m.start&&t<m.start+m.active;
    pose.sword=t<m.start?mix(rest,raised,wind):mix(mix(raised,down,cut),rest,recover);
    pose.handX=t<m.start?mix(8,0,wind):mix(mix(0,12,cut),8,recover);
    pose.handY=t<m.start?mix(-14,long?-30:-25,wind):mix(mix(long?-30:-25,long?-28:a.kind==='heavy'?-24:-21,cut),-14,recover);
    pose.lean=t<m.start?mix(0,-.16,wind):mix(mix(-.16,.12,cut),0,recover);
    pose.bodyY=t<m.start?-wind:mix(mix(-1,1,cut),0,recover);
    pose.bodyX=t<m.start?-wind:mix(cut*1.5,0,recover);
    pose.head=-pose.lean*.45;pose.cape=2+cut*3-recover*3;
    pose.backHandX=long||a.kind==='heavy'?pose.handX-3:-7;
    pose.backHandY=long||a.kind==='heavy'?pose.handY+2:-13+cut*3;
    if(p.grounded){pose.frontFootX=6;pose.frontFootY=0;pose.backFootX=-6;pose.backFootY=0;}
  }else if(a.kind==='parry'){
    const recover=ease((a.t-8)/Math.max(1,(a.finish??m.end)-9));
    pose.handX=mix(10,8,recover);pose.handY=mix(-19,-14,recover);pose.sword=mix(-1.2,.65,recover);
    pose.lean=-.1*(1-recover);pose.backHandX=mix(1,-7,recover);pose.backHandY=mix(-16,-12,recover);pose.bodyY=1-recover;
  }else if(a.kind==='dodge'){
    const tuck=clamp(a.t/3)*clamp((m.end-1-a.t)/3);
    pose.roll=Math.PI*2*ease(a.t/(m.end-1));pose.tuck=tuck;pose.bodyY=0;pose.lean=0;
    pose.frontFootX=mix(3,5,tuck);pose.frontFootY=-5*tuck;pose.backFootX=mix(-3,-5,tuck);pose.backFootY=mix(-1,-6,tuck);
    pose.handX=mix(8,6,tuck);pose.handY=mix(-14,-17,tuck);pose.backHandX=mix(-7,-4,tuck);pose.backHandY=mix(-12,-16,tuck);pose.sword=mix(.65,-2.5,tuck);pose.cape=3;
  }else if(a.kind==='hurt'){
    const recover=1-ease(a.t/(m.end-1));pose.bodyY=2*recover;pose.head=-.12*recover;
    pose.handX=mix(8,5,recover);pose.handY=mix(-14,-17,recover);pose.sword=mix(.65,.3,recover);pose.backHandX=mix(-7,-9,recover);pose.cape=mix(pose.cape,-2,recover);
  }
  return pose;
}

export function impactPose(impact,frame,dead=false){
  const age=impact?frame-impact.frame:99;
  if(age<0||age>=14)return {x:0,y:0,angle:0,alpha:1};
  const dir=impact.dir,power=impact.kind==='block'?.35:impact.heavy?1.3:1;
  const kick=(1-age/14)**2*power;
  return {x:dir*(dead?age*.8:2.5*kick)+Math.sin(age*3)*kick*.6,
    y:dead?-Math.sin(age/14*Math.PI)*3:-kick*.6,
    angle:dir*(dead?.15+age*.07:.26*kick),alpha:dead?clamp(1-age/14):1};
}

const outline='#25313f';
function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function poly(c,points,color){c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.closePath();c.fill();}
function limb(c,points,color,width=3){
  c.lineCap='square';c.lineJoin='round';
  for(const [stroke,w] of [[outline,width+2],[color,width]]){
    c.strokeStyle=stroke;c.lineWidth=w;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.stroke();
  }
}
export function drawHero(c,p,heavy=false){
  c.save();
  if(p.roll){c.translate(0,mix(-15,-11,p.tuck));c.rotate(p.roll);c.scale(mix(1,.85,p.tuck),mix(1,.7,p.tuck));c.translate(0,mix(15,16,p.tuck));}
  for(const [footX,footY,hip,color] of [[p.backFootX,p.backFootY,-3,'#425467'],[p.frontFootX,p.frontFootY,3,'#69798a']]){
    limb(c,[[hip+p.bodyX,-8+p.bodyY],[footX*.5+hip*.5,-4+footY*.3],[footX,footY-2]],color);
    rect(c,footX-2,footY-3,7,3,outline);rect(c,footX-1,footY-3,5,2,'#796059');
  }
  c.translate(p.bodyX,p.bodyY);c.rotate(p.lean);
  poly(c,[[-5,-20],[-10-p.cape,-17],[-11-p.cape,-7+Math.sin(p.cape)*2],[-4,-6]],outline);
  poly(c,[[-6,-19],[-9-p.cape,-16],[-9-p.cape,-8],[-4,-8]],'#2a416f');
  poly(c,[[-6,-19],[-7-p.cape,-15],[-9-p.cape,-9],[-6,-10]],'#527ab9');
  limb(c,[[-4,-17],[-7,-15],[p.backHandX,p.backHandY]],'#2a416f');
  rect(c,p.backHandX-1,p.backHandY-1,3,3,'#dcae8b');
  rect(c,-6,-19,13,12,outline);rect(c,-5,-18,11,9,'#4c72bb');rect(c,-5,-17,3,8,'#2a416f');
  rect(c,-2,-16,5,7,'#b39266');rect(c,-5,-10,11,2,'#564747');rect(c,-1,-10,3,2,'#f1ce79');
  c.save();c.translate(0,-18);c.rotate(p.head);c.translate(0,18);
  poly(c,[[-7,-27],[-4,-31],[4,-31],[8,-27],[8,-17],[-7,-17]],outline);
  poly(c,[[-6,-26],[-3,-30],[3,-30],[7,-26],[7,-18],[-6,-18]],'#4c72bb');
  rect(c,-6,-25,4,7,'#2a416f');rect(c,0,-25,7,7,outline);rect(c,1,-24,6,5,'#f0c29c');
  rect(c,5,-23,2,2,'#29313e');rect(c,6,-24,1,1,'#fff2cc');rect(c,-3,-29,6,2,'#7294ce');rect(c,-5,-18,12,2,'#c9aa7a');c.restore();
  if(p.swing){
    const radius=p.weapon==='glaive'?(heavy?55:48):heavy?35:26,points=[],start=Math.max(-2.1,p.sword-1.7);
    for(let i=0;i<=12;i++){const a=mix(start,p.sword,i/12);points.push([p.handX+Math.cos(a)*radius,p.handY+Math.sin(a)*radius]);}
    for(let i=12;i>=0;i--){const a=mix(start,p.sword,i/12);points.push([p.handX+Math.cos(a)*(radius-7),p.handY+Math.sin(a)*(radius-7)]);}
    poly(c,points,heavy?'#ffe29dbb':'#d7fff4bb');
    c.strokeStyle=heavy?'#fff3ca':'#f0fffa';c.lineWidth=1.5;c.beginPath();points.slice(0,13).forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.stroke();
  }
  limb(c,[[5,-17],[(5+p.handX)*.5+2,(-17+p.handY)*.5+2],[p.handX,p.handY]],'#6385c1');
  rect(c,p.handX-1,p.handY-1,3,3,'#f0c29c');
  c.save();c.translate(p.handX,p.handY);c.rotate(p.sword);
  if(p.weapon==='glaive'){
    rect(c,-10,-2,32,4,outline);rect(c,-9,-1,31,2,'#b4976d');rect(c,16,-4,3,8,'#e1c578');
    poly(c,[[19,-4],[42,-4],[49,0],[42,4],[19,3]],outline);poly(c,[[20,-3],[41,-3],[47,0],[21,1]],'#e5f4e3');rect(c,21,2,20,1,'#72b9bd');
  }else {
    rect(c,-3,-1,5,3,'#6b4d4b');rect(c,1,-3,2,6,'#dcb477');
    poly(c,[[3,-2],[17,-2],[21,0],[17,2],[3,2]],outline);
    poly(c,[[4,-1],[17,-1],[19,0],[4,1]],'#f2eed7');rect(c,4,1,13,1,'#9eb8b7');
  }c.restore();c.restore();
}
