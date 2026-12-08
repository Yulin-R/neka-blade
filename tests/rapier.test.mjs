import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HZ } from '../src/combat.js';
import { RAPIER_MOVES, WEAPONS } from '../src/weapons.js';
import { heroPose, drawHero } from '../src/hero.js';
import { defaultProfile, loadProfile, rollReward, ownedQuality } from '../src/progression.js';
import { Expedition } from '../src/expedition.js';
import { Session } from '../src/session.js';
import { battleOptions } from '../src/levels.js';
import { roomRoute, bossRoute } from './demo-route.mjs';

const tick=(g,n,input={})=>{for(let i=0;i<n;i++)g.tick(i?{}:input);};
function fixture(enemies,dir=1){
  const g=new Game({weapon:'rapier',room:{enemies},autoRetry:false});
  g.player.x=dir===1?5:11;g.player.dir=dir;g.phase='combat';
  for(const e of g.enemies){e.ai=false;e.hp=e.maxHp=10;}
  return g;
}
function strike(g){g.begin('heavy');g.player.action.t=RAPIER_MOVES.heavy.start;g.resolvePlayerAttack();}

test('细剑真实输入：轻击3帧、二段连劈、空中劈，重刺12帧且40帧完整动作',()=>{
  const g=fixture([['chaser',6,1]]);g.tick({light:true});tick(g,2);assert.equal(g.enemies[0].hp,10);
  g.tick();assert.equal(g.enemies[0].hp,9);
  while(g.player.action.t<10)g.tick();g.tick({light:true});
  while(g.player.action?.kind==='light1')g.tick();assert.equal(g.player.action.kind,'light2');
  tick(g,4);assert.equal(g.enemies[0].hp,8);
  const air=fixture([['chaser',6,2]]);air.player.y=2;air.player.grounded=false;air.tick({light:true});assert.equal(air.player.action.kind,'air');
  const thrust=fixture([['chaser',8.5,1]]);const x=thrust.player.x;thrust.tick({heavy:true});tick(thrust,11);assert.equal(thrust.enemies[0].hp,10);
  thrust.tick();assert.equal(thrust.enemies[0].hp,9);assert.equal(thrust.player.x,x);assert.equal(thrust.projectiles.length,0);
  const miss=fixture([]);miss.begin('heavy');tick(miss,39);assert.equal(miss.player.action.kind,'heavy');miss.tick();assert.equal(miss.player.action,null);
  assert.equal(RAPIER_MOVES.light1.start/HZ,.05);assert.equal(RAPIER_MOVES.heavy.start/HZ,.2);
});

test('直刺左右无额外目标上限，跨有效帧不重复伤害',()=>{
  for(const dir of [1,-1]){
    const positions=dir===1?[8.7,6.3,7.5]:[7.3,9.7,8.5],g=fixture(positions.map(x=>['chaser',x,1]),dir);
    strike(g);assert.deepEqual(g.enemies.map(e=>e.hp),[9,9,9]);
    const a=g.player.action;for(let i=1;i<3;i++){a.t++;g.resolvePlayerAttack();}
    assert.deepEqual(g.enemies.map(e=>e.hp),[9,9,9]);assert.equal(a.hits.size,3);
    assert.equal(g.projectiles.length,0);
  }
});

test('直刺前敌死亡或新敌进入仍可继续命中，每敌只结算一次',()=>{
  const g=fixture([['chaser',6.2,1],['chaser',7.3,1],['chaser',12,1]]);g.enemies[0].hp=1;
  strike(g);assert.equal(g.enemies[0].alive,false);g.enemies[2].x=8.3;g.player.action.t++;g.resolvePlayerAttack();assert.equal(g.enemies[2].hp,9);
});

test('正面盾卫只破盾，后方多个同线敌人受伤；后续轻击可伤盾卫',()=>{
  const g=fixture([['chaser',8.4,1],['shield',6.3,1],['chaser',7.4,1]]);strike(g);
  assert.deepEqual(g.enemies.map(e=>e.hp),[9,10,9]);assert.equal(g.enemies[1].stun,90);
  g.player.x=5;g.begin('light1');g.player.action.t=3;g.resolvePlayerAttack();assert.equal(g.enemies[1].hp,9);
});

test('窄直刺有4.6距离、上下边界和墙体遮挡，背后与范围外不命中',()=>{
  const g=fixture([['chaser',9.8,1],['chaser',7,2.21],['chaser',4,1],['chaser',10.1,1]]);strike(g);
  assert.deepEqual(g.enemies.map(e=>e.hp),[9,10,10,10]);
  const wall=fixture([['chaser',15.6,1]]);wall.player.x=13;strike(wall);assert.equal(wall.enemies[0].hp,10);
  const low=fixture([['chaser',7,-.22]]);low.player.y=1;strike(low);assert.equal(low.enemies[0].hp,10);
});

test('两把旧近战仍能范围命中三敌',()=>{
  for(const weapon of ['blade','glaive']){const g=fixture([['chaser',6.1,1],['chaser',6.8,1],['chaser',7.4,1]]);g.options.weapon=weapon;g.reset();g.player.x=5;g.enemies.forEach(e=>{e.ai=false;e.hp=10;});g.begin('heavy');g.player.action.t=g.moves.heavy.start;g.resolvePlayerAttack();assert.ok(g.enemies.every(e=>e.hp===9));}
});

