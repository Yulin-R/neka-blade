import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/combat.js';
import { heroPose } from '../src/hero.js';
import { Session } from '../src/session.js';
import { defaultProfile } from '../src/progression.js';
import { abilityState, feedbackEvents, collectionChanges, roomBrief } from '../src/presentation.js';

test('同目标同帧击杀覆盖普通命中反馈，不合并不同目标或不同时刻，不修改事件',()=>{
  const events=[{id:'a',type:'hit',frame:5,x:8,y:2},{id:'b',type:'kill',frame:5,x:8,y:2},
    {id:'c',type:'hit',frame:5,x:9,y:2},{id:'d',type:'hit',frame:6,x:8,y:2},
    {id:'e',type:'hurt',frame:7,x:2,y:2},{id:'f',type:'death',frame:7,x:2,y:2},{id:'g',type:'clear',frame:7,x:16,y:8}];
  const before=structuredClone(events);
  assert.deepEqual(feedbackEvents(events).map(e=>e.id),['b','c','d','f','g']);
  assert.deepEqual(events,before);
});

test('技能状态对应真实消耗、冷却、治疗上限和动作限制，不能把资源不足显示成冷却',()=>{
  const g=new Game(),p=g.player;
  assert.equal(abilityState(g,'skill0').state,'ready');
  p.focus=0;assert.equal(abilityState(g,'skill0').state,'resource');
  p.skillCds.focus=90;p.focusCd=90;assert.equal(abilityState(g,'skill0').state,'cooldown');
  p.skillCds.focus=0;p.focusCd=0;p.focus=100;g.begin('heavy');
  assert.equal(abilityState(g,'skill0').state,'busy');
  p.dodgeCd=0;assert.equal(abilityState(g,'dodge').state,'busy');
  p.action.t=g.moves.heavy.cancel;assert.equal(abilityState(g,'dodge').state,'ready');
  p.action=null;p.grounded=false;assert.equal(abilityState(g,'dodge').state,'airborne');
  g.paused=true;assert.equal(abilityState(g,'parry').state,'paused');
  const w=new Game({character:'warden',characterConfig:{skills:['restore','bulwark'],talents:[]}});
  assert.equal(abilityState(w,'skill0').state,'full');
  w.player.guard--;assert.equal(abilityState(w,'skill0').state,'ready');
  const m=new Game({character:'mystic',characterConfig:{skills:['mend','frost'],talents:['flow','reserve']}});
  m.player.guard--;m.player.focus=45;assert.equal(abilityState(m,'skill0').state,'ready');
  assert.equal(abilityState(m,'skill0').cost,45);
});

test('两段轻斩在预备与收招姿势有区别，仍保持抬刀到下劈与原有效窗口',()=>{
  for(const weapon of ['blade','glaive']){
    const g=new Game({weapon});
    const poses=[],recovered=[];
    for(const kind of ['light1','light2']){
      g.begin(kind);const m=g.moves[kind];g.player.action.t=m.start-1;
      const raised=heroPose(g.player,40);assert.ok(raised.sword<-1.5);poses.push(raised);
      for(let t=0;t<m.end;t++){g.player.action.t=t;assert.equal(heroPose(g.player,40).swing,t>=m.start&&t<m.start+m.active);}
      recovered.push(heroPose(g.player,40));
    }
    assert.notDeepEqual(poses[0],poses[1]);
    assert.notDeepEqual(recovered[0],recovered[1]);
  }
});

