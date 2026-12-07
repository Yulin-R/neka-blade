import { movesFor } from './weapons.js';
import { normalizePracticeOptions } from './practice.js';
export { MOVES } from './weapons.js';
export const HZ = 60;
export const PLATFORMS = [{ left: 7, right: 13, y: 3.5 }, { left: 16, right: 23, y: 6 }];
export const WALL = { left: 14, right: 15, bottom: 1, top: 3 };
export const ENEMY = {
  chaser: { name: '追击者', speed: 3.5, alert: 8, distance: 1.6, range: 1.9, start: 27, active: 6, end: 69, stun: 12 },
  archer: { name: '弩手', speed: 0, alert: 28, start: 36, active: 0, end: 84, stun: 18 },
  shield: { name: '盾卫', speed: 1.8, alert: 6, distance: 1.8, range: 2, start: 36, active: 6, end: 78, stun: 12 },
  boss: { name: '遗迹首领', speed: 2.4, alert:32, range:3.5, start:48, active:6, end:90, stun:0 },
};
export const BOSS_MOVES={
  cleave:{kind:'cleave',name:'碑刃下劈',start:48,active:6,end:96,range:3.5,lock:30},
  rush:{kind:'rush',name:'根须突进',start:42,active:16,end:98,range:2.5,lock:26},
  sigil:{kind:'sigil',name:'共鸣符箭',start:54,active:1,end:108,range:0,lock:36},
  doom:{kind:'doom',name:'致命落雷',start:90,active:6,end:144,range:0,lock:42},
};
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const approach = (n, to, delta) => n < to ? Math.min(to, n + delta) : Math.max(to, n - delta);
export const hitsForLevels = (d, w) => clamp(Math.ceil(1.2 ** (d - w)), 1, 3);
const body = (a, radius = .4) => ({ left: a.x - radius, right: a.x + radius, bottom: a.y, top: a.y + 1.8 });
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
    this.options = { dungeonLevel: 20, weaponLevel: 20, boon: 'base', training: 'all', weapon:'blade', autoRetry:true, ...options };
    this.practice=normalizePracticeOptions(this.options.practiceMode===true?options.practice:null);
    this.options.practice=this.practice;
    this.sequence = 0; this.attempt = 0; this.history = []; this.events = []; this.frame = 0; this.paused = false;
    this.reset();
  }
  id() { return `${this.attempt}:${++this.sequence}`; }
  emit(type, x = this.player.x, y = this.player.y + 1, text = '') {
    this.events.push({ type, x, y, text, frame: this.frame, id: this.id() });
    if (this.events.length > 160) this.events.shift();
  }
  reset(reason = 'start') {
    if (this.log) { this.log.outcome = reason; this.history.push(structuredClone(this.log)); }
    this.attempt++; this.phase = 'observe'; this.exitOpen = false; this.clearCount = 0; this.projectiles = [];
    this.moves=this.practiceMoves();this.retryReady=false;
    this.wall=this.options.room?.boss?{left:-4,right:-3,bottom:0,top:0}:WALL;
    this.platforms=this.options.room?.boss?[]:PLATFORMS;
    this.buffer = new Map(); this.previous ??= {}; this.defended = new Set(); this.hitstop = 0; this.deadDelay = 0;
    this.combatFrames = 0; this.enemyClock = 0; this.events = [];
    this.player = { x: 2, y: 1, vx: 0, vy: 0, dir: 1, grounded: true, coyote: 6, drop: 0, guard: 2, focus: 50, slow: 0, focusCd: 0, dodgeCd: 0, protection: 0, dodgeProtection:0, action: null, impact:null, flashUntil:0,weapon:this.options.weapon };
    this.practiceHits=new Set();
    const hp = hitsForLevels(this.options.dungeonLevel, this.options.weaponLevel);
    this.enemies = (this.options.room?.enemies||[
      ['chaser',8,1], ['chaser',25,1], ['archer',10.5,3.5], ['archer',20,6], ['shield',17,1], ['shield',28,1],
    ]).map(([kind,x,y,elite=false],i) => ({ id: `enemy-${i+1}`, index:i, kind, x,y,elite,dir:-1, hp,maxHp:hp, alive:this.options.training==='all'||this.options.training===kind, ai:true, state:'idle',t:0, stun:0, stunMax:0, flashUntil:0, turn:0, wait:0, aim:null, attackId:null, initial:i===2?30:i===3?66:0 }));
    this.boss=null;
    if(this.options.room?.boss){
      const final=this.options.room.boss===6,maxHp=this.practice.bossHp??(final?26:18);
      this.boss={id:'boss',index:0,kind:'boss',name:final?'古树王庭':'断碑守卫',final,x:24,y:1,dir:-1,hp:maxHp,maxHp,alive:true,ai:true,state:'idle',t:0,stun:0,stunMax:0,flashUntil:0,seals:0,cycle:0,attackId:null,move:null,zones:[]};
      this.enemies=[this.boss];
    }
    this.log = { attempt:this.attempt, config:{...this.options}, actions:{}, hits:[], kills:[], parries:{success:0,failed:0}, dodges:0, focuses:0, clearSeconds:null, death:null };
    if(reason==='death')this.emit('restart');
  }
  practiceMoves(){
    const moves=movesFor(this.options.weapon),frames=this.practice.parryFrames;
    if(frames===null)return moves;
    const parry={...moves.parry,active:frames===60?Infinity:frames};
    parry.end=frames===60?Infinity:Math.max(parry.end,parry.start+frames+6);
    return {...moves,parry};
  }
  setPracticeOptions(raw){
    const previous=this.practice;
    this.practice=normalizePracticeOptions(this.options.practiceMode===true?raw:null);
    this.options.practice=this.practice;this.moves=this.practiceMoves();
    const p=this.player,c=this.practice;
    if(p){
      if(c.dodgeFrames<60)p.dodgeProtection=0;
      if(c.protectionFrames<120)p.protection=Math.min(p.protection,c.protectionFrames);
      if(c.focusDuration<10)p.slow=Math.min(p.slow,Math.round(c.focusDuration*60));
      p.focusCd=Math.min(p.focusCd,Math.round(c.focusCooldown*60));
      if(p.action?.kind==='parry'&&p.action.t>=this.moves.parry.end)p.action=null;
    }
    const b=this.boss;
    if(b){
      const maxHp=c.bossHp??(b.final?26:18),delta=maxHp-b.maxHp;
      b.maxHp=maxHp;if(b.alive)b.hp=clamp(b.hp+delta,1,maxHp);
      if(!c.bossSkills.sigil)this.projectiles=this.projectiles.filter(s=>s.source!==b.id);
      if(b.state==='attack'){
        if(!c.bossSkills[b.move.kind]){b.state='idle';b.t=0;b.zones=[];b.move=null;}
        else b.move=this.bossMove(b.move.kind);
      }
      if(b.state==='exposed'){b.stun=Math.min(b.stun,c.coreDuration*60);b.stunMax=c.coreDuration*60;}
      if(b.seals>=c.resonanceCount&&b.state!=='exposed')this.openCore(b);
      if(previous.doomCount!==c.doomCount&&b.move?.kind==='doom'&&b.state==='attack')b.zones=this.doomZones(b.aim?.x??p.x);
    }
    return this.practice;
  }
  gain(n) { this.player.focus = Math.min(100, this.player.focus+n*this.practice.focusGain); }
  active(action = this.player.action) { const m = action && this.moves[action.kind]; return !!m && action.t >= m.start && action.t < m.start+m.active; }
  idle() { return !this.player.action; }
  begin(kind) {
    const p=this.player; p.action={kind,t:0,id:this.id(),dir:p.dir,hits:new Set(),success:false,combo:false};
    this.log.actions[kind]=(this.log.actions[kind]||0)+1;
    if(kind==='dodge') { p.dodgeCd=this.options.boon==='swift'?33:42;if(this.practice.dodgeFrames===60)p.dodgeProtection=Infinity;this.emit('dodge'); }
    if(kind==='parry') this.emit('parry-start');
  }
  capture(input) {
    for (const key of ['dodge','parry','focus','heavy','light','jump']) if (input[key] && !this.previous[key]) {
      if (key==='light' && this.player.action?.kind==='light1' && this.player.action.t>=this.moves.light1.end-9) this.player.action.combo=true;
      else this.buffer.set(key, this.frame+6);
    }
    this.previous={...input};
    for (const [key,expiry] of this.buffer) if (expiry<this.frame) this.buffer.delete(key);
  }
  inputs(input) {
    const p=this.player;
    if(p.action?.kind==='parry'&&this.practice.parryFrames===60&&[...this.buffer.keys()].some(k=>k!=='parry'))p.action=null;
    const a=p.action;
    for (const key of ['dodge','parry','focus','heavy','light','jump']) {
      if(!this.buffer.has(key)) continue;
      if(key==='dodge' && p.grounded && !p.dodgeCd && (!a || (this.moves[a.kind].cancel!==undefined && a.t>=this.moves[a.kind].cancel))) {
        if(input.move)p.dir=Math.sign(input.move);
        this.begin('dodge'); this.buffer.delete(key); break;
      }
      if(a) continue;
      if(key==='parry') { this.begin('parry'); this.buffer.delete(key); break; }
      if(key==='focus' && p.focus>=this.practice.focusCost && !p.focusCd) { p.focus-=this.practice.focusCost; p.slow=this.practice.focusDuration===10?Infinity:Math.round(this.practice.focusDuration*60); p.focusCd=Math.round(this.practice.focusCooldown*60); this.log.focuses++; this.emit('focus'); this.buffer.delete(key); break; }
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
    this.capture(input);
    if(this.phase==='dead') { if(--this.deadDelay<=0){if(this.options.autoRetry)this.reset('death');else this.retryReady=true;} return; }
    if(this.phase==='combat') this.combatFrames++;
    if(this.hitstop>0) { this.hitstop--; return; }
    this.frame++;
    const p=this.player;
    for(const key of ['slow','focusCd','dodgeCd','protection','drop']) if(p[key]>0) {p[key]--;if(key==='slow'&&!p.slow)this.emit('focus-end');}
    if(p.action) {
      const a=p.action; a.t++;
      // Keep an unlimited parry in its original readable guard pose. Another
      // action cancels it; a successful parry still finishes normally.
      if(a.kind==='parry'&&this.practice.parryFrames===60&&!a.success){
        const base=movesFor(this.options.weapon).parry;a.t=Math.min(a.t,base.start+base.active-1);
      }
      if(this.moves[a.kind].range&&a.t===this.moves[a.kind].start)this.emit('swing',p.x,p.y+1,a.kind);
      if(a.t>=(a.finish??this.moves[a.kind].end)) {
        if(a.kind==='parry'&&!a.success) { this.log.parries.failed++; this.emit('parry-fail'); }
        p.action=null; if(a.kind==='light1'&&a.combo) this.begin('light2');
      }
    }
    if(!p.action&&input.move)p.dir=Math.sign(input.move);
    this.inputs(input); this.movePlayer(input.move||0);
    if(this.phase==='observe' && p.x>=4) { this.phase='combat'; this.emit('encounter',16,10); }
    const rate=p.slow>0?this.practice.enemyTimeRate:1;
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
    if(move && (!a || (this.moves[a.kind].range&&a.t>=this.moves[a.kind].start+this.moves[a.kind].active))) p.dir=Math.sign(move);
    if(a?.kind==='dodge') p.vx=14*a.dir;
    else if(a?.kind==='heavy'&&this.active(a)&&this.moves.heavy.step)p.vx=this.moves.heavy.step*a.dir;
    else if(a?.kind==='hurt') p.vx=approach(p.vx,0,80/60);
    else {
      const factor=a?.kind==='heavy'?.2:a? .6:1;
      const target=move*7*factor;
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
    for(const e of this.enemies) if(e.alive && Math.abs(e.y-p.y)<1.7 && Math.abs(e.x-p.x)<.75) {
      const dir=p.x<e.x?-1:1; wallMove(p,e.x+dir*.75,.35,this.wall);
    }
  }
  rangedBusy() { return this.enemies.some(e=>e.alive&&e.kind==='archer'&&e.state==='attack'&&e.t<36)||this.projectiles.some(p=>p.owner==='enemy'); }
  meleeBusy() { return this.enemies.some(e=>e.alive&&e.kind!=='archer'&&e.state==='attack'&&e.t<ENEMY[e.kind].start+6); }
  updateEnemies(rate) {
    if(this.boss){this.updateBoss(rate);return;}
    const p=this.player, candidates=[];
    for(const e of this.enemies) {
      if(!e.alive||!e.ai) continue;
      const cfg=ENEMY[e.kind];
      if(e.stun>0) { e.stun=Math.max(0,e.stun-rate); e.state=e.stun?'stun':'idle'; continue; }
      if(e.state==='attack') {
        const previous=e.t; e.t+=rate;
        if(e.kind==='archer') {
          if(e.t<24) { e.aim={x:p.x,y:p.y+.9}; e.dir=p.x<e.x?-1:1; }
          if(previous<24 && e.t>=24) this.emit('aim-lock',e.x,e.y+1);
          if(previous<36 && e.t>=36) {
            const dx=e.aim.x-e.x,dy=e.aim.y-(e.y+1.1),len=Math.hypot(dx,dy);
            this.projectiles.push({id:e.attackId,source:e.id,owner:'enemy',x:e.x,y:e.y+1.1,vx:dx/len*12,vy:dy/len*12,life:150});
            this.emit('shot',e.x,e.y+1);
          }
        } else if(e.kind==='chaser' && e.t<cfg.start-9) e.dir=p.x<e.x?-1:1;
        if(e.t>=cfg.end) {e.state='idle';e.t=0;e.wait=0;}
        continue;
      }
      const dx=p.x-e.x,dy=Math.abs(p.y-e.y),dir=dx<0?-1:1;
      if(e.kind==='archer') {
        if(this.enemyClock>=e.initial && Math.hypot(dx,dy)<=28 && segmentBox(e.x,e.y+1.1,p.x,p.y+.9,this.wall)===null) candidates.push(e);
      } else if(dy<1.5 && Math.abs(dx)<=cfg.alert) {
        if(e.dir!==dir) {
          if(e.kind==='shield') {e.turn+=rate;if(e.turn>=12) {e.dir=dir;e.turn=0;} } else e.dir=dir;
        } else e.turn=0;
        if(Math.abs(dx)<=cfg.distance && e.dir===dir && segmentBox(e.x,e.y+.9,p.x,p.y+.9,this.wall)===null) candidates.push(e);
        else wallMove(e,e.x+e.dir*cfg.speed*(e.elite?1.25:1)*rate/60,.4,this.wall);
      }
    }
    for(const e of candidates) e.wait+=rate;
    candidates.sort((a,b)=>b.wait-a.wait||a.index-b.index);
    for(const e of candidates) {
      if(e.kind==='archer'?this.rangedBusy():this.meleeBusy()) continue;
      e.state='attack';e.t=0;e.attackId=this.id();e.aim={x:p.x,y:p.y+.9};
      this.emit('warning',e.x,e.y+2,e.kind);
    }
  }
  bossMove(kind){
    const base=BOSS_MOVES[kind];
    if(!base||this.practice.bossWarning===null)return base;
    const start=Math.round(this.practice.bossWarning*60);
    return {...base,start,lock:Math.max(1,Math.round(start*base.lock/base.start)),end:start+base.end-base.start};
  }
  doomZones(x){
    const count=this.practice.doomCount??(this.boss.final?2:1);
    if(this.practice.doomCount===null)return this.boss.final?[x,clamp(x+(x<16?5:-5),2,30)]:[x];
    const first=clamp(x,2,30),zones=[first];
    for(let distance=4;zones.length<count&&distance<=28;distance+=4){
      for(const offset of [distance,-distance]){const next=first+offset;if(next>=2&&next<=30&&zones.length<count)zones.push(next);}
    }
    return zones;
  }
  startBossMove(kind){
    if(!BOSS_MOVES[kind]||!this.practice.bossSkills[kind])return false;
    const b=this.boss,p=this.player;b.move=this.bossMove(kind);b.state='attack';b.t=0;b.attackId=this.id();b.dir=p.x<b.x?-1:1;
    b.aim={x:p.x,y:p.y+.9};b.zones=this.doomZones(p.x);
    this.emit(kind==='doom'?'lethal-warning':'warning',b.x,b.y+3,b.move.name);
    return true;
  }
  updateBoss(rate){
    const b=this.boss,p=this.player;if(!b.alive||!b.ai)return;
    if(b.state==='exposed'){b.stun=Math.max(0,b.stun-rate);if(!b.stun){b.seals=0;b.state='idle';b.t=0;this.emit('core-close',b.x,b.y+2);}return;}
    if(b.state==='idle'){
      b.t+=rate;b.dir=p.x<b.x?-1:1;
      if(Math.abs(p.x-b.x)>3)wallMove(b,b.x+b.dir*(b.final?3:2.4)*rate/60,.6,this.wall);
      if(b.t>=(b.final?36:54)*this.practice.bossInterval){const cycle=(b.final?['rush','sigil','cleave','doom']:['cleave','sigil','doom']).filter(kind=>this.practice.bossSkills[kind]);if(cycle.length)this.startBossMove(cycle[b.cycle++%cycle.length]);else b.t=0;}
      return;
    }
    const previous=b.t,m=b.move;b.t+=rate;
    if(b.t<m.lock){b.dir=p.x<b.x?-1:1;b.aim={x:p.x,y:p.y+.9};b.zones=this.doomZones(p.x);}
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
    b.seals=Math.min(this.practice.resonanceCount,b.seals+1);this.emit('resonance',b.x,b.y+2,`${b.seals} / ${this.practice.resonanceCount}`);
    if(b.seals===this.practice.resonanceCount)this.openCore(b);
  }
  openCore(b){
    b.state='exposed';b.t=0;b.stun=this.practice.coreDuration*60;b.stunMax=b.stun;this.emit('core-open',b.x,b.y+2);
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
    if(this.defended.has(id)) return false;this.defended.add(id);this.gain(15);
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
      shot.x=x;shot.y=y;shot.owner='player';shot.wall=null;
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
  enemyActive(e) { const cfg=e.kind==='boss'?e.move:ENEMY[e.kind];return !!cfg&&e.alive&&e.kind!=='archer'&&!['sigil','doom'].includes(e.move?.kind)&&e.state==='attack'&&e.t>=cfg.start&&e.t<cfg.start+cfg.active; }
  shielded(e) { return e.kind==='shield' && e.stun<=0 && !(e.state==='attack'&&e.t>=42); }
  stagger(e,frames) { e.stun=frames;e.stunMax=frames;e.state='stun';e.t=0; }
  hitEnemy(e,sourceX,kind,id) {
    if(!e.alive)return false;
    e.impact={frame:this.frame,dir:e.x>=sourceX?1:-1,kind:'hit',heavy:kind==='heavy'};
    if(this.shielded(e)&&(sourceX-e.x)*e.dir>=0) {
      e.impact.kind=kind==='heavy'?'break':'block';
      if(kind==='heavy') {this.stagger(e,(this.options.weapon==='glaive'?120:90)+(this.options.boon==='breaker'?18:0));this.emit('break',e.x,e.y+1.3);}
      else this.emit('block',e.x,e.y+1.2);
      return false;
    }
    if(e.kind==='boss'&&kind==='reflect')this.resonate(e);
    if(e.kind==='boss'&&e.state==='exposed'&&kind==='heavy'){e.hp=0;this.emit('execute',e.x,e.y+2);}
    else e.hp-=e.kind==='boss'&&kind==='heavy'?(this.options.weapon==='glaive'?3:2):1;
    e.flashUntil=this.frame+6;this.hitstop=2;this.emit('hit',e.x,e.y+1);
    if(e.hp<=0) {
      e.alive=false;e.state='dead';this.gain(10);this.log.kills.push({enemy:e.id,kind:e.kind,frame:this.frame,attack:id,method:kind});this.emit('kill',e.x,e.y+1);
    } else if(e.kind!=='boss')this.stagger(e,ENEMY[e.kind].stun);
    return true;
  }
  resolvePlayerAttack() {
    const p=this.player,a=p.action,m=a&&this.moves[a.kind];
    if(m?.range&&this.active(a)) {
      const box=attackBox({...p,dir:a.dir},m.range,m.low,m.high);
      for(const e of this.enemies) if(e.alive&&!a.hits.has(e.id)&&overlap(box,body(e))&&segmentBox(p.x,p.y+.9,e.x,e.y+.9,this.wall)===null) { a.hits.add(e.id);this.hitEnemy(e,p.x,a.kind,a.id); }
    }
    for(const shot of this.projectiles) if(shot.owner==='player'&&!shot.remove) {
      const candidates=this.enemies.filter(e=>e.alive).map(e=>({e,t:segmentBox(shot.px,shot.py,shot.x,shot.y,body(e),.1)})).filter(c=>c.t!==null).sort((a,b)=>a.t-b.t);
      const target=candidates[0];
      if(target&&(shot.wall===null||target.t<shot.wall)) {
        if(this.hitEnemy(target.e,shot.px,'reflect',shot.id)&&this.options.boon==='reflector') this.gain(15);shot.remove=true;
      }
    }
    this.projectiles=this.projectiles.filter(a=>!a.remove&&(a.owner==='enemy'||(a.wall===null&&!a.outside)));
  }
  damage(id,source,x,lethal=false) {
    const p=this.player;
    if(this.practice.invincible){
      if(this.practice.hitFeedback&&!this.practiceHits.has(id)){
        this.practiceHits.add(id);p.impact={frame:this.frame,dir:p.x>=x?1:-1,kind:'hit',heavy:false};p.flashUntil=this.frame+6;this.emit('hurt',p.x,p.y+1,`${source}（练习无敌）`);
      }
      return;
    }
    if(p.dodgeProtection>0||(p.action?.kind==='dodge'&&p.action.t<this.practice.dodgeFrames)) { this.defend(id,'dodge');return; }
    if(p.protection>0&&!lethal) return;
    const origin={x:p.x,y:p.y};
    p.impact={frame:this.frame,dir:p.x>=x?1:-1,kind:'hit',heavy:false};p.flashUntil=this.frame+6;
    p.guard=lethal?0:p.guard-1;p.protection=this.practice.protectionFrames===120?Infinity:this.practice.protectionFrames;
    this.log.hits.push({frame:this.frame,source,attack:id,x});this.emit('hurt',p.x,p.y+1,source);
    wallMove(p,p.x+(p.x<x?-.6:.6),.35,this.wall);p.vx=0;
    if(p.guard<=0) {
      if(this.practice.autoRevive){
        Object.assign(p,origin,{guard:2,focus:50,slow:0,focusCd:0,dodgeCd:0,vx:0,vy:0,action:null});
        this.defended.add(id);this.buffer.clear();this.retryReady=false;
        this.log.practiceRevives=(this.log.practiceRevives||0)+1;this.emit('revive',p.x,p.y+1,'练习 · 原地复活');return;
      }
      this.phase='dead';this.deadDelay=9;this.buffer.clear();this.log.death={source,attack:id,frame:this.frame};this.emit('death',p.x,p.y+1,source);
    } else this.begin('hurt');
  }
  resolveEnemyHits() {
    const p=this.player;
    for(const e of this.enemies) if(this.enemyActive(e)&&!this.defended.has(e.attackId)&&overlap(attackBox(e,e.kind==='boss'?e.move.range:ENEMY[e.kind].range),body(p,.35))&&segmentBox(e.x,e.y+.9,p.x,p.y+.9,this.wall)===null) this.damage(e.attackId,e.kind==='boss'?`${e.name} · ${e.move.name}`:`${ENEMY[e.kind].name} ${e.index+1}`,e.x);
    const b=this.boss;
    if(b?.alive&&b.state==='attack'&&b.move.kind==='doom'&&b.t>=b.move.start&&b.t<b.move.start+b.move.active&&!this.defended.has(b.attackId)){
      if(b.zones.some(x=>Math.abs(p.x-x)<1.55)&&p.y<9)this.damage(b.attackId,`${b.name} · 致命落雷`,b.x,true);
    }
    for(const a of this.projectiles) if(a.owner==='enemy'&&!a.remove) {
      const t=segmentBox(a.px,a.py,a.x,a.y,body(p,.35),.1);
        if(t!==null&&(a.wall===null||t<a.wall)) {this.damage(a.id,this.boss?`${this.boss.name} · 共鸣符箭`:`弩手 ${this.enemies.find(e=>e.id===a.source)?.index+1} · 弩箭`,a.px);a.remove=true;}
    }
    this.projectiles=this.projectiles.filter(a=>!a.remove&&a.wall===null&&!a.outside);
  }
  report() { return {version:'0.3.1',stage:this.options.room?'DEMO_BATTLE':'W0',spec:'2026-12-05 v0.1',history:this.history,current:{...this.log,seconds:this.combatFrames/60},attempts:this.attempt}; }
}


