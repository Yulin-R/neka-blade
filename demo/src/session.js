import { Game } from './combat.js';
import { Expedition } from './expedition.js';
import { battleOptions } from './levels.js';

// The session advances only after actual combat clear and walking through the exit.
export class Session {
  constructor(options={}){this.debug=options.debug??null;this.run=new Expedition(options);this.entryProfile=structuredClone(this.run.profile);this.battles=[];this.pace={seconds:Object.fromEntries(['exploration','combat','boss','exit','preparation','map','retry','pause'].map(k=>[k,0])),rooms:[]};this.loadBattle();}
  loadBattle(){this.game=new Game({...battleOptions(this.run),debug:this.debug});this.battleId=this.run.roomId;}
  tick(input={}){
    if(this.run.stage==='result'||['node','checkpoint'].includes(this.run.stage))return;
    this.game.tick(input);
    if(this.game.retryReady){this.death(this.game.log.death?.source);return;}
    if(this.game.phase==='clear'||this.game.phase==='complete'){
      if(this.run.stage==='combat')this.run.clearRoom();
      else if(this.run.stage==='boss')this.run.clearBoss();
    }
    if(this.game.phase==='complete'){
      this.battles.push({room:this.battleId,...this.game.report()});
      this.run.advance();
      if(this.run.stage==='combat')this.loadBattle();else this.game.paused=true;
    }
  }
  death(source='主动重试'){
    if(!['combat','boss'].includes(this.run.stage))return false;
    const result=this.run.die(source);
    if(result.retry)this.game.reset('death');
    else {this.battles.push({room:this.battleId,...this.game.report()});this.game.paused=true;}
    return result.retry;
  }
  retry(){
    if(!['combat','boss'].includes(this.run.stage)||this.game.phase==='dead')return false;
    this.game.log.death={source:'主动重试',frame:this.game.frame};return this.death('主动重试');
  }
  choose(build,action){if(!this.run.choose(build,action))return false;if(['combat','boss'].includes(this.run.stage))this.loadBattle();return true;}
  continue(){if(!this.run.continue())return false;this.loadBattle();return true;}
  withdraw(){return this.run.withdraw();}
  recordTime(seconds,{mapOpen=false}={}){
    if(!Number.isFinite(seconds)||seconds<=0||this.run.stage==='result')return;
    const g=this.game,key=mapOpen?'map':['node','checkpoint'].includes(this.run.stage)?'preparation':g.paused?'pause':g.phase==='dead'?'retry':['clear','complete'].includes(g.phase)?'exit':g.phase==='observe'?'exploration':g.boss?'boss':'combat';
    this.pace.seconds[key]+=seconds;
    let room=this.pace.rooms.find(r=>r.room===this.battleId);
    if(!room){room={room:this.battleId,seconds:{...this.pace.seconds}};for(const k of Object.keys(room.seconds))room.seconds[k]=0;this.pace.rooms.push(room);}
    room.seconds[key]+=seconds;
  }
  report(){return {version:'0.5.0',stage:'DEMO',debug:this.debug?{...this.debug}:null,pace:{...structuredClone(this.pace),activeSeconds:Object.entries(this.pace.seconds).reduce((sum,[key,n])=>sum+(key==='pause'?0:n),0)},ledger:this.run.report(),battles:[...this.battles,...(['combat','boss','exit','boss-exit'].includes(this.run.stage)?[{room:this.battleId,...this.game.report()}]:[])]};}
}
