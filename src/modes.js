import { Game } from './combat.js';
import { Expedition, defaultProfile, loadProfile } from './expedition.js';
import { FLOORS, battleOptions } from './levels.js';
import { Session } from './session.js';
import { normalizePracticeOptions, practiceLimit } from './practice.js';

export const BUILD_NAMES=Object.freeze({base:'基础',swift:'迅步',breaker:'破阵',reflector:'返照'});
const layerBuilds=['swift','breaker','reflector'];
const validFloor=floor=>Number.isInteger(floor)&&floor>=1&&floor<=6;

export function roomId(floor,room){
  if(!validFloor(floor)||!(Number.isInteger(room)&&room>=1&&room<=3||room==='boss'&&[3,6].includes(floor)))throw new Error('未知房间');
  return `f${floor}-${room==='boss'?'boss':`r${room}`}`;
}
export function roomsForFloor(floor){
  if(!validFloor(floor))return [];
  return [1,2,3,...([3,6].includes(floor)?['boss']:[])].map(room=>({id:roomId(floor,room),floor,room,label:room==='boss'?(floor===3?'断碑守卫':'古树王庭'):`房间 ${room}`}));
}
export function floorStars(profile,floor){
  const rooms=roomsForFloor(floor);
  return {earned:rooms.reduce((n,r)=>n+(profile.roomStars?.[r.id]||0),0),total:rooms.length*2};
}
export const totalStars=profile=>FLOORS.reduce((n,_,i)=>n+floorStars(profile,i+1).earned,0);
export const isFloorUnlocked=(profile,floor)=>validFloor(floor)&&floor<=(profile.challengeMaxFloor||1);
export function isRoomUnlocked(profile,floor,room){
  if(!profile||!isFloorUnlocked(profile,floor))return false;
  const current=roomsForFloor(floor).find(entry=>entry.room===room);
  if(!current)return false;
  if(room===1)return true;
  const cleared=id=>[1,2].includes(profile.roomStars?.[id]);
  // Keep earlier victories replayable, including rooms cleared before room locks
  // were introduced. A failed attempt (zero stars) never grants a new unlock.
  return cleared(current.id)||cleared(roomId(floor,room==='boss'?3:room-1));
}

// These three helpers mutate the supplied profile. Callers own the single save
// operation, so cancellation can happen before any state is changed.
export function setFloorBuild(profile,floor,build){
  if(!Number.isInteger(floor)||floor<2||floor>6||!layerBuilds.includes(build))throw new Error('本层构筑无效');
  profile.floorBuilds??={};profile.floorBuilds[floor]=build;return profile;
}
export function resetFloorBuild(profile,floor){
  if(!Number.isInteger(floor)||floor<2||floor>6)throw new Error('本层不提供构筑');
  if(profile.floorBuilds)delete profile.floorBuilds[floor];return profile;
}
export function recordStars(profile,id,stars){
  if(!/^(f[1-6]-r[1-3]|f[36]-boss)$/.test(id)||!Number.isInteger(stars)||stars<0||stars>2)throw new Error('房间星数无效');
  profile.roomStars??={};profile.roomStars[id]=Math.max(profile.roomStars[id]??0,stars);return profile;
}

