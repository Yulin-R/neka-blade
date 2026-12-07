// Deterministic ordinary-input route for the fixed demo encounters.
// It never edits positions, health, AI, collision or rewards.
export function roomRoute(game,limit=4800){
  let stage=0,lastPress=false;const frames=[];
  for(let frame=0;frame<limit;frame++){
    const p=game.player,c={move:0},alive=game.enemies.filter(e=>e.alive);
    let target=null;
    if(stage===0){target=alive.filter(e=>e.y===1&&e.x<14).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];if(!target)stage=1;}
    if(stage===1){
      target=alive.filter(e=>e.y===3.5).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
      const xx=target?target.x-1.5:12.3;c.move=p.x<xx-.15?1:p.x>xx+.15?-1:0;
      if(p.grounded&&p.y<3.5&&p.x>7)c.jump=true;
      if(!target&&p.y===3.5&&p.x>12)stage=2;
    }
    if(stage===2){c.move=1;if(p.grounded)c.jump=true;if(p.x>16&&p.y>=6)stage=3;}
    if(stage===3){
      target=alive.filter(e=>e.y===6).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
      if(!target)stage=4;else {const xx=target.x-1.5;c.move=p.x<xx-.15?1:p.x>xx+.15?-1:0;if(p.grounded&&p.y<6)c.jump=true;}
    }
    if(stage===4){
      if(p.y>1.1){c.move=p.x<23.6?1:0;if(p.grounded){c.down=true;c.jump=true;}}
      else target=alive.sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
    }
    if(target?.alive){
      const dx=target.x-p.x,frontShield=game.shielded(target)&&(p.x-target.x)*target.dir>=0,range=(frontShield?game.moves.heavy.range:game.moves.light1.range)-.25;
      if(stage===0||stage===4)c.move=Math.abs(dx)>range?Math.sign(dx):p.dir!==Math.sign(dx)?Math.sign(dx):0;
      if(Math.abs(dx)<range+.1&&Math.abs(target.y-p.y)<1.1&&!p.action&&!lastPress){
        if(p.dir!==Math.sign(dx))c.move=Math.sign(dx);
        if(game.shielded(target)&&(p.x-target.x)*target.dir>=0&&p.grounded)c.heavy=true;else c.light=true;
      }
    }
    const shot=game.projectiles.find(a=>a.owner==='enemy'&&Math.hypot(a.x-p.x,a.y-p.y-.9)<2.3&&(a.x-p.x)*a.vx<0);
    if(shot&&!p.action&&!lastPress){c.move=Math.sign(shot.x-p.x);c.parry=true;delete c.light;delete c.heavy;}
    const threat=alive.find(e=>e.kind!=='archer'&&e.state==='attack'&&Math.abs(e.x-p.x)<2.5&&Math.abs(e.y-p.y)<1.4&&e.t>=(e.kind==='chaser'?24:33)&&e.t<(e.kind==='chaser'?33:42));
    if(threat&&!p.action&&!lastPress){c.move=Math.sign(threat.x-p.x);c.parry=true;delete c.light;delete c.heavy;}
    if(!p.action&&!lastPress&&p.focus>=50&&!p.focusCd&&(c.heavy||alive.some(e=>e.kind==='archer'&&e.state==='attack'&&e.t>10&&e.t<36))){c.focus=true;delete c.light;delete c.heavy;delete c.parry;}
    if(c.jump&&(p.action||game.previous.jump))delete c.jump;
    lastPress=!!(c.light||c.heavy||c.parry||c.dodge||c.jump||c.focus);
    game.tick(c);frames.push(c);
    if(['clear','complete'].includes(game.phase))return {success:true,frames,stage,hits:game.log.hits.length};
    if(game.phase==='dead')return {success:false,frames,stage,hits:game.log.hits};
  }return {success:false,frames,stage,hits:game.log.hits};
}
export function bossRoute(game,limit=7200){
  const frames=[];
  for(let frame=0;frame<limit;frame++){
    const p=game.player,b=game.boss,c={move:0},dx=b.x-p.x,parry=game.moves.parry;
    if(b.state==='exposed'){
      c.move=Math.abs(dx)>game.moves.heavy.range-.4?Math.sign(dx):p.dir!==Math.sign(dx)?Math.sign(dx):0;
      if(!p.action&&Math.abs(dx)<game.moves.heavy.range-.2&&!game.previous.heavy)c.heavy=true;
    }else if(b.state==='attack'&&b.move.kind==='doom'){
      if(b.t>=b.move.lock&&b.t<b.move.start+b.move.active){
        const safe=!b.zones.some(x=>Math.abs(p.x-x)<2.3);
        if(!safe)c.move=p.x>5?-1:1;
      }
    }else {
      c.move=Math.abs(dx)>2.2?Math.sign(dx):p.dir!==Math.sign(dx)?Math.sign(dx):0;
      const shot=game.projectiles.find(s=>s.owner==='enemy'&&Math.hypot(s.x-p.x,s.y-p.y-.9)<2.05);
      const melee=b.state==='attack'&&['cleave','rush'].includes(b.move.kind)&&b.t>=b.move.start-parry.start-1&&b.t<b.move.start+2&&Math.abs(dx)<4;
      if(!p.action&&!game.previous.parry&&(shot||melee)){c.move=Math.sign(shot?shot.x-p.x:dx);c.parry=true;}
    }
    game.tick(c);frames.push(c);
    if(['clear','complete'].includes(game.phase))return {success:true,frames,hits:game.log.hits,seals:b.seals};
    if(game.phase==='dead')return {success:false,frames,hits:game.log.hits,seals:b.seals};
  }return {success:false,frames,hits:game.log.hits,seals:game.boss.seals};
}
