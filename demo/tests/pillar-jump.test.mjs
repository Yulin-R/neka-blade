import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/combat.js';
import { MAPS } from '../src/maps.js';
import { pillarRoute } from './exploration-route.mjs';

for(const layout of Object.keys(MAPS))test(layout+'：中央柱顶站稳松键后，单跳可落到右上平台',()=>{
  const game=new Game({room:{layout,enemies:[]},autoRetry:false}),out=pillarRoute(game);
  assert.ok(out.takeoff,'先用正常跑跳到达柱顶');
  assert.equal(out.takeoff.grounded,true);
  assert.equal(out.takeoff.y,game.wall.top);
  assert.equal(out.takeoff.vx,0);
  assert.ok(out.frames.slice(out.takeoff.frame-6,out.takeoff.frame).every(c=>!c.jump&&!c.move),'重新按跳前确实站稳松键');
  assert.equal(out.success,true,JSON.stringify({layout,takeoff:out.takeoff,apex:out.apex,landing:out.landing}));
  assert.equal(out.landing.y,game.platforms[1].y);
  assert.equal(game.attempt,1);
  assert.equal(game.log.debugUsed,false);
});
