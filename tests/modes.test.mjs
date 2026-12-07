import test from 'node:test';
import assert from 'node:assert/strict';
import { Expedition, defaultProfile, loadProfile } from '../src/expedition.js';
import { ChallengeSession, PracticeExpeditionSession, roomsForFloor, roomId, floorStars, totalStars, isFloorUnlocked, isRoomUnlocked, setFloorBuild, resetFloorBuild, recordStars } from '../src/modes.js';
import { roomRoute, bossRoute } from './demo-route.mjs';

const clear=game=>{game.enemies.forEach(e=>{e.alive=false;});game.phase='combat';};
// 走入右侧传送门：x>30 时游戏把 phase 置为 complete
const portal=game=>{game.player.x=31;};
const advance=run=>{for(let n=0;n<3;n++){run.clearRoom();run.advance();}run.choose('swift','continue');if(run.stage==='boss'){run.clearBoss();run.advance();if(run.stage==='checkpoint')run.continue();}};

test('旧收藏迁移保留进度，最远层保守恢复；损坏星数和构筑被过滤',()=>{
  assert.deepEqual(loadProfile(JSON.stringify({version:1,glaivePoints:99.5})),{...defaultProfile(),glaivePoints:99.5});
  const oldCollection=loadProfile(JSON.stringify({version:1,glaivePoints:100}));assert.equal(oldCollection.maxFloor,2);assert.equal(oldCollection.challengeMaxFloor,2);
  const p=loadProfile(JSON.stringify({version:1,glaivePoints:300,maxFloor:5,roomStars:{'f1-r1':2,'f3-boss':0,'f4-boss':2,'f1-r3':9},floorBuilds:{1:'swift',2:'breaker',3:'invalid',6:'reflector'}}));
  assert.equal(p.maxFloor,5);assert.equal(p.challengeMaxFloor,5);assert.deepEqual(p.roomStars,{'f1-r1':2,'f3-boss':0});assert.deepEqual(p.floorBuilds,{2:'breaker',6:'reflector'});
  assert.deepEqual(loadProfile('{'),defaultProfile());
});

test('旧共享解锁只迁移一次，之后远征推进与关卡进度始终独立',()=>{
  const migrated=loadProfile(JSON.stringify({version:1,glaivePoints:0,maxFloor:2}));
  assert.equal(migrated.challengeMaxFloor,2);assert.equal(migrated.maxFloor,2);
  const run=new Expedition({profile:migrated});advance(run);advance(run);
  assert.equal(run.floor,3);assert.equal(run.profile.maxFloor,3);assert.equal(run.profile.challengeMaxFloor,2);
  const reloaded=loadProfile(JSON.stringify(run.profile));
  assert.equal(reloaded.maxFloor,3);assert.equal(reloaded.challengeMaxFloor,2);assert.equal(isFloorUnlocked(reloaded,3),false);
  const separate=loadProfile(JSON.stringify({...defaultProfile(),maxFloor:6,challengeMaxFloor:1,roomStars:{'f5-r3':2}}));
  assert.equal(separate.challengeMaxFloor,1,'已保存的独立关卡进度不再按远征或历史星数重复迁移');
  assert.throws(()=>new ChallengeSession({floor:2,profile:separate}),/关卡楼层尚未解锁/);
});

test('旧档有效末房胜利恢复下一层，普通第三房不能绕过首领，零星不视为胜利',()=>{
  for(const [id,stars,expected] of [
    ['f1-r3',1,2],['f2-r3',2,3],['f3-r3',2,1],['f3-boss',1,4],
    ['f4-r3',1,5],['f5-r3',2,6],['f6-boss',2,6],['f3-boss',0,1],['f1-r3',0,1]
  ]){
    const p=loadProfile(JSON.stringify({version:1,glaivePoints:0,maxFloor:1,roomStars:{[id]:stars}}));
    assert.equal(p.challengeMaxFloor,expected,id);assert.equal(p.maxFloor,1,id);
  }
  const damaged=loadProfile(JSON.stringify({version:1,glaivePoints:0,maxFloor:1,roomStars:{'f1-r3':9,'f4-boss':2,'f2-r3':'2'}}));
  assert.equal(damaged.challengeMaxFloor,1);
});

