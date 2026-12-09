import test from 'node:test';
import assert from 'node:assert/strict';
import { Game,ENEMY,hurtbox } from '../src/combat.js';
import { MAPS,mapGeometry } from '../src/maps.js';
import { FLOORS,battleOptions } from '../src/levels.js';
import { Expedition } from '../src/expedition.js';
import { shrineRoute } from './exploration-route.mjs';
import { gamepadInput } from '../src/input.js';

test('三套地形与小地图共用数据，远征包含三种新敌人',()=>{
  assert.equal(Object.keys(MAPS).length,3);const kinds=new Set(),layouts=new Set();
  for(let floor=1;floor<=6;floor++)for(let room=1;room<=3;room++){
    const run=new Expedition();Object.assign(run,{floor,room});const g=new Game(battleOptions(run));
    layouts.add(g.options.room.layout);g.enemies.forEach(e=>kinds.add(e.kind));
    assert.ok(mapGeometry(g).includes('M'+g.platforms[0].left*10));
    assert.equal(g.shrine.used,false);assert.ok(g.platforms.some(p=>p.y===g.shrine.y&&p.left<g.shrine.x&&p.right>g.shrine.x));
    for(const e of g.enemies)assert.ok(e.y===1||g.platforms.some(p=>p.y===e.y&&p.left<=e.x&&p.right>=e.x),floor+'-'+room+' '+e.kind);
  }
  assert.equal(layouts.size,3);for(const k of ['lancer','boar','shaman'])assert.ok(kinds.has(k));assert.equal(FLOORS.length,6);
});
test('星泉需要邻近、地面与独立按键边沿，一房一次且不会产生永久奖励',()=>{
  const g=new Game({room:{layout:'canopy'},autoRetry:false});g.enemies.forEach(e=>e.ai=false);
  g.player.guard=1;g.player.focus=0;g.tick({interact:true});assert.equal(g.shrine.used,false);
  Object.assign(g.player,{x:g.shrine.x,y:g.shrine.y,vy:0,grounded:true});g.tick();g.tick({interact:true});
  assert.equal(g.shrine.used,true);assert.equal(g.player.guard,2);assert.equal(g.player.focus,40);
  g.player.focus=0;g.tick({interact:true});g.tick();g.tick({interact:true});assert.equal(g.player.focus,0);
  assert.equal(g.log.shrines,1);g.reset();assert.equal(g.shrine.used,false);
});
test('冲锋预警后才移动、长枪有独立距离，冲锋可以招架',()=>{
  const g=new Game({room:{enemies:[['boar',10,1],['lancer',24,1]]},autoRetry:false});g.phase='combat';g.player.x=7;
  const b=g.enemies[0];g.tick();assert.equal(b.state,'attack');const x=b.x;
  for(let i=0;i<ENEMY.boar.start-1;i++)g.tick();assert.equal(b.x,x);
  g.tick();assert.ok(b.x<x);assert.ok(ENEMY.lancer.range>ENEMY.chaser.range);
  b.t=ENEMY.boar.start;b.state='attack';g.player.x=b.x-1.6;g.player.dir=1;g.begin('parry');g.player.action.t=2;
  g.tick();assert.ok(b.stun>0);assert.equal(g.log.parries.success,1);
});
test('孢子术士延迟散射、锁定预警，死亡不撤销已发弹体',()=>{
  const g=new Game({room:{enemies:[['shaman',9,1]]},autoRetry:false});g.phase='combat';g.player.x=4;
  const e=g.enemies[0];g.tick();assert.equal(e.state,'attack');
  for(let i=0;i<ENEMY.shaman.start;i++)g.tick();
  assert.equal(g.projectiles.filter(s=>s.owner==='enemy').length,3);
  assert.ok(g.events.some(e=>e.type==='aim-lock'));g.hitEnemy(e,4,'light1','kill');assert.equal(g.projectiles.length,3);
});
test('新敌人共享一近战一远程名额；暂停冻结模拟与星泉',()=>{
  const g=new Game({room:{enemies:[['boar',6,1],['lancer',7,1],['shaman',10,1],['archer',12,1]]},autoRetry:false});g.phase='combat';g.player.x=4;g.tick();
  for(let i=0;i<30;i++)g.tick();assert.equal(g.enemies.filter(e=>['boar','lancer'].includes(e.kind)&&e.state==='attack').length,1);
  assert.equal(g.enemies.filter(e=>['shaman','archer'].includes(e.kind)&&e.state==='attack').length,1);
  g.paused=true;const before=JSON.stringify({enemies:g.enemies,player:g.player,shrine:g.shrine});g.tick({interact:true});assert.equal(JSON.stringify({enemies:g.enemies,player:g.player,shrine:g.shrine}),before);
});
test('一次成功防御化解同轮孢子弹，后续新攻击仍能造成伤害',()=>{
  const g=new Game({room:{enemies:[['shaman',9,1]]},autoRetry:false});g.phase='combat';g.player.x=4;g.begin('parry');g.player.action.t=2;
  g.projectiles=[-.2,0,.2].map((y,i)=>({id:'volley',source:'enemy-1',visual:'spore',owner:'enemy',x:5,y:1.9+y,px:5,py:1.9+y,vx:-12,vy:0,life:100}));
  for(let i=0;i<16;i++)g.tick();assert.equal(g.player.guard,2);assert.equal(g.log.parries.success,1);g.player.protection=0;g.damage('fresh','new',8);assert.equal(g.player.guard,1);
});
test('三种地图支路星泉均可用正常输入跑跳到达，单次领取并记入导出',()=>{
  for(const layout of Object.keys(MAPS)){
    const g=new Game({room:{layout,enemies:[]},autoRetry:false}),out=shrineRoute(g);
    assert.equal(out.success,true,layout);assert.equal(g.log.shrines,1);assert.equal(g.attempt,1);assert.equal(g.report().current.config.room.layout,layout);
  }
});
test('手柄LT交互与View地图独立于LB招架，不冲突',()=>{
  const pad={axes:[0,0,0,0],buttons:Array.from({length:16},(_,i)=>({pressed:i===6||i===8}))},input=gamepadInput(pad);
  assert.equal(input.interact,true);assert.equal(input.map,true);assert.equal(input.parry,false);assert.equal(input.focus,false);
});
test('苔甲兽本体受击框按宽躯干扩展，刀击能命中外侧，普通怪与首领不变',()=>{
  const g=new Game({room:{enemies:[['boar',8,1]]}}),e=g.enemies[0];
  Object.assign(g.player,{x:5.5,y:1,dir:1});g.begin('light1');g.player.action.t=g.moves.light1.start;
  g.resolvePlayerAttack();assert.equal(e.alive,false);assert.equal(hurtbox(e).right-hurtbox(e).left,1.5);
  assert.equal(hurtbox({kind:'chaser',x:0,y:1}).right,.4);assert.equal(hurtbox({kind:'boss',x:0,y:1}).right,1.1);
});
