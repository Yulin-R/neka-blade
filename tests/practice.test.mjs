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
  for(const key of ['autoRevive','bossHp','bossWarning','doomCount','resonanceCount','skipFirstPhase'])assert.equal(Object.hasOwn(c,key),false);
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

test('单房死亡等待选择，两次复起消耗后失败，本房复活重开预算',()=>{
  const g=practice({autoRevive:true});freeze(g);
  assert.equal(Object.hasOwn(g.practice,'autoRevive'),false);
  for(let i=0;i<2;i++){
    g.damage(`fatal-${i}`,'test',14,true);ticks(g,20);
    assert.equal(g.phase,'dead');assert.equal(g.remainingRevives,2-i);assert.equal(g.canRevive,true);
    assert.equal(g.revive(),true);assert.equal(g.player.x,2);assert.equal(g.player.guard,2);
  }
  assert.equal(g.remainingRevives,0);assert.equal(g.revivesUsed,2);
  assert.equal(g.requestRetry(),true);assert.equal(g.canRevive,false);assert.equal(g.revive(),false);
  assert.equal(g.restartRoom(),true);assert.equal(g.remainingRevives,2);assert.equal(g.phase,'observe');
});

test('有限护势与无限护势记录消耗，不自动复活；关闭设置恢复正式上限',()=>{
  const g=practice({guardCount:20,protectionFrames:0});freeze(g);
  assert.equal(g.guardLimit,20);
  for(let i=0;i<20;i++)g.damage('hit-'+i,'test',8);
  assert.equal(g.guardSpent,20);assert.equal(g.player.guard,0);assert.equal(g.phase,'dead');
  const infinite=practice({guardCount:21,protectionFrames:0});freeze(infinite);
  for(let i=0;i<30;i++)infinite.damage('hit-'+i,'test',8);
  infinite.damage('lethal','test',8,true);
  assert.equal(infinite.guardLimit,Infinity);assert.equal(infinite.player.guard,20);
  assert.equal(infinite.guardSpent,50);assert.notEqual(infinite.phase,'dead');assert.equal(infinite.log.hits.length,31);
  infinite.setPracticeOptions({enabled:false});assert.equal(infinite.guardLimit,2);assert.equal(infinite.player.guard,2);
  const minimum=practice({guardCount:1});freeze(minimum);minimum.damage('one','test',8);
  assert.equal(minimum.phase,'dead');assert.equal(minimum.player.guard,0);
});

test('护势数量最低为1，所有显式非法值均抛错且不能用禁用设置绕过',()=>{
  for(const value of [0,-1,.5,1.5,NaN,Infinity,-Infinity,null,undefined,'','0','1',false,{},[]]){
    for(const enabled of [true,false])assert.throws(()=>normalizePracticeOptions({enabled,guardCount:value}),{name:'RangeError',message:/护势数量.*1/});
    assert.throws(()=>practice({guardCount:value}),RangeError);
  }
  for(const count of [1,2,20,21,500]){
    const settings=normalizePracticeOptions({enabled:true,guardCount:count});
    assert.equal(settings.guardCount,Math.min(count,21));
    assert.equal(normalizePracticeOptions({...settings,enabled:false}).guardCount,2);
  }
  assert.equal(normalizePracticeOptions({enabled:true,reviveCount:0,guardCount:1}).reviveCount,0);
});

test('绕过页面设置非法护势不会修改战斗，直接篡改后重开也被拒绝',()=>{
  const g=practice({guardCount:4,reviveCount:5});freeze(g);g.requestRetry();g.revive();
  const previous=g.practice,options=g.options.practice,moves=g.moves;
  const state={player:{...g.player},phase:g.phase,used:g.revivesUsed,attempt:g.attempt,history:g.history.length};
  assert.throws(()=>g.setPracticeOptions({enabled:true,guardCount:0,reviveCount:10,invincible:true}),RangeError);
  assert.equal(g.practice,previous);assert.equal(g.options.practice,options);assert.equal(g.moves,moves);
  assert.deepEqual({player:{...g.player},phase:g.phase,used:g.revivesUsed,attempt:g.attempt,history:g.history.length},state);
  g.practice.guardCount=0;
  assert.throws(()=>g.guardLimit,RangeError);
  assert.throws(()=>g.reset(),RangeError);
  assert.equal(g.attempt,state.attempt);assert.equal(g.history.length,state.history);
  g.practice.guardCount=4;
  assert.equal(g.guardLimit,4);
});

test('复起数量有限20、超20无限，无限复起保留消耗计数',()=>{
  assert.equal(normalizePracticeOptions({enabled:true,reviveCount:20,guardCount:20}).reviveCount,20);
  const g=practice({reviveCount:200,guardCount:500});assert.equal(g.totalRevives,Infinity);assert.equal(g.guardLimit,Infinity);
  g.setPracticeOptions({enabled:true,reviveCount:21,guardCount:2});
  for(let i=0;i<25;i++){g.requestRetry();assert.equal(g.revive(),true);}
  assert.equal(g.revivesUsed,25);assert.equal(g.remainingRevives,Infinity);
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

test('所有练习均忽略首领专项设置，生命、招式、落雷及共鸣保持基础规则',()=>{
  const raw={bossHp:1,bossWarning:.3,bossInterval:.5,doomCount:5,resonanceCount:1,coreDuration:10,bossSkills:{cleave:false,sigil:false,doom:false,rush:false}};
  for(const floor of [3,6]){
    const g=practice(raw,{room:{boss:floor}}),b=g.boss;
    assert.equal(b.maxHp,floor===3?18:26);
    assert.equal(g.startBossMove('doom'),true);assert.equal(b.move,BOSS_MOVES.doom);
    assert.equal(b.zones.length,floor===3?1:2);assert.equal(b.move.start,90);
    g.resonate(b);assert.equal(b.seals,1);assert.notEqual(b.state,'exposed');
    g.resonate(b);g.resonate(b);assert.equal(b.state,'exposed');assert.equal(b.stun,180);
    g.reset();g.setPracticeOptions({enabled:true,...raw});assert.equal(g.boss.maxHp,floor===3?18:26);
    for(const kind of ['cleave','sigil','doom',...(floor===6?['rush']:[])])assert.equal(g.startBossMove(kind),true);
  }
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