test('独立进度只接受1至6的整数，损坏字段不重新继承远征且可从有效成绩恢复',()=>{
  for(const challengeMaxFloor of [null,0,-1,7,2.5,'6',{},[]]){
    const p=loadProfile(JSON.stringify({...defaultProfile(),maxFloor:6,challengeMaxFloor}));
    assert.equal(p.challengeMaxFloor,1,JSON.stringify(challengeMaxFloor));assert.equal(p.maxFloor,6);
  }
  const recovered=loadProfile(JSON.stringify({...defaultProfile(),maxFloor:6,challengeMaxFloor:99,roomStars:{'f2-r3':2}}));
  assert.equal(recovered.challengeMaxFloor,3);assert.equal(recovered.maxFloor,6);
  const independent=loadProfile(JSON.stringify({...defaultProfile(),maxFloor:1,challengeMaxFloor:5}));
  assert.equal(independent.challengeMaxFloor,5);assert.equal(independent.maxFloor,1);
  assert.equal(isFloorUnlocked(independent,5),true);assert.equal(isFloorUnlocked(independent,6),false);
});
test('选房结构共20房40星，仅第3/6层各一个首领',()=>{
  const all=Array.from({length:6},(_,n)=>roomsForFloor(n+1)).flat();
  assert.equal(all.length,20);assert.equal(new Set(all.map(r=>r.id)).size,20);
  assert.equal(all.filter(r=>r.room==='boss').length,2);assert.equal(roomId(6,'boss'),'f6-boss');
  const p=defaultProfile();for(const r of all)recordStars(p,r.id,2);
  assert.equal(totalStars(p),40);assert.deepEqual(floorStars(p,3),{earned:8,total:8});assert.deepEqual(floorStars(p,1),{earned:6,total:6});
  assert.throws(()=>roomId(4,'boss'));assert.throws(()=>recordStars(p,'f7-r1',2));
});
test('星级区别未挑战和死亡零星，并始终取历史最大，构筑重置不清成绩',()=>{
  const p=defaultProfile();assert.equal(p.roomStars['f2-r1'],undefined);
  recordStars(p,'f2-r1',0);assert.equal(p.roomStars['f2-r1'],0);
  recordStars(p,'f2-r1',1);recordStars(p,'f2-r1',2);recordStars(p,'f2-r1',0);assert.equal(p.roomStars['f2-r1'],2);
  setFloorBuild(p,2,'breaker');resetFloorBuild(p,2);assert.equal(p.floorBuilds[2],undefined);assert.equal(p.roomStars['f2-r1'],2);
  assert.throws(()=>setFloorBuild(p,1,'swift'));assert.throws(()=>setFloorBuild(p,2,'base'));
  assert.deepEqual(loadProfile(JSON.stringify(p)),p);
});
test('正式关卡逐房解锁，失败不开放下一房，一星成功与刷新后均保留开放',()=>{
  const s=new ChallengeSession({floor:1});
  assert.equal(isRoomUnlocked(s.profile,1,1),true);
  assert.equal(isRoomUnlocked(s.profile,1,2),false);assert.equal(isRoomUnlocked(s.profile,1,3),false);
  assert.equal(s.nextStatus,'locked');
  assert.throws(()=>new ChallengeSession({floor:1,room:2,profile:s.profile}),/房间尚未解锁/);
  assert.throws(()=>new ChallengeSession({floor:1,room:3,profile:s.profile}),/房间尚未解锁/);
  s.game.damage('fatal','首房失败',20,true);s.tick();
  assert.equal(s.profile.roomStars['f1-r1'],0);assert.equal(isRoomUnlocked(s.profile,1,2),false);
  assert.equal(s.revive(),true);s.game.player.guard=1;clear(s.game);s.tick();
  assert.equal(s.profile.roomStars['f1-r1'],1);assert.equal(s.nextStatus,'ready');
  assert.equal(isRoomUnlocked(s.profile,1,2),true);assert.equal(isRoomUnlocked(s.profile,1,3),false);
  const reloaded=loadProfile(JSON.stringify(s.profile));
  assert.equal(isRoomUnlocked(reloaded,1,2),true);assert.equal(isRoomUnlocked(reloaded,1,3),false);
  portal(s.game);s.tick();assert.equal(s.room,2);assert.equal(s.game.phase,'observe');
  s.game.damage('fatal-2','第二房失败',20,true);s.tick();
  assert.equal(isRoomUnlocked(s.profile,1,2),true);assert.equal(isRoomUnlocked(s.profile,1,3),false);
  s.revive();clear(s.game);s.tick();assert.equal(isRoomUnlocked(s.profile,1,3),true);
  assert.equal(s.profile.maxFloor,1);assert.equal(s.profile.challengeMaxFloor,1);
});

