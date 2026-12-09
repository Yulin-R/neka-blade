import { movesFor,shotAim } from './weapons.js';
import { CHARACTERS } from './characters.js';
const clamp=n=>Math.max(0,Math.min(1,n));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};

// Pose time follows the simulation action, so hitstop and pause freeze the blade.
export function heroPose(p,frame){
  const long=p.weapon==='glaive',rapier=p.weapon==='rapier',hammer=p.weapon==='hammer',twoHanded=long||hammer,rest=hammer?-1.05:long?-.45:rapier?-.25:.65;
  const speed=Math.min(1,Math.abs(p.vx||0)/7),phase=p.x*4.6*p.dir,step=Math.sin(phase);
  const ranged=p.weapon==='bow'||p.weapon==='staff',ray=ranged?shotAim(p):null,pitch=ray?-Math.atan2(ray.dy,Math.abs(ray.dx)):0;
  const pose={bodyX:0,bodyY:Math.sin(frame/22)*.45,lean:0,head:0,
    frontFootX:3,frontFootY:0,backFootX:-3,backFootY:-1,
    handX:8,handY:-14,backHandX:-7,backHandY:-12,sword:rest,cape:Math.sin(frame/14),swing:false,roll:0,tuck:0,weapon:p.weapon||'blade',character:p.character||'wanderer',facing:p.dir||1};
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
  if(twoHanded){pose.sword=rest;pose.backHandX=pose.handX-6;pose.backHandY=pose.handY+3;}
  if(rapier){pose.sword=rest;pose.handY=-18;pose.backHandX=-9;pose.backHandY=-14;}
  if(ranged){pose.handX=4+Math.cos(pitch)*8;pose.handY=-17+Math.sin(pitch)*8;pose.sword=pitch-pose.lean;pose.backHandX=pose.handX-Math.cos(pose.sword)*8;pose.backHandY=pose.handY-Math.sin(pose.sword)*8;}
  const a=p.action,m=a&&movesFor(p.weapon)[a.kind];
  if(!m){if(p.castTime>0){const cast=Math.sin(p.castTime/16*Math.PI);pose.handY-=10*cast;pose.backHandX=2;pose.backHandY=-20;pose.lean=-.1*cast;pose.cast=cast;}return pose;}
  if(m.projectile){
    const draw=clamp(a.t/m.start),release=a.t>=m.start,pull=p.weapon==='bow'?(release?2:2+7*draw):6;pose.lean=release?.1:-.08*draw;pose.sword=pitch-pose.lean;pose.backHandX=pose.handX-Math.cos(pose.sword)*pull;pose.backHandY=pose.handY-Math.sin(pose.sword)*pull;pose.cast=!release?draw:0;
  }else if(m.thrust){
    const t=a.t,wind=ease(t/Math.max(1,m.start-1)),extension=clamp((t-m.start+1)/m.active),recover=ease((t-m.start-m.active)/(m.end-m.start-m.active-1));
    pose.thrust=true;pose.swing=t>=m.start&&t<m.start+m.active;
    pose.handX=t<m.start?mix(8,3,wind):mix(mix(3,29,extension),8,recover);
    pose.handY=-18;pose.lean=t<m.start?-.08*wind:mix(.08,0,recover);
    pose.sword=t<m.start?mix(rest,.08,wind):mix(-pose.lean,rest,recover);
    pose.bodyX=t<m.start?-wind:mix(2,0,recover);pose.head=-pose.lean*.45;
    pose.backHandX=-9;pose.backHandY=-15;pose.cape=2;
    if(p.grounded){pose.frontFootX=7;pose.frontFootY=0;pose.backFootX=-6;pose.backFootY=0;}
  }else if(m.range){
    const t=a.t,second=a.kind==='light2',raised=hammer||second?-2.3:-2.05,down=hammer?.2:rapier?.35:long?.5:a.kind==='heavy'?1:.85;
    let wind=0,cut=0,recover=0;
    if(t<m.start)wind=ease(t/Math.max(1,m.start-1));
    else {wind=1;cut=1-(1-clamp((t-m.start+1)/m.active))**3;recover=ease((t-(m.start+m.active))/(m.end-m.start-m.active-1));}
    pose.swing=t>=m.start&&t<m.start+m.active;
    pose.sword=t<m.start?mix(rest,raised,wind):mix(mix(raised,down,cut),rest,recover);
    pose.handX=t<m.start?mix(8,second?-3:0,wind):mix(mix(second?-3:0,12,cut),8,recover);
    pose.handY=t<m.start?mix(-14,twoHanded?-30:-25,wind):mix(mix(twoHanded?-30:-25,twoHanded?-28:a.kind==='heavy'?-24:-21,cut),-14,recover);
    pose.lean=t<m.start?mix(0,second?-.23:-.16,wind):mix(mix(second?-.23:-.16,.12,cut),0,recover);
    pose.bodyY=t<m.start?wind*(second?1:-1):mix(mix(second?1:-1,1,cut),0,recover);
    pose.bodyX=t<m.start?-wind*(second?2:1):mix(cut*(second?2.5:1.5),0,recover);
    pose.head=-pose.lean*.45;pose.cape=2+cut*3-recover*3;
    pose.backHandX=rapier?-9:twoHanded||a.kind==='heavy'?pose.handX-3:-7;
    pose.backHandY=rapier?-14:twoHanded||a.kind==='heavy'?pose.handY+2:-13+cut*3;
    if(p.grounded){pose.frontFootX=second?8:6;pose.frontFootY=0;pose.backFootX=second?-4:-6;pose.backFootY=0;}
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
  const palette=CHARACTERS[p.character]||CHARACTERS.wanderer,blue=palette.color,shade=palette.shade,light=palette.light;
  const rightNear=p.facing<0;
  c.save();
  if(p.roll){c.translate(0,mix(-15,-11,p.tuck));c.rotate(p.roll);c.scale(mix(1,.85,p.tuck),mix(1,.7,p.tuck));c.translate(0,mix(15,16,p.tuck));}
  for(const [footX,footY,hip,color] of [[p.backFootX,p.backFootY,-3,'#425467'],[p.frontFootX,p.frontFootY,3,'#69798a']]){
    limb(c,[[hip+p.bodyX,-8+p.bodyY],[footX*.5+hip*.5,-4+footY*.3],[footX,footY-2]],color);
    rect(c,footX-2,footY-3,7,3,outline);rect(c,footX-1,footY-3,5,2,'#796059');
  }
  c.translate(p.bodyX,p.bodyY);c.rotate(p.lean);
  poly(c,[[-5,-20],[-10-p.cape,-17],[-11-p.cape,-7+Math.sin(p.cape)*2],[-4,-6]],outline);
  poly(c,[[-6,-19],[-9-p.cape,-16],[-9-p.cape,-8],[-4,-8]],shade);
  poly(c,[[-6,-19],[-7-p.cape,-15],[-9-p.cape,-9],[-6,-10]],blue);
  if(p.character==='wanderer'){poly(c,[[-5,-19],[-13-p.cape,-17],[-17-p.cape,-9],[-9-p.cape,-11]],'#bba785');rect(c,-9-p.cape,-14,4,2,'#e7d19d');}
  // A right-handed character exposes the other arm when turning, rather than swapping hands.
  if(rightNear)freeHand(c,p,-4,shade,heavy);else armedHand(c,p,heavy,-4,shade);
  rect(c,-6,-19,13,12,outline);rect(c,-5,-18,11,9,blue);rect(c,-5,-17,3,8,shade);
  rect(c,-2,-16,5,7,'#b39266');rect(c,-5,-10,11,2,'#564747');rect(c,-1,-10,3,2,'#f1ce79');
  if(p.character==='warden'){poly(c,[[-8,-20],[-3,-22],[0,-17],[-4,-13],[-9,-15]],'#afc794');rect(c,-6,-19,3,4,'#dfdab6');poly(c,[[1,-9],[7,-10],[9,-3],[2,-4]],shade);}
  if(p.character==='mystic'){poly(c,[[-5,-12],[-7,-2],[0,-5],[7,-2],[5,-12]],blue);rect(c,-3,-7,2,2,'#d8c8ec');rect(c,4,-5,2,2,'#d8c8ec');}
  c.save();c.translate(0,-18);c.rotate(p.head);c.translate(0,18);
  poly(c,[[-7,-27],[-4,-31],[4,-31],[8,-27],[8,-17],[-7,-17]],outline);
  poly(c,[[-6,-26],[-3,-30],[3,-30],[7,-26],[7,-18],[-6,-18]],blue);
  rect(c,-6,-25,4,7,shade);rect(c,0,-25,7,7,outline);rect(c,1,-24,6,5,'#f0c29c');
  rect(c,5,-23,2,2,'#29313e');rect(c,6,-24,1,1,'#fff2cc');rect(c,-3,-29,6,2,light);rect(c,-5,-18,12,2,'#c9aa7a');
  if(p.character==='warden'){rect(c,-8,-27,4,12,'#c3d1ae');poly(c,[[-6,-29],[-10,-38],[-6,-37],[-3,-32],[0,-29]],'#a4d882');poly(c,[[3,-29],[7,-37],[10,-39],[8,-32],[6,-29]],'#c9dba3');rect(c,-5,-27,12,2,'#e1dab6');}
  if(p.character==='mystic'){poly(c,[[-10,-29],[-4,-43],[1,-39],[4,-34],[10,-29]],outline);poly(c,[[-8,-30],[-4,-40],[3,-33],[7,-30]],blue);rect(c,-10,-30,21,3,shade);rect(c,-1,-34,3,3,'#ffe9a7');rect(c,-5,-38,2,2,'#d3c8f3');}
  c.restore();
  if(rightNear)armedHand(c,p,heavy,5,blue);else freeHand(c,p,5,blue,heavy);
  c.restore();
}
function freeHand(c,p,shoulder,color,heavy){
  const x=p.backHandX+(shoulder===5&&p.weapon==='blade'&&!heavy?12:0);
  limb(c,[[shoulder,-17],[(shoulder+x)*.5,-15],[x,p.backHandY]],color);
  rect(c,x-1,p.backHandY-1,3,3,'#dcae8b');
}
function armedHand(c,p,heavy,shoulder,color){
  if(p.swing&&p.thrust){
    const tipX=p.handX+Math.cos(p.sword)*37,tipY=p.handY+Math.sin(p.sword)*37;
    poly(c,[[p.handX-13,p.handY-2],[tipX-4,tipY-3],[tipX+6,tipY],[tipX-4,tipY+3],[p.handX-13,p.handY+2]],'#c5fff5aa');
    c.strokeStyle='#effffc';c.lineWidth=1.5;c.beginPath();c.moveTo(p.handX-8,p.handY);c.lineTo(tipX+6,tipY);c.stroke();
  }else if(p.swing){
    const radius=p.weapon==='glaive'?(heavy?55:48):p.weapon==='hammer'?(heavy?46:40):p.weapon==='rapier'?29:heavy?35:26,points=[],start=Math.max(-2.1,p.sword-1.7);
    for(let i=0;i<=12;i++){const a=mix(start,p.sword,i/12);points.push([p.handX+Math.cos(a)*radius,p.handY+Math.sin(a)*radius]);}
    for(let i=12;i>=0;i--){const a=mix(start,p.sword,i/12);points.push([p.handX+Math.cos(a)*(radius-7),p.handY+Math.sin(a)*(radius-7)]);}
    poly(c,points,heavy?'#ffe29dbb':'#d7fff4bb');
    c.strokeStyle=heavy?'#fff3ca':'#f0fffa';c.lineWidth=1.5;c.beginPath();points.slice(0,13).forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.stroke();
  }
  limb(c,[[shoulder,-17],[(shoulder+p.handX)*.5+2,(-17+p.handY)*.5+2],[p.handX,p.handY]],color);
  rect(c,p.handX-1,p.handY-1,3,3,'#f0c29c');
  c.save();c.translate(p.handX,p.handY);c.rotate(p.sword);
  if(p.weapon==='bow'){
    limb(c,[[0,-17],[6,-10],[8,0],[6,10],[0,17]],'#c7a571',2);c.strokeStyle='#e9ead2';c.lineWidth=1;c.beginPath();c.moveTo(0,-17);c.lineTo(-2-(p.cast||0)*7,0);c.lineTo(0,17);c.stroke();
    poly(c,[[0,-17],[-4,-22],[4,-20],[6,-13]],'#8cbd91');poly(c,[[0,17],[-4,21],[4,20],[6,13]],'#8cbd91');rect(c,6,-3,3,6,'#e3c585');
    rect(c,-9,-1,28,2,'#eeeaca');poly(c,[[17,-3],[22,0],[17,3]],'#a9e3ce');
  }else if(p.weapon==='staff'){
    c.rotate(Math.PI/2);
    rect(c,0,-13,3,33,outline);rect(c,1,-13,1,32,'#c6aa7c');poly(c,[[-5,-16],[2,-24],[8,-16],[2,-9]],outline);poly(c,[[-3,-16],[2,-21],[6,-16],[2,-11]],'#b5b7ff');rect(c,1,-19,2,6,'#f6e9fc');
    limb(c,[[-4,-13],[-8,-21],[-3,-25]],'#a594be',1);limb(c,[[6,-13],[11,-19],[8,-24]],'#c0afd7',1);rect(c,0,8,3,3,'#d4be85');
    if(p.cast){c.strokeStyle='#dbcaff';c.lineWidth=1;c.strokeRect(-7-p.cast*3,-25-p.cast*3,18+p.cast*6,18+p.cast*6);}
  }else if(p.weapon==='rapier'){
    rect(c,-8,-2,10,4,outline);rect(c,-7,-1,9,2,'#59667f');rect(c,-9,-2,3,4,'#d8c18b');
    poly(c,[[1,-4],[5,-6],[8,-3],[7,4],[3,6],[0,3]],outline);
    poly(c,[[2,-3],[5,-4],[6,-2],[5,3],[3,4],[2,2]],'#dfc887');
    poly(c,[[7,-2],[32,-1],[37,0],[32,1],[7,2]],outline);
    poly(c,[[8,-1],[32,0],[35,0],[8,1]],'#effff8');rect(c,9,0,20,1,'#7dcac5');
  }else if(p.weapon==='hammer'){
    rect(c,-10,-3,38,6,outline);rect(c,-9,-2,35,4,'#8b6d51');rect(c,-6,-2,3,4,'#d5bc82');
    poly(c,[[22,-12],[38,-12],[42,-7],[42,7],[38,12],[22,12],[19,7],[19,-7]],outline);
    poly(c,[[23,-10],[36,-10],[39,-6],[39,6],[36,10],[23,10],[22,6],[22,-6]],'#7d9493');
    rect(c,25,-9,4,18,'#bdd0bb');rect(c,34,-8,3,16,'#4e7078');rect(c,21,-3,19,6,'#b79a65');
    poly(c,[[29,-7],[33,-3],[30,0],[34,4],[31,7],[28,2],[30,-1],[27,-4]],'#d9edc7');
  }else if(p.weapon==='glaive'){
    rect(c,-10,-2,32,4,outline);rect(c,-9,-1,31,2,'#b4976d');rect(c,16,-4,3,8,'#e1c578');
    poly(c,[[19,-4],[42,-4],[49,0],[42,4],[19,3]],outline);poly(c,[[20,-3],[41,-3],[47,0],[21,1]],'#e5f4e3');rect(c,21,2,20,1,'#72b9bd');
    poly(c,[[25,-3],[29,-1],[25,1],[27,-1]],'#66aebb');rect(c,34,-2,2,3,'#83bdc0');rect(c,-7,-2,2,4,'#d8c18b');
  }else {
    rect(c,-3,-1,5,3,'#6b4d4b');rect(c,1,-3,2,6,'#dcb477');
    poly(c,[[3,-2],[17,-2],[21,0],[17,2],[3,2]],outline);
    poly(c,[[4,-1],[17,-1],[19,0],[4,1]],'#f2eed7');rect(c,4,1,13,1,'#9eb8b7');
    rect(c,5,-1,2,2,'#c7ddd1');poly(c,[[-2,1],[-5,6],[-9,6],[-6,3]],'#a77167');
  }c.restore();
}