test('直刺对首领基础2伤、品质倍率和核心处决沿用近战规则',()=>{
  for(const [quality,damage] of [['common',2],['epic',3.2]]){const g=new Game({weapon:'rapier',quality,room:{boss:3}});g.player.x=20;g.boss.x=23;g.boss.ai=false;strike(g);assert.equal(g.boss.hp,18-damage);}
  const exposed=new Game({weapon:'rapier',room:{boss:6}});exposed.player.x=20;exposed.boss.x=23;
  for(let i=0;i<3;i++)exposed.resonate(exposed.boss);strike(exposed);assert.equal(exposed.boss.alive,false);assert.ok(exposed.events.some(e=>e.type==='execute'));
});

test('直刺暂停和命中停顿冻结，收招前不能闪避取消，后段可取消',()=>{
  const g=fixture([]);g.begin('heavy');tick(g,12);g.paused=true;tick(g,3);assert.equal(g.player.action.t,12);
  g.paused=false;g.hitstop=2;tick(g,2);assert.equal(g.player.action.t,12);
  g.tick({dodge:true});assert.equal(g.player.action.kind,'heavy');
  g.buffer.clear();g.previous={};g.player.action.t=31;g.tick({dodge:true});assert.equal(g.player.action.kind,'dodge');
});

test('独立直刺伸臂、水平出剑和收剑；轻劈刀尖不入地、姿态不改模拟',()=>{
  const g=fixture([]);g.begin('heavy');
  g.player.action.t=11;const wind=heroPose(g.player,0);g.player.action.t=14;const active=heroPose(g.player,0);g.player.action.t=39;const end=heroPose(g.player,0);
  assert.ok(active.handX>wind.handX+10);assert.ok(Math.abs(active.sword+active.lean)<.001);assert.ok(end.handX<active.handX);assert.equal(active.thrust,true);
  for(const kind of ['light1','light2','air','heavy']){g.begin(kind);const m=g.moves[kind];for(let t=0;t<m.end;t++){g.player.action.t=t;const snapshot=JSON.stringify(g.player),p=heroPose(g.player,0);assert.equal(JSON.stringify(g.player),snapshot);assert.equal(p.swing,t>=m.start&&t<m.start+m.active);const tipY=p.bodyY+Math.sin(p.lean)*(p.handX+Math.cos(p.sword)*37)+Math.cos(p.lean)*(p.handY+Math.sin(p.sword)*37);assert.ok(tipY<1,kind+' '+t+' tip '+tipY);}}
});

test('三角色左右均可绘制细剑所有动作，视觉不修改游戏且无非法坐标',()=>{
  const numbers=[];const context=new Proxy({}, {get:(_,key)=>key==='measureText'?()=>({width:0}):(...args)=>numbers.push(...args.filter(a=>typeof a==='number')),set:()=>true});
  for(const character of ['wanderer','warden','mystic'])for(const dir of [1,-1]){const g=new Game({weapon:'rapier',character});g.player.dir=dir;for(const kind of [null,...Object.keys(RAPIER_MOVES)]){if(kind)g.begin(kind);else g.player.action=null;for(const t of kind?[0,g.moves[kind].start||0,g.moves[kind].end-1]:[0]){if(kind)g.player.action.t=t;const before=JSON.stringify(g.player);drawHero(context,heroPose(g.player,120),kind==='heavy');assert.equal(JSON.stringify(g.player),before);}}}
  assert.ok(numbers.length>0&&numbers.every(Number.isFinite));
});

test('旧四武器存档无损补齐细剑，六武器随机收藏可解锁并跨房复起保持',()=>{
  const old=defaultProfile();delete old.collection.rapier;old.collection.bow.rare=250;const loaded=loadProfile(JSON.stringify(old));assert.equal(loaded.collection.bow.rare,250);assert.equal(loaded.collection.rapier.common,0);
  let draw=0;assert.equal(rollReward(1,()=>draw++?0:.75).weapon,'rapier');
  const run=new Expedition({profile:loaded,random:(()=>{let n=0;return()=>n++%2?.99:.75;})()});for(let i=0;i<3;i++){run.clearRoom();run.advance();}run.withdraw();assert.equal(ownedQuality(run.profile,'rapier','epic'),true);
  const session=new Session({profile:run.profile,weapon:'rapier',quality:'epic',character:'warden'});session.run.room=2;session.loadBattle();session.retry();assert.equal(session.game.player.weapon,'rapier');assert.equal(session.game.options.quality,'epic');assert.equal(session.game.build.character,'warden');
});

test('普通规则细剑以正常输入通过实际三地图18房与两首领',()=>{
  for(let floor=1;floor<=6;floor++)for(let room=1;room<=3;room++){const run=new Expedition();Object.assign(run,{floor,room});const g=new Game({...battleOptions(run),weapon:'rapier'}),out=roomRoute(g);assert.equal(out.success,true,JSON.stringify({floor,room,stage:out.stage,hits:out.hits}));}
  for(const boss of [3,6]){const out=bossRoute(new Game({weapon:'rapier',room:{boss},autoRetry:false}));assert.equal(out.success,true,'boss '+boss);}
});
