export const defaultProfile=()=>({version:1,glaivePoints:0,challengeGlaivePoints:0,maxFloor:1,challengeMaxFloor:1,roomStars:{},floorBuilds:{}});
const validProgressFloor=floor=>Number.isInteger(floor)&&floor>=1&&floor<=6;
export function loadProfile(raw){
  try {
    const p=JSON.parse(raw);
    if(p?.version!==1||!Number.isFinite(p.glaivePoints)||p.glaivePoints<0)return defaultProfile();
    const result=defaultProfile();
    result.glaivePoints=Math.round(Math.min(p.glaivePoints,Number.MAX_SAFE_INTEGER/100)*100)/100;
    // Challenge collection is its own wallet. Older shared-collection saves do
    // not prove that any challenge rewards were earned, so never copy them.
    if(Number.isFinite(p.challengeGlaivePoints)&&p.challengeGlaivePoints>=0){
      result.challengeGlaivePoints=Math.round(Math.min(p.challengeGlaivePoints,Number.MAX_SAFE_INTEGER/100)*100)/100;
    }
    // Old saves do not know the furthest floor. An unlocked long blade proves
    // at least the first floor was completed; do not invent deeper progress.
    result.maxFloor=validProgressFloor(p.maxFloor)?p.maxFloor:p.glaivePoints>=100?2:1;
    if(p.roomStars&&typeof p.roomStars==='object'&&!Array.isArray(p.roomStars))for(const [id,stars]of Object.entries(p.roomStars)){
      if(/^(f[1-6]-r[1-3]|f[36]-boss)$/.test(id)&&Number.isInteger(stars)&&stars>=0&&stars<=2)result.roomStars[id]=stars;
    }
    if(p.floorBuilds&&typeof p.floorBuilds==='object'&&!Array.isArray(p.floorBuilds))for(const [floor,build]of Object.entries(p.floorBuilds)){
      if(/^[2-6]$/.test(floor)&&['swift','breaker','reflector'].includes(build))result.floorBuilds[floor]=build;
    }
    if(validProgressFloor(p.challengeMaxFloor))result.challengeMaxFloor=p.challengeMaxFloor;
    else {
      // Migrate the former shared unlock once. Existing valid challenge progress
      // never follows later expedition progress; malformed new fields fail closed.
      result.challengeMaxFloor=Object.hasOwn(p,'challengeMaxFloor')?1:result.maxFloor;
      for(let floor=1;floor<=6;floor++){
        const endRoom=[3,6].includes(floor)?`f${floor}-boss`:`f${floor}-r3`;
        if(result.roomStars[endRoom]>0)result.challengeMaxFloor=Math.max(result.challengeMaxFloor,Math.min(6,floor+1));
      }
    }
    return result;
  } catch {}
  return defaultProfile();
}
export const failureRate=floor=>Math.max(5,50-floor*5)/100;
const rounded=n=>Math.round(n*100)/100;
const rewardAmounts=[100,50,75,100,125,150];

// Reward and revive state deliberately lives outside combat snapshots.
export class Expedition {
  constructor({difficulty='normal',weapon='blade',profile=defaultProfile(),dungeonLevel=20,weaponLevel=20}={}){
    this.profile=loadProfile(JSON.stringify(profile));
    if(!['blade','glaive'].includes(weapon)||weapon==='glaive'&&this.profile.glaivePoints<100)throw new Error('武器尚未加入收藏');
    if(!['normal','hard'].includes(difficulty))throw new Error('未知难度');
    this.difficulty=difficulty;this.weapon=weapon;this.dungeonLevel=dungeonLevel;this.weaponLevel=weaponLevel;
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
          this.pending.push({id:`node-${this.floor}`,floor:this.floor,weapon:'glaive',amount:rewardAmounts[this.floor-1]});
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
  nextFloor(){this.floor++;this.room=1;this.stage='combat';this.profile.maxFloor=Math.max(this.profile.maxFloor,this.floor);}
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
    const kept=rounded(eligible*(1-rate));
    this.settled=kept?[{weapon:'glaive',amount:kept,outcome}]:[];
    this.profile.glaivePoints=rounded(this.profile.glaivePoints+kept);
    this.result={outcome,floor:this.floor,difficulty:this.difficulty,total,eligible,forfeited,rate,kept,lost:rounded(total-kept),
      deathLoss:rounded(this.deaths.reduce((sum,d)=>sum+d.lost,0)),deaths:this.deaths.length,rooms:this.claimedRooms.size,weapon:this.weapon};
    this.pending=[];this.build='base';this.stage='result';return this.result;
  }
  report(){return {difficulty:this.difficulty,weapon:this.weapon,floor:this.floor,room:this.room,stage:this.stage,revives:this.revives,
    claimedRooms:[...this.claimedRooms],claimedNodes:[...this.claimedNodes],pending:structuredClone(this.pending),settled:structuredClone(this.settled),
    temporaryBuild:this.build,deaths:structuredClone(this.deaths),profile:{...this.profile},result:this.result&&{...this.result}};}
}
