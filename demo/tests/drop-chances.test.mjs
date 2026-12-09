import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultProfile, loadProfile, rollReward, weaponDropChances } from '../src/progression.js';
import { WEAPONS } from '../src/weapons.js';
import { Expedition } from '../src/expedition.js';

const weapons=Object.keys(WEAPONS);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} != ${expected}`);
function profileWith(count){const p=defaultProfile();for(const row of Object.values(p.collection))for(const q of Object.keys(row))row[q]=0;for(let i=0;i<count;i++)p.collection[weapons[i]].common=100;return p;}
const clearFloor=r=>{for(let i=0;i<3;i++){r.clearRoom();r.advance();}};
function rollAt(profile,weaponPick,qualityPick=.1){let calls=0;const reward=rollReward(1,()=>calls++?qualityPick:weaponPick,profile);assert.equal(calls,2);return reward;}

test('0至6种解锁状态符合确认表，已解锁原均分概率减半，总概率为1',()=>{
  const expected=[
    [1/6,1/6],[1/12,11/60],[1/12,5/24],[1/12,1/4],[1/12,1/3],[1/12,7/12],[1/6,1/6],
  ];
  for(let n=0;n<=6;n++){const chances=weaponDropChances(profileWith(n));for(let i=0;i<6;i++)near(chances[weapons[i]],expected[n][i<n?0:1]);near(Object.values(chances).reduce((a,b)=>a+b,0),1);}
  // Actual new games include the gifted common blade.
  const fresh=weaponDropChances(defaultProfile());near(fresh.blade,1/12);near(fresh.hammer,11/60);
});

test('全部64种已解锁组合都同组平分，武器顺序和品质不改变概率',()=>{
  for(let mask=0;mask<64;mask++){const p=profileWith(0);let count=0;for(let i=0;i<6;i++)if(mask&(1<<i)){p.collection[weapons[i]].rare=100;count++;}const chances=weaponDropChances(p),owned=weapons.filter(w=>p.collection[w].rare>=100),locked=weapons.filter(w=>p.collection[w].rare<100);for(const w of owned)near(chances[w],count===6?1/6:1/12);for(const w of locked)near(chances[w],chances[locked[0]]);near(Object.values(chances).reduce((a,b)=>a+b,0),1);}
});

test('解锁按任一品质达到100点，碎片跨品质不合并，重复收藏不再减半',()=>{
  const p=profileWith(1);p.collection.glaive.common=60;p.collection.glaive.fine=40;near(weaponDropChances(p).glaive,11/60);
  p.collection.glaive.epic=100;near(weaponDropChances(p).glaive,1/12);near(weaponDropChances(p).bow,5/24);
  const before=weaponDropChances(p);p.collection.glaive.epic=9900;p.collection.glaive.common=700;assert.deepEqual(weaponDropChances(p),before);
  delete p.collection.hammer;near(weaponDropChances(p).hammer,5/24);
});

test('真实抽取在初始和最后一把未解锁时符合分配，边界及尾端均可命中',()=>{
  const p=defaultProfile();assert.equal(rollAt(p,0).weapon,'blade');assert.equal(rollAt(p,1/12-1e-9).weapon,'blade');assert.equal(rollAt(p,1/12).weapon,'glaive');assert.equal(rollAt(p,1-Number.EPSILON).weapon,'hammer');
  for(const count of [0,1,3,5,6]){const profile=profileWith(count),buckets=Object.fromEntries(weapons.map(w=>[w,0]));for(let i=0;i<12000;i++)buckets[rollAt(profile,(i+.5)/12000).weapon]++;
    const expected=count===0||count===6?weapons.map(()=>2000):weapons.map((_,i)=>i<count?1000:(12000-count*1000)/(6-count));assert.deepEqual(Object.values(buckets),expected);
  }
});

test('品质抽取独立且保持60/25/12/3，两次随机调用，不修改收藏和奖励格式',()=>{
  const profile=profileWith(5),before=JSON.stringify(profile),counts={common:0,fine:0,rare:0,epic:0};
  for(let i=0;i<100;i++){const r=rollAt(profile,.9,(i+.5)/100);assert.equal(r.weapon,'hammer');assert.deepEqual(Object.keys(r),['id','floor','weapon','quality','amount']);assert.equal(r.amount,100);counts[r.quality]++;}
  assert.deepEqual(counts,{common:60,fine:25,rare:12,epic:3});assert.equal(JSON.stringify(profile),before);
});

test('未带出的奖励不算解锁，单趟节点不重抽，结算后下一趟使用新概率',()=>{
  // The same draw shifts from glaive to bow after glaive becomes permanent.
  const run=new Expedition({random:()=>.2});clearFloor(run);assert.equal(run.pending[0].weapon,'glaive');const chances=weaponDropChances(run.profile);near(chances.glaive,11/60);
  run.advance();assert.equal(run.pending.length,1);run.choose('base','continue');clearFloor(run);assert.equal(run.pending[1].weapon,'glaive');assert.deepEqual(weaponDropChances(run.profile),chances);
  run.withdraw();near(weaponDropChances(run.profile).glaive,1/12);const next=new Expedition({profile:run.profile,random:()=>.2});clearFloor(next);assert.equal(next.pending[0].weapon,'bow');
});

test('复起/高难丢失奖励不改永久解锁，普通结算碎片不足100也不解锁',()=>{
  const hard=new Expedition({difficulty:'hard',random:()=>.2});clearFloor(hard);hard.choose('base','continue');const before=weaponDropChances(hard.profile);hard.die();assert.equal(hard.pending.length,0);assert.deepEqual(weaponDropChances(hard.profile),before);hard.die();hard.die();assert.equal(hard.profile.collection.glaive.common,0);
  const normal=new Expedition({random:()=>.2});clearFloor(normal);normal.choose('base','continue');normal.die();normal.die();normal.die();assert.equal(normal.profile.collection.glaive.common,60);near(weaponDropChances(normal.profile).glaive,11/60);
});

test('全解锁恢复均分，旧档迁移保留收藏，无需新增存档字段',()=>{
  const p=profileWith(6);for(let i=0;i<6;i++)near(weaponDropChances(p)[weapons[i]],1/6);
  const old=loadProfile(JSON.stringify({version:1,glaivePoints:1150}));near(weaponDropChances(old).blade,1/12);near(weaponDropChances(old).glaive,1/12);near(weaponDropChances(old).hammer,5/24);assert.deepEqual(loadProfile(JSON.stringify(old)),old);
  assert.deepEqual(weaponDropChances(),weaponDropChances(profileWith(0)));
});