test('第三与第六层首领须先通关房间3，非法或零星成绩不能绕过房间锁',()=>{
  for(const floor of [3,6]){
    const p={...defaultProfile(),challengeMaxFloor:floor,floorBuilds:{[floor]:'breaker'}};
    assert.equal(isRoomUnlocked(p,floor,'boss'),false);
    assert.throws(()=>new ChallengeSession({floor,room:'boss',profile:p}),/房间尚未解锁/);
    for(const invalid of [0,-1,3,9,'1','2',true,null,{},[]]){
      p.roomStars={[`f${floor}-r1`]:invalid,[`f${floor}-r2`]:invalid,[`f${floor}-r3`]:invalid,[`f${floor}-boss`]:invalid};
      assert.equal(isRoomUnlocked(p,floor,2),false,JSON.stringify(invalid));
      assert.equal(isRoomUnlocked(p,floor,3),false,JSON.stringify(invalid));
      assert.equal(isRoomUnlocked(p,floor,'boss'),false,JSON.stringify(invalid));
      assert.throws(()=>new ChallengeSession({floor,room:'boss',profile:p}),/房间尚未解锁/);
    }
    p.roomStars={[`f${floor}-r2`]:1};
    const room=new ChallengeSession({floor,room:3,profile:p});
    assert.equal(room.nextStatus,'locked');clear(room.game);room.tick();
    assert.equal(isRoomUnlocked(room.profile,floor,'boss'),true);
    assert.equal(room.profile.challengeMaxFloor,floor);
    portal(room.game);room.tick();assert.equal(room.atRest,true);assert.equal(room.advance(),true);assert.equal(room.room,'boss');
    clear(room.game);room.tick();
    assert.equal(room.profile.challengeMaxFloor,Math.min(6,floor+1));assert.equal(room.profile.maxFloor,1);
    if(floor===3){assert.equal(isRoomUnlocked(room.profile,4,1),true);assert.equal(isRoomUnlocked(room.profile,4,2),false);}
  }
  for(const [floor,room] of [[0,1],[7,1],[1,0],[1,4],[1,'2'],[2,'boss'],[3,null]])assert.equal(isRoomUnlocked(defaultProfile(),floor,room),false);
  assert.equal(isRoomUnlocked(null,1,1),false);
});

test('旧档已通关房可重复挑战，历史跳房成绩不开放此前未通关房，练习仍自由选房',()=>{
  const p=loadProfile(JSON.stringify({...defaultProfile(),maxFloor:6,challengeMaxFloor:3,roomStars:{'f1-r2':0,'f1-r3':2,'f3-boss':1},floorBuilds:{3:'reflector'}}));
  assert.equal(isRoomUnlocked(p,1,2),false);assert.equal(isRoomUnlocked(p,1,3),true);
  assert.equal(isRoomUnlocked(p,3,2),false);assert.equal(isRoomUnlocked(p,3,3),false);assert.equal(isRoomUnlocked(p,3,'boss'),true);
  assert.equal(isRoomUnlocked(p,4,1),false,'远征已到第6层也不能越过独立关卡楼层锁');
  assert.equal(new ChallengeSession({floor:1,room:3,profile:p}).id,'f1-r3');
  assert.equal(new ChallengeSession({floor:3,room:'boss',profile:p}).id,'f3-boss');
  const snapshot=JSON.stringify(p);
  for(const floor of [1,3,6])for(const {room} of roomsForFloor(floor)){
    const practice=new ChallengeSession({floor,room,practice:true,profile:p});
    assert.equal(practice.profile,null);assert.notEqual(practice.nextStatus,'locked');
  }
  assert.equal(JSON.stringify(p),snapshot);
});

