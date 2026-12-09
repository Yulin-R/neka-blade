import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, MOVES, BOSS_MOVES } from '../src/combat.js';
import { heroPose } from '../src/hero.js';
import { LONG_MOVES } from '../src/weapons.js';
import { FLOORS,battleOptions } from '../src/levels.js';
import { Expedition } from '../src/expedition.js';
import { Session } from '../src/session.js';
import { roomRoute,bossRoute } from './demo-route.mjs';
const ticks=(g,n,input={})=>{for(let i=0;i<n;i++)g.tick(i?{}:input);};
const bossGame=(floor=3)=>{const g=new Game({room:{boss:floor},autoRetry:false});g.phase='combat';g.player.x=21.5;return g;};

test('长刀起手/距离/承诺不同，重斩踏步且方向锁定，招架仍有有效边界',()=>{
  const g=new Game({weapon:'glaive'});g.enemies.forEach(e=>e.ai=false);g.player.x=5;g.begin('heavy');
  ticks(g,18);assert.equal(g.active(),false);assert.equal(MOVES.heavy.start,18);
  ticks(g,8);assert.equal(g.active(),true);assert.ok(g.player.x>5);assert.equal(g.player.action.dir,1);
  assert.ok(LONG_MOVES.light1.range>MOVES.light1.range);assert.ok(LONG_MOVES.light1.end>MOVES.light1.end);
  g.begin('parry');g.player.action.t=2;assert.equal(g.active(),false);g.player.action.t=3;assert.equal(g.active(),true);
  g.player.action.t=8;assert.equal(g.active(),false);
});
test('两把武器全部攻击均上往下砍，长刀刀尖不刺入地面，左右镜像不改变时序',()=>{
  for(const weapon of ['blade','glaive'])for(const kind of ['light1','light2','air','heavy']){
    const g=new Game({weapon});g.begin(kind);let last=-Infinity;
    const m=g.moves[kind];for(let t=m.start;t<m.start+m.active;t++){g.player.action.t=t;const pose=heroPose(g.player,100);
      assert.ok(pose.sword>=last);last=pose.sword;const tipY=pose.handY+Math.sin(pose.sword)*(weapon==='glaive'?49:21);assert.ok(tipY<=0,`${weapon} ${kind} tip ${tipY}`);
      assert.equal(pose.swing,true);g.player.dir=-1;assert.equal(heroPose(g.player,100).sword,pose.sword);}
  }
});
test('挥刀音效在攻击有效帧出现，蓄力期间不会提前播放',()=>{
  for(const weapon of ['blade','glaive']){const g=new Game({weapon});g.begin('heavy');g.enemies.forEach(e=>e.ai=false);
    ticks(g,g.moves.heavy.start-1);assert.equal(g.events.filter(e=>e.type==='swing').length,0);g.tick();
    assert.equal(g.events.filter(e=>e.type==='swing').length,1);ticks(g,10);assert.equal(g.events.filter(e=>e.type==='swing').length,1);}
});
test('两首领生命独立于普通等级曲线；基础攻击可击杀，命中不打断循环',()=>{
  for(const floor of [3,6]){const g=bossGame(floor),b=g.boss;g.options.dungeonLevel=99;g.options.weaponLevel=1;
    assert.equal(b.maxHp,floor===3?18:26);g.startBossMove('cleave');g.hitEnemy(b,g.player.x,'light1','a');
    assert.equal(b.state,'attack');for(let i=0;i<b.maxHp;i++)g.hitEnemy(b,g.player.x,'light1',`a${i}`);
    ticks(g,3);assert.equal(g.phase,'clear');assert.equal(b.alive,false);assert.equal(g.clearCount,1);}
});
test('完整共鸣机制：三次真实招架，核心暴露后重斩处决；重开进度归零',()=>{
  for(const floor of [3,6]){const g=bossGame(floor),b=g.boss;
    for(let i=1;i<=3;i++){g.startBossMove('cleave');b.t=BOSS_MOVES.cleave.start-1;g.player.x=b.x-2;g.player.dir=1;g.begin('parry');g.tick();assert.equal(b.seals,i);}
    assert.equal(b.state,'exposed');g.player.action=null;g.begin('heavy');ticks(g,18);assert.equal(b.alive,false);
    assert.ok(g.events.some(e=>e.type==='execute'));g.reset('death');assert.equal(g.boss.seals,0);assert.equal(g.boss.hp,g.boss.maxHp);
  }
});
test('符箭真实反弹命中产生共鸣；核心窗口到期重新开始机制',()=>{
  const g=bossGame(),b=g.boss;g.player.x=b.x-4;g.player.dir=1;g.startBossMove('sigil');b.t=53;g.tick();
  for(let i=0;i<30;i++){const shot=g.projectiles.find(s=>s.owner==='enemy');if(shot&&shot.x-g.player.x<1.6&&!g.player.action)g.begin('parry');g.tick();}
  assert.equal(g.log.parries.success,1);assert.equal(b.seals,1);
  g.resonate(b);g.resonate(b);assert.equal(b.state,'exposed');ticks(g,182);assert.equal(b.seals,0);assert.notEqual(b.state,'exposed');
});
test('致命落雷独特预警且绕过两护势；走开或有效翻滚可避，招架不可替代',()=>{
  for(const action of ['none','move','dodge','parry']){const g=bossGame(),b=g.boss;g.startBossMove('doom');
    assert.ok(g.events.some(e=>e.type==='lethal-warning'));ticks(g,43);const locked=b.zones[0];
    if(action==='move'){for(let i=0;i<48;i++)g.tick({move:-1});assert.notEqual(g.phase,'dead');assert.ok(Math.abs(g.player.x-locked)>1.55);}
    else {b.t=89;if(action!=='none')g.begin(action);g.tick();assert.equal(g.phase==='dead',!['dodge'].includes(action));}
  }
});
test('远征死亡150ms后仅通知控制器，快照还原无残留，已耗复起与账目独立',()=>{
  const r=new Expedition(),g=new Game(battleOptions(r));g.player.guard=1;g.damage('fatal','arrow',8);ticks(g,9);
  assert.equal(g.retryReady,true);assert.equal(g.attempt,1);r.die('arrow');g.reset('death');
  assert.equal(g.player.guard,2);assert.equal(g.player.focus,50);assert.equal(g.projectiles.length,0);assert.equal(g.buffer.size,0);assert.equal(r.revives,1);
});
test('18房编排均合法且组合递进，普通敌人不随深度膨胀生命',()=>{
  const signatures=new Set();for(const [f,floor]of FLOORS.entries())for(const [r,enemies]of floor.rooms.entries()){
    assert.ok(enemies.length>=3&&enemies.length<=8);signatures.add(JSON.stringify(enemies));
    for(const [kind,x,y]of enemies){assert.ok(['chaser','archer','shield','lancer','boar','shaman'].includes(kind));assert.ok(x>4&&x<31);assert.ok([1,3.5,6].includes(y));}
    const run=new Expedition();run.floor=f+1;run.room=r+1;const g=new Game(battleOptions(run));assert.ok(g.enemies.every(e=>e.hp===1));
  }assert.equal(signatures.size,18);
});
test('两把武器分别用正常输入通过全部18个房，无传送、血量或AI覆盖',()=>{
  for(const weapon of ['blade','glaive'])for(const [f,floor]of FLOORS.entries())for(const [r,enemies]of floor.rooms.entries()){
    const g=new Game({weapon,autoRetry:false,room:{enemies}}),out=roomRoute(g);
    assert.equal(out.success,true,`${weapon} floor ${f+1} room ${r+1}`);assert.equal(g.attempt,1);
  }
});
test('控制器只在实际清房并进入出口后推进；复起和奖励分离、不能免费重开',()=>{
  const s=new Session(),g=s.game;assert.equal(s.run.room,1);
  const route=roomRoute(g);assert.equal(route.success,true);s.tick();assert.equal(s.run.stage,'exit');
  assert.equal(s.retry(),false);assert.equal(s.run.revives,2);
  for(let i=0;i<300&&s.game===g;i++)s.tick({move:1,jump:i%65===0});
  assert.equal(s.run.room,2);assert.notEqual(s.game,g);assert.equal(s.run.claimedRooms.size,1);
  s.retry();assert.equal(s.run.revives,1);s.retry();assert.equal(s.run.revives,0);s.retry();
  assert.equal(s.run.stage,'result');assert.equal(s.run.result.kept,0);
});
test('两把武器用真实输入完成两首领的常规循环、落雷避让与三共鸣处决',()=>{
  for(const weapon of ['blade','glaive'])for(const boss of [3,6]){const g=new Game({weapon,room:{boss},autoRetry:false}),out=bossRoute(g);
    assert.equal(out.success,true,`${weapon} ${boss}`);assert.equal(g.log.hits.length,0);assert.equal(g.log.parries.success,3);
    assert.ok(g.events.some(e=>e.type==='execute'));assert.equal(g.boss.seals,3);}
});
