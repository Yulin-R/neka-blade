import test from 'node:test';
import assert from 'node:assert/strict';
import { Expedition, failureRate, defaultProfile, loadProfile } from '../src/expedition.js';
const clearFloor=r=>{for(let n=0;n<3;n++){assert.equal(r.stage,'combat');r.clearRoom();r.advance();}};
const next=r=>{r.choose('swift','continue');if(r.stage==='boss'){r.clearBoss();r.advance();if(r.stage==='checkpoint')r.continue();}};

test('六层共有18普通房、6节点、3/6层两首领；胜利带出全部奖励',()=>{
  const r=new Expedition({random:()=>.125});let rooms=0,nodes=0,bosses=0;
  for(let f=1;f<=6;f++){assert.equal(r.floor,f);clearFloor(r);rooms+=3;nodes++;r.choose('breaker','continue');
    if(r.stage==='boss'){bosses++;r.clearBoss();r.advance();if(r.stage==='checkpoint')r.continue();}}
  assert.equal(rooms,18);assert.equal(nodes,6);assert.equal(bosses,2);assert.equal(r.stage,'result');
  assert.equal(r.result.outcome,'victory');assert.equal(r.claimedRooms.size,20);
  assert.equal(r.result.kept,600);assert.equal(r.profile.collection.glaive.common,600);assert.equal(r.build,'base');
});
test('节点随机新武器、锁定入场刀；继续不结算，撤离解锁后续出征',()=>{
  const r=new Expedition({random:()=>.125});clearFloor(r);assert.equal(r.pendingTotal,100);assert.equal(r.weapon,'blade');
  assert.equal(r.profile.collection.glaive.common,0);r.choose('swift','continue');assert.equal(r.pendingTotal,100);
  clearFloor(r);r.choose('base','withdraw');assert.equal(r.profile.collection.glaive.common,200);assert.equal(r.build,'base');
  const later=new Expedition({random:()=>.125,profile:r.profile,weapon:'glaive'});assert.equal(later.weapon,'glaive');
  assert.throws(()=>new Expedition({weapon:'glaive'}));
});
test('复起只消耗两次，普通可恢复死亡不扣奖励；第三死按失败层一次结算',()=>{
  const r=new Expedition({random:()=>.125});clearFloor(r);next(r);
  assert.equal(r.die('arrow').retry,true);assert.equal(r.revives,1);assert.equal(r.pendingTotal,100);
  assert.equal(r.die('slash').retry,true);assert.equal(r.revives,0);assert.equal(r.pendingTotal,100);
  assert.equal(r.die('slash').retry,false);assert.equal(r.result.rate,.4);assert.equal(r.result.lost,40);
  assert.equal(r.result.kept,60);assert.equal(r.profile.collection.glaive.common,60);
  r.die('repeat');r.finish('failure');assert.equal(r.profile.collection.glaive.common,60);
});
test('普通首领失败不发失败层奖励，之前奖励精确扣除；进度可跨远征累积',()=>{
  const r=new Expedition({random:()=>.125});for(let i=1;i<=3;i++){clearFloor(r);r.choose('base','continue');}
  assert.equal(r.stage,'boss');assert.equal(r.pendingTotal,300);r.die();r.die();r.die();
  assert.equal(r.result.forfeited,100);assert.equal(r.result.eligible,200);assert.equal(r.result.kept,130);
  assert.equal(r.result.lost,170);
  const later=new Expedition({random:()=>.125,profile:r.profile});clearFloor(later);later.choose('base','withdraw');
  assert.equal(later.profile.collection.glaive.common,230);
});
test('高难每次死亡清空当时未结算；收藏与已耗复起独立且不会回滚',()=>{
  const profile={version:1,glaivePoints:150},r=new Expedition({random:()=>.125,difficulty:'hard',profile});
  clearFloor(r);next(r);r.die();assert.equal(r.pendingTotal,0);assert.equal(r.profile.collection.glaive.common,150);
  assert.equal(r.revives,1);clearFloor(r);next(r);assert.equal(r.pendingTotal,100);
  r.die();assert.equal(r.pendingTotal,0);r.die();assert.equal(r.result.kept,0);assert.equal(r.result.deathLoss,200);
  assert.equal(r.profile.collection.glaive.common,150);
});
test('清房和节点反复调用不重复发奖；非法推进与末层撤离无效',()=>{
  const r=new Expedition({random:()=>.125});assert.equal(r.advance(),false);
  r.clearRoom();r.clearRoom();assert.equal(r.claimedRooms.size,1);r.advance();r.clearRoom();r.advance();r.clearRoom();r.advance();
  assert.equal(r.pendingTotal,100);r.advance();assert.equal(r.pendingTotal,100);
  for(let f=1;f<6;f++){next(r);clearFloor(r);}
  assert.equal(r.floor,6);assert.equal(r.choose('base','withdraw'),false);assert.equal(r.stage,'node');
});
test('第三层首领后可撤离或继续，节点构筑可替换，结束清除',()=>{
  const r=new Expedition({random:()=>.125});for(let f=1;f<3;f++){clearFloor(r);next(r);}clearFloor(r);r.choose('reflector','continue');
  assert.equal(r.build,'reflector');r.clearBoss();r.advance();assert.equal(r.stage,'checkpoint');
  r.withdraw();assert.equal(r.result.kept,300);assert.equal(r.build,'base');
});
test('普通扣除曲线全覆盖；本地收藏只接受有效数据',()=>{
  assert.deepEqual(Array.from({length:10},(_,i)=>failureRate(i+1)),[.45,.4,.35,.3,.25,.2,.15,.1,.05,.05]);
  assert.deepEqual(loadProfile('{broken'),defaultProfile());
  assert.deepEqual(loadProfile(JSON.stringify({version:1,glaivePoints:-1})),defaultProfile());
  assert.equal(loadProfile(JSON.stringify({version:1,glaivePoints:137.5})).collection.glaive.common,137.5);
});
