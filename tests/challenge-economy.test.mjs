import test from 'node:test';
import assert from 'node:assert/strict';
import { Expedition, defaultProfile, loadProfile } from '../src/expedition.js';
import { ChallengeSession } from '../src/modes.js';
import { roomRoute, bossRoute } from './demo-route.mjs';

function clearAndEnter(session,{ordinary=false}={}){
  assert.equal(session.atRest,false);
  if(ordinary){
    const result=(session.game.boss?bossRoute:roomRoute)(session.game);
    assert.equal(result.success,true,session.id);
  }else{
    session.game.enemies.forEach(enemy=>{enemy.alive=false;});
    session.game.phase='combat';
  }
  session.tick();
  assert.equal(session.cleared,true);
  assert.equal(session.game.paused,false,'清房本身不能打开整备或自动结算');
  const clearedGame=session.game;clearedGame.player.x=31;
  // Real attack routes may leave hitstop frames after the last enemy falls.
  for(let frame=0;frame<20&&session.game===clearedGame&&!clearedGame.paused;frame++)session.tick();
}
function clearFloor(session,options){
  for(let room=1;room<=3;room++){
    assert.equal(session.room,room);clearAndEnter(session,options);
  }
  assert.equal(session.atRest,true);assert.equal(session.ledger.stage,'node');
}

test('关卡收藏新字段缺失或损坏从零开始，不能继承远征点数，合法小数独立往返',()=>{
  const legacy=loadProfile(JSON.stringify({version:1,glaivePoints:900,maxFloor:6,challengeMaxFloor:2}));
  assert.equal(legacy.challengeGlaivePoints,0);assert.equal(legacy.glaivePoints,900);
  for(const value of [-1,null,'100',{},[],Infinity,NaN]){
    const saved=loadProfile(JSON.stringify({...defaultProfile(),glaivePoints:125,challengeGlaivePoints:value}));
    assert.equal(saved.challengeGlaivePoints,0);assert.equal(saved.glaivePoints,125);
  }
  const saved=loadProfile(JSON.stringify({...defaultProfile(),glaivePoints:75.25,challengeGlaivePoints:99.999}));
  assert.equal(saved.challengeGlaivePoints,100);assert.equal(saved.glaivePoints,75.25);
  assert.deepEqual(loadProfile(JSON.stringify(saved)),saved);
  const capped=loadProfile(JSON.stringify({...defaultProfile(),challengeGlaivePoints:Number.MAX_VALUE}));
  assert.ok(Number.isFinite(capped.challengeGlaivePoints));
  assert.ok(capped.challengeGlaivePoints<=Number.MAX_SAFE_INTEGER/100);
});

test('关卡和远征使用各自长刀阈值，任一模式收藏均不能解锁另一模式',()=>{
  const expeditionOnly={...defaultProfile(),glaivePoints:100};
  assert.throws(()=>new ChallengeSession({floor:1,weapon:'glaive',profile:expeditionOnly}),/关卡收藏/);
  assert.equal(new Expedition({weapon:'glaive',profile:expeditionOnly}).weapon,'glaive');
  const challengeOnly={...defaultProfile(),challengeGlaivePoints:100};
  assert.equal(new ChallengeSession({floor:1,weapon:'glaive',profile:challengeOnly}).weapon,'glaive');
  assert.throws(()=>new Expedition({weapon:'glaive',profile:challengeOnly}),/武器尚未加入收藏/);
  assert.equal(new ChallengeSession({floor:1,weapon:'glaive',practice:true}).ledger,undefined);
});

test('首层普通动作连通三房，走门整备后撤离得到100关卡点并只解锁关卡长刀',()=>{
  const session=new ChallengeSession({floor:1});
  clearFloor(session,{ordinary:true});
  assert.equal(session.ledger instanceof Expedition,true);
  assert.equal(session.ledger.pendingTotal,100);
  assert.equal(session.profile.challengeGlaivePoints,0);
  assert.equal(session.profile.glaivePoints,0);
  assert.equal(session.profile.challengeMaxFloor,2);assert.equal(session.profile.maxFloor,1);
  assert.equal(session.withdraw(),true);
  assert.equal(session.ended,true);assert.equal(session.ledger.result.outcome,'withdraw');
  assert.equal(session.ledger.result.kept,100);assert.equal(session.ledger.pendingTotal,0);
  assert.equal(session.profile.challengeGlaivePoints,100);assert.equal(session.profile.glaivePoints,0);
  const profile=loadProfile(JSON.stringify(session.profile));
  assert.equal(new ChallengeSession({floor:1,weapon:'glaive',profile}).weapon,'glaive');
  assert.throws(()=>new Expedition({weapon:'glaive',profile}),/武器尚未加入收藏/);
});