test('正式远征抵达新层仅更新远征进度，关卡末房成功只解锁关卡楼层',()=>{
  const r=new Expedition();advance(r);assert.equal(r.floor,2);assert.equal(r.profile.maxFloor,2);
  assert.equal(r.profile.challengeMaxFloor,1);assert.equal(isFloorUnlocked(r.profile,2),false);
  const s=new ChallengeSession({floor:1,room:3,profile:{...r.profile,roomStars:{'f1-r2':2}}});clear(s.game);s.tick();
  assert.equal(s.profile.challengeMaxFloor,2);assert.equal(s.profile.maxFloor,2);assert.equal(isFloorUnlocked(s.profile,2),true);
  assert.equal(r.profile.challengeMaxFloor,1,'关卡会话不反向修改传入的远征对象');
});
test('关卡锁定正式武器和楼层，第1层没有构筑，未选择层构筑不能开打',()=>{
  assert.throws(()=>new ChallengeSession({floor:1,weapon:'glaive'}));
  assert.throws(()=>new ChallengeSession({floor:2}));
  assert.throws(()=>new ChallengeSession({floor:2,profile:{...defaultProfile(),challengeMaxFloor:2}}),/构筑/);
  const p={...defaultProfile(),challengeMaxFloor:3,roomStars:{'f3-r3':2}};setFloorBuild(p,3,'reflector');
  const s=new ChallengeSession({floor:3,room:'boss',build:'swift',profile:p});assert.equal(s.game.options.boon,'reflector');assert.equal(s.game.boss.name,'断碑守卫');
  assert.equal(new ChallengeSession({floor:1,build:'breaker'}).game.options.boon,'base');
});
test('关卡成绩由护势决定，失败零星且不发生复起或收藏结算',()=>{
  const original={...defaultProfile(),glaivePoints:275,maxFloor:4};const snapshot=JSON.stringify(original);
  const s=new ChallengeSession({floor:1,profile:original});clear(s.game);s.tick();assert.equal(s.result.stars,2);
  assert.equal(s.profile.roomStars['f1-r1'],2);assert.equal(s.profile.glaivePoints,275);assert.equal(JSON.stringify(original),snapshot);
  s.retry();s.game.player.guard=1;clear(s.game);s.tick();assert.equal(s.result.stars,1);assert.equal(s.profile.roomStars['f1-r1'],2);
  const failure=new ChallengeSession({floor:1,room:2,profile:s.profile});failure.game.damage('fatal','落雷',20,true);failure.tick();
  assert.equal(failure.result.stars,0);assert.equal(failure.game.attempt,1);assert.equal(failure.game.paused,true);assert.equal(failure.profile.glaivePoints,275);
});
test('正式关卡主动重试记零星；结果后重开清场但不清最佳星',()=>{
  const s=new ChallengeSession({floor:1});assert.equal(s.retry(),false);assert.equal(s.result.outcome,'failure');assert.equal(s.profile.roomStars['f1-r1'],0);
  assert.equal(s.retry(),true);assert.equal(s.completed,false);assert.equal(s.game.player.guard,2);
  clear(s.game);s.tick();assert.equal(s.profile.roomStars['f1-r1'],2);
});
test('关卡模式普通输入清房记录成绩并保留出口行走',()=>{
  const normal=new ChallengeSession({floor:1});assert.equal(roomRoute(normal.game).success,true);normal.tick();assert.equal(normal.completed,false);assert.equal(normal.game.paused,false);assert.equal(normal.result.outcome,'clear');
  const p={...defaultProfile(),challengeMaxFloor:6,roomStars:{'f6-r3':2}};setFloorBuild(p,6,'breaker');
  const boss=new ChallengeSession({floor:6,room:'boss',profile:p});assert.equal(bossRoute(boss.game).success,true);boss.tick();assert.equal(boss.result.stars,2);assert.equal(boss.profile.roomStars['f6-boss'],2);
});
test('关卡训练任意跳房、全武器、自由构筑，胜负重开均不触碰收藏',()=>{
  const p=defaultProfile(),snapshot=JSON.stringify(p);
  const s=new ChallengeSession({floor:6,room:'boss',weapon:'glaive',build:'reflector',profile:p,practice:true});
  assert.equal(s.profile,null);assert.equal(s.game.options.practiceMode,true);assert.equal(s.game.options.boon,'reflector');
  clear(s.game);s.tick();s.retry();assert.equal(s.game.boss.maxHp,26);assert.equal(s.game.options.boon,'reflector');assert.equal(JSON.stringify(p),snapshot);
  s.game.damage('fatal','test',5,true);s.tick();s.retry();assert.equal(s.game.phase,'observe');assert.equal(JSON.stringify(p),snapshot);
});
test('远征训练默认两次复起，超额死亡失败但可重开本房，资源和经济隔离',()=>{
  const s=new PracticeExpeditionSession({weapon:'glaive',difficulty:'hard'});
  for(let n=0;n<2;n++){
    s.game.damage(`fatal-${n}`,'训练受击',8,true);for(let i=0;i<10;i++)s.tick();
    assert.equal(s.needsRevive,true);assert.equal(s.run.revives,2-n);assert.equal(s.run.pendingTotal,0);
    assert.equal(s.canRevive,true);assert.equal(s.revive(),true);assert.equal(s.game.player.guard,2);assert.equal(s.game.player.focus,50);assert.equal(s.run.floor,1);assert.equal(s.run.room,1);
  }
  s.game.damage('third','训练受击',8,true);s.tick();
  assert.equal(s.failed,true);assert.equal(s.canRevive,false);assert.equal(s.revive(),false);assert.equal(s.remainingRevives,0);
  assert.equal(s.run.deaths.length,3);assert.equal(s.run.profile.glaivePoints,0);assert.equal(s.withdraw(),false);
  assert.equal(s.restartRoom(),true);assert.equal(s.run.room,1);assert.equal(s.remainingRevives,2);assert.equal(s.failed,false);
});
test('远征训练保留6层节点与2首领，结束无收益且不推进正式解锁',()=>{
  const s=new PracticeExpeditionSession({weapon:'glaive'}),r=s.run;
  let nodeCount=0,bossCount=0;
  for(let f=1;f<=6;f++){
    for(let room=1;room<=3;room++){
      clear(s.game);s.tick();portal(s.game);s.tick();assert.equal(r.stage,'exit');assert.equal(s.awaitingAdvance,true);assert.equal(s.advance(),true);
    }
    assert.equal(r.stage,'node');nodeCount++;assert.equal(r.pendingTotal,0);assert.equal(s.choose('swift','withdraw'),false);assert.equal(s.choose('breaker','continue'),true);
    if(r.stage==='boss'){
      bossCount++;clear(s.game);s.tick();portal(s.game);s.tick();assert.equal(r.stage,'boss-exit');assert.equal(s.advance(),true);
      if(r.stage==='checkpoint')s.continue();
    }
  }
  assert.equal(nodeCount,6);assert.equal(bossCount,2);assert.equal(r.stage,'result');assert.equal(r.result.outcome,'training-complete');assert.equal(r.result.rooms,20);
  assert.equal(r.profile.glaivePoints,0);assert.equal(r.profile.maxFloor,1);assert.equal(r.profile.challengeMaxFloor,1);assert.deepEqual(r.pending,[]);assert.deepEqual(r.settled,[]);assert.equal(s.report().ledger.profile,undefined);
});
test('极端练习参数不污染之后的正式关卡和远征，练习重开保留当前设置',()=>{
  const settings={enabled:true,invincible:true,autoRevive:true,dodgeFrames:60,parryFrames:60,focusCost:0,focusDuration:10,focusCooldown:0,bossHp:1,resonanceCount:1};
  const practice=new ChallengeSession({floor:6,room:'boss',weapon:'glaive',practice:true,practiceOptions:settings});
  assert.equal(practice.game.practice.enabled,true);assert.equal(practice.game.boss.maxHp,26);practice.retry();assert.equal(practice.game.boss.maxHp,26);
  practice.setPracticeOptions({enabled:false});practice.retry();assert.equal(practice.game.boss.maxHp,26);assert.equal(practice.game.moves.parry.active,5);
  const p={...defaultProfile(),challengeMaxFloor:6,roomStars:{'f6-r3':2}};setFloorBuild(p,6,'swift');
  const formal=new ChallengeSession({floor:6,room:'boss',profile:p,practiceOptions:settings});
  assert.equal(formal.game.practice.enabled,false);assert.equal(formal.game.boss.maxHp,26);assert.equal(formal.game.moves.parry.active,7);
  assert.equal(formal.setPracticeOptions(settings),false);formal.game.damage('fatal','test',20,true);formal.tick();assert.equal(formal.result.stars,0);
  const expedition=new Expedition({profile:p});assert.equal(expedition.revives,2);assert.equal(expedition.build,'base');assert.equal(expedition.profile.glaivePoints,0);
});

