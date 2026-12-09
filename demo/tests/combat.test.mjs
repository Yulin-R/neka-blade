import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, hitsForLevels, segmentBox } from '../src/combat.js';
import { gamepadInput } from '../src/input.js';
import { baselineRoute } from './route.mjs';

function ticks(g, n, input = {}) { for (let i = 0; i < n; i++) g.tick(i ? { move: input.move, down: input.down } : input); }
function duel(kind = 'chaser', options = {}) {
  const g = new Game(options);
  g.phase = 'combat';
  const e = g.enemies.find(e => e.kind === kind);
  for (const other of g.enemies) { other.alive = other === e; other.ai = false; }
  e.x = 6; e.y = 1; e.dir = -1;
  g.player.x = 4.5; g.player.dir = 1;
  return [g, e];
}
function arrow(g, x = 5.5, y = 1.9) {
  const p = { id: g.id(), owner: 'enemy', source: g.enemies[2].id, x, y, vx: -12, vy: 0, life: 150 };
  g.projectiles.push(p); return p;
}

test('G01：一次有效攻击击杀同级追击者，攻击编号不重复命中', () => {
  const [g, e] = duel(); ticks(g, 10, { light: true });
  assert.equal(e.alive, false); assert.equal(g.log.kills.length, 1); assert.equal(g.player.focus, 60);
  ticks(g, 20); assert.equal(g.log.kills.length, 1);
});
test('G02：盾牌正面格挡轻斩', () => {
  const [g, e] = duel('shield'); ticks(g, 10, { light: true });
  assert.equal(e.hp, 1); assert.equal(e.alive, true); assert.ok(g.events.some(e => e.type === 'block'));
});
test('G03：重斩破盾不扣血，后续轻斩有效', () => {
  const [g, e] = duel('shield'); ticks(g, 25, { heavy: true });
  assert.equal(e.hp, 1); assert.ok(e.stun > 60);
  ticks(g, 22); ticks(g, 10, { light: true }); assert.equal(e.alive, false);
});
test('G04：背击盾卫直接造成伤害', () => {
  const [g, e] = duel('shield'); g.player.x = 7.4; g.player.dir = -1;
  ticks(g, 10, { light: true }); assert.equal(e.alive, false);
});
test('G05：弹体招架归属改变、射回发射者、专注事件去重', () => {
  const [g, e] = duel('archer'); e.x = 9; e.y = 1;
  const p = arrow(g, 5.6); p.source = e.id;
  ticks(g, 3, { parry: true }); assert.equal(p.owner, 'player'); assert.equal(g.player.focus, 70);
  ticks(g, 30); assert.equal(e.alive, false); assert.equal(g.player.focus, 80); assert.equal(g.log.parries.success, 1);
});
test('G06：空闪避、空招架无专注收益', () => {
  const [g] = duel(); ticks(g, 45, { dodge: true }); ticks(g, 30, { parry: true });
  assert.equal(g.player.focus, 50); assert.equal(g.log.parries.failed, 1);
});
test('G07：凝神只改变敌方时间，持续60帧、消耗50、冷却180', () => {
  const [g] = duel(); const p = arrow(g, 25, 10);
  ticks(g, 1, { focus: true }); assert.equal(g.player.focus, 0); assert.equal(g.player.slow, 60);
  const x = p.x; ticks(g, 10, { dodge: true });
  assert.ok(Math.abs((x - p.x) - 0.8) < 0.001);
  assert.equal(g.player.action.kind, 'dodge'); assert.equal(g.player.action.t, 9);
  ticks(g, 50); assert.equal(g.player.slow, 0); assert.equal(g.player.focusCd, 120);
});
test('G08：同帧重叠攻击只扣一次护势，45帧内有保护', () => {
  const [g] = duel(); arrow(g, 4.7); arrow(g, 4.6); ticks(g, 1);
  assert.equal(g.player.guard, 1); assert.equal(g.log.hits.length, 1);
  arrow(g, g.player.x + 0.2); ticks(g, 1); assert.equal(g.player.guard, 1);
});
test('G09：玩家先击杀同帧有效攻击敌人，取消其攻击', () => {
  const [g, e] = duel(); ticks(g, 5, { light: true });
  e.state = 'attack'; e.t = 27; e.attackId = g.id();
  ticks(g, 1); assert.equal(e.alive, false); assert.equal(g.player.guard, 2);
});
test('G10：弩手死亡后已经发射的箭独立存在', () => {
  const [g, e] = duel('archer'); const other = g.enemies.find(e => e.kind === 'shield');
  other.alive = true; other.x = 28;
  const p = arrow(g, 20, 10); p.source = e.id;
  ticks(g, 10, { light: true }); assert.equal(e.alive, false); assert.ok(g.projectiles.includes(p));
});
test('G11：最后一敌死亡只清房一次，移除敌箭并开启出口', () => {
  const [g] = duel(); arrow(g, 20, 10); ticks(g, 10, { light: true }); ticks(g, 40);
  assert.equal(g.phase, 'clear'); assert.equal(g.clearCount, 1); assert.equal(g.projectiles.length, 0); assert.equal(g.exitOpen, true);
});
test('G12：死亡150ms重开，恢复状态且旧攻击/缓存不残留', () => {
  const [g] = duel(); g.player.guard = 1; arrow(g, 4.6); ticks(g, 1);
  assert.equal(g.phase, 'dead'); ticks(g, 9);
  assert.equal(g.phase, 'observe'); assert.equal(g.player.x, 2); assert.equal(g.player.guard, 2);
  assert.equal(g.player.focus, 50); assert.equal(g.projectiles.length, 0);
  assert.equal(g.enemies.filter(e => e.alive).length, 6); assert.equal(g.player.action, null);
  assert.equal(g.buffer.size, 0); assert.equal(g.attempt, 2);
});
test('G13：等级曲线与不同敌人三次本体命中', () => {
  assert.deepEqual([23,20,19,18,15,10].map(w => hitsForLevels(20,w)), [1,1,2,2,3,3]);
  for (const w of [15,10]) for (const kind of ['chaser','archer','shield']) {
    const [g, e] = duel(kind, { weaponLevel: w }); e.dir = 1;
    for (let n = 0; n < 3; n++) { ticks(g, 25, { light: true }); assert.equal(e.hp, 2-n); }
    assert.equal(e.alive, false);
  }
});
test('G14：按住轻斩不自动连发（输入按下边沿）', () => {
  const g = new Game(); for (let i = 0; i < 120; i++) g.tick({ light: true });
  assert.equal(g.log.actions.light1, 1); assert.equal(g.log.actions.light2 || 0, 0);
});
test('G15：正常单跳从P1可达P2', () => {
  const g = new Game(); g.player.x = 12; g.player.y = 3.5; g.player.vx = 7; g.player.grounded = true;
  ticks(g, 48, { move: 1, jump: true });
  assert.equal(g.player.y, 6); assert.equal(g.player.grounded, true); assert.ok(g.player.x >= 16 && g.player.x <= 23);
});
test('G16：零初始专注，只用基础动作清理完整六敌AI遭遇', () => {
  const g=new Game();const route=baselineRoute(g);
  assert.equal(route.success,true);assert.equal(g.log.kills.length,6);assert.equal(g.attempt,1);
  assert.equal(g.log.focuses,0);assert.equal(g.log.parries.success,0);
  assert.equal(route.frames.some(c=>c.focus||c.parry),false);assert.equal(g.options.boon,'base');
});
test('同一攻击仅发一次成功闪避收益，非无敌帧仍可受击', () => {
  const [g,e]=duel();e.x=5.4;e.state='attack';e.t=27;e.attackId=g.id();
  g.begin('dodge');g.player.vx=0;g.tick();
  assert.equal(g.player.guard,2);assert.equal(g.player.focus,70);g.damage(e.attackId,'追击者',e.x);assert.equal(g.player.focus,70);
  g.player.action.t=10;g.damage('new-attack','追击者',e.x);assert.equal(g.player.guard,1);
});
test('半圆招架挡前方近战、取消攻击并失衡，背面箭不可化解', () => {
  const [g,e]=duel();ticks(g,1,{parry:true});e.state='attack';e.t=27;e.attackId=g.id();
  ticks(g,2);assert.equal(e.state,'stun');assert.ok(e.stun>30);assert.equal(e.hp,1);
  const [back]=duel();arrow(back,3.8).vx=12;ticks(back,3,{parry:true});
  assert.equal(back.log.parries.success,0);assert.equal(back.player.guard,1);
});
test('凝神期间招架1/7/16窗口不变，反弹友方弹体不缓速', () => {
  const [g]=duel();ticks(g,1,{focus:true});ticks(g,2,{parry:true});assert.equal(g.active(),true);
  ticks(g,6);assert.equal(g.player.action.t,7);assert.equal(g.active(),true);ticks(g,1);assert.equal(g.active(),false);
  const shot=arrow(g,24,10);shot.owner='player';shot.vx=-18;const x=shot.x;ticks(g,10);assert.ok(Math.abs(x-shot.x-3)<1e-8);
});
test('轻斩末段可缓存第二段，重斩起手不能闪避取消', () => {
  const g=new Game();ticks(g,11,{light:true});ticks(g,1,{light:true});ticks(g,9);
  assert.equal(g.log.actions.light2,1);
  const h=new Game();ticks(h,5,{heavy:true});ticks(h,1,{dodge:true});assert.equal(h.player.action.kind,'heavy');
  ticks(h,30);ticks(h,1,{dodge:true});assert.equal(h.player.action.kind,'dodge');
});
test('同帧移动与攻击朝向一致，空中不允许翻滚或重斩', () => {
  const g=new Game();g.player.dir=-1;ticks(g,1,{move:1,light:true});assert.equal(g.player.action.dir,1);
  const h=new Game();ticks(h,4,{jump:true});ticks(h,1,{dodge:true,heavy:true});assert.equal(h.player.action,null);
});
test('翻滚起手采用当前移动方向，收招取消与缓存生效时也一致，中途不能反向', () => {
  for(const dir of [-1,1])for(const kind of [null,'light1','light2','air','heavy']){
    const g=new Game(),p=g.player;p.x=20;p.dir=-dir;g.enemies.forEach(e=>e.alive=false);
    if(kind){g.begin(kind);p.action.t={light1:11,light2:14,air:14,heavy:33}[kind];}
    const start=p.x;g.tick({move:dir,dodge:true});
    assert.equal(p.action.kind,'dodge');assert.equal(p.action.dir,dir,`${kind} 应沿当前输入翻滚`);
    assert.equal(p.dir,dir);assert.ok((p.x-start)*dir>0);
    const x=p.x;g.tick({move:-dir});
    assert.equal(p.action.dir,dir);assert.equal(p.dir,dir);assert.ok((p.x-x)*dir>0,'翻滚开始后不能改向');
  }
  for(const dir of [-1,1]){
    const g=new Game(),p=g.player;p.x=20;p.dir=dir;g.enemies.forEach(e=>e.alive=false);
    g.begin('light1');p.action.t=10;g.tick({dodge:true,move:dir});
    assert.equal(p.action.kind,'light1');
    g.tick({move:-dir});assert.equal(p.action.kind,'dodge');assert.equal(p.action.dir,-dir,'缓存生效时使用当前方向');
    g.reset();g.player.x=20;g.player.dir=dir;g.tick({dodge:true});
    assert.equal(g.player.action.dir,dir,'无方向输入时沿当前朝向');
  }
});
test('实体遮挡刀与箭，连续碰撞按先后次序处理', () => {
  const [g,e]=duel();g.player.x=13.6;e.x=15.6;ticks(g,25,{heavy:true});assert.equal(e.alive,true);
  const [h]=duel();h.player.x=16;const a=arrow(h,17,1.9);a.vx=-180;ticks(h,1);assert.equal(h.player.guard,1);assert.equal(h.projectiles.length,0);
  const [cover,guard]=duel('shield');cover.player.x=13.6;guard.x=15.4;guard.state='attack';guard.t=36;guard.attackId=cover.id();
  ticks(cover,3);assert.equal(cover.player.guard,2);
});
test('完整遭遇始终限制同时一个近战与一个远程出手名额', () => {
  const g=new Game();
  for(let i=0;i<600;i++){
    g.tick({move:i<180?1:-1,jump:i%80===0,dodge:i%70===0});
    assert.ok(g.enemies.filter(e=>e.alive&&e.kind!=='archer'&&e.state==='attack'&&e.t<ENEMY_START(e.kind)+6).length<=1);
    assert.ok(g.enemies.filter(e=>e.alive&&e.kind==='archer'&&e.state==='attack'&&e.t<36).length+g.projectiles.filter(a=>a.owner==='enemy').length<=1);
  }
});
function ENEMY_START(kind){return kind==='shield'?36:27;}
test('连续弹道检测：高速弹体与实体遮挡', () => {
  assert.ok(segmentBox(0,2,20,2,{left:14,right:15,bottom:1,top:3}) < 1);
  assert.equal(segmentBox(0,5,20,5,{left:14,right:15,bottom:1,top:3}), null);
  const [g] = duel(); const p = arrow(g, 15.5, 2); p.vx = -120; ticks(g, 1);
  assert.equal(g.projectiles.length, 0); assert.equal(g.player.guard, 2);
});
test('暂停冻结一切战斗时间，平台可穿下、实体不可穿透', () => {
  const g = new Game(); const snapshot = JSON.stringify(g.player); g.paused = true; ticks(g, 60, { move: 1, light: true });
  assert.equal(JSON.stringify(g.player), snapshot); g.paused = false;
  g.player.x = 10; g.player.y = 3.5; ticks(g, 35, { down: true, jump: true }); assert.equal(g.player.y, 1);
  g.player.x = 13; ticks(g, 60, { move: 1 }); assert.ok(g.player.x <= 13.65);
});
test('手柄映射：摇杆死区、跳跃/攻击/防御/暂停', () => {
  const pad = { axes: [0.1, 0], buttons: Array.from({length:16}, () => ({pressed:false})) };
  assert.equal(gamepadInput(pad).move, 0); pad.axes[0] = -0.9; pad.buttons[0].pressed = true;
  pad.buttons[4].pressed = true; pad.buttons[9].pressed = true;
  assert.deepEqual({...gamepadInput(pad)}, {move:-1,aim:0,down:false,jump:true,dodge:false,light:false,heavy:false,parry:true,focus:false,skill2:false,interact:false,map:false,pause:true});
  pad.buttons[7].pressed=true;pad.axes[3]=-.8;assert.equal(gamepadInput(pad).skill2,true);assert.equal(gamepadInput(pad).aim,.8);
});
test('重复固定输入产生相同模拟快照', () => {
  const run = () => { const g = new Game(); for(let i=0;i<300;i++) g.tick({move:i<100?1:0,jump:i===65,light:i%35===0,dodge:i===110}); return JSON.stringify({p:g.player,e:g.enemies,log:g.log}); };
  assert.equal(run(), run());
});