export class ChallengeSession {
  constructor({floor,room=1,weapon='blade',difficulty='normal',build='base',profile=defaultProfile(),practice=false,practiceOptions={}}={}){
    this.id=roomId(floor,room);
    if(!['blade','glaive'].includes(weapon)||!['normal','hard'].includes(difficulty))throw new Error('武器或难度无效');
    this.floor=floor;this.room=room;this.weapon=weapon;this.difficulty=difficulty;
    this.practice=!!practice;this.mode=practice?'room-practice':'challenge';
    // Practice does not inspect, mutate, or retain the supplied collection.
    this.profile=practice?null:loadProfile(JSON.stringify(profile));
    if(!practice){
      if(!isFloorUnlocked(this.profile,floor))throw new Error('关卡楼层尚未解锁，请先通关上一层末房');
      if(!isRoomUnlocked(this.profile,floor,room))throw new Error('关卡房间尚未解锁，请先通关上一房');
      if(weapon==='glaive'&&this.profile.challengeGlaivePoints<100)throw new Error('武器尚未加入关卡收藏');
      build=floor===1?'base':this.profile.floorBuilds[floor];
      if(floor>1&&!layerBuilds.includes(build))throw new Error('请先选择本层构筑');
    }
    if(!Object.hasOwn(BUILD_NAMES,build))throw new Error('构筑无效');
    if(!practice){
      // Reuse expedition reward amounts and settlement against a private wallet.
      // Only the challenge balance is copied back after an actual settlement.
      this.ledger=new Expedition({weapon,difficulty:'normal',profile:{...defaultProfile(),glaivePoints:this.profile.challengeGlaivePoints}});
    }
    this.build=build;this.practiceOptions=normalizePracticeOptions(practice?practiceOptions:null);this._revivesUsed=0;this.battles=[];this.loadBattle();
  }
  loadBattle(){
    const run={floor:this.floor,room:this.room==='boss'?1:this.room,stage:this.room==='boss'?'boss':'combat',weapon:this.weapon,build:this.build,dungeonLevel:20,weaponLevel:20};
    if(this.ledger)Object.assign(this.ledger,{floor:run.floor,room:run.room,stage:run.stage,weapon:run.weapon,build:run.build});
    this.game=new Game({...battleOptions(run),...(this.practice?{practiceMode:true,practice:this.practiceOptions}:{} )});
    this.result=null;this.completed=false;this.cleared=false;this.needsRevive=false;this.awaitingAdvance=false;this.ended=false;this.failed=false;
  }
  get totalRevives(){return this.practice?practiceLimit(this.practiceOptions.reviveCount):2;}
  get remainingRevives(){return this.practice?Math.max(0,this.totalRevives-this._revivesUsed):this.ledger.revives;}
  get revivesUsed(){return this.practice?this._revivesUsed:this.totalRevives-this.remainingRevives;}
  get canRevive(){return this.needsRevive&&!this.ended&&this.remainingRevives>0;}
  get atRest(){return !!this.ledger&&['node','checkpoint'].includes(this.ledger.stage);}
  get nextRoom(){
    if(typeof this.room==='number'&&this.room<3)return roomsForFloor(this.floor)[this.room];
    if(this.room===3&&[3,6].includes(this.floor))return roomsForFloor(this.floor).at(-1);
    return this.floor<6?roomsForFloor(this.floor+1)[0]:null;
  }
  get nextStatus(){
    const next=this.nextRoom;
    if(!next)return 'end';
    if(!this.practice&&!isRoomUnlocked(this.profile,next.floor,next.room))return 'locked';
    if(!this.practice&&next.floor>1&&!layerBuilds.includes(this.profile.floorBuilds[next.floor]))return 'build-required';
    return 'ready';
  }
  tick(input={}){
    if(this.completed||this.game.paused)return;
    this.game.tick(input);
    if(this.game.phase==='dead'||this.game.retryReady)this.finish('failure',this.game.log.death?.source);
    else if(['clear','complete'].includes(this.game.phase)){
      if(!this.cleared)this.finish('clear');
      // 清房后场上仍可操作：正式房与练习房都要走入右侧传送门才推进。
      if(this.game.phase==='complete'){
        if(this.practice){
          if(!this.awaitingAdvance){this.awaitingAdvance=true;this.completed=true;this.game.paused=true;}
        }else{
          this.awaitingAdvance=true;this.game.paused=true;
          const fullFloor=[1,2,3].every(room=>this.ledger.claimedRooms.has(roomId(this.floor,room)));
          const alreadyRewarded=this.ledger.claimedNodes.has(this.floor);
          this.ledger.advance();
          if(this.room===3&&!fullFloor&&!alreadyRewarded){
            // Selecting an already unlocked late room still records stars, but
            // historical wins cannot substitute for clearing this whole floor
            // during the current outing.
            this.ledger.pending=this.ledger.pending.filter(reward=>reward.floor!==this.floor);
            this.ledger.claimedNodes.delete(this.floor);
          }
          if(this.ledger.result)this.syncSettlement();
          else if(!this.atRest&&this.nextStatus==='ready')this.advance();
        }
      }
    }
  }
  finish(outcome,source=''){
    if(this.result)return this.result;
    const stars=outcome==='clear'?Math.min(2,Math.max(0,this.game.player.guard)):0;
    this.result={outcome,stars,id:this.id,floor:this.floor,room:this.room,source};
    if(!this.practice){
      recordStars(this.profile,this.id,stars);
      if(outcome==='clear'){
        if(this.room==='boss')this.ledger.clearBoss();else this.ledger.clearRoom();
      }else{
        // Record death now; consume a revive only when its button is chosen.
        const death=this.ledger.die(source);
        if(death.retry)this.ledger.revives++;
        else this.syncSettlement();
      }
      const next=this.nextRoom;
      if(outcome==='clear'&&next&&next.floor>this.floor){
        this.profile.challengeMaxFloor=Math.max(this.profile.challengeMaxFloor,next.floor);
      }
    }
    this.cleared=outcome==='clear';this.needsRevive=outcome==='failure';
    this.failed=this.needsRevive&&this.remainingRevives===0;
    // 练习成功也要走到传送门才进入“等待选择”；失败立即弹窗。
    this.completed=this.needsRevive;
    this.awaitingAdvance=false;
    this.game.paused=this.completed;this.battles.push({room:this.id,...this.game.report()});
    return this.result;
  }
  advance(build){
    if(this.ended||!this.awaitingAdvance||!this.cleared)return false;
    const next=this.nextRoom,status=this.nextStatus;
    if(!next||status==='locked')return false;
    if(this.practice&&build!==undefined&&!Object.hasOwn(BUILD_NAMES,build))throw new Error('构筑无效');
    if(status==='build-required'){
      if(!layerBuilds.includes(build))return false;
    }
    // Validate the next build before advancing the ledger: cancelling a setup
    // must leave its reward, floor and withdrawal option intact.
    const nextBuild=this.practice?build:next.floor===1?'base':status==='build-required'?build:this.profile.floorBuilds[next.floor];
    if(this.atRest){
      const continued=this.ledger.stage==='checkpoint'?this.ledger.continue():this.ledger.choose(nextBuild,'continue');
      if(!continued)return false;
    }
    if(status==='build-required')setFloorBuild(this.profile,next.floor,build);
    this.floor=next.floor;this.room=next.room;this.id=next.id;
    if(!this.practice)this.build=this.floor===1?'base':this.profile.floorBuilds[this.floor];
    else if(build!==undefined)this.build=build;
    this.loadBattle();return true;
  }
  syncSettlement(){
    if(!this.ledger?.result)return false;
    this.profile.challengeGlaivePoints=this.ledger.profile.glaivePoints;
    this.ended=true;this.completed=true;this.awaitingAdvance=false;this.game.paused=true;
    return true;
  }
  withdraw(){
    if(this.practice||this.ended||!this.atRest||!this.ledger.withdraw())return false;
    return this.syncSettlement();
  }
  revive(){
    if(!this.canRevive)return false;
    if(this.practice)this._revivesUsed++;else this.ledger.revives--;
    this.loadBattle();return true;
  }
  restartRoom(){
    if(!this.practice)return false;
    this._revivesUsed=0;this.loadBattle();return true;
  }
  repeatRoom(){if(this.ended||this.atRest||this.needsRevive)return false;this.loadBattle();return true;}
  retry(){
    if(this.ended||this.atRest)return false;
    if(this.needsRevive)return this.revive();
    if(this.cleared){this.loadBattle();return true;}
    this.game.log.death={source:'主动重试',frame:this.game.frame};this.finish('failure','主动重试');return false;
  }
  setPracticeOptions(options={}){
    if(!this.practice)return false;
    const next=normalizePracticeOptions(options);if(next.reviveCount!==this.practiceOptions.reviveCount)this._revivesUsed=0;
    this.practiceOptions=next;this.game.setPracticeOptions(next);return true;
  }
  report(){return {version:'0.33',mode:this.mode,room:this.id,build:this.build,result:this.result&&{...this.result},failed:this.failed,revives:{remaining:Number.isFinite(this.remainingRevives)?this.remainingRevives:'unlimited',total:Number.isFinite(this.totalRevives)?this.totalRevives:'unlimited',used:this.revivesUsed},...(this.ledger?{ledger:this.ledger.report()}:{}),battles:structuredClone(this.battles),...(!this.result?{current:this.game.report()}:{} )};}
}