test('首次与历史通关后均须走入传送门才推进，下一房恢复资源并继承本层构筑',()=>{
  for(const previousStars of [undefined,1,2]){
    const p={...defaultProfile(),challengeMaxFloor:3,floorBuilds:{2:'breaker'}};
    if(previousStars!==undefined)recordStars(p,'f2-r1',previousStars);
    const s=new ChallengeSession({floor:2,profile:p});
    s.game.player.guard=1;clear(s.game);s.tick();
    assert.equal(s.game.phase,'clear');assert.equal(s.cleared,true);assert.equal(s.completed,false);assert.equal(s.game.paused,false);assert.equal(s.room,1);
    assert.equal(s.profile.roomStars['f2-r1'],Math.max(previousStars||0,1));
    assert.equal(s.advance(),false,'清房后不能绕过正式关卡出口');
    const before=s.game;s.game.player.x=31;s.tick();
    assert.notEqual(s.game,before);assert.equal(s.id,'f2-r2');assert.equal(s.game.phase,'observe');assert.equal(s.game.player.guard,2);assert.equal(s.game.player.focus,50);assert.equal(s.game.options.boon,'breaker');
    assert.equal(s.profile.maxFloor,1);assert.equal(s.profile.challengeMaxFloor,3);assert.equal(s.profile.glaivePoints,0);
  }
});

