import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultProfile,loadProfile,rollReward,collectionCount,ownedQuality,learnTalent,resetTalents } from '../src/progression.js';
import { Expedition } from '../src/expedition.js';
import { Game } from '../src/combat.js';
import { CHARACTERS } from '../src/characters.js';
import { SKILLS } from '../src/characters.js';
import { FLOORS } from '../src/levels.js';
import { Session } from '../src/session.js';
import { roomRoute,bossRoute } from './demo-route.mjs';
const clearFloor=r=>{for(let i=0;i<3;i++){r.clearRoom();r.advance();}};
test('旧1150点长刀无损迁移；巡行刀为真正收藏，读写重载幂等',()=>{
  const p=loadProfile(JSON.stringify({version:1,glaivePoints:1150}));
  assert.equal(p.collection.glaive.common,1150);assert.equal(collectionCount(p,'glaive'),11);assert.equal(collectionCount(p,'blade'),1);
  assert.deepEqual(loadProfile(JSON.stringify(p)),p);assert.deepEqual(loadProfile('{'),defaultProfile());
});
test('六武器四品质均可抽到，边界概率明确；各品质独立积累',()=>{
  const weapons=['blade','glaive','bow','staff','rapier','hammer'],qualities=['common','fine','rare','epic'];
  for(let w=0;w<weapons.length;w++)for(let q=0;q<4;q++){let n=0;const r=rollReward(1,()=>n++?[0,.6,.85,.97][q]:(w+.5)/weapons.length);assert.equal(r.weapon,weapons[w]);assert.equal(r.quality,qualities[q]);}
  const p=defaultProfile();p.collection.bow.rare=99;assert.equal(ownedQuality(p,'bow','rare'),false);p.collection.bow.rare=100;assert.equal(ownedQuality(p,'bow','rare'),true);
});
test('节点只抽一次；撤离按武器品质结算，巡行刀数量增长且不会重复发奖',()=>{
  let calls=0;const r=new Expedition({random:()=>{calls++;return 0;}});clearFloor(r);r.advance();assert.equal(calls,2);assert.equal(r.pending[0].weapon,'blade');
  r.withdraw();assert.equal(collectionCount(r.profile,'blade'),2);assert.equal(r.profile.characters.wanderer.points,4);
  r.finish('withdraw');assert.equal(collectionCount(r.profile,'blade'),2);assert.equal(r.profile.characters.wanderer.points,4);
});
test('普通失败分品质扣除、高难复起清空随机奖励；初始收藏不扣',()=>{
  const r=new Expedition({random:()=>0});clearFloor(r);r.choose('base','continue');r.die();r.die();r.die();
  assert.equal(r.profile.collection.blade.common,160);assert.equal(r.result.kept,60);assert.equal(r.profile.characters.wanderer.points,3);
  const h=new Expedition({difficulty:'hard',random:()=>0});clearFloor(h);h.choose('base','continue');h.die();assert.equal(h.pendingTotal,0);assert.equal(h.profile.collection.blade.common,100);
});
test('天赋有点数与前置约束、免费重置返还、技能配置不串角色、存档保留',()=>{
  const p=defaultProfile();assert.equal(learnTalent(p,'wanderer','mastery'),false);assert.equal(learnTalent(p,'wanderer','flow'),true);assert.equal(learnTalent(p,'wanderer','flow'),false);
  assert.equal(learnTalent(p,'wanderer','reserve'),true);assert.equal(p.characters.warden.points,3);assert.deepEqual(loadProfile(JSON.stringify(p)),p);
  resetTalents(p,'wanderer');assert.equal(p.characters.wanderer.points,3);assert.deepEqual(p.characters.wanderer.talents,[]);
});
test('三角色均有被动和三选二技能，角色天赋进入战斗并跨复起锁定',()=>{
  for(const id of Object.keys(CHARACTERS)){const p=defaultProfile();learnTalent(p,id,'flow');const r=new Expedition({character:id,profile:p});
    const g=new Game({character:id,characterConfig:r.characterConfig});assert.equal(g.player.focus,60);assert.equal(g.player.character,id);
    assert.equal(g.player.guard,id==='warden'?3:2);g.reset();assert.equal(g.player.focus,60);assert.equal(g.build.skills.length,2);}
});
test('弓与法杖实际发射友方弹体，品质增强伤害；主动射击不提供反弹共鸣',()=>{
  for(const weapon of ['bow','staff']){const g=new Game({weapon,quality:'epic',room:{boss:3}});g.phase='combat';g.boss.ai=false;g.player.x=18;g.boss.x=24;
    g.tick({light:true});for(let i=0;i<80;i++)g.tick();assert.ok(g.boss.hp<18,weapon);assert.equal(g.boss.seals,0);assert.equal(g.log.actions.light1,1);}
});
test('第二主动消耗与冷却真实生效，调试辅助包含两技能，暂停冻结',()=>{
  const g=new Game({character:'mystic'});g.tick({skill2:true});assert.equal(g.player.slow,90);assert.equal(g.player.focus,20);assert.ok(g.player.skillCds.frost>0);
  const before=g.player.skillCds.frost;g.paused=true;g.tick();assert.equal(g.player.skillCds.frost,before);g.paused=false;
  g.options.debug={enabled:true,infiniteFocus:true,noCooldowns:true};g.tick();assert.equal(g.player.focus,100);assert.equal(g.player.skillCds.frost,0);
});
test('九个主动都有实际效果，护势满时不浪费治疗，林卫屏障挡普通攻击但不挡致命落雷',()=>{
  for(const [id,c]of Object.entries(CHARACTERS))for(const skill of c.skills){const other=c.skills.find(s=>s!==skill),g=new Game({character:id,characterConfig:{skills:[skill,other]}});
    g.player.focus=100;g.player.guard=1;const s=SKILLS[skill];if(s.kind==='area'){g.enemies[0].x=4;g.enemies[0].ai=false;}g.tick({focus:true});
    assert.ok(g.player.skillCds[skill]>0,skill);assert.equal(g.log.actions[skill],1);
    if(s.kind==='heal')assert.equal(g.player.guard,2);if(s.kind==='slow')assert.equal(g.player.slow,s.duration);
    if(s.kind==='barrier'){g.damage('ordinary','test',6);assert.equal(g.player.guard,1);assert.equal(g.player.barrier,0);g.player.barrier=180;g.damage('lethal','test',6,true);assert.equal(g.phase,'dead');}
    if(s.kind==='dash')assert.equal(g.player.action.kind,'dodge');if(['fan','bolt'].includes(s.kind))assert.equal(g.projectiles.length,s.kind==='fan'?3:1);
    if(s.kind==='area'){assert.equal(g.enemies[0].alive,false);assert.equal(g.log.kills[0].method,'heavy');}
  }
  const full=new Game({character:'mystic',characterConfig:{skills:['mend','frost']}});full.player.focus=100;full.tick({focus:true});assert.equal(full.player.focus,100);assert.equal(full.player.skillCds.mend,undefined);
});
test('天赋的资源、速度、减耗、冷却、护势与技能伤害均进入模拟',()=>{
  const config={skills:['bladeWave','focus'],talents:['flow','stride','reserve','rhythm','endurance','mastery']},g=new Game({character:'wanderer',characterConfig:config});
  assert.equal(g.player.guard,3);assert.equal(g.player.focus,60);g.tick({focus:true,move:1});assert.equal(g.player.focus,35);assert.equal(g.player.skillCds.bladeWave,204);assert.equal(g.projectiles[0].power,3);
  for(let i=0;i<25;i++)g.tick({move:1});assert.ok(Math.abs(g.player.vx-7.7)<1e-9);
});
test('蓄力弓箭可贯穿多个目标，实体墙拦截，盾牌先破防再受伤；远程不能处决核心',()=>{
  const pierce=new Game({weapon:'bow',room:{enemies:[['chaser',8,1],['chaser',10,1],['chaser',12,1]]}});pierce.enemies.forEach(e=>e.ai=false);pierce.player.x=5;pierce.phase='combat';pierce.tick({heavy:true});for(let i=0;i<90;i++)pierce.tick();assert.equal(pierce.enemies.filter(e=>e.alive).length,0);
  const wall=new Game({weapon:'bow',room:{enemies:[['chaser',16,1]]}});wall.enemies[0].ai=false;wall.player.x=13;wall.phase='combat';wall.tick({heavy:true});for(let i=0;i<70;i++)wall.tick();assert.equal(wall.enemies[0].hp,1);
  const shield=new Game({weapon:'staff',room:{enemies:[['shield',9,1]]}});shield.enemies[0].ai=false;shield.player.x=5;shield.phase='combat';shield.tick({heavy:true});for(let i=0;i<65;i++)shield.tick();assert.equal(shield.enemies[0].hp,1);assert.ok(shield.enemies[0].stun>0);shield.tick({light:true});for(let i=0;i<50;i++)shield.tick();assert.equal(shield.enemies[0].alive,false);
  const boss=new Game({weapon:'bow',room:{boss:3}});boss.boss.ai=false;boss.player.x=18;for(let i=0;i<3;i++)boss.resonate(boss.boss);boss.phase='combat';boss.tick({heavy:true});for(let i=0;i<70;i++)boss.tick();assert.equal(boss.boss.hp,15);assert.equal(boss.events.some(e=>e.type==='execute'),false);
});
test('新增两把远程武器正常输入通过18普通房和两首领，不覆盖位置、血量或AI',()=>{
  for(const weapon of ['bow','staff']){for(let f=0;f<6;f++)for(let r=0;r<3;r++){const g=new Game({weapon,room:{enemies:FLOORS[f].rooms[r]}}),out=roomRoute(g);assert.equal(out.success,true,`${weapon} ${f+1}-${r+1}`);}
    for(const boss of [3,6]){const out=bossRoute(new Game({weapon,room:{boss}}));assert.equal(out.success,true,`${weapon} boss ${boss}`);assert.deepEqual(out.hits,[]);}}
});
test('角色／技能／品质／天赋在远征切房、复起后保持，外部营地修改不影响出征快照',()=>{
  const profile=defaultProfile();profile.collection.staff.rare=100;profile.characters.mystic.skills=['frost','mend'];learnTalent(profile,'mystic','flow');
  const s=new Session({profile,weapon:'staff',quality:'rare',character:'mystic'});profile.characters.mystic.skills[0]='starburst';
  s.run.room=2;s.loadBattle();assert.deepEqual(s.game.build.skills,['frost','mend']);assert.equal(s.game.player.focus,60);assert.equal(s.game.options.quality,'rare');s.retry();assert.deepEqual(s.game.build.skills,['frost','mend']);assert.equal(s.game.player.character,'mystic');
  const exported=s.report();exported.ledger.profile.characters.mystic.skills[0]='starburst';assert.equal(s.run.profile.characters.mystic.skills[0],'frost');
});
test('远程攻击只在有效帧发射一次，瞄准、暂停与品质伤害一致；近战仍保持原时序',()=>{
  for(const weapon of ['bow','staff']){const g=new Game({weapon,room:{boss:3}});g.boss.ai=false;g.player.x=18;g.phase='combat';g.tick({light:true,aim:1});
    for(let i=0;i<g.moves.light1.start-1;i++)g.tick({light:true,aim:1});assert.equal(g.projectiles.length,0);g.paused=true;g.tick({light:true});assert.equal(g.projectiles.length,0);g.paused=false;g.tick({light:true,aim:1});assert.equal(g.projectiles.length,1);assert.ok(g.projectiles[0].vy>0);
    for(let i=0;i<90;i++)g.tick({light:true});assert.equal(g.log.actions.light1,1);assert.equal(g.events.filter(e=>e.type==='shot'&&e.text===weapon).length,1);}
  const damage=quality=>{const g=new Game({weapon:'bow',quality,room:{boss:3}});g.boss.ai=false;g.player.x=18;g.phase='combat';g.tick({light:true});for(let i=0;i<60;i++)g.tick();return 18-g.boss.hp;};
  assert.equal(damage('common'),1);assert.ok(Math.abs(damage('epic')-1.6)<1e-9);
});