// Reuse the established route state machine, overriding every economy and
// progression operation. This run never receives the user's profile.
class PracticeRun extends Expedition {
  constructor({weapon='blade',difficulty='normal',build='base',practiceOptions={}}={}){
    super({difficulty});
    if(!['blade','glaive'].includes(weapon)||!Object.hasOwn(BUILD_NAMES,build))throw new Error('训练配置无效');
    this.weapon=weapon;this.build=build;this.revives=practiceLimit(normalizePracticeOptions(practiceOptions).reviveCount);
  }
  advance(){
    if(this.stage==='exit'){
      if(this.room<3){this.room++;this.stage='combat';}
      else {this.stage='node';this.claimedNodes.add(this.floor);}
      return true;
    }
    if(this.stage==='boss-exit'){if(this.floor===6)this.finish();else this.stage='checkpoint';return true;}
    return false;
  }
  nextFloor(){this.floor++;this.room=1;this.stage='combat';}
  withdraw(){return false;}
  die(source='未知攻击'){
    if(!['combat','boss'].includes(this.stage))return {retry:false};
    this.deaths.push({floor:this.floor,room:this.roomId,source,lost:0,revivesBefore:this.revives});return {retry:false,practice:true};
  }
  finish(){
    if(this.result)return this.result;
    this.result={outcome:'training-complete',floor:this.floor,difficulty:this.difficulty,weapon:this.weapon,rooms:this.claimedRooms.size,deaths:this.deaths.length,kept:0,lost:0,total:0,eligible:0,forfeited:0,deathLoss:0,rate:0};
    this.build='base';this.stage='result';return this.result;
  }
  report(){const report=super.report();delete report.profile;report.revives=Number.isFinite(this.revives)?this.revives:'unlimited';report.practice=true;return report;}
}