test('整备取消或无效构筑不推进账本，选择下一层构筑继续且点数仍未结算',()=>{
  const session=new ChallengeSession({floor:1});clearFloor(session);
  const before=JSON.stringify(session.ledger.report());
  assert.equal(session.nextStatus,'build-required');
  assert.equal(session.advance(),false);assert.equal(session.advance('base'),false);
  assert.equal(JSON.stringify(session.ledger.report()),before);
  assert.equal(session.profile.floorBuilds[2],undefined);
  assert.equal(session.advance('reflector'),true);
  assert.equal(session.floor,2);assert.equal(session.room,1);assert.equal(session.atRest,false);
  assert.equal(session.ledger.stage,'combat');assert.equal(session.ledger.pendingTotal,100);
  assert.equal(session.profile.challengeGlaivePoints,0);assert.equal(session.profile.glaivePoints,0);
  assert.equal(session.profile.floorBuilds[2],'reflector');assert.equal(session.profile.maxFloor,1);
});

test('关卡两次复起保留待结算，第三次死亡按远征普通规则结算且不能免费复活',()=>{
  const session=new ChallengeSession({floor:1});clearFloor(session);session.advance('swift');
  for(let attempt=0;attempt<2;attempt++){
    session.game.damage('fatal-'+attempt,'经济检查',20,true);session.tick();
    assert.equal(session.needsRevive,true);assert.equal(session.ledger.pendingTotal,100);
    assert.equal(session.remainingRevives,2-attempt);assert.equal(session.canRevive,true);
    assert.equal(session.advance(),false);assert.equal(session.withdraw(),false);assert.equal(session.repeatRoom(),false);
    assert.equal(session.revive(),true);assert.equal(session.game.player.guard,2);
    assert.equal(session.ledger.pendingTotal,100);assert.equal(session.room,1);
  }
  session.game.damage('fatal-last','经济检查',20,true);session.tick();
  assert.equal(session.ledger.deaths.length,3);assert.equal(session.remainingRevives,0);
  assert.equal(session.ended,true);assert.equal(session.failed,true);assert.equal(session.revive(),false);assert.equal(session.restartRoom(),false);
  assert.equal(session.ledger.result.outcome,'failure');assert.equal(session.ledger.result.rate,.4);
  assert.equal(session.profile.challengeGlaivePoints,60);assert.equal(session.profile.glaivePoints,0);
  const nextOuting=new ChallengeSession({floor:2,profile:loadProfile(JSON.stringify(session.profile))});
  assert.equal(nextOuting.ledger.pendingTotal,0);assert.equal(nextOuting.profile.challengeGlaivePoints,60);
  assert.equal(nextOuting.profile.roomStars['f1-r3'],2);assert.equal(nextOuting.profile.challengeMaxFloor,2);
});

test('历史全层成绩和跳入后两房不能领取整层奖励，仍可记星和解锁下一层',()=>{
  for(const firstRoom of [2,3]){
    const profile={...defaultProfile(),roomStars:{'f1-r1':2,'f1-r2':2,'f1-r3':2}};
    const session=new ChallengeSession({floor:1,room:firstRoom,profile});
    for(let room=firstRoom;room<=3;room++)clearAndEnter(session);
    assert.equal(session.atRest,true);assert.equal(session.ledger.pendingTotal,0);
    assert.equal(session.ledger.claimedNodes.has(1),false);
    assert.equal(session.profile.challengeMaxFloor,2);
    assert.equal(session.withdraw(),true);assert.equal(session.ledger.result.kept,0);
    assert.equal(session.profile.challengeGlaivePoints,0);
  }
});