test('关卡失败仅本房复活，不能进入下一房；复活重置入口且不覆盖最佳星',()=>{
  const p=defaultProfile();recordStars(p,'f1-r2',2);
  const s=new ChallengeSession({floor:1,room:2,profile:p});
  s.game.damage('fatal','落雷',12,true);s.tick();
  assert.equal(s.needsRevive,true);assert.equal(s.result.outcome,'failure');assert.equal(s.result.stars,0);assert.equal(s.profile.roomStars['f1-r2'],2);
  assert.equal(s.advance(),false);assert.equal(s.room,2);assert.equal(s.game.paused,true);
  assert.equal(s.revive(),true);assert.equal(s.needsRevive,false);assert.equal(s.game.player.x,2);assert.equal(s.game.player.guard,2);assert.equal(s.room,2);assert.equal(s.profile.roomStars['f1-r2'],2);
});

test('关卡非末房、失败与主动重试不解锁新层，历史通关房再次成功仍能解锁',()=>{
  const room=new ChallengeSession({floor:1,room:2,profile:{...defaultProfile(),roomStars:{'f1-r1':2}}});clear(room.game);room.tick();assert.equal(room.profile.challengeMaxFloor,1);
  const failure=new ChallengeSession({floor:1,room:3,profile:{...defaultProfile(),roomStars:{'f1-r2':2}}});failure.game.damage('fatal','末房失败',20,true);failure.tick();
  assert.equal(failure.result.stars,0);assert.equal(failure.profile.challengeMaxFloor,1);assert.equal(failure.nextStatus,'locked');
  assert.equal(failure.advance('swift'),false);assert.equal(failure.revive(),true);assert.equal(failure.profile.challengeMaxFloor,1);
  const retry=new ChallengeSession({floor:1,room:3,profile:{...defaultProfile(),roomStars:{'f1-r2':2}}});retry.retry();assert.equal(retry.profile.challengeMaxFloor,1);
  const repeated=new ChallengeSession({floor:1,room:3,profile:{...defaultProfile(),roomStars:{'f1-r3':2}}});
  clear(repeated.game);repeated.tick();assert.equal(repeated.profile.challengeMaxFloor,2);assert.equal(repeated.profile.maxFloor,1);
  const reloaded=loadProfile(JSON.stringify(repeated.profile));
  assert.equal(reloaded.challengeMaxFloor,2);assert.equal(reloaded.maxFloor,1);assert.equal(reloaded.roomStars['f1-r3'],2);
  setFloorBuild(reloaded,2,'swift');assert.equal(new ChallengeSession({floor:2,profile:reloaded}).floor,2);
});

test('全新关卡进度可独立连续通关20房，关卡结算600点且远征仍无收藏收益',()=>{
  const s=new ChallengeSession({floor:1});let count=0;
  while(count<20){
    const id=s.id;clear(s.game);s.tick();count++;
    assert.equal(s.profile.roomStars[id],2);assert.equal(s.profile.maxFloor,1);assert.equal(s.profile.glaivePoints,0);
    assert.equal(s.advance('swift'),false,'走门前不能提前跳房');
    portal(s.game);s.tick();
    if(s.ended)break;
    if(s.awaitingAdvance){assert.ok(s.atRest||s.nextStatus==='build-required');assert.equal(s.advance('swift'),true);}
  }
  assert.equal(count,20);assert.equal(s.id,'f6-boss');assert.equal(s.ended,true);
  assert.equal(s.profile.challengeGlaivePoints,600);assert.equal(s.ledger.result.kept,600);
  assert.equal(s.profile.challengeMaxFloor,6);assert.equal(s.profile.maxFloor,1);assert.equal(totalStars(s.profile),40);
  const run=new Expedition({profile:loadProfile(JSON.stringify(s.profile))});
  advance(run);assert.equal(run.profile.maxFloor,2);assert.equal(run.profile.challengeMaxFloor,6);assert.equal(run.profile.glaivePoints,0);
});

