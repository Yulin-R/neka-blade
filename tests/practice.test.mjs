import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, BOSS_MOVES } from '../src/combat.js';
import { MOVES, LONG_MOVES } from '../src/weapons.js';
import { normalizePracticeOptions, PRACTICE_DEFAULTS } from '../src/practice.js';
import { Renderer } from '../src/forest.js';
import { heroPose } from '../src/hero.js';

const practice=(raw={},options={})=>new Game({practiceMode:true,practice:{enabled:true,...raw},autoRetry:false,...options});
const freeze=g=>{g.enemies.forEach(e=>e.ai=false);g.phase='combat';};
const ticks=(g,n,input={})=>{for(let i=0;i<n;i++)g.tick(i?{}:input);};

test('练习参数验证和封顶，关闭时所有参数归正式默认',()=>{
  const c=normalizePracticeOptions({enabled:true,dodgeFrames:100,parryFrames:-3,protectionFrames:200,focusCost:-4,focusDuration:100,enemyTimeRate:9,focusGain:-9,bossHp:200,bossWarning:.01,doomCount:20,resonanceCount:0,skipFirstPhase:true});
  assert.equal(c.dodgeFrames,60);assert.equal(c.parryFrames,0);assert.equal(c.protectionFrames,120);
  assert.equal(c.focusCost,0);assert.equal(c.focusDuration,10);assert.equal(c.enemyTimeRate,1);assert.equal(c.focusGain,0);
  assert.equal(c.bossHp,99);assert.equal(c.bossWarning,.3);assert.equal(c.doomCount,5);assert.equal(c.resonanceCount,1);assert.equal(c.skipFirstPhase,false);
  assert.deepEqual(normalizePracticeOptions({...c,enabled:false}),PRACTICE_DEFAULTS);
  assert.deepEqual(normalizePracticeOptions(null),PRACTICE_DEFAULTS);
});

test('正式战斗拒绝练习参数，即使调用设置方法也不渗入',()=>{
  const g=new Game({practice:{enabled:true,invincible:true,dodgeFrames:60,bossHp:1},room:{boss:3},autoRetry:false});
  g.setPracticeOptions({enabled:true,invincible:true,focusCost:0});
  assert.equal(g.practice.enabled,false);assert.equal(g.boss.hp,18);assert.equal(g.moves.parry,MOVES.parry);
  g.damage('ordinary','test',4);assert.equal(g.player.guard,1);
});

test('两把武器默认招架仍为7与5帧；练习调整不改共享动作表',()=>{
  for(const [weapon,frames]of [['blade',7],['glaive',5]]){
    const g=practice({}, {weapon});assert.equal(g.moves.parry.active,frames);
    g.setPracticeOptions({enabled:true,parryFrames:20});assert.equal(g.moves.parry.active,20);
    assert.equal(MOVES.parry.active,7);assert.equal(LONG_MOVES.parry.active,5);
    g.setPracticeOptions({enabled:false});assert.equal(g.moves.parry.active,frames);
  }
});

test('无敌保留可关闭的受击反馈，护势不扣且不记正式受击',()=>{
  const g=practice({invincible:true});freeze(g);
  g.damage('one','test',10,true);g.damage('one','test',10,true);
  assert.equal(g.player.guard,2);assert.equal(g.phase,'combat');assert.equal(g.log.hits.length,0);
  assert.equal(g.events.filter(e=>e.type==='hurt').length,1);
  g.setPracticeOptions({enabled:true,invincible:true,hitFeedback:false});g.events=[];
  g.damage('two','test',10,true);assert.equal(g.events.length,0);
});

test('立即复活保留原地与敌人状态，无死亡弹窗通知，无限次可用',()=>{
  const g=practice({autoRevive:true});freeze(g);g.player.x=11;g.player.y=3.5;g.enemies[0].hp=1;
  for(let i=0;i<5;i++){
    g.damage(`fatal-${i}`,'test',14,true);
    assert.equal(g.player.guard,2);assert.equal(g.player.x,11);assert.equal(g.player.y,3.5);
    assert.equal(g.phase,'combat');assert.equal(g.retryReady,false);assert.equal(g.attempt,1);
  }
  assert.equal(g.log.practiceRevives,5);assert.equal(g.enemies[0].hp,1);
  assert.equal(g.events.filter(e=>e.type==='death').length,0);
});

test('闪避和受击保护无限档持续生效，关闭后立即解除',()=>{
  const g=practice({dodgeFrames:60});freeze(g);g.begin('dodge');ticks(g,90);
  g.damage('late','test',20,true);assert.equal(g.player.guard,2);assert.equal(g.player.dodgeProtection,Infinity);
  g.setPracticeOptions({enabled:false});g.damage('after','test',20);assert.equal(g.player.guard,1);
  const h=practice({protectionFrames:120});freeze(h);h.damage('first','test',10);ticks(h,180);
  h.damage('second','test',10);assert.equal(h.player.guard,1);assert.equal(h.player.protection,Infinity);
  h.setPracticeOptions({enabled:false});ticks(h,45);h.damage('third','test',10);assert.equal(h.phase,'dead');
});

test('零帧闪避不免疫，无限招架保持窗口并可由攻击打断',()=>{
  const g=practice({dodgeFrames:0});freeze(g);g.begin('dodge');g.damage('hit','test',10);assert.equal(g.player.guard,1);
  const h=practice({parryFrames:60});freeze(h);h.begin('parry');ticks(h,120);
  assert.equal(h.player.action.kind,'parry');assert.equal(h.active(),true);
  h.tick({light:true});assert.equal(h.player.action.kind,'light1');
});