test('整备、结算和重复输入不会重复奖励，新一轮完整三房可以再次获得点数',()=>{
  let session=new ChallengeSession({floor:1});
  assert.equal(session.withdraw(),false);
  clearFloor(session);
  assert.equal(session.retry(),false);assert.equal(session.repeatRoom(),false);
  for(let frame=0;frame<5;frame++)session.tick();
  assert.equal(session.ledger.pending.length,1);assert.equal(session.ledger.pendingTotal,100);
  session.withdraw();const result=session.ledger.result;
  assert.equal(session.withdraw(),false);assert.equal(session.advance('swift'),false);
  assert.equal(session.retry(),false);assert.equal(session.repeatRoom(),false);
  assert.equal(session.ledger.result,result);assert.equal(session.profile.challengeGlaivePoints,100);
  session.syncSettlement();assert.equal(session.profile.challengeGlaivePoints,100);
  session=new ChallengeSession({floor:1,profile:session.profile});clearFloor(session);session.withdraw();
  assert.equal(session.profile.challengeGlaivePoints,200);assert.equal(session.profile.glaivePoints,0);
});

test('第三层普通房后先整备再挑战首领，首领后检查点可带出75点并独立解锁第四层',()=>{
  const profile={...defaultProfile(),challengeMaxFloor:3,floorBuilds:{3:'swift'}};
  const session=new ChallengeSession({floor:3,profile});clearFloor(session);
  assert.equal(session.ledger.pendingTotal,75);assert.equal(session.profile.challengeMaxFloor,3);
  assert.equal(session.advance(),true);assert.equal(session.room,'boss');assert.equal(session.atRest,false);
  clearAndEnter(session,{ordinary:true});
  assert.equal(session.atRest,true);assert.equal(session.ledger.stage,'checkpoint');
  assert.equal(session.profile.challengeMaxFloor,4);assert.equal(session.profile.maxFloor,1);
  const before=JSON.stringify(session.ledger.report());
  assert.equal(session.advance(),false);assert.equal(JSON.stringify(session.ledger.report()),before);
  assert.equal(session.withdraw(),true);assert.equal(session.profile.challengeGlaivePoints,75);
  assert.equal(session.profile.glaivePoints,0);
});

test('第六层整备不能撤离，终点首领走门才自动全额结算',()=>{
  const profile={...defaultProfile(),challengeMaxFloor:6,floorBuilds:{6:'reflector'}};
  const session=new ChallengeSession({floor:6,profile});clearFloor(session);
  assert.equal(session.ledger.pendingTotal,150);assert.equal(session.withdraw(),false);
  assert.equal(session.advance(),true);assert.equal(session.room,'boss');
  assert.equal(bossRoute(session.game).success,true);session.tick();
  assert.equal(session.ended,false);assert.equal(session.profile.challengeGlaivePoints,0);
  session.game.player.x=31;
  for(let frame=0;frame<20&&!session.ended;frame++)session.tick();
  assert.equal(session.ended,true);assert.equal(session.ledger.stage,'result');
  assert.equal(session.ledger.result.outcome,'victory');assert.equal(session.ledger.result.kept,150);
  assert.equal(session.profile.challengeGlaivePoints,150);assert.equal(session.profile.glaivePoints,0);
});

test('完整20房普通动作累计600关卡点，远征点数与楼层不变，练习始终没有账本',()=>{
  const session=new ChallengeSession({floor:1,profile:{...defaultProfile(),glaivePoints:37.5}});
  let rooms=0,rests=0;
  while(!session.ended&&rooms<20){
    clearAndEnter(session,{ordinary:true});rooms++;
    if(session.atRest){rests++;assert.equal(session.advance('breaker'),true);}
  }
  assert.equal(rooms,20);assert.equal(rests,7);
  assert.equal(session.ledger.result.kept,600);assert.equal(session.profile.challengeGlaivePoints,600);
  assert.equal(session.profile.glaivePoints,37.5);assert.equal(session.profile.maxFloor,1);
  assert.equal(session.profile.challengeMaxFloor,6);assert.equal(Object.keys(session.profile.roomStars).length,20);
  const snapshot=JSON.stringify(session.profile);
  const practice=new ChallengeSession({floor:1,weapon:'glaive',practice:true,profile:session.profile});
  clearAndEnter(practice,{ordinary:true});
  assert.equal(practice.ledger,undefined);assert.equal(practice.profile,null);
  assert.equal(JSON.stringify(session.profile),snapshot);
});
