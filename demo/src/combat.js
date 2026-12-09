import { movesFor, WEAPONS, shotAim } from './weapons.js';
import { SKILLS, characterBuild } from './characters.js';
import { QUALITIES } from './progression.js';
import { MAPS } from './maps.js';
export { MOVES } from './weapons.js';
export const HZ = 60;
export const PLATFORMS = [{ left: 7, right: 13, y: 3.5 }, { left: 16, right: 23, y: 6 }];
export const WALL = { left: 14, right: 15, bottom: 1, top: 3 };
export const ENEMY = {
  chaser: { name: '追击者', speed: 3.5, alert: 8, distance: 1.6, range: 1.9, start: 27, active: 6, end: 69, stun: 12 },
  archer: { name: '弩手', speed: 0, alert: 28, start: 36, active: 0, end: 84, stun: 18 },
  shield: { name: '盾卫', speed: 1.8, alert: 6, distance: 1.8, range: 2, start: 36, active: 6, end: 78, stun: 12 },
  lancer: { name:'棘枪卫', speed:2.3, alert:9, distance:3.1, range:3.5, start:42, active:6, end:96, stun:20 },
  boar: { name:'苔甲兽', speed:2.5, alert:10, distance:5.5, range:1.9, start:48, active:18, end:112, stun:30 },
  shaman: { name:'孢灯术士', ranged:true, speed:0, alert:28, start:54, lock:34, active:0, end:126, stun:24 },
  boss: { name: '遗迹首领', speed: 2.4, alert:32, range:3.5, start:48, active:6, end:90, stun:0 },
};
export const isRanged=e=>e.kind==='archer'||!!ENEMY[e.kind]?.ranged;
export const BOSS_MOVES={
  cleave:{kind:'cleave',name:'碑刃下劈',start:48,active:6,end:96,range:3.5,lock:30},
  rush:{kind:'rush',name:'根须突进',start:42,active:16,end:98,range:2.5,lock:26},
  sigil:{kind:'sigil',name:'共鸣符箭',start:54,active:1,end:108,range:0,lock:36},
  doom:{kind:'doom',name:'致命落雷',start:90,active:6,end:144,range:0,lock:42},
};
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const approach = (n, to, delta) => n < to ? Math.min(to, n + delta) : Math.max(to, n - delta);
export const hitsForLevels = (d, w) => clamp(Math.ceil(1.2 ** (d - w)), 1, 3);
// Boss torso and head at the renderer's 3x sprite scale; blade and crown are excluded.
export const hurtbox = (a, radius = a.kind==='boss'?1.1:a.kind==='boar'?.75:.4) => ({ left: a.x - radius, right: a.x + radius, bottom: a.y, top: a.y + (a.kind==='boss'?3.85:1.8) });
const overlap = (a, b) => a.left <= b.right && a.right >= b.left && a.bottom <= b.top && a.top >= b.bottom;

// First intersection along a segment. Used for swept arrows, walls and parry arcs.
export function segmentBox(x0, y0, x1, y1, box, radius = 0) {
  let lo = 0, hi = 1;
  for (const [p, v, min, max] of [[x0, x1-x0, box.left-radius, box.right+radius], [y0, y1-y0, box.bottom-radius, box.top+radius]]) {
    if (Math.abs(v) < 1e-9) { if (p < min || p > max) return null; }
    else { const a = (min-p)/v, b = (max-p)/v; lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b)); if (lo > hi) return null; }
  }
  return lo;
}
function segmentCircle(x0,y0,x1,y1,cx,cy,r) {
  const dx=x1-x0, dy=y1-y0, ox=x0-cx, oy=y0-cy, a=dx*dx+dy*dy;
  if (ox*ox+oy*oy <= r*r) return 0;
  const b=2*(ox*dx+oy*dy), c=ox*ox+oy*oy-r*r, disc=b*b-4*a*c;
  if (disc<0 || !a) return null; const t=(-b-Math.sqrt(disc))/(2*a); return t>=0&&t<=1?t:null;
}
function attackBox(a, range, low = -.7, high = .7) {
  const middle = a.y + .9;
  return { left: a.x + (a.dir > 0 ? .2 : -range), right: a.x + (a.dir > 0 ? range : -.2), bottom: middle + low, top: middle + high };
}
function wallMove(a, x, radius, wall=WALL) {
  if (a.y < wall.top - .001 && a.y + 1.8 > wall.bottom) {
    if (a.x <= wall.left && x + radius > wall.left) x = wall.left-radius;
    if (a.x >= wall.right && x - radius < wall.right) x = wall.right+radius;
  }
  a.x = clamp(x, radius, 32-radius);
}

