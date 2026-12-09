import { SKILLS } from './characters.js';
import { WEAPONS } from './weapons.js';
import { QUALITIES,rounded } from './progression.js';

// Keep the full event ledger; only presentation chooses the strongest feedback.
export function feedbackEvents(events){
  const rank={hit:1,kill:2,hurt:1,death:2},winners=new Map();
  const key=e=>`${e.frame}:${e.subject??`${e.x},${e.y}`}:${['hurt','death'].includes(e.type)?'player':'enemy'}`;
  for(const e of events)if(rank[e.type]){const k=key(e),old=winners.get(k);if(!old||rank[e.type]>rank[old.type])winners.set(k,e);}
  return events.filter(e=>!rank[e.type]||winners.get(key(e))===e);
}

export function abilityState(g,kind){
  const p=g.player,slot=kind==='skill0'?0:kind==='skill1'?1:null;
  const id=slot===null?null:g.build.skills[slot],skill=SKILLS[id],cost=skill?g.skillCost(id):0;
  const frames=skill?Math.max(p.skillCds[id]||0,slot===0?p.focusCd:0):kind==='dodge'?p.dodgeCd:0;
  const total=skill?Math.round(skill.cooldown*g.build.cooldown):g.options.boon==='swift'?33:42;
  const state=(name,label)=>({state:name,label,cost,frames,progress:frames?1-frames/total:1});
  if(g.paused)return state('paused','已暂停');
  if(g.phase==='dead')return state('dead','势尽');
  if(frames>0)return state('cooldown',`${(frames/60).toFixed(1)}s`);
  if(skill&&p.focus<cost)return state('resource','专注不足');
  if(skill?.kind==='heal'&&p.guard>=p.maxGuard)return state('full','护势已满');
  const a=p.action,canCancel=kind==='dodge'&&a&&g.moves[a.kind].cancel!==undefined&&a.t>=g.moves[a.kind].cancel;
  if(a&&!canCancel)return state('busy','动作中');
  if((kind==='dodge'||kind==='heavy')&&!p.grounded)return state('airborne','需落地');
  return state('ready',skill?`${cost} 专注`:'就绪');
}

export function collectionChanges(before,after){
  const changes=[];
  for(const weapon of Object.keys(WEAPONS))for(const quality of Object.keys(QUALITIES)){
    const previous=before.collection[weapon][quality],points=after.collection[weapon][quality],added=rounded(points-previous);
    if(added<=0)continue;const count=Math.floor(points/100),remainder=rounded(points-count*100);
    changes.push({weapon,quality,added,points,count,remainder,remaining:rounded(100-remainder),unlocked:previous<100&&points>=100});
  }return changes;
}

export function roomBrief(g){
  const room=g.options.room,remaining=g.enemies.filter(e=>e.alive).length;
  const title=g.boss?g.boss.name:room?['','引入 · 观察敌阵','组合 · 选择路线','检验 · 连续破阵'][room.index]||'林间遭遇':'断桥哨站 · 训练';
  const optional=g.shrine?(g.shrine.used?'星泉已使用':'高台星泉可选，恢复护势与专注'):'沿平台接近或反弹弩箭';
  if(['clear','complete'].includes(g.phase))return {title,goal:'守卫已肃清 · 走入右侧出口',tip:g.shrine&&!g.shrine.used?'可选：先取高台星泉，再前往出口':'出口已开启，沿右侧继续前进'};
  if(g.phase==='dead')return {title,goal:'势尽 · 即将重置房间',tip:g.log.death?.source||'注意预警的方向与时机'};
  if(g.boss)return {title,goal:'读懂预警 · 削血或三共鸣处决',tip:WEAPONS[g.player.weapon].ranged?'远程削血；反弹或招架可打断首领':'招架 / 反弹三次，核心暴露时近身重斩'};
  const kinds=new Set(g.enemies.filter(e=>e.alive).map(e=>e.kind)),tips=[];
  if(kinds.has('boar'))tips.push('冲锋先锁方向，跳跃或闪避');
  if(kinds.has('shaman'))tips.push('散射借墙遮挡或反弹');
  if(kinds.has('lancer'))tips.push('长刺可绕背或招架');
  if(kinds.has('shield'))tips.push('盾卫重斩破盾或绕背');
  if(kinds.has('archer'))tips.push('弩箭锁定后再换位置');
  return {title,goal:g.phase==='observe'?'沿路标前进，观察高低两路':`击败遗迹守卫 ${g.enemies.length-remaining} / ${g.enemies.length}`,tip:(tips.slice(0,2).join('；')||optional)+(g.phase==='observe'&&g.shrine?' · 星泉支路可选':'')};
}