test('层末成功独立解锁下一层，走门后选择构筑；第三层必须经过首领',()=>{
  const s=new ChallengeSession({floor:1,room:3,profile:{...defaultProfile(),roomStars:{'f1-r2':2}}});clear(s.game);s.tick();
  assert.equal(s.profile.challengeMaxFloor,2);assert.equal(s.profile.maxFloor,1);assert.equal(s.awaitingAdvance,false);
  s.game.player.x=31;s.tick();
  assert.equal(s.nextStatus,'build-required');assert.equal(s.awaitingAdvance,true);assert.equal(s.advance(),false);assert.equal(s.advance('base'),false);assert.equal(s.floor,1);
  assert.equal(s.advance('reflector'),true);assert.equal(s.floor,2);assert.equal(s.build,'reflector');assert.equal(s.profile.floorBuilds[2],'reflector');
  const p={...defaultProfile(),challengeMaxFloor:3,roomStars:{'f3-r2':2,'f6-r3':2},floorBuilds:{3:'swift',4:'breaker',6:'reflector'}};
  const boss=new ChallengeSession({floor:3,room:3,profile:p});clear(boss.game);boss.tick();boss.game.player.x=31;boss.tick();
  assert.equal(boss.atRest,true);assert.equal(boss.room,3);assert.equal(boss.advance(),true);
  assert.equal(boss.room,'boss');assert.equal(boss.floor,3);assert.equal(boss.game.boss.name,'断碑守卫');assert.equal(boss.profile.challengeMaxFloor,3);
  clear(boss.game);boss.tick();assert.equal(boss.profile.challengeMaxFloor,4);boss.game.player.x=31;boss.tick();assert.equal(boss.atRest,true);assert.equal(boss.advance(),true);assert.equal(boss.floor,4);assert.equal(boss.room,1);assert.equal(boss.build,'breaker');assert.equal(boss.profile.maxFloor,1);
  const final=new ChallengeSession({floor:6,room:'boss',profile:{...p,challengeMaxFloor:6}});clear(final.game);final.tick();assert.equal(final.ended,false);final.game.player.x=31;final.tick();
  assert.equal(final.nextRoom,null);assert.equal(final.nextStatus,'end');assert.equal(final.ended,true);assert.equal(final.awaitingAdvance,false);assert.equal(final.ledger.result.outcome,'victory');assert.equal(final.advance(),false);assert.equal(final.profile.roomStars['f6-boss'],2);
  assert.equal(final.profile.challengeMaxFloor,6);assert.equal(final.profile.maxFloor,1);
});

test('关卡训练成功需走传送门，弹窗默认下一房、次选重复本房，失败不能跳房',()=>{
  const s=new ChallengeSession({floor:3,room:3,practice:true,weapon:'glaive',build:'reflector',practiceOptions:{enabled:true,invincible:true}});
  clear(s.game);s.tick();assert.equal(s.result.outcome,'clear');assert.equal(s.awaitingAdvance,false);assert.equal(s.game.paused,false);assert.equal(s.nextRoom.room,'boss');
  portal(s.game);s.tick();assert.equal(s.awaitingAdvance,true);assert.equal(s.game.paused,true);
  assert.equal(s.repeatRoom(),true);assert.equal(s.room,3);assert.equal(s.game.phase,'observe');assert.equal(s.game.options.boon,'reflector');
  clear(s.game);s.tick();portal(s.game);s.tick();assert.equal(s.advance(),true);assert.equal(s.room,'boss');assert.equal(s.game.boss.name,'断碑守卫');assert.equal(s.game.practice.invincible,true);assert.equal(s.profile,null);
  s.setPracticeOptions({enabled:false});s.game.damage('fatal','落雷',10,true);s.tick();assert.equal(s.advance(),false);assert.equal(s.revive(),true);assert.equal(s.room,'boss');
});

test('远征训练成功走传送门后才暂停等待按钮，重打保持房号，下一步正确进入节点或首领后检查点',()=>{
  const s=new PracticeExpeditionSession({weapon:'glaive',build:'reflector',practiceOptions:{enabled:true,focusCost:0}});
  clear(s.game);s.tick();assert.equal(s.awaitingAdvance,false);assert.equal(s.game.paused,false);assert.equal(s.run.room,1);
  portal(s.game);s.tick();assert.equal(s.awaitingAdvance,true);assert.equal(s.game.paused,true);
  assert.equal(s.repeatRoom(),true);assert.equal(s.run.stage,'combat');assert.equal(s.run.room,1);assert.equal(s.game.options.boon,'reflector');assert.equal(s.game.practice.focusCost,0);
  clear(s.game);s.tick();portal(s.game);s.tick();assert.equal(s.advance(),true);assert.equal(s.run.room,2);assert.equal(s.game.phase,'observe');
  clear(s.game);s.tick();portal(s.game);s.tick();s.advance();clear(s.game);s.tick();portal(s.game);s.tick();assert.equal(s.run.stage,'exit');s.advance();assert.equal(s.run.stage,'node');assert.equal(s.run.pendingTotal,0);
  s.run.floor=3;s.run.stage='boss';s.loadBattle();clear(s.game);s.tick();portal(s.game);s.tick();assert.equal(s.run.stage,'boss-exit');assert.equal(s.repeatRoom(),true);assert.equal(s.run.stage,'boss');assert.equal(s.game.boss.name,'断碑守卫');
  clear(s.game);s.tick();portal(s.game);s.tick();s.advance();assert.equal(s.run.stage,'checkpoint');assert.equal(s.run.profile.glaivePoints,0);assert.equal(s.run.profile.maxFloor,1);
});


