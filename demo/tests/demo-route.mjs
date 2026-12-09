// Deterministic ordinary-input route for the fixed demo encounters.
// It never edits positions, health, AI, collision or rewards.
import { ENEMY,isRanged } from '../src/combat.js';
export function roomRoute(game,limit=4800){
  let stage=0,lastPress=false;const frames=[];
  for(let frame=0;frame<limit;frame++){
    const p=game.player,c={move:0},alive=game.enemies.filter(e=>e.alive);
    let target=null;
    if(stage===0){target=alive.filter(e=>e.y===1&&e.x<14).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];if(!target)stage=1;}
    if(stage===1){
      target=alive.filter(e=>e.y===3.5).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
      const xx=target?Math.max(target.x-1.5,game.platforms[0].left+.5):12.3;c.move=p.x<xx-.15?1:p.x>xx+.15?-1:0;
      if(p.grounded&&p.y<3.5&&p.x>7)c.jump=true;
      if(!target&&p.y===3.5&&p.x>12)stage=2;
    }
    if(stage===2){c.move=1;if(p.grounded)c.jump=true;if(p.x>16&&p.y>=6)stage=3;else if(p.grounded&&p.y<3.5&&p.x>13)stage=1;}
    if(stage===3){
      target=alive.filter(e=>e.y===6).sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
      if(!target)stage=4;else {const xx=target.x-1.5;c.move=p.x<xx-.15?1:p.x>xx+.15?-1:0;if(p.grounded&&p.y<6)c.jump=true;}
    }
    if(stage===4){
      if(p.y>1.1){c.move=p.x<23.6?1:0;if(p.grounded){c.down=true;c.jump=true;}}
      else target=alive.sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
    }
    if(target?.alive){
      const dx=target.x-p.x,frontShield=game.shielded(target)&&(p.x-target.x)*target.dir>=0,range=game.moves.light1.projectile?4:(frontShield&&!game.moves.light1.breakShield?game.moves.heavy.range:game.moves.light1.range)-.25;
      if(stage===0||stage===4)c.move=Math.abs(dx)>range?Math.sign(dx):p.dir!==Math.sign(dx)?Math.sign(dx):0;
      if(Math.abs(dx)<range+.1&&Math.abs(target.y-p.y)<1.1&&!p.action&&!lastPress){
        if(p.dir!==Math.sign(dx))c.move=Math.sign(dx);
        if(game.shielded(target)&&(p.x-target.x)*target.dir>=0&&p.grounded&&!game.moves.light1.breakShield)c.heavy=true;else c.light=true;
      }
    }
    // A long thrust can reach horizontally while the target is below a platform.
    // Return to ground using the normal drop input before approaching that target.
    if(game.options.weapon==='rapier'&&stage===0&&p.y>1.1&&p.grounded&&!p.action){c.down=true;c.jump=true;}
    const shot=game.projectiles.find(a=>a.owner==='enemy'&&Math.hypot(a.x-p.x,a.y-p.y-.9)<(game.options.weapon==='hammer'&&p.slow?1.65:2.3)&&(a.x-p.x)*a.vx<0);
    if(shot&&!p.action&&!lastPress){c.move=Math.sign(shot.x-p.x);c.parry=true;delete c.light;delete c.heavy;}
    const threat=alive.find(e=>!isRanged(e)&&e.state==='attack'&&Math.abs(e.x-p.x)<ENEMY[e.kind].range+.6&&Math.abs(e.y-p.y)<1.4&&e.t>=ENEMY[e.kind].start-(game.moves.parry.start+1)*(game.options.weapon==='hammer'&&p.slow?.4:1)&&e.t<ENEMY[e.kind].start+ENEMY[e.kind].active);
    if((game.options.weapon==='staff'||game.options.weapon==='hammer')&&(alive.some(e=>!isRanged(e)&&e.state==='attack'&&e.t<ENEMY[e.kind].start+ENEMY[e.kind].active&&Math.abs(e.x-p.x)<(game.options.weapon==='hammer'?(e.kind==='boar'?7:4.5):4)&&Math.abs(e.y-p.y)<1.4)||game.projectiles.some(a=>a.owner==='enemy'&&Math.hypot(a.x-p.x,a.y-p.y-.9)<(game.options.weapon==='hammer'?8:5)))){delete c.heavy;delete c.light;}
    if(game.options.weapon==='staff'&&c.heavy&&target?.kind==='shield'&&Math.abs(target.x-p.x)<3.3&&!target.stun)delete c.heavy;
    if(threat&&!p.action&&!lastPress){c.move=Math.sign(threat.x-p.x);c.parry=true;delete c.light;delete c.heavy;}
    const charging=alive.find(e=>e.kind==='boar'&&e.state==='attack'&&e.t>12&&e.t<ENEMY.boar.start+ENEMY.boar.active&&Math.abs(e.x-p.x)<7&&Math.abs(e.y-p.y)<1.4);
    if(charging&&game.options.weapon!=='hammer'&&(game.moves.parry.start===1||charging.t<ENEMY.boar.start-12)&&p.grounded&&!p.action&&!lastPress){c.jump=true;delete c.light;delete c.heavy;delete c.parry;}
    if(charging&&p.grounded&&p.action&&game.moves[p.action.kind].cancel!==undefined&&p.action.t>=game.moves[p.action.kind].cancel&&!p.dodgeCd&&!lastPress){c.move=(game.moves.parry.start>1?-1:1)*Math.sign(charging.x-p.x);c.dodge=true;}
    const fan=game.projectiles.find(a=>a.owner==='enemy'&&a.visual==='spore'&&Math.hypot(a.x-p.x,a.y-p.y-.9)<4.5&&(a.x-p.x)*a.vx<0);
    if(fan&&!p.action){delete c.light;delete c.heavy;if(p.grounded&&!p.dodgeCd&&!lastPress&&Math.hypot(fan.x-p.x,fan.y-p.y-.9)<2){c.move=Math.sign(fan.x-p.x);c.dodge=true;delete c.parry;}}
    if(game.options.weapon==='staff'&&target&&game.shielded(target)&&(p.x-target.x)*target.dir>=0&&Math.abs(target.x-p.x)<3.3&&!p.action&&!p.dodgeCd&&!lastPress&&p.grounded){c.move=Math.sign(target.x-p.x);c.dodge=true;delete c.heavy;delete c.parry;}
    if(!p.action&&!lastPress&&p.focus>=50&&!p.focusCd&&(c.heavy||game.options.weapon==='hammer'&&c.light||alive.some(e=>isRanged(e)&&e.state==='attack'&&e.t>10&&e.t<ENEMY[e.kind].start))){c.focus=true;delete c.light;delete c.heavy;delete c.parry;}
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
      const range=game.moves.heavy.projectile?6:game.moves.heavy.range;
      c.move=Math.abs(dx)>range-.4?Math.sign(dx):p.dir!==Math.sign(dx)?Math.sign(dx):0;
      if(!p.action&&Math.abs(dx)<range-.2&&!game.previous.heavy)c.heavy=true;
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
