import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/combat.js';
import { heroPose,drawHero } from '../src/hero.js';

const make=weapon=>new Game({weapon,room:{enemies:[]},autoRetry:false});
const parallel=(s,target)=>{const dx=target.x-s.x,dy=target.y-s.y;assert.ok(Math.abs(s.vx*dy-s.vy*dx)<1e-7,JSON.stringify({s,target}));assert.ok(s.vx*dx+s.vy*dy>0);};

test('弓和法杖朝鼠标四象限及正上正下射击，弹道穿过目标点',()=>{
  for(const weapon of ['bow','staff'])for(const target of [{x:.1,y:6},{x:12,y:6},{x:.1,y:.1},{x:12,y:.1},{x:2,y:12},{x:2,y:.1}]){
    const g=make(weapon);for(let i=0;i<=g.moves.light1.start;i++)g.tick({light:i===0,aimTarget:target});
    assert.equal(g.projectiles.length,1);parallel(g.projectiles[0],target);
  }
});
test('远程可朝鼠标倒退移动；蓄势中换边按最新鼠标发射，按住不连发',()=>{
  for(const weapon of ['bow','staff']){
    const g=make(weapon);g.tick({light:true,move:1,aimTarget:{x:.1,y:4}});
    assert.ok(g.player.vx>0);assert.equal(g.player.dir,-1);
    const target={x:12,y:8};for(let i=0;i<g.moves.light1.start;i++)g.tick({light:true,aimTarget:target});
    parallel(g.projectiles[0],target);for(let i=0;i<70;i++)g.tick({light:true,aimTarget:target});
    assert.equal(g.events.filter(e=>e.type==='shot'&&e.text===weapon).length,1);
    assert.equal(g.player.dir,1);
  }
});
test('鼠标瞄准不改变近战方向、翻滚锁向或暂停状态',()=>{
  const blade=make('blade');blade.tick({light:true,move:1,aimTarget:{x:.1,y:6}});assert.equal(blade.player.dir,1);assert.equal(blade.player.action.dir,1);
  const g=make('bow');g.tick({move:1,dodge:true,aimTarget:{x:.1,y:6}});assert.equal(g.player.action.dir,1);
  for(let i=0;i<8;i++){g.tick({move:-1,aimTarget:{x:.1,y:6}});assert.equal(g.player.action.dir,1);assert.equal(g.player.dir,1);}
  g.paused=true;const before=JSON.stringify(g.player);g.tick({aimTarget:{x:30,y:15}});assert.equal(JSON.stringify(g.player),before);
});
test('没有鼠标时W/S旧瞄准继续可用，非法或零距离目标不产生NaN',()=>{
  for(const weapon of ['bow','staff'])for(const target of [undefined,{x:NaN,y:3},{x:2,y:2.1}]){
    const g=make(weapon);for(let i=0;i<=g.moves.light1.start;i++)g.tick({light:i===0,aim:1,aimTarget:target});
    const s=g.projectiles[0];assert.ok(s.vx>0&&s.vy>0);assert.ok(Object.values(s).filter(v=>typeof v==='number').every(Number.isFinite));
  }
});
test('法杖蓄力散射以鼠标方向为中轴，仍为三发且每次按键只释放一次',()=>{
  const g=make('staff'),target={x:.1,y:8};for(let i=0;i<=g.moves.heavy.start;i++)g.tick({heavy:true,aimTarget:target});
  assert.equal(g.projectiles.length,3);parallel(g.projectiles[1],target);assert.equal(g.events.filter(e=>e.type==='shot').length,1);
});
test('三角色六武器左右朝向均由右手主握，右臂随身体远近改变遮挡',()=>{
  for(const character of ['wanderer','warden','mystic'])for(const weapon of ['blade','glaive','bow','staff','rapier','hammer'])for(const dir of [1,-1]){
    const g=make(weapon);g.player.character=character;g.player.dir=dir;const p=heroPose(g.player,60),events=[];let points=[];
    const c=new Proxy({beginPath(){points=[];},moveTo(x,y){points.push([x,y]);},lineTo(x,y){points.push([x,y]);},stroke(){events.push({type:'stroke',points:[...points]});},fillRect(x,y,w,h){events.push({type:'rect',x,y,w,h});}},{get:(o,k)=>k in o?o[k]:()=>{}});
    drawHero(c,p);const body=events.findIndex(e=>e.type==='rect'&&e.x===-6&&e.y===-19&&e.w===13&&e.h===12);
    const arm=events.findIndex(e=>e.type==='stroke'&&e.points[0]?.[0]===(dir===1?-4:5)&&e.points[0]?.[1]===-17&&e.points.at(-1)?.[0]===Math.round(p.handX)&&e.points.at(-1)?.[1]===Math.round(p.handY));
    assert.ok(body>=0&&arm>=0,character+' '+weapon+' '+dir+' right shoulder must reach weapon grip');
    assert.equal(arm<body,dir===1,'right arm must be far when facing right, near when facing left');
  }
});
