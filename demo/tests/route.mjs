// Deterministic baseline route. All decisions use normal inputs; no teleport,
// damage overrides, enemy disabling, parry, focus ability or random upgrade.
export function baselineRoute(game, limit=3600) {
  game.player.focus=0;
  const frames=[],attempt=game.attempt;let stage=0,previousAction=false;
  for(let frame=0;frame<limit;frame++){
    const p=game.player,alive=id=>game.enemies[id].alive;
    if(stage===0&&!alive(0))stage=1;
    if(stage===1&&!alive(2))stage=2;
    if(stage===2&&p.x>11.9&&p.y===3.5)stage=3;
    if(stage===3&&!alive(3))stage=4;
    const c={move:0};
    let target=null;
    if(stage===0){target=game.enemies[0];c.move=target.x-p.x>1.5?1:0;}
    if(stage===1){
      target=game.enemies[2];c.move=p.x<8.9?1:p.x>9.4?-1:0;
      if(p.grounded&&p.y<3.5&&p.x>7)c.jump=true;
    }
    if(stage===2)c.move=1;
    if(stage===3){
      target=game.enemies[3];c.move=p.x<18.4?1:p.x>18.8?-1:0;
      if(p.grounded&&p.y<6)c.jump=true;
    }
    if(stage===4){
      if(p.y>1.1){c.move=p.x<23.5?1:0;if(p.grounded){c.down=true;c.jump=true;}}
      else {
        target=game.enemies.filter(e=>e.alive).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
        if(target){const dx=target.x-p.x;c.move=Math.abs(dx)>1.4?Math.sign(dx):p.dir!==Math.sign(dx)?Math.sign(dx):0;}
      }
    }
    if(target?.alive){
      const dx=target.x-p.x;
      if(Math.abs(dx)<1.75&&Math.abs(target.y-p.y)<1.1){
        if(p.dir!==Math.sign(dx)&&!p.action)c.move=Math.sign(dx);
        else if(!p.action&&!previousAction){
          if(game.shielded(target)&&(p.x-target.x)*target.dir>0&&p.grounded)c.heavy=true;else c.light=true;
        }
      }
    }
    // Read the visible windup and roll through an imminent ground swing.
    const threat=game.enemies.find(e=>e.alive&&e.kind!=='archer'&&e.state==='attack'&&Math.abs(e.x-p.x)<2.15&&Math.abs(e.y-p.y)<1.3&&e.t>=(e.kind==='chaser'?23:32)&&e.t<(e.kind==='chaser'?33:42));
    if(threat&&p.grounded&&!p.dodgeCd&&!p.action)c.dodge=true;
    previousAction=!!(c.light||c.heavy||c.dodge);
    game.tick(c);frames.push(c);
    if(game.phase==='clear'||game.phase==='complete')return {success:true,frames,stage};
    if(game.phase==='dead'||game.attempt!==attempt)return {success:false,frames,stage};
  }
  return {success:false,frames,stage};
}
