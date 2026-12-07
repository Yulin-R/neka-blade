import { Game } from './combat.js';
import { Expedition } from './expedition.js';
import { battleOptions } from './levels.js';

// The session advances only after actual combat clear and walking through the exit.
export class Session {
  constructor(options={}){this.mode='expedition';this.run=new Expedition(options);this.battles=[];this.loadBattle();}
  get totalRevives(){return 2;}
  get remainingRevives(){return this.run.revives;}
  get revivesUsed(){return this.totalRevives-this.remainingRevives;}
  get canRevive(){return false;}
  loadBattle(){this.game=new Game(battleOptions(this.run));this.battleId=this.run.roomId;}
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
  report(){return {version:'0.33',stage:'DEMO',mode:this.mode,ledger:this.run.report(),battles:[...this.battles,...(['combat','boss','exit','boss-exit'].includes(this.run.stage)?[{room:this.battleId,...this.game.report()}]:[])]};}
}
