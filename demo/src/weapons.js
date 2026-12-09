export const MOVES = {
  light1: { start: 5, active: 3, end: 18, range: 1.9, low: -.65, high: .65, cancel: 12 },
  light2: { start: 6, active: 3, end: 22, range: 2.2, low: -.7, high: .7, cancel: 15 },
  air: { start: 5, active: 4, end: 20, range: 1.8, low: -1, high: .5, cancel: 15 },
  heavy: { start: 18, active: 4, end: 42, range: 2.8, low: -.75, high: .75, cancel: 34 },
  parry: { start: 1, active: 7, end: 24, radius:1.5 },
  dodge: { end: 18 }, hurt: { end: 15 },
};
export const LONG_MOVES={
  light1:{start:10,active:5,end:30,range:3.2,low:-.9,high:.9,cancel:22},
  light2:{start:14,active:5,end:38,range:3.7,low:-.9,high:1,cancel:30},
  air:{start:9,active:6,end:28,range:3,low:-1.6,high:.6,cancel:22},
  heavy:{start:26,active:6,end:56,range:4.2,low:-1,high:1,cancel:48,step:8},
  parry:{start:3,active:5,end:32,radius:2},
  dodge:MOVES.dodge,hurt:MOVES.hurt,
};
const bowMoves={...MOVES,light1:{start:12,active:1,end:30,projectile:true,power:1,speed:22},light2:{start:14,active:1,end:32,projectile:true,power:1,speed:22},air:{start:12,active:1,end:30,projectile:true,power:1,speed:22},heavy:{start:30,active:1,end:54,projectile:true,power:3,speed:28,pierce:2,cancel:46}};
const staffMoves={...MOVES,light1:{start:16,active:1,end:34,projectile:true,power:1,speed:16},light2:{start:18,active:1,end:36,projectile:true,power:1,speed:16},air:{start:16,active:1,end:34,projectile:true,power:1,speed:16},heavy:{start:36,active:1,end:60,projectile:true,power:2,speed:13,fan:true,cancel:52}};
export const WEAPONS={blade:{name:'巡行刀',description:'快速连斩 · 灵活反弹',moves:MOVES},glaive:{name:'坠星长刀',description:'双手下劈 · 远距踏斩',moves:LONG_MOVES},
  bow:{name:'林弦弓',description:'直线快箭 · 蓄力贯穿破盾',moves:bowMoves,ranged:true},staff:{name:'星枝法杖',description:'星光弹 · 蓄力三向散射破盾',moves:staffMoves,ranged:true}};
export const movesFor=weapon=>(WEAPONS[weapon]||WEAPONS.blade).moves;

// Projectile emission and the aiming guide share the same world-space ray.
export function shotAim(p){
  const dir=p.action?.dir??p.dir??1,angle=(p.aim||0)*.55,target=p.aimTarget;
  if(Number.isFinite(target?.x)&&Number.isFinite(target?.y)){
    const x=target.x-p.x,y=target.y-(p.y+1.1),length=Math.hypot(x,y);
    if(length>1e-6){const dx=x/length,dy=y/length;return {x:p.x+dx*.45,y:p.y+1.1+dy*.45,dx,dy};}
  }
  return {x:p.x+dir*.45,y:p.y+1.1,dx:Math.cos(angle)*dir,dy:Math.sin(angle)};
}