test('凝神成本、无限持续、冷却、敌时倍率和专注倍率实际应用',()=>{
  const g=practice({focusCost:0,focusDuration:10,focusCooldown:0,enemyTimeRate:.1,focusGain:2});freeze(g);g.player.focus=0;
  g.tick({focus:true});assert.equal(g.player.focus,0);assert.equal(g.player.slow,Infinity);assert.equal(g.player.focusCd,0);
  const clock=g.enemyClock;ticks(g,100);assert.ok(Math.abs(g.enemyClock-clock-10)<1e-8);
  g.gain(15);assert.equal(g.player.focus,30);
  g.setPracticeOptions({enabled:false});assert.ok(Number.isFinite(g.player.slow));assert.equal(g.practice.focusCost,50);assert.equal(g.practice.enemyTimeRate,.4);
});

test('首领血量、预警、间隔、落雷点数与共鸣窗口可调，重开保持练习设置',()=>{
  const g=practice({bossHp:8,bossWarning:.5,bossInterval:2,doomCount:5,resonanceCount:1,coreDuration:7},{room:{boss:6}});
  const b=g.boss;assert.equal(b.hp,8);assert.equal(b.maxHp,8);g.startBossMove('doom');
  assert.equal(b.move.start,30);assert.equal(b.zones.length,5);assert.equal(BOSS_MOVES.doom.start,90);
  for(const x of [2,15,30]){const zones=g.doomZones(x);assert.equal(new Set(zones).size,5);assert.ok(zones.every(zone=>zone>=2&&zone<=30));}
  g.resonate(b);assert.equal(b.state,'exposed');assert.equal(b.stun,420);
  g.reset();assert.equal(g.boss.hp,8);assert.equal(g.practice.coreDuration,7);
});

test('关闭正在使用的技能会清攻击与对应弹体，全部关闭不产生残留技能',()=>{
  const g=practice({}, {room:{boss:6}});g.phase='combat';g.startBossMove('sigil');
  g.projectiles.push({id:'shot',source:g.boss.id,owner:'enemy',x:1,y:2},{id:'reflected',source:g.boss.id,owner:'player',x:1,y:2});
  const disabled={cleave:false,sigil:false,doom:false,rush:false};
  g.setPracticeOptions({enabled:true,bossSkills:disabled});
  assert.equal(g.boss.state,'idle');assert.equal(g.boss.move,null);assert.equal(g.projectiles.length,0);
  ticks(g,300);assert.equal(g.boss.state,'idle');assert.equal(g.boss.seals,0);
  assert.equal(g.startBossMove('doom'),false);
  g.setPracticeOptions({enabled:false});g.tick();ticks(g,60);assert.equal(g.boss.state,'attack');
});

test('首领参数关闭后恢复原始生命上限、招式与共鸣标准',()=>{
  const g=practice({bossHp:99,bossWarning:.3,resonanceCount:1,coreDuration:10},{room:{boss:3}});
  g.startBossMove('doom');g.setPracticeOptions({enabled:false});
  assert.equal(g.boss.maxHp,18);assert.equal(g.boss.hp,18);assert.equal(g.boss.move.start,90);
  g.resonate(g.boss);assert.equal(g.boss.seals,1);assert.notEqual(g.boss.state,'exposed');
});

test('极端练习参数连续运行与绘制保持有限坐标，无限招架可退出且默认恢复',()=>{
  const ctx=new Proxy({}, {
    get(target,key){return target[key]??((...args)=>{for(const a of args){if(typeof a==='number')assert.ok(Number.isFinite(a),`${String(key)} has ${a}`);}});},
    set(target,key,value){if(typeof value==='number')assert.ok(Number.isFinite(value),`${String(key)} has ${value}`);target[key]=value;return true;},
  });
  const renderer=Object.create(Renderer.prototype);
  Object.assign(renderer,{ctx,debug:true,shake:true,background:{},arena:{},heroSprite:{getContext:()=>ctx},hitSprite:{getContext:()=>ctx}});
  for(const raw of [
    {invincible:true,dodgeFrames:60,parryFrames:60,protectionFrames:120,focusCost:0,focusDuration:10,focusCooldown:0,enemyTimeRate:.05,focusGain:5,bossHp:99,bossWarning:.3,bossInterval:.5,doomCount:5,resonanceCount:5,coreDuration:10},
    {autoRevive:true,dodgeFrames:0,parryFrames:0,protectionFrames:0,focusCost:100,focusDuration:.5,focusCooldown:10,enemyTimeRate:1,focusGain:0,bossHp:1,bossWarning:3,bossInterval:2,doomCount:1,resonanceCount:1,coreDuration:1},
    {invincible:true,bossSkills:{cleave:false,sigil:false,doom:false,rush:false}},
  ])for(const weapon of ['blade','glaive']){
    const g=practice(raw,{weapon,room:{boss:6}});g.phase='combat';g.player.x=12;
    if(raw.parryFrames===60)g.begin('parry');
    for(let i=0;i<900;i++){
      g.tick(i%80===0?{focus:true}:{});
      if(i%20===0)renderer.draw(g,i);
      for(const key of ['x','y','vx','vy','guard','focus'])assert.ok(Number.isFinite(g.player[key]));
      for(const value of Object.values(heroPose(g.player,i)))if(typeof value==='number')assert.ok(Number.isFinite(value));
    }
    if(raw.parryFrames===60){g.boss.ai=false;g.projectiles=[];g.begin('parry');ticks(g,120);assert.equal(g.player.action?.kind,'parry');assert.ok(g.player.action.t<=7);g.tick({light:true});assert.equal(g.player.action.kind,'light1');}
    g.setPracticeOptions({enabled:false});assert.deepEqual(g.practice,PRACTICE_DEFAULTS);
    for(let i=0;i<10;i++){g.tick();renderer.draw(g,900+i);}
  }
});