export class Game {
  constructor(options = {}) {
    this.options = { dungeonLevel: 20, weaponLevel: 20, boon: 'base', training: 'all', weapon:'blade', autoRetry:true, debug:null, ...options };
    this.sequence = 0; this.attempt = 0; this.history = []; this.events = []; this.frame = 0; this.paused = false;
    this.reset();
  }
  id() { return `${this.attempt}:${++this.sequence}`; }
  emit(type, x = this.player.x, y = this.player.y + 1, text = '', subject) {
    this.events.push({ type, x, y, text, frame: this.frame, id: this.id(),...(subject?{subject}:{}) });
    if (this.events.length > 160) this.events.shift();
  }
  reset(reason = 'start') {
    if (this.log) { this.log.outcome = reason; this.history.push(structuredClone(this.log)); }
    this.attempt++; this.phase = 'observe'; this.exitOpen = false; this.clearCount = 0; this.projectiles = [];
    this.moves=movesFor(this.options.weapon);this.build=characterBuild(this.options.character,this.options.characterConfig);this.retryReady=false;
    const map=MAPS[this.options.room?.layout];
    this.wall=this.options.room?.boss?{left:-4,right:-3,bottom:0,top:0}:map?.wall||WALL;
    this.platforms=this.options.room?.boss?[]:map?.platforms||PLATFORMS;
    this.shrine=map&&!this.options.room?.boss?{...map.shrine,used:false}:null;
    this.buffer = new Map(); this.previous ??= {}; this.defended = new Set(); this.hitstop = 0; this.deadDelay = 0;
    this.combatFrames = 0; this.enemyClock = 0; this.events = [];
    this.player = { x: 2, y: 1, vx: 0, vy: 0, dir: 1, grounded: true, coyote: 6, drop: 0, guard: 2, focus: 50, slow: 0, focusCd: 0, dodgeCd: 0, protection: 0, action: null, impact:null, flashUntil:0,weapon:this.options.weapon };
    Object.assign(this.player,{character:this.build.character,guard:this.build.maxGuard,maxGuard:this.build.maxGuard,focus:this.build.startFocus,skillCds:{},barrier:0,aim:0});
    const hp = hitsForLevels(this.options.dungeonLevel, this.options.weaponLevel);
    const trainingSpawns={lancer:[['lancer',9,1],['lancer',25,1]],boar:[['boar',9,1],['boar',26,1]],shaman:[['shaman',10,3.5],['shaman',20,6]]};
    this.enemies = (this.options.room?.enemies||trainingSpawns[this.options.training]||[
      ['chaser',8,1], ['chaser',25,1], ['archer',10.5,3.5], ['archer',20,6], ['shield',17,1], ['shield',28,1],
    ]).map(([kind,x,y,elite=false],i) => ({ id: `enemy-${i+1}`, index:i, kind, x,y,elite,dir:-1, hp,maxHp:hp, alive:this.options.training==='all'||this.options.training===kind, ai:true, state:'idle',t:0, stun:0, stunMax:0, flashUntil:0, turn:0, wait:0, aim:null, attackId:null, initial:i===2?30:i===3?66:0 }));
    this.boss=null;
    if(this.options.room?.boss){
      const final=this.options.room.boss===6,maxHp=final?26:18;
      this.boss={id:'boss',index:0,kind:'boss',name:final?'古树王庭':'断碑守卫',final,x:24,y:1,dir:-1,hp:maxHp,maxHp,alive:true,ai:true,state:'idle',t:0,stun:0,stunMax:0,flashUntil:0,seals:0,cycle:0,attackId:null,move:null,zones:[]};
      this.enemies=[this.boss];
    }
    this.log = { attempt:this.attempt, config:{...this.options,debug:this.options.debug?{...this.options.debug}:null}, debugUsed:false, shrines:0, actions:{}, hits:[], kills:[], parries:{success:0,failed:0}, dodges:0, focuses:0, clearSeconds:null, death:null };
    this.syncDebug();
    if(reason==='death')this.emit('restart');
  }
  gain(n) { this.player.focus = Math.min(100, this.player.focus+n); }
  debugEnabled(key) { return !!(this.options.debug?.enabled&&this.options.debug[key]); }
  syncDebug() {
    if(this.options.debug?.enabled)this.log.debugUsed=true;
    if(this.debugEnabled('infiniteFocus'))this.player.focus=100;
    if(this.debugEnabled('noCooldowns')){this.player.focusCd=0;this.player.dodgeCd=0;for(const key of Object.keys(this.player.skillCds))this.player.skillCds[key]=0;}
  }
  skillCost(id){return Math.max(0,SKILLS[id].cost-this.build.costReduction);}
  castSkill(slot){
    const p=this.player,id=this.build.skills[slot],s=SKILLS[id],cost=this.skillCost(id);
    if(p.focus<cost||(p.skillCds[id]||0)>0||slot===0&&p.focusCd>0)return false;
    if(s.kind==='heal'&&p.guard>=p.maxGuard)return false;
    if(!this.debugEnabled('infiniteFocus'))p.focus-=cost;
    p.skillCds[id]=this.debugEnabled('noCooldowns')?0:Math.round(s.cooldown*this.build.cooldown);if(slot===0)p.focusCd=p.skillCds[id];
    if(s.kind==='slow'){p.slow=s.duration;this.log.focuses++;this.emit('focus');}
    if(s.kind==='dash'){this.begin('dodge');p.protection=Math.max(p.protection,24);}
    if(s.kind==='barrier')p.barrier=s.duration;
    if(s.kind==='heal'){p.guard=Math.min(p.maxGuard,p.guard+1);p.protection=Math.max(p.protection,s.protection||0);}
    if(s.kind==='bolt'||s.kind==='fan')this.fire(s.power+this.build.skillPower,'skill',s.kind==='fan'?[-.2,0,.2]:[0],18,0,id);
    if(s.kind==='area')for(const e of this.enemies)if(e.alive&&Math.hypot(e.x-p.x,e.y-p.y)<3.5&&segmentBox(p.x,p.y+.9,e.x,e.y+.9,this.wall)===null)this.hitEnemy(e,p.x,'heavy',this.id(),s.power+this.build.skillPower);
    p.castTime=16;this.log.actions[id]=(this.log.actions[id]||0)+1;this.emit('skill',p.x,p.y+1,id);return true;
  }
  fire(power,kind,angles=[0],speed=20,pierce=0,source=this.options.weapon){
    const p=this.player,aim=shotAim(p),groupHits=new Set();for(const spread of angles){const angle=Math.atan2(aim.dy,aim.dx)+spread;
      this.projectiles.push({id:this.id(),source,owner:'player',kind,power,x:aim.x,y:aim.y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life:120,pierce,hitIds:source==='staff'?groupHits:new Set()});}
    this.emit('shot',p.x,p.y+1,source);
  }
  active(action = this.player.action) { const m = action && this.moves[action.kind]; return !!m && action.t >= m.start && action.t < m.start+m.active; }
  idle() { return !this.player.action; }
  begin(kind) {
    const p=this.player; p.action={kind,t:0,id:this.id(),dir:p.dir,hits:new Set(),success:false,combo:false};
    this.log.actions[kind]=(this.log.actions[kind]||0)+1;
    if(kind==='dodge') { p.dodgeCd=this.debugEnabled('noCooldowns')?0:this.options.boon==='swift'?33:42; this.emit('dodge'); }
    if(kind==='parry') this.emit('parry-start');
  }
  capture(input) {
    for (const key of ['dodge','parry','focus','skill2','heavy','light','jump']) if (input[key] && !this.previous[key]) {
      if (key==='light' && this.player.action?.kind==='light1' && this.player.action.t>=this.moves.light1.end-9) this.player.action.combo=true;
      else this.buffer.set(key, this.frame+6);
    }
    this.previous={...input};
    for (const [key,expiry] of this.buffer) if (expiry<this.frame) this.buffer.delete(key);
  }
  inputs(input) {
    const p=this.player, a=p.action;
    for (const key of ['dodge','parry','focus','skill2','heavy','light','jump']) {
      if(!this.buffer.has(key)) continue;
      if(key==='dodge' && p.grounded && !p.dodgeCd && (!a || (this.moves[a.kind].cancel!==undefined && a.t>=this.moves[a.kind].cancel))) {
        if(input.move)p.dir=Math.sign(input.move);
        this.begin('dodge'); this.buffer.delete(key); break;
      }
      if(a) continue;
      if(key==='parry') { this.begin('parry'); this.buffer.delete(key); break; }
      if((key==='focus'||key==='skill2')&&this.castSkill(key==='focus'?0:1)){this.buffer.delete(key);break;}
      if(key==='heavy' && p.grounded) { this.begin('heavy'); this.buffer.delete(key); break; }
      if(key==='light') { this.begin(p.grounded?'light1':'air'); this.buffer.delete(key); break; }
      if(key==='jump' && (p.grounded||p.coyote>0)) {
        if(input.down && this.platforms.some(s=>Math.abs(p.y-s.y)<.01)) { p.drop=12; p.grounded=false; p.y-=.05; p.coyote=0; }
        else { p.vy=12; p.grounded=false; p.coyote=0; this.emit('jump'); }
        this.buffer.delete(key); break;
      }
    }
  }
  tick(input = {}) {
    if(this.paused) return;
    this.syncDebug();
    const interact=input.interact&&!this.previous.interact;
    this.capture(input);
    if(this.phase==='dead') { if(--this.deadDelay<=0){if(this.options.autoRetry)this.reset('death');else this.retryReady=true;} return; }
    if(this.phase==='combat') this.combatFrames++;
    if(this.hitstop>0) { this.hitstop--; return; }
    this.frame++;
    const p=this.player;
    p.aim=clamp(input.aim||0,-1,1);
    const target=WEAPONS[p.weapon].ranged&&input.aimTarget;
    p.aimTarget=Number.isFinite(target?.x)&&Number.isFinite(target?.y)?{x:target.x,y:target.y}:null;
    if(p.aimTarget&&(!p.action||this.moves[p.action.kind].projectile)&&Math.abs(p.aimTarget.x-p.x)>.02){
      p.dir=Math.sign(p.aimTarget.x-p.x);if(p.action)p.action.dir=p.dir;
    }
    for(const key of ['slow','focusCd','dodgeCd','protection','drop','barrier','castTime']) if(p[key]>0) {p[key]--;if(key==='slow'&&!p.slow)this.emit('focus-end');}
    for(const key of Object.keys(p.skillCds))if(p.skillCds[key]>0)p.skillCds[key]--;
    if(p.action) {
      const a=p.action; a.t++;
      if(this.moves[a.kind].range&&a.t===this.moves[a.kind].start)this.emit('swing',p.x,p.y+1,a.kind);
      const m=this.moves[a.kind];if(m.projectile&&a.t===m.start)this.fire(m.power,a.kind==='heavy'?'heavy':'ranged',m.fan?[-.22,0,.22]:[0],m.speed,m.pierce||0);
      if(a.t>=(a.finish??this.moves[a.kind].end)) {
        if(a.kind==='parry'&&!a.success) { this.log.parries.failed++; this.emit('parry-fail'); }
        p.action=null; if(a.kind==='light1'&&a.combo) this.begin('light2');
      }
    }
    if(!p.action&&input.move&&!p.aimTarget)p.dir=Math.sign(input.move);
    this.inputs(input); this.movePlayer(input.move||0);
    if(interact&&this.shrine&&!this.shrine.used&&p.grounded&&!p.action&&Math.abs(p.x-this.shrine.x)<1.25&&Math.abs(p.y-this.shrine.y)<.1){
      this.shrine.used=true;p.guard=Math.min(p.maxGuard,p.guard+1);this.gain(40);this.log.shrines++;this.emit('shrine',this.shrine.x,this.shrine.y+1);
    }
    if(this.phase==='observe' && p.x>=4) { this.phase='combat'; this.emit('encounter',16,10); }
    const rate=p.slow>0?.4:1;
    if(this.phase==='combat') { this.enemyClock+=rate; this.updateEnemies(rate); }
    this.separateBodies();
    this.moveProjectiles(rate);
    this.resolveParry(); this.resolvePlayerAttack();
    if(this.phase==='combat' && this.enemies.every(e=>!e.alive)) {
      this.phase='clear'; this.exitOpen=true; this.clearCount++;
      this.projectiles=this.projectiles.filter(a=>a.owner==='player');
      this.log.clearSeconds=this.combatFrames/60; this.emit('clear',16,8);
    }
    if(this.phase==='combat') this.resolveEnemyHits();
    if(this.phase==='clear'&&p.x>30) this.phase='complete';
  }
  movePlayer(move) {
    const p=this.player, a=p.action, oldY=p.y;
    if(move && !p.aimTarget && (!a || (this.moves[a.kind].range&&a.t>=this.moves[a.kind].start+this.moves[a.kind].active))) p.dir=Math.sign(move);
    if(a?.kind==='dodge') p.vx=14*a.dir;
    else if(a?.kind==='heavy'&&this.active(a)&&this.moves.heavy.step)p.vx=this.moves.heavy.step*a.dir;
    else if(a?.kind==='hurt') p.vx=approach(p.vx,0,80/60);
    else {
      const factor=a?.kind==='heavy'?.2:a? .6:1;
      const target=move*7*factor*this.build.speed;
      p.vx=approach(p.vx,target,(!move||Math.sign(target)!==Math.sign(p.vx)?80:60)/60);
    }
    wallMove(p,p.x+p.vx/60,.35,this.wall);
    p.vy-=24/60; let next=p.y+p.vy/60;
    p.grounded=false;
    const surfaces=[{left:0,right:32,y:1},...this.platforms.filter(()=>!p.drop),{left:this.wall.left,right:this.wall.right,y:this.wall.top}].sort((a,b)=>b.y-a.y);
    if(p.vy<=0) for(const s of surfaces) if(p.x+.35>s.left && p.x-.35<s.right && oldY>=s.y-.001 && next<=s.y) {
      next=s.y; p.vy=0; p.grounded=true; break;
    }
    p.y=next; if(p.grounded) p.coyote=6; else p.coyote=Math.max(0,p.coyote-1);
  }
  separateBodies() {
    const p=this.player; if(p.action?.kind==='dodge') return;
    for(const e of this.enemies) if(e.alive) {
      const distance=e.kind==='boss'?1.45:e.kind==='boar'?1.1:.75;
      const sameHeight=e.kind==='boss'?overlap(hurtbox(p,.35),hurtbox(e)):Math.abs(e.y-p.y)<1.7;
      if(sameHeight&&Math.abs(e.x-p.x)<distance){
        const dir=p.x<e.x?-1:1;wallMove(p,e.x+dir*distance,.35,this.wall);
      }
    }
  }
  rangedBusy() { return this.enemies.some(e=>e.alive&&isRanged(e)&&e.state==='attack'&&e.t<ENEMY[e.kind].start)||this.projectiles.some(p=>p.owner==='enemy'); }
  meleeBusy() { return this.enemies.some(e=>e.alive&&!isRanged(e)&&e.state==='attack'&&e.t<ENEMY[e.kind].start+ENEMY[e.kind].active); }
  updateEnemies(rate) {
    if(this.boss){this.updateBoss(rate);return;}
    const p=this.player, candidates=[];
    for(const e of this.enemies) {
      if(!e.alive||!e.ai) continue;
      const cfg=ENEMY[e.kind];
      if(e.stun>0) { e.stun=Math.max(0,e.stun-rate); e.state=e.stun?'stun':'idle'; continue; }
      if(e.state==='attack') {
        const previous=e.t; e.t+=rate;
        if(isRanged(e)) {
          const lock=cfg.lock||24;
          if(e.t<lock) { e.aim={x:p.x,y:p.y+.9}; e.dir=p.x<e.x?-1:1; }
          if(previous<lock && e.t>=lock) this.emit('aim-lock',e.x,e.y+1);
          if(previous<cfg.start && e.t>=cfg.start) {
            const dx=e.aim.x-e.x,dy=e.aim.y-(e.y+1.1);
            const angle=Math.atan2(dy,dx),shaman=e.kind==='shaman';
            for(const spread of shaman?[-.2,0,.2]:[0])this.projectiles.push({id:e.attackId,source:e.id,visual:shaman?'spore':'arrow',owner:'enemy',x:e.x,y:e.y+1.1,vx:Math.cos(angle+spread)*(shaman?9:12),vy:Math.sin(angle+spread)*(shaman?9:12),life:180});
            this.emit('shot',e.x,e.y+1);
          }
        } else {
          if((e.kind==='chaser'&&e.t<cfg.start-9)||(e.kind==='lancer'&&e.t<24))e.dir=p.x<e.x?-1:1;
          if(e.kind==='boar'&&e.t>=cfg.start&&e.t<cfg.start+cfg.active)wallMove(e,e.x+e.dir*10*rate/60,.75,this.wall);
        }
        if(e.t>=cfg.end) {e.state='idle';e.t=0;e.wait=0;}
        continue;
      }
      const dx=p.x-e.x,dy=Math.abs(p.y-e.y),dir=dx<0?-1:1;
      if(isRanged(e)) {
        if(this.enemyClock>=e.initial && Math.hypot(dx,dy)<=28 && segmentBox(e.x,e.y+1.1,p.x,p.y+.9,this.wall)===null) candidates.push(e);
      } else if(dy<1.5 && Math.abs(dx)<=cfg.alert&&segmentBox(e.x,e.y+.9,p.x,p.y+.9,this.wall)===null) {
        if(e.dir!==dir) {
          if(e.kind==='shield') {e.turn+=rate;if(e.turn>=12) {e.dir=dir;e.turn=0;} } else e.dir=dir;
        } else e.turn=0;
        if(Math.abs(dx)<=cfg.distance && e.dir===dir && segmentBox(e.x,e.y+.9,p.x,p.y+.9,this.wall)===null) candidates.push(e);
        else wallMove(e,e.x+e.dir*cfg.speed*(e.elite?1.25:1)*rate/60,e.kind==='boar'?.75:.4,this.wall);
      }
    }
    for(const e of candidates) e.wait+=rate;
    candidates.sort((a,b)=>b.wait-a.wait||a.index-b.index);
    for(const e of candidates) {
      if(isRanged(e)?this.rangedBusy():this.meleeBusy()) continue;
      e.state='attack';e.t=0;e.attackId=this.id();e.aim={x:p.x,y:p.y+.9};
      this.emit('warning',e.x,e.y+2,e.kind);
    }
  }
  startBossMove(kind){
    const b=this.boss,p=this.player;b.move=BOSS_MOVES[kind];b.state='attack';b.t=0;b.attackId=this.id();b.dir=p.x<b.x?-1:1;
    b.aim={x:p.x,y:p.y+.9};b.zones=[p.x];
    this.emit(kind==='doom'?'lethal-warning':'warning',b.x,b.y+3,b.move.name);
  }
  updateBoss(rate){
    const b=this.boss,p=this.player;if(!b.alive||!b.ai)return;
    if(b.state==='exposed'){b.stun=Math.max(0,b.stun-rate);if(!b.stun){b.seals=0;b.state='idle';b.t=0;this.emit('core-close',b.x,b.y+2);}return;}
    if(b.state==='idle'){
      b.t+=rate;b.dir=p.x<b.x?-1:1;
      if(Math.abs(p.x-b.x)>3)wallMove(b,b.x+b.dir*(b.final?3:2.4)*rate/60,.6,this.wall);
      if(b.t>=(b.final?36:54)){const cycle=b.final?['rush','sigil','cleave','doom']:['cleave','sigil','doom'];this.startBossMove(cycle[b.cycle++%cycle.length]);}
      return;
    }
    const previous=b.t,m=b.move;b.t+=rate;
    if(b.t<m.lock){b.dir=p.x<b.x?-1:1;b.aim={x:p.x,y:p.y+.9};b.zones=b.final?[p.x,clamp(p.x+(p.x<16?5:-5),2,30)]:[p.x];}
    if(previous<m.lock&&b.t>=m.lock)this.emit('aim-lock',b.x,b.y+2,m.name);
    if(m.kind==='rush'&&this.enemyActive(b))wallMove(b,b.x+b.dir*14*rate/60,.6,this.wall);
    if(m.kind==='sigil'&&previous<m.start&&b.t>=m.start){
      const dx=b.aim.x-b.x,dy=b.aim.y-(b.y+1.3),len=Math.hypot(dx,dy)||1;
      this.projectiles.push({id:b.attackId,source:b.id,owner:'enemy',x:b.x,y:b.y+1.3,vx:dx/len*(b.final?16:12),vy:dy/len*(b.final?16:12),life:180});
      this.emit('shot',b.x,b.y+1.3);
    }
    if(previous<m.start&&b.t>=m.start&&m.kind==='doom')this.emit('thunder',b.zones[0],3);
    if(b.t>=m.end){b.state='idle';b.t=0;b.zones=[];}
  }
  resonate(b){
    if(b.state==='exposed')return;
    b.seals=Math.min(3,b.seals+1);this.emit('resonance',b.x,b.y+2,`${b.seals} / 3`);
    if(b.seals===3){b.state='exposed';b.t=0;b.stun=180;b.stunMax=180;this.emit('core-open',b.x,b.y+2);}
  }
  moveProjectiles(rate) {
    for(const a of this.projectiles) {
      a.px=a.x;a.py=a.y;const speed=a.owner==='player'?1:rate;
      a.x+=a.vx*speed/60;a.y+=a.vy*speed/60;a.life-=speed;
      a.wall=segmentBox(a.px,a.py,a.x,a.y,this.wall,.1);
      a.remove=a.life<=0; a.outside=a.x<0||a.x>32||a.y<1||a.y>18;
    }
  }
  defend(id,kind) {
    if(this.defended.has(id)) return false;this.defended.add(id);this.gain(this.build.character==='wanderer'?20:15);
    if(kind==='parry') { this.log.parries.success++; const a=this.player.action;a.success=true;a.finish=a.t+6;this.emit('parry'); }
    else {this.log.dodges++;this.emit('evade');} return true;
  }
  resolveParry() {
    const p=this.player,a=p.action; if(a?.kind!=='parry'||!this.active(a)||a.success) return;
    for(const shot of this.projectiles) {
      if(shot.owner!=='enemy'||shot.remove) continue;
      const t=segmentCircle(shot.px,shot.py,shot.x,shot.y,p.x,p.y+.9,this.moves.parry.radius);
      if(t===null || (shot.wall!==null&&shot.wall<t)) continue;
      const x=shot.px+(shot.x-shot.px)*t,y=shot.py+(shot.y-shot.py)*t;
      if((x-p.x)*a.dir<-.001) continue;
      if(!this.defend(shot.id,'parry')) continue;
      shot.x=x;shot.y=y;shot.owner='player';shot.kind='reflect';shot.wall=null;
      const source=this.enemies.find(e=>e.id===shot.source&&e.alive);
      const dx=source?source.x-x:-shot.vx,dy=source?source.y+.9-y:-shot.vy,len=Math.hypot(dx,dy)||1;
      shot.vx=dx/len*18;shot.vy=dy/len*18;shot.life=150;return;
    }
    for(const e of this.enemies) {
      if(!this.enemyActive(e)) continue;
      const box=attackBox(e,e.kind==='boss'?e.move.range:ENEMY[e.kind].range),centerY=p.y+.9;
      const nearestX=clamp(p.x,box.left,box.right),nearestY=clamp(centerY,box.bottom,box.top);
      const front=a.dir>0?box.right>=p.x:box.left<=p.x;
      if(front&&Math.hypot(nearestX-p.x,nearestY-centerY)<=this.moves.parry.radius&&segmentBox(p.x,centerY,e.x,e.y+.9,this.wall)===null) {
        if(this.defend(e.attackId,'parry')){if(e.kind==='boss'){e.state='idle';e.t=-30;this.resonate(e);}else this.stagger(e,e.kind==='shield'?54:36);}return;
      }
    }
  }
  enemyActive(e) { const cfg=e.kind==='boss'?e.move:ENEMY[e.kind];return !!cfg&&e.alive&&!isRanged(e)&&!['sigil','doom'].includes(e.move?.kind)&&e.state==='attack'&&e.t>=cfg.start&&e.t<cfg.start+cfg.active; }
  shielded(e) { return e.kind==='shield' && e.stun<=0 && !(e.state==='attack'&&e.t>=42); }
  stagger(e,frames) { e.stun=frames;e.stunMax=frames;e.state='stun';e.t=0; }
  hitEnemy(e,sourceX,kind,id,power,attack=null) {
    if(!e.alive)return false;
    e.impact={frame:this.frame,dir:e.x>=sourceX?1:-1,kind:'hit',heavy:kind==='heavy'};
    if(this.shielded(e)&&(sourceX-e.x)*e.dir>=0) {
      const breaks=kind==='heavy'||attack?.breakShield;
      e.impact.kind=breaks?'break':'block';
      if(breaks) {this.stagger(e,(this.options.weapon==='glaive'?120:90)+(this.options.boon==='breaker'?18:0));this.emit('break',e.x,e.y+1.3);}
      else this.emit('block',e.x,e.y+1.2);
      if(!attack?.executeShield)return false;
    }
    if(e.kind==='boss'&&kind==='reflect')this.resonate(e);
    if(e.kind==='boss'&&e.state==='exposed'&&kind==='heavy'&&power===undefined){e.hp=0;this.emit('execute',e.x,e.y+2);}
    else if(e.kind==='shield'&&attack?.executeShield)e.hp=0;
    else {const base=power??(e.kind==='boss'&&kind==='heavy'?(attack?.bossPower??(this.options.weapon==='glaive'?3:2)):1),scale=kind==='reflect'?1:(QUALITIES[this.options.quality]?.power||1);e.hp=Math.round((e.hp-base*scale)*100)/100;}
    e.flashUntil=this.frame+6;this.hitstop=2;this.emit('hit',e.x,e.y+1,'',e.id);
    if(e.hp<=0) {
      e.alive=false;e.state='dead';this.gain(10);this.log.kills.push({enemy:e.id,kind:e.kind,frame:this.frame,attack:id,method:kind});this.emit('kill',e.x,e.y+1,'',e.id);
    } else if(e.kind!=='boss')this.stagger(e,ENEMY[e.kind].stun);
    return true;
  }
  resolvePlayerAttack() {
    const p=this.player,a=p.action,m=a&&this.moves[a.kind];
    if(m?.range&&this.active(a)) {
      const box=attackBox({...p,dir:a.dir},m.range,m.low,m.high);
      const targets=this.enemies.filter(e=>e.alive&&!a.hits.has(e.id)&&overlap(box,hurtbox(e))&&segmentBox(p.x,p.y+.9,e.x,e.y+.9,this.wall)===null);
      if(m.thrust||m.maxTargets)targets.sort((left,right)=>Math.abs(left.x-p.x)-Math.abs(right.x-p.x));
      for(const e of targets){
        if(a.hits.size>=(m.maxTargets??Infinity))break;
        // A shield consumes a target slot too; the cap lasts for the entire action.
        // Move traits travel only with an actual weapon strike, never a skill or reflection.
        a.hits.add(e.id);this.hitEnemy(e,p.x,a.kind,a.id,undefined,m);
      }
    }
    for(const shot of this.projectiles) if(shot.owner==='player'&&!shot.remove) {
      const candidates=this.enemies.filter(e=>e.alive&&!shot.hitIds?.has(e.id)).map(e=>({e,t:segmentBox(shot.px,shot.py,shot.x,shot.y,hurtbox(e),.1)})).filter(c=>c.t!==null).sort((a,b)=>a.t-b.t);
      for(const target of candidates)if(shot.wall===null||target.t<shot.wall){
        const kind=shot.kind||'reflect';if(this.hitEnemy(target.e,shot.px,kind,shot.id,shot.power)&&kind==='reflect'&&this.options.boon==='reflector')this.gain(15);
        shot.hitIds?.add(target.e.id);if(!shot.pierce){shot.remove=true;break;}shot.pierce--;
      }
    }
    this.projectiles=this.projectiles.filter(a=>!a.remove&&(a.owner==='enemy'||(a.wall===null&&!a.outside)));
  }
  damage(id,source,x,lethal=false) {
    const p=this.player;
    if(p.action?.kind==='dodge'&&p.action.t<=9) { this.defend(id,'dodge');return; }
    if(this.debugEnabled('invincible'))return;
    if(p.protection>0&&!lethal) return;
    if(p.barrier>0&&!lethal){p.barrier=0;this.emit('block',p.x,p.y+1);return;}
    p.impact={frame:this.frame,dir:p.x>=x?1:-1,kind:'hit',heavy:false};p.flashUntil=this.frame+6;
    p.guard=lethal?0:p.guard-1;p.protection=45;
    this.log.hits.push({frame:this.frame,source,attack:id,x});this.emit('hurt',p.x,p.y+1,source,'player');
    wallMove(p,p.x+(p.x<x?-.6:.6),.35,this.wall);p.vx=0;
    if(p.guard<=0) {
      this.phase='dead';this.deadDelay=9;this.buffer.clear();this.log.death={source,attack:id,frame:this.frame};this.emit('death',p.x,p.y+1,source,'player');
    } else this.begin('hurt');
  }
  resolveEnemyHits() {
    const p=this.player;
    for(const e of this.enemies) if(this.enemyActive(e)&&!this.defended.has(e.attackId)&&overlap(attackBox(e,e.kind==='boss'?e.move.range:ENEMY[e.kind].range),hurtbox(p,.35))&&segmentBox(e.x,e.y+.9,p.x,p.y+.9,this.wall)===null) this.damage(e.attackId,e.kind==='boss'?`${e.name} · ${e.move.name}`:`${ENEMY[e.kind].name} ${e.index+1}`,e.x);
    const b=this.boss;
    if(b?.alive&&b.state==='attack'&&b.move.kind==='doom'&&b.t>=b.move.start&&b.t<b.move.start+b.move.active&&!this.defended.has(b.attackId)){
      if(b.zones.some(x=>Math.abs(p.x-x)<1.55)&&p.y<9)this.damage(b.attackId,`${b.name} · 致命落雷`,b.x,true);
    }
    for(const a of this.projectiles) if(a.owner==='enemy'&&!a.remove) {
      if(this.defended.has(a.id)){a.remove=true;continue;}
      const t=segmentBox(a.px,a.py,a.x,a.y,hurtbox(p,.35),.1);
        if(t!==null&&(a.wall===null||t<a.wall)) {const shooter=this.enemies.find(e=>e.id===a.source);this.damage(a.id,this.boss?this.boss.name+' · 共鸣符箭':(ENEMY[shooter?.kind]?.name||'弩手')+' '+((shooter?.index??0)+1)+' · '+(a.visual==='spore'?'孢子弹':'弩箭'),a.px);a.remove=true;}
    }
    this.projectiles=this.projectiles.filter(a=>!a.remove&&a.wall===null&&!a.outside);
  }
  report() { return {version:'0.5.1',stage:this.options.room?'DEMO_BATTLE':'W0',spec:'2026-12-05 v0.1',debug:this.options.debug?{...this.options.debug}:null,history:this.history,current:{...this.log,seconds:this.combatFrames/60},attempts:this.attempt}; }
}


