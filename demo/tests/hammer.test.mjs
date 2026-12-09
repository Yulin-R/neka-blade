import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/combat.js';
import { HAMMER_MOVES } from '../src/weapons.js';
import { heroPose, drawHero } from '../src/hero.js';
import { defaultProfile, loadProfile, rollReward } from '../src/progression.js';
import { Expedition } from '../src/expedition.js';
import { Session } from '../src/session.js';
import { battleOptions } from '../src/levels.js';
import { roomRoute, bossRoute } from './demo-route.mjs';
function fixture(enemies=[['shield',7,1]]){const g=new Game({weapon:'hammer',room:{enemies},autoRetry:false});g.phase='combat';g.player.x=5;for(const e of g.enemies){e.ai=false;e.hp=e.maxHp=3;}return g;}
function tick(g,n,input={}){for(let i=0;i<n;i++)g.tick(i?{}:input);}
function attack(g,kind){g.begin(kind);g.player.action.t=g.moves[kind].start;g.resolvePlayerAttack();}

test('重锤真实输入15帧轻击、40帧重击，无输入不踏步，空砸84帧结束',()=>{
  const light=fixture();light.tick({light:true});tick(light,14);assert.equal(light.enemies[0].stun,0);light.tick();assert.equal(light.enemies[0].stun,90);assert.equal(light.enemies[0].hp,3);
  const heavy=fixture();const x=heavy.player.x;heavy.tick({heavy:true});tick(heavy,39);assert.equal(heavy.enemies[0].alive,true);heavy.tick();assert.equal(heavy.enemies[0].alive,false);assert.equal(heavy.player.x,x);
  const miss=fixture([]);miss.tick({heavy:true});tick(miss,83);assert.equal(miss.player.action.kind,'heavy');miss.tick();assert.equal(miss.player.action,null);
});

test('两段轻砸和空中砸均正面破盾但本次不伤血，下一击可伤本体',()=>{
  for(const kind of ['light1','light2','air']){const g=fixture();attack(g,kind);assert.equal(g.enemies[0].hp,3);assert.equal(g.enemies[0].stun,90);assert.equal(g.events.filter(e=>e.type==='break').length,1);attack(g,'light1');assert.equal(g.enemies[0].hp,2);}
  const combo=fixture();combo.tick({light:true});tick(combo,33);combo.tick({light:true});for(let i=0;i<70&&combo.player.action?.kind!=='light2';i++)combo.tick();assert.equal(combo.player.action.kind,'light2');tick(combo,18);assert.equal(combo.enemies[0].hp,2);
});

test('重砸对举盾、失衡和背面盾卫均一击击杀，统一记击杀与专注且有效帧不重复',()=>{
  for(const state of ['raised','stunned','back']){const g=fixture(),e=g.enemies[0];g.player.focus=0;e.hp=e.maxHp=99;if(state==='stunned')g.stagger(e,80);if(state==='back')e.dir=1;attack(g,'heavy');assert.equal(e.alive,false);assert.equal(e.hp,0);assert.equal(g.player.focus,10);assert.equal(g.log.kills.length,1);if(state==='raised')assert.equal(g.events.filter(e=>e.type==='break').length,1);for(let i=0;i<5;i++){g.player.action.t++;g.resolvePlayerAttack();}assert.equal(g.log.kills.length,1);assert.equal(g.player.focus,10);}
});

test('重锤对首领4点、史诗6.4点，不误秒杀非盾怪，核心暴露仍可处决',()=>{
  for(const [quality,damage] of [['common',4],['epic',6.4]]){const g=new Game({weapon:'hammer',quality,room:{boss:3}});g.player.x=20;g.boss.x=23;g.boss.ai=false;attack(g,'heavy');assert.ok(Math.abs(g.boss.hp-(18-damage))<1e-9);}
  const normal=fixture([['chaser',7,1],['boar',7.7,1]]);attack(normal,'heavy');assert.deepEqual(normal.enemies.map(e=>e.hp),[2,2]);
  const core=new Game({weapon:'hammer',room:{boss:6}});core.player.x=20;core.boss.x=23;for(let i=0;i<3;i++)core.resonate(core.boss);attack(core,'heavy');assert.equal(core.boss.alive,false);assert.ok(core.events.some(e=>e.type==='execute'));
});

test('持重锤时震地只破盾、风刃不破盾，技能和反弹均不继承武器秒杀/4伤',()=>{
  const tremor=new Game({weapon:'hammer',character:'warden',characterConfig:{skills:['tremor','restore']},room:{enemies:[['shield',7,1]]}});tremor.player.x=5;tremor.player.focus=100;tremor.enemies[0].hp=3;assert.equal(tremor.castSkill(0),true);assert.equal(tremor.enemies[0].hp,3);assert.ok(tremor.enemies[0].stun>0);
  const bolt=fixture();bolt.hitEnemy(bolt.enemies[0],5,'skill','bolt',2);assert.equal(bolt.enemies[0].stun,0);assert.equal(bolt.enemies[0].hp,3);
  const reflect=fixture();reflect.hitEnemy(reflect.enemies[0],5,'reflect','arrow');assert.equal(reflect.enemies[0].hp,3);assert.equal(reflect.enemies[0].alive,true);
  const boss=new Game({weapon:'hammer',room:{boss:3}});boss.hitEnemy(boss.boss,20,'heavy','tremor',2);assert.equal(boss.boss.hp,16);boss.hitEnemy(boss.boss,20,'reflect','arrow');assert.equal(boss.boss.hp,15);assert.equal(boss.boss.seals,1);
});