test('收藏结算按实际增量合并同品质，分别显示首次解锁、重复收藏和不足一件的进度',()=>{
  const before=defaultProfile(),after=structuredClone(before);
  before.collection.glaive.rare=70;after.collection.glaive.rare=130;
  after.collection.blade.common=200;after.collection.staff.fine=60;
  const state=JSON.stringify({before,after});
  const changes=collectionChanges(before,after);
  assert.equal(changes.length,3);
  const newWeapon=changes.find(r=>r.weapon==='glaive');
  assert.equal(newWeapon.unlocked,true);assert.equal(newWeapon.added,60);assert.equal(newWeapon.remainder,30);
  assert.equal(changes.find(r=>r.weapon==='blade').unlocked,false);
  const partial=changes.find(r=>r.weapon==='staff');assert.equal(partial.remaining,40);assert.equal(partial.count,0);
  assert.equal(JSON.stringify({before,after}),state);
});

test('房间提示跟随真实威胁和清房结果，支路可选且首领提示适配远程',()=>{
  const g=new Game({room:{floor:2,index:2,layout:'canopy',enemies:[['boar',8,1],['shaman',20,6]]}});
  assert.match(roomBrief(g).title,/组合/);assert.match(roomBrief(g).tip,/冲锋|散射/);
  g.phase='clear';g.exitOpen=true;assert.match(roomBrief(g).goal,/出口|传送门/);
  assert.match(roomBrief(g).tip,/可选|选择/);
  const b=new Game({weapon:'bow',room:{floor:3,boss:3}});
  assert.match(roomBrief(b).tip,/远程|削血/);
});

test('远征分房计时区分战斗、探索、出口、整备、地图和暂停，不影响结算与快照',()=>{
  const s=new Session();const before=s.run.report();
  s.recordTime(2);s.game.phase='combat';s.recordTime(3);s.game.paused=true;s.recordTime(4);
  s.recordTime(5,{mapOpen:true});s.game.paused=false;s.game.phase='clear';s.recordTime(6);
  s.run.stage='node';s.game.paused=true;s.recordTime(7);
  s.recordTime(NaN);s.recordTime(-1);
  const pace=s.report().pace;assert.equal(pace.seconds.exploration,2);assert.equal(pace.seconds.combat,3);
  assert.equal(pace.seconds.pause,4);assert.equal(pace.seconds.map,5);assert.equal(pace.seconds.exit,6);assert.equal(pace.seconds.preparation,7);
  assert.equal(pace.rooms.length,1);assert.equal(pace.activeSeconds,23);
  s.game.reset('death');s.run.stage='combat';s.recordTime(1);assert.equal(s.report().pace.rooms.length,1);
  assert.deepEqual(s.run.pending,before.pending);assert.equal(s.run.revives,before.revives);
});

test('同位置不同敌人各保留命中；玩家致命击退只保留死亡反馈且事件账本完整',()=>{
  const g=new Game();g.frame=20;
  const [a,b]=g.enemies;a.x=b.x=8;a.y=b.y=1;
  g.hitEnemy(a,6,'light1','same-attack');g.hitEnemy(b,6,'light1','same-attack');
  const feedback=feedbackEvents(g.events);
  assert.equal(feedback.filter(e=>e.type==='kill').length,2);assert.equal(feedback.filter(e=>e.type==='hit').length,0);
  assert.equal(g.events.filter(e=>e.type==='hit').length,2);
  g.player.guard=1;g.damage('lethal','test',4);
  const hurt=g.events.find(e=>e.type==='hurt'),death=g.events.find(e=>e.type==='death');
  assert.notEqual(hurt.x,death.x);assert.equal(feedbackEvents(g.events).filter(e=>['hurt','death'].includes(e.type)).length,1);
});

test('计时报告是独立快照，首领/重试分列，结算后停止累计',()=>{
  const s=new Session();s.game.phase='dead';s.recordTime(.15);s.game.phase='combat';s.game.boss={};s.recordTime(2);
  const report=s.report();assert.equal(report.pace.seconds.retry,.15);assert.equal(report.pace.seconds.boss,2);
  report.pace.rooms[0].seconds.boss=100;assert.equal(s.report().pace.rooms[0].seconds.boss,2);
  s.run.stage='result';s.recordTime(10);assert.equal(s.report().pace.activeSeconds,2.15);
});
