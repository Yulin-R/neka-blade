import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, MOVES } from '../src/combat.js';
import { heroPose, impactPose } from '../src/hero.js';

test('每种刀斩从头顶向前下方落刀，视觉覆盖实际有效帧',()=>{
  for(const kind of ['light1','light2','air','heavy']){
    const m=MOVES[kind],g=new Game();g.begin(kind);
    const pose=t=>{g.player.action.t=t;return heroPose(g.player,0);};
    const raised=pose(m.start-1);
    assert.ok(raised.sword<-1.5,`${kind} 应抬刀过头`);
    let previous=raised.sword;
    for(let t=m.start;t<m.start+m.active;t++){
      const p=pose(t);
      assert.ok(p.sword>previous,`${kind} 在有效帧必须顺时针下劈`);
      assert.equal(p.swing,true);previous=p.sword;
    }
    assert.ok(previous>.6,`${kind} 应在身体前下方完成劈砍`);
    assert.equal(pose(m.end-1).swing,false);
    for(let t=0;t<m.end;t++){
      const p=pose(t),tipY=p.bodyY+Math.sin(p.lean)*(p.handX+Math.cos(p.sword)*21)+Math.cos(p.lean)*(p.handY+Math.sin(p.sword)*21);
      assert.ok(tipY<1,`${kind} f${t} 刀尖不能砍入脚下地面: ${tipY}`);
    }
  }
});

test('跑步有前后摆腿，跳起和下落姿态不同，渲染姿态不修改模拟',()=>{
  const g=new Game(),p=g.player;p.vx=7;
  const before=structuredClone(p),a=heroPose(p,0);
  assert.deepEqual(p,before);assert.deepEqual(heroPose(p,0),a);
  p.x+=.5;const b=heroPose(p,0);
  assert.notEqual(a.frontFootX,b.frontFootX);
  assert.notEqual(a.backHandX,b.backHandX);
  p.grounded=false;p.vy=8;const up=heroPose(p,0);
  p.vy=-8;const down=heroPose(p,0);assert.notDeepEqual(up,down);
  for(const kind of Object.keys(MOVES)){
    g.begin(kind);
    for(const t of [0,Math.floor(MOVES[kind].end/2),MOVES[kind].end-1]){
      p.action.t=t;const state=structuredClone(p),pose=heroPose(p,42);
      assert.ok(Object.values(pose).every(v=>typeof v!=='number'||Number.isFinite(v)),`${kind} ${t}`);
      assert.deepEqual(p,state);assert.deepEqual(heroPose(p,42),pose);
    }
  }
});

test('受击元数据有真实来源方向，非致命、致命、格挡、主角受击均可显示',()=>{
  const g=new Game({weaponLevel:15}),e=g.enemies[0];
  g.frame=10;g.hitEnemy(e,e.x-2,'light1','hit-1');
  assert.deepEqual(e.impact,{frame:10,dir:1,kind:'hit',heavy:false});
  const r=impactPose(e.impact,10);assert.ok(r.x>0&&r.angle>0);
  assert.deepEqual(impactPose(e.impact,24),impactPose(null,24));
  g.hitEnemy(e,e.x+2,'heavy','hit-2');assert.equal(e.impact.dir,-1);
  assert.ok(impactPose(e.impact,10).x<0);
  g.hitEnemy(e,e.x+2,'light1','hit-3');assert.equal(e.alive,false);assert.equal(e.impact.kind,'hit');
  const shield=g.enemies[4];g.hitEnemy(shield,shield.x-2,'light1','block');
  assert.equal(shield.impact.kind,'block');assert.equal(shield.hp,3);
  g.hitEnemy(shield,shield.x-2,'heavy','break');assert.equal(shield.impact.kind,'break');
  g.damage('enemy-hit','test',g.player.x+2);
  assert.equal(g.player.impact.dir,-1);assert.equal(g.player.impact.kind,'hit');
  assert.equal(g.player.flashUntil,16);
});