test('其他武器正面仍轻击格挡、重击只破盾，不继承重锤能力',()=>{
  for(const weapon of ['blade','glaive','rapier']){const g=new Game({weapon,room:{enemies:[['shield',7,1]]}});g.player.x=5;g.enemies[0].hp=3;attack(g,'light1');assert.equal(g.enemies[0].stun,0);attack(g,'heavy');assert.equal(g.enemies[0].hp,3);assert.equal(g.enemies[0].alive,true);}
});

test('重砸范围3.2、墙与方向遮挡，暂停停顿冻结且76帧后可闪避取消',()=>{
  const g=fixture([['shield',7,1],['shield',9,1],['shield',4,1]]);attack(g,'heavy');assert.deepEqual(g.enemies.map(e=>e.alive),[false,true,true]);
  const wall=fixture([['shield',15.6,1]]);wall.player.x=13;attack(wall,'heavy');assert.equal(wall.enemies[0].alive,true);
  const cancel=fixture([]);cancel.begin('heavy');tick(cancel,40);cancel.paused=true;tick(cancel,4);assert.equal(cancel.player.action.t,40);cancel.paused=false;cancel.hitstop=2;tick(cancel,2);assert.equal(cancel.player.action.t,40);cancel.tick({dodge:true});assert.equal(cancel.player.action.kind,'heavy');cancel.buffer.clear();cancel.previous={};cancel.player.action.t=75;cancel.tick({dodge:true});assert.equal(cancel.player.action.kind,'dodge');
});

test('三角色左右重锤全动作可绘制、有效帧一致、锤头不入地，长刺光与伸臂覆盖增加距离',()=>{
  const context=new Proxy({}, {get:()=>()=>{},set:()=>true});
  for(const character of ['wanderer','warden','mystic'])for(const dir of [1,-1]){const g=new Game({weapon:'hammer',character});g.player.dir=dir;for(const kind of Object.keys(HAMMER_MOVES)){g.begin(kind);const m=g.moves[kind];for(let t=0;t<m.end;t++){g.player.action.t=t;const before=JSON.stringify(g.player),p=heroPose(g.player,0);drawHero(context,p,kind==='heavy');assert.equal(JSON.stringify(g.player),before);assert.ok(Object.values(p).every(v=>typeof v!=='number'||Number.isFinite(v)));if(m.range){assert.equal(p.swing,t>=m.start&&t<m.start+m.active);for(const [x,y]of [[42,12],[42,-12],[19,12]]){const px=p.handX+Math.cos(p.sword)*x-Math.sin(p.sword)*y,py=p.handY+Math.sin(p.sword)*x+Math.cos(p.sword)*y;assert.ok(p.bodyY+Math.sin(p.lean)*px+Math.cos(p.lean)*py<1,kind+' '+t);}}}}}
  const g=new Game({weapon:'rapier'});g.begin('heavy');g.player.action.t=14;const p=heroPose(g.player,0);assert.ok((p.bodyX+p.handX+37+6)/16>=4.6);assert.equal(g.moves.heavy.end,40);
});

test('旧存档补齐重锤空收藏，六武器随机奖励可解锁并跨房复起保持',()=>{
  const old=defaultProfile();delete old.collection.hammer;old.collection.rapier.rare=200;const p=loadProfile(JSON.stringify(old));assert.equal(p.collection.rapier.rare,200);assert.equal(p.collection.hammer.common,0);let n=0;assert.equal(rollReward(1,()=>n++?0:.99).weapon,'hammer');p.collection.hammer.common=100;const s=new Session({weapon:'hammer',quality:'common',profile:p});s.run.room=2;s.loadBattle();s.retry();assert.equal(s.game.player.weapon,'hammer');assert.equal(s.game.options.quality,'common');
});

test('重锤普通规则用正常输入通过实际三地形18房和两首领',()=>{
  for(let floor=1;floor<=6;floor++)for(let room=1;room<=3;room++){const run=new Expedition();Object.assign(run,{floor,room});const g=new Game({...battleOptions(run),weapon:'hammer'}),out=roomRoute(g);assert.equal(out.success,true,JSON.stringify({floor,room,stage:out.stage,hits:out.hits,phase:g.phase}));}
  for(const boss of [3,6])assert.equal(bossRoute(new Game({weapon:'hammer',room:{boss},autoRetry:false})).success,true,'boss '+boss);
});
