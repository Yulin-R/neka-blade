// Traversal gate: ordinary movement/jump only; no position, HP or AI writes.
export function shrineRoute(game,limit=900){
  let stage=0;const frames=[];
  for(let frame=0;frame<limit;frame++){
    const p=game.player,c={},platform=game.platforms[stage];
    if(platform){
      if(p.grounded&&p.y===platform.y)stage++;
      else {
        const launch=stage?game.platforms[stage-1].right-.6:platform.left-.6;
        c.move=p.x<launch||!p.grounded?1:0;
        if(p.grounded&&p.x>=launch-.2&&!game.previous.jump)c.jump=true;
      }
    }else{
      const dx=game.shrine.x-p.x;c.move=Math.abs(dx)>.2?Math.sign(dx):0;
      if(Math.abs(dx)<.8)c.interact=true;
    }
    game.tick(c);frames.push(c);if(game.shrine.used)return {success:true,frames};
    if(game.phase==='dead')break;
  }return {success:false,frames};
}

// Reach the central pillar from spawn, stop, release jump, then jump again.
// This catches a route missed by jumping directly from platform 1 to platform 2.
export function pillarRoute(game,limit=600){
  let stage=0,rest=0,takeoff=null,apex=null;const frames=[];
  const first=game.platforms[0],upper=game.platforms[1],wall=game.wall;
  const point=()=>({frame:frames.length,x:game.player.x,y:game.player.y,vx:game.player.vx,grounded:game.player.grounded});
  for(let frame=0;frame<limit;frame++){
    const p=game.player,c={};
    if(stage===0&&p.grounded&&p.y===first.y)stage=1;
    if(stage===1&&p.grounded&&p.y===wall.top&&p.x>=wall.left&&p.x<=wall.right)stage=2;
    if(stage===0){
      c.move=1;if(p.grounded&&p.x>=first.left-.8&&!game.previous.jump)c.jump=true;
    }else if(stage===1){
      const dx=(wall.left+wall.right)/2-p.x;c.move=Math.abs(dx)>.12?Math.sign(dx):0;
      if(p.grounded&&p.y===first.y&&p.x>=first.right-.8&&!game.previous.jump)c.jump=true;
    }else if(stage===2){
      // No movement or jump for several grounded frames: no coyote jump shortcut.
      if(!p.grounded){stage=1;rest=0;}
      else if(++rest>=12&&Math.abs(p.vx)<.01){stage=3;takeoff=point();apex=point();c.move=1;c.jump=true;}
    }else{
      c.move=1;
      if(p.grounded)return {success:p.y===upper.y,frames,takeoff,apex,landing:point()};
    }
    game.tick(c);frames.push(c);
    if(takeoff&&game.player.y>apex.y)apex=point();
    if(game.phase==='dead')break;
  }
  return {success:false,frames,takeoff,apex,landing:point()};
}
