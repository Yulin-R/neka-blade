import { defaultProfile,loadProfile,ownedQuality,rollReward,rounded } from './progression.js';
import { CHARACTERS } from './characters.js';
export { defaultProfile,loadProfile } from './progression.js';
export const failureRate=floor=>Math.max(5,50-floor*5)/100;

// Reward and revive state deliberately lives outside combat snapshots.
export class Expedition {
  constructor({difficulty='normal',weapon='blade',quality='common',character='wanderer',profile=defaultProfile(),dungeonLevel=20,weaponLevel=20,random=Math.random}={}){
    this.profile=loadProfile(JSON.stringify(profile));
    if(!ownedQuality(this.profile,weapon,quality))throw new Error('武器品质尚未加入收藏');
    if(!CHARACTERS[character])throw new Error('未知角色');
    if(!['normal','hard'].includes(difficulty))throw new Error('未知难度');
    this.difficulty=difficulty;this.weapon=weapon;this.quality=quality;this.character=character;this.characterConfig=structuredClone(this.profile.characters[character]);this.random=random;this.dungeonLevel=dungeonLevel;this.weaponLevel=weaponLevel;
    this.floor=1;this.room=1;this.stage='combat';this.revives=2;this.build='base';
    this.claimedRooms=new Set();this.claimedNodes=new Set();this.pending=[];this.settled=[];this.deaths=[];this.result=null;
  }
  get roomId(){return this.stage.startsWith('boss')?`f${this.floor}-boss`:`f${this.floor}-r${this.room}`;}
  get pendingTotal(){return rounded(this.pending.reduce((sum,r)=>sum+r.amount,0));}
  clearRoom(){
    if(this.stage!=='combat')return false;
    this.claimedRooms.add(this.roomId);this.stage='exit';return true;
  }
  clearBoss(){
    if(this.stage!=='boss')return false;
    this.claimedRooms.add(this.roomId);this.stage='boss-exit';return true;
  }
  advance(){
    if(this.stage==='exit'){
      if(this.room<3){this.room++;this.stage='combat';}
      else {
        this.stage='node';
        if(!this.claimedNodes.has(this.floor)){
          this.claimedNodes.add(this.floor);
          this.pending.push(rollReward(this.floor,this.random,this.profile));
        }
      }
      return true;
    }
    if(this.stage==='boss-exit'){if(this.floor===6)this.finish('victory');else this.stage='checkpoint';return true;}
    return false;
  }
  choose(build,action){
    if(this.stage!=='node'||!['base','swift','breaker','reflector'].includes(build))return false;
    if(action==='withdraw'){if(this.floor===6)return false;return this.withdraw();}
    if(action!=='continue')return false;
    this.build=build;
    if(this.floor===3||this.floor===6)this.stage='boss';else this.nextFloor();
    return true;
  }
  nextFloor(){this.floor++;this.room=1;this.stage='combat';}
  continue(){if(this.stage!=='checkpoint')return false;this.nextFloor();return true;}
  withdraw(){if(!['node','checkpoint'].includes(this.stage)||this.floor===6)return false;this.finish('withdraw');return true;}
  die(source='未知攻击'){
    if(!['combat','boss'].includes(this.stage))return {retry:false,result:this.result};
    const lost=this.difficulty==='hard'?this.pendingTotal:0;
    this.deaths.push({floor:this.floor,room:this.roomId,source,lost,revivesBefore:this.revives});
    if(this.difficulty==='hard')this.pending=[];
    if(this.revives>0){this.revives--;return {retry:true};}
    this.finish('failure');return {retry:false,result:this.result};
  }
  finish(outcome){
    if(this.result)return this.result;
    const total=this.pendingTotal,failed=outcome==='failure';
    const forfeited=failed&&this.difficulty==='normal'?rounded(this.pending.filter(r=>r.floor>=this.floor).reduce((n,r)=>n+r.amount,0)):0;
    const eligible=rounded(total-forfeited),rate=failed?(this.difficulty==='hard'?1:failureRate(this.floor)):0;
    this.settled=this.pending.filter(r=>!(failed&&this.difficulty==='normal'&&r.floor>=this.floor)).map(r=>({...r,amount:rounded(r.amount*(1-rate)),outcome})).filter(r=>r.amount>0);
    const kept=rounded(this.settled.reduce((n,r)=>n+r.amount,0));
    for(const r of this.settled)this.profile.collection[r.weapon][r.quality]=rounded(this.profile.collection[r.weapon][r.quality]+r.amount);
    const talentPoints=failed?0:this.settled.length;this.profile.characters[this.character].points+=talentPoints;
    this.result={outcome,floor:this.floor,difficulty:this.difficulty,total,eligible,forfeited,rate,kept,lost:rounded(total-kept),
      deathLoss:rounded(this.deaths.reduce((sum,d)=>sum+d.lost,0)),deaths:this.deaths.length,rooms:this.claimedRooms.size,weapon:this.weapon,quality:this.quality,character:this.character,talentPoints};
    this.pending=[];this.build='base';this.stage='result';return this.result;
  }
  report(){return {difficulty:this.difficulty,weapon:this.weapon,quality:this.quality,character:this.character,characterConfig:structuredClone(this.characterConfig),floor:this.floor,room:this.room,stage:this.stage,revives:this.revives,
    claimedRooms:[...this.claimedRooms],claimedNodes:[...this.claimedNodes],pending:structuredClone(this.pending),settled:structuredClone(this.settled),
    temporaryBuild:this.build,deaths:structuredClone(this.deaths),profile:structuredClone(this.profile),result:this.result&&{...this.result}};}
}
