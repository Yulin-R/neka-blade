import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, BOSS_MOVES } from '../src/combat.js';
import { Session } from '../src/session.js';

const settings=()=>({enabled:true,invincible:true,infiniteFocus:true,noCooldowns:true,showHitboxes:true});
const quiet=g=>{g.enemies.forEach(e=>e.ai=false);return g;};
const ticks=(g,n)=>{for(let i=0;i<n;i++)g.tick();};

test('调试无敌免疫近战、弹体和致命落雷，不扣护势、不硬直、不记死亡',()=>{
  const g=quiet(new Game({debug:settings(),room:{boss:3},autoRetry:false})),p=g.player,b=g.boss;
  g.phase='combat';p.x=b.x-2;g.startBossMove('cleave');b.t=BOSS_MOVES.cleave.start;g.resolveEnemyHits();
  g.projectiles.push({id:'debug-arrow',owner:'enemy',source:b.id,px:p.x+.5,py:p.y+.9,x:p.x,y:p.y+.9,wall:null});g.resolveEnemyHits();
  g.startBossMove('doom');b.t=BOSS_MOVES.doom.start;g.resolveEnemyHits();
  assert.equal(p.guard,2);assert.equal(g.phase,'combat');assert.equal(p.action,null);assert.equal(p.protection,0);
  assert.equal(g.log.hits.length,0);assert.equal(g.log.death,null);assert.equal(g.log.parries.success,0);
});
test('关闭总开关或无敌分开关立即恢复普通伤害及致命伤害，默认模拟保持普通规则',()=>{
  for(const debug of [undefined,{...settings(),enabled:false},{...settings(),invincible:false}]){
    const g=new Game({debug});g.phase='combat';g.damage('one','近战',8);assert.equal(g.player.guard,1);
    g.damage('doom','致命落雷',8,true);assert.equal(g.phase,'dead');assert.equal(g.log.hits.length,2);
  }
});
test('无限专注不消耗资源，关闭后恢复50点消耗，冷却开关彼此独立',()=>{
  const debug={...settings(),noCooldowns:false},g=quiet(new Game({debug}));
  assert.equal(g.player.focus,100);g.tick({focus:true});assert.equal(g.player.focus,100);assert.equal(g.player.focusCd,180);
  ticks(g,61);debug.infiniteFocus=false;g.player.focus=50;g.player.focusCd=0;g.player.skillCds.focus=0;g.tick({focus:true});
  assert.equal(g.player.focus,0);assert.equal(g.player.focusCd,180);assert.equal(g.log.focuses,2);
});
test('无冷却只解除闪避和凝神冷却，不跳过动作，关闭后恢复原冷却',()=>{
  const debug=settings(),g=quiet(new Game({debug}));g.tick({dodge:true});assert.equal(g.player.dodgeCd,0);
  ticks(g,5);assert.equal(g.player.action.kind,'dodge');ticks(g,14);assert.equal(g.player.action,null);
  g.tick({focus:true});assert.equal(g.player.focusCd,0);assert.equal(g.player.slow,60);
  g.player.focusCd=100;g.player.dodgeCd=30;g.tick();assert.equal(g.player.focusCd,0);assert.equal(g.player.dodgeCd,0);
  debug.noCooldowns=false;g.tick({dodge:true});assert.equal(g.player.dodgeCd,42);ticks(g,19);
  g.tick({focus:true});assert.equal(g.player.focusCd,180);
});
test('调试设置跨房间、首领、复起保留；主动R复起仍遵循远征账目',()=>{
  const debug=settings(),s=new Session({debug});assert.equal(s.game.options.debug,debug);assert.equal(s.game.player.focus,100);
  assert.equal(s.retry(),true);assert.equal(s.run.revives,1);assert.equal(s.game.player.focus,100);
  s.loadBattle();assert.equal(s.game.options.debug,debug);debug.invincible=false;s.game.damage('one','test',8);assert.equal(s.game.player.guard,1);
  s.run.floor=3;s.run.stage='boss';s.loadBattle();assert.ok(s.game.boss);assert.equal(s.game.options.debug,debug);
});
test('导出标记调试使用情况，关闭开关不会让已使用调试的记录变成普通试玩',()=>{
  const debug=settings(),g=quiet(new Game({debug}));assert.equal(g.report().current.debugUsed,true);
  debug.enabled=false;assert.equal(g.report().current.debugUsed,true);assert.equal(g.report().current.config.debug.enabled,true);
  g.reset();assert.equal(g.report().current.debugUsed,false);assert.equal(g.report().history[0].debugUsed,true);
});