export class PracticeExpeditionSession extends Session {
  constructor(options={}){
    super();
    this.mode='expedition-practice';this.practiceOptions=normalizePracticeOptions(options.practiceOptions||{});this._revivesUsed=0;
    this.run=new PracticeRun({...options,practiceOptions:this.practiceOptions});this.battles=[];this.needsRevive=false;this.loadBattle();
  }
  get totalRevives(){return practiceLimit(this.practiceOptions?.reviveCount??2);}
  get remainingRevives(){return Math.max(0,this.totalRevives-(this._revivesUsed||0));}
  get revivesUsed(){return this._revivesUsed||0;}
  get canRevive(){return this.needsRevive&&this.remainingRevives>0;}
  loadBattle(){
    this.game=new Game({...battleOptions(this.run),practiceMode:true,practice:this.practiceOptions||{}});
    this.battleId=this.run.roomId;this.awaitingAdvance=false;this.roomResult=null;this.failed=false;this.needsRevive=false;
  }
  tick(input={}){
    if(this.needsRevive||this.awaitingAdvance||this.game.paused||!['combat','boss'].includes(this.run.stage))return;
    this.game.tick(input);
    if(this.game.phase==='dead'||this.game.retryReady){this.death(this.game.log.death?.source);return;}
    if(['clear','complete'].includes(this.game.phase)){
      if(!this.roomResult){
        this.roomResult={outcome:'clear',id:this.battleId,floor:this.run.floor,room:this.run.room};
        this.battles.push({room:this.battleId,...this.game.report()});
      }
      // 清房后继续可操作，走入传送门才暂停并弹出下一步选择。
      if(this.game.phase==='complete'){
        if(this.run.stage==='boss')this.run.clearBoss();else this.run.clearRoom();
        this.awaitingAdvance=true;this.game.paused=true;
      }
    }
  }
  advance(){
    if(!this.awaitingAdvance)return false;
    if(!this.run.advance())return false;
    this.awaitingAdvance=false;this.roomResult=null;
    if(this.run.stage==='combat')this.loadBattle();else this.game.paused=true;
    return true;
  }
  repeatRoom(){
    if(!this.awaitingAdvance)return false;
    if(this.run.stage==='exit')this.run.stage='combat';
    else if(this.run.stage==='boss-exit')this.run.stage='boss';
    else return false;
    this.loadBattle();return true;
  }
  death(source='主动重试'){
    if(!['combat','boss'].includes(this.run.stage)||this.needsRevive)return false;
    this.run.die(source);this.needsRevive=true;this.game.paused=true;this.failed=this.remainingRevives===0;
    this.roomResult={outcome:'failure',source,exhausted:this.failed};
    this.battles.push({room:this.battleId,...this.game.report()});return false;
  }
  retry(){
    if(this.needsRevive)return this.revive();
    if(this.awaitingAdvance)return this.repeatRoom();
    if(!['combat','boss'].includes(this.run.stage))return false;
    this.game.log.death={source:'主动重试',frame:this.game.frame};return this.death('主动重试');
  }
  revive(){
    if(!this.canRevive)return false;
    this._revivesUsed++;this.run.revives=this.remainingRevives;this.loadBattle();return true;
  }
  restartRoom(){
    if(!this.needsRevive)return false;
    this._revivesUsed=0;this.run.revives=this.totalRevives;this.loadBattle();return true;
  }
  setPracticeOptions(options={}){
    const next=normalizePracticeOptions(options);if(next.reviveCount!==this.practiceOptions.reviveCount)this._revivesUsed=0;
    this.practiceOptions=next;this.run.revives=this.remainingRevives;this.game.setPracticeOptions(next);return true;
  }
  withdraw(){return false;}
  report(){
    return {version:'0.33',stage:'DEMO',mode:this.mode,failed:this.failed,revives:{remaining:Number.isFinite(this.remainingRevives)?this.remainingRevives:'unlimited',total:Number.isFinite(this.totalRevives)?this.totalRevives:'unlimited',used:this.revivesUsed},ledger:this.run.report(),battles:[...this.battles,...(!this.needsRevive&&!this.awaitingAdvance&&['combat','boss'].includes(this.run.stage)?[{room:this.battleId,...this.game.report()}]:[])]};
  }
}
