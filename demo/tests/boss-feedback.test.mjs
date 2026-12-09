import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/combat.js';

function bossGame(floor=3,weapon='blade'){
  const g=new Game({room:{boss:floor},weapon,autoRetry:false});
  g.phase='combat';g.boss.ai=false;return g;
}
function slash(g,x,y,dir=1,kind='light1'){
  Object.assign(g.player,{x,y,dir});g.begin(kind);g.player.action.t=g.moves[kind].start;g.resolvePlayerAttack();
}

test('两首领左右本体边缘可被两把武器击中，同一刀只结算一次',()=>{
  for(const floor of [3,6])for(const weapon of ['blade','glaive'])for(const dir of [-1,1])for(const kind of ['light1','heavy']){
    const g=bossGame(floor,weapon),b=g.boss,hp=b.hp;
    slash(g,b.x-dir*(g.moves[kind].range+.8),b.y,dir,kind);
    const damage=kind==='heavy'?(weapon==='glaive'?3:2):1;
    assert.equal(b.hp,hp-damage,`${floor} ${weapon} ${kind} dir ${dir}`);
    g.resolvePlayerAttack();assert.equal(b.hp,hp-damage);
  }
});
test('首领上半身和头部可命中，头顶与身体外侧不扩大为空气判定',()=>{
  for(const floor of [3,6])for(const [dx,dy,hit]of [[1.5,2.3,true],[1.5,3.5,true],[1.5,3.61,false],[3.02,0,false]]){
    const g=bossGame(floor),b=g.boss,hp=b.hp;slash(g,b.x-dx,b.y+dy);
    assert.equal(b.hp,hp-(hit?1:0),`${floor} dx ${dx} dy ${dy}`);
  }
});
test('反弹弹体沿扫掠路径命中首领边缘和头部，边界外不扣血也不产生共鸣',()=>{
  for(const floor of [3,6])for(const dir of [-1,1])for(const [height,hit]of [[1.3,true],[3.5,true],[4.1,false]]){
    const g=bossGame(floor),b=g.boss,hp=b.hp;
    const shot={id:g.id(),source:b.id,owner:'player',px:b.x-dir*2,py:b.y+height,x:b.x-dir*.8,y:b.y+height,wall:null,remove:false,outside:false};
    g.projectiles.push(shot);g.resolvePlayerAttack();
    assert.equal(b.hp,hp-(hit?1:0));assert.equal(b.seals,hit?1:0);assert.equal(shot.remove,hit);
  }
});
test('普通怪保留原本宽0.8高1.8的受击范围',()=>{
  for(const kind of ['chaser','archer','shield'])for(const [dx,dy,hit]of [[2.29,0,true],[2.31,0,false],[1.5,1.54,true],[1.5,1.56,false]]){
    const g=new Game({room:{enemies:[[kind,24,1]]}}),e=g.enemies[0];e.ai=false;e.dir=1;
    slash(g,e.x-dx,e.y+dy);assert.equal(e.alive,!hit,`${kind} dx ${dx} dy ${dy}`);
  }
});
test('首领身体阻挡与新本体宽度一致，翻滚仍能穿过，越过头顶不推离',()=>{
  for(const dir of [-1,1]){
    const g=bossGame(),b=g.boss,p=g.player;
    p.x=b.x+dir;p.y=b.y;g.separateBodies();assert.ok(Math.abs(p.x-b.x-dir*1.45)<1e-9);
    p.x=b.x+dir;g.begin('dodge');g.separateBodies();assert.equal(p.x,b.x+dir);
    p.action=null;p.y=b.y+4;g.separateBodies();assert.equal(p.x,b.x+dir);
  }
});