test('两种路线练习的复起预算跨房保留，耗尽后不能继续复起，重开仅重置本房预算',()=>{
  for(const kind of ['room','expedition']){
    const s=kind==='room'?new ChallengeSession({floor:1,practice:true}):new PracticeExpeditionSession();
    s.game.damage('one','test',8,true);s.tick();assert.equal(s.remainingRevives,2);assert.equal(s.canRevive,true);
    assert.equal(s.revive(),true);assert.equal(s.remainingRevives,1);
    clear(s.game);s.tick();portal(s.game);s.tick();assert.equal(s.advance(),true);
    assert.equal(s.remainingRevives,1);assert.equal(kind==='room'?s.room:s.run.room,2);
    s.game.damage('two','test',8,true);s.tick();assert.equal(s.revive(),true);assert.equal(s.remainingRevives,0);
    s.game.damage('three','test',8,true);s.tick();assert.equal(s.failed,true);assert.equal(s.canRevive,false);
    assert.equal(s.revive(),false);assert.equal(s.restartRoom(),true);assert.equal(s.remainingRevives,2);
    assert.equal(kind==='room'?s.room:s.run.room,2);assert.equal(s.game.phase,'observe');
  }
});

test('两种路线练习支持20次有限与21档无限复起，无敌设置不隐式复活',()=>{
  for(const kind of ['room','expedition']){
    const options={practiceOptions:{enabled:true,reviveCount:20}};
    const s=kind==='room'?new ChallengeSession({floor:1,practice:true,...options}):new PracticeExpeditionSession(options);
    for(let i=0;i<20;i++){s.game.damage('finite-'+i,'test',8,true);s.tick();assert.equal(s.canRevive,true);assert.equal(s.revive(),true);}
    assert.equal(s.remainingRevives,0);s.game.damage('exhausted','test',8,true);s.tick();assert.equal(s.canRevive,false);
    s.restartRoom();s.setPracticeOptions({enabled:true,reviveCount:21});
    for(let i=0;i<25;i++){s.game.damage('infinite-'+i,'test',8,true);s.tick();assert.equal(s.revive(),true);}
    assert.equal(s.totalRevives,Infinity);assert.equal(s.remainingRevives,Infinity);assert.equal(s.revivesUsed,25);
    assert.equal(s.report().revives.total,'unlimited');assert.equal(s.report().revives.used,25);
    s.setPracticeOptions({enabled:false});assert.equal(s.totalRevives,2);assert.equal(s.remainingRevives,2);
  }
});

test('两种路线练习拒绝非法护势入场和中途配置，复起预算与战斗保持原状',()=>{
  for(const kind of ['room','expedition']){
    const create=practiceOptions=>kind==='room'?new ChallengeSession({floor:1,practice:true,practiceOptions}):new PracticeExpeditionSession({practiceOptions});
    assert.throws(()=>create({enabled:true,guardCount:0}),RangeError);
    const s=create({enabled:true,guardCount:1,reviveCount:4});
    assert.equal(s.game.player.guard,1);s.game.damage('one','test',8,true);s.tick();s.revive();
    const previous=s.practiceOptions,game=s.game,battleSettings=s.game.practice;
    const snapshot={remaining:s.remainingRevives,total:s.totalRevives,used:s.revivesUsed,guard:s.game.player.guard,phase:s.game.phase};
    for(const guardCount of [0,-1,1.5,null,'1']){
      assert.throws(()=>s.setPracticeOptions({enabled:true,guardCount,reviveCount:20}),RangeError);
      assert.equal(s.practiceOptions,previous);assert.equal(s.game,game);assert.equal(s.game.practice,battleSettings);
      assert.deepEqual({remaining:s.remainingRevives,total:s.totalRevives,used:s.revivesUsed,guard:s.game.player.guard,phase:s.game.phase},snapshot);
    }
  }
});
