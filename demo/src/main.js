import { Game, ENEMY, hitsForLevels } from './combat.js';
import { WEAPONS,WEAPON_GUIDES } from './weapons.js';
import { Session } from './session.js';
import { defaultProfile,loadProfile,failureRate } from './expedition.js';
import { FLOORS } from './levels.js';
import { MAPS,mapGeometry } from './maps.js';
import { Input } from './input.js';
import { Renderer } from './forest.js';
import { Audio } from './audio.js';
import { DEBUG_CONFIG } from './debug.js';
import { CHARACTERS,SKILLS,TALENTS,characterBuild } from './characters.js';
import { QUALITIES,collectionPoints,collectionCount,ownedQuality,learnTalent,resetTalents } from './progression.js';
import { abilityState,feedbackEvents,collectionChanges,roomBrief } from './presentation.js';
const $=id=>document.getElementById(id),canvas=$('game'),input=new Input(canvas),renderer=new Renderer(canvas),audio=new Audio();
const debugSettings={...DEBUG_CONFIG};
if(new URLSearchParams(location.search).get('debug')==='0')debugSettings.enabled=false;
const debugFields=[['dev-mode','enabled'],['dev-invincible','invincible'],['dev-focus','infiniteFocus'],['dev-cooldowns','noCooldowns'],['debug','showHitboxes']];
let game=new Game({debug:debugSettings}),session=null,profile=defaultProfile(),selectedWeapon='blade';
try{profile=loadProfile(localStorage.getItem('forestbound-collection-v1'));}catch{}
selectedWeapon=profile.loadout.weapon;let selectedCharacter=profile.loadout.character,selectedQuality=profile.loadout.quality;
let previewWeapon=selectedWeapon;
let started=false,helpReturn='menu',handled=new Set(),toastUntil=0,previousTime=0,accumulator=0;
let panelStage=null,savedSession=null,shownDeaths=0,previousMenu={};
const testMode=new URLSearchParams(location.search).has('test');
let manualClock=testMode,timedGame=game,timedAttempt=game.attempt,realSeconds=0,pausedSeconds=0;
const names={light1:'轻斩 · 一段',light2:'轻斩 · 二段',air:'空中斩',heavy:'破防重斩',dodge:'闪避',parry:'招架',hurt:'受击硬直'};
const phaseNames={observe:'观察',combat:'交战',dead:'势尽',clear:'清房',complete:'完成'};
const amount=n=>Number(n.toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2});
function toast(text,duration=1800){$('toast').textContent=text;$('toast').classList.add('show');toastUntil=performance.now()+duration;}
function focusCanvas(){input.clear();canvas.focus({preventScroll:true});audio.unlock();}
function refreshCollection(){
  const picker=$('weapon-select');
  picker.innerHTML=Object.entries(WEAPONS).map(([id,w])=>`<option value="${id}">${w.name} · ${collectionCount(profile,id)>0?'已解锁':'未解锁'}</option>`).join('');
  picker.value=previewWeapon;
  const weapon=WEAPONS[previewWeapon],guide=WEAPON_GUIDES[previewWeapon],moves=weapon.moves,owned=collectionCount(profile,previewWeapon)>0;
  const seconds=frames=>Number((frames/60).toFixed(2));
  $('weapon-role').textContent=weapon.description;
  $('weapon-light').textContent=`${guide.light} · 起手${seconds(moves.light1.start)}秒${weapon.ranged?'':` · 距离${moves.light1.range}／${moves.light2.range}`}`;
  $('weapon-heavy').textContent=`${guide.heavy} · 起手${seconds(moves.heavy.start)}秒 · 总时长${seconds(moves.heavy.end)}秒${weapon.ranged?'':` · 距离${moves.heavy.range}`}`;
  $('weapon-boss').textContent=guide.boss;
  const progress=Math.max(...Object.values(profile.collection[previewWeapon]));
  $('weapon-status').textContent=owned?`已装备：${QUALITIES[selectedQuality].name} · 伤害×${QUALITIES[selectedQuality].power}；品质可在营地切换。`:`未解锁 · 单一品质最高进度${amount(progress)}/100点；随机带出后可装备。`;
  $('weapon-status').classList.toggle('locked',!owned);
  $('start').disabled=!owned;$('training-start').disabled=!owned;
  $('collection-title').textContent=Object.keys(WEAPONS).map(w=>`${WEAPONS[w].name} ×${collectionCount(profile,w)}`).join(' · ');
  $('collection-progress').textContent=Object.keys(WEAPONS).map(w=>`${WEAPONS[w].name} ${amount(collectionPoints(profile,w))}点`).join(' / ');
  const c=profile.characters[selectedCharacter];$('loadout-summary').textContent=`${CHARACTERS[selectedCharacter].name} · ${QUALITIES[selectedQuality].name}${WEAPONS[selectedWeapon].name} · ${c.skills.map(s=>SKILLS[s].name).join(' / ')}`;
}
function saveCamp(){
  profile.loadout={character:selectedCharacter,weapon:selectedWeapon,quality:selectedQuality};
  try{localStorage.setItem('forestbound-collection-v1',JSON.stringify(profile));$('camp-save-status').textContent='整备已保存到本机浏览器。';}catch{$('camp-save-status').textContent='本机保存失败，配置仍在当前页面有效。';}
}
function renderCamp(){
  const config=profile.characters[selectedCharacter],c=CHARACTERS[selectedCharacter],build=characterBuild(selectedCharacter,config);
  $('character-picker').innerHTML=Object.entries(CHARACTERS).map(([id,c])=>`<button class="character-card ${id===selectedCharacter?'selected':''}" data-character="${id}" aria-pressed="${id===selectedCharacter}" style="--hero:${c.color}"><b>${c.name}</b><small>${c.title}</small></button>`).join('');
  $('character-passive').textContent=c.passive;renderer.drawCamp($('camp-scene'),selectedCharacter,selectedWeapon);
  for(let slot=0;slot<2;slot++){$(`skill-slot-${slot}`).innerHTML=c.skills.map(id=>`<option value="${id}">${SKILLS[id].name}</option>`).join('');$(`skill-slot-${slot}`).value=config.skills[slot];}
  $('skill-descriptions').innerHTML=c.skills.map(id=>{const s=SKILLS[id];return `<article class="skill-description ${config.skills.includes(id)?'equipped':''}"><b>${s.name} <small>${config.skills.includes(id)?'已铭刻':'备选'}</small></b><p>${s.description}</p><small>${Math.max(0,s.cost-build.costReduction)}专注 · ${(s.cooldown*build.cooldown/60).toFixed(1)}秒冷却</small></article>`;}).join('');
  $('talent-points').textContent=`可用 ${config.points} 点`;
  $('talent-tree').innerHTML=TALENTS.map(t=>{const learned=config.talents.includes(t.id),locked=!t.requires.every(r=>config.talents.includes(r));return `<button data-talent="${t.id}" class="talent ${learned?'learned':''}" style="--row:${t.row}" ${learned||locked||config.points<t.cost?'disabled':''}><small>${t.requires.length?`↑ ${t.requires.map(r=>TALENTS.find(t=>t.id===r).name).join(' + ')}`:'起点'}</small><b>${t.name} ${learned?'✓':`${t.cost}点`}</b><span>${t.description}</span></button>`;}).join('');
  $('camp-weapons').innerHTML=Object.entries(WEAPONS).map(([id,w])=>`<article class="armory-card ${id===selectedWeapon?'selected':''}"><b>${w.name}</b><p>${w.description}</p>${Object.entries(QUALITIES).map(([q,v])=>{const points=profile.collection[id][q],owned=ownedQuality(profile,id,q);return `<button data-weapon="${id}" data-quality="${q}" style="--quality:${v.color}" ${owned?'':'disabled'} class="quality-pick ${selectedWeapon===id&&selectedQuality===q?'equipped':''}">${v.name} ×${Math.floor(points/100)} <small>${amount(points%100)}/100${selectedWeapon===id&&selectedQuality===q?' · 已装备':''}</small></button>`;}).join('')}</article>`).join('');
  refreshCollection();
}
function openCamp(){if(started)return;$('menu').classList.add('hidden');$('camp-dialog').classList.remove('hidden');game.paused=true;renderCamp();$('camp-close').focus();input.clear();}
function closeCamp(){saveCamp();$('camp-dialog').classList.add('hidden');$('menu').classList.remove('hidden');game.paused=false;previewWeapon=selectedWeapon;refreshCollection();$('camp-open').focus();input.clear();}
let mapReturn=null,mapPaused=false;
function openMap(){
  if(!started){toast('出征后可查看远征地图');return;}
  mapReturn=[...document.querySelectorAll('.overlay')].find(el=>!el.classList.contains('hidden'))?.id||null;mapPaused=game.paused;
  if(mapReturn)$(mapReturn).classList.add('hidden');game.paused=true;input.clear();renderAtlas();$('map-dialog').classList.remove('hidden');$('map-close').focus();
}
function closeMap(){
  $('map-dialog').classList.add('hidden');if(mapReturn)$(mapReturn).classList.remove('hidden');game.paused=mapPaused;input.clear();accumulator=0;if(!game.paused)focusCanvas();
}
function renderAtlas(){
  const r=session?.run,layout=MAPS[game.options.room?.layout];
  $('atlas-summary').textContent=r?'第 '+r.floor+' 层 · '+(game.boss?'首领':('第 '+r.room+' 房'))+' · 剩余复起 '+r.revives+' · 未结算 '+amount(r.pendingTotal)+' 点':'单房训练 · 无永久奖励';
  $('atlas-route').innerHTML=FLOORS.map((floor,i)=>{
    const f=i+1,done=r&&f<r.floor,current=r&&f===r.floor;
    const rooms=[1,2,3].map(n=>{const clear=r?.claimedRooms.has('f'+f+'-r'+n),here=current&&!game.boss&&r.room===n&&!['node','checkpoint','result'].includes(r.stage);return '<span class="atlas-stop '+(clear?'done ':'')+(here?'current':'')+'">'+(clear?'✓':here?'●':n)+'</span>';}).join('<i>—</i>');
    return '<article class="atlas-floor '+(done?'done':current?'current':'future')+'"><b>'+f+' · '+floor.name+'</b><div>'+rooms+'<i>→</i><span class="atlas-stop '+(r?.claimedNodes.has(f)?'done':'')+'">抽取</span>'+(f===3||f===6?'<i>→</i><span class="atlas-stop '+(r?.claimedRooms.has('f'+f+'-boss')?'done':current&&game.boss?'current':'')+'">首领</span>':'')+'</div></article>';
  }).join('');
  $('atlas-room-name').textContent=game.boss?'首领圣所':layout?.name||'训练场';
  $('atlas-room').innerHTML=$('minimap').querySelector('svg').innerHTML.replace(/ id="[^"]*"/g,'');
  const tips={chaser:'追击者：快斩打断或迎面招架。',shield:'盾卫：重斩破盾、绕背或招架。',archer:'弩手：虚线追踪、实线锁定，可反弹。',lancer:'棘枪卫：远刺提前锁向，绕背或招架。',boar:'苔甲兽：蓄势后直线冲锋，跳跃、闪避或招架。',shaman:'孢灯术士：三向慢弹，借墙挡弹或反弹。',boss:'首领：读预警，招架 / 反弹三共鸣后处决。'};
  $('atlas-enemies').textContent=[...new Set(game.enemies.map(e=>e.kind))].map(k=>tips[k]).join(' ');
}
$('map-button').onclick=()=>{if(!$('map-dialog').classList.contains('hidden'))closeMap();else openMap();};$('map-close').onclick=closeMap;
function begin(training=false){
  if(!ownedQuality(profile,previewWeapon,selectedQuality)||previewWeapon!==selectedWeapon){toast('先带出对应武器收藏，达到100点后可装备');return;}
  const loadout={weapon:selectedWeapon,quality:selectedQuality,character:selectedCharacter,characterConfig:profile.characters[selectedCharacter],debug:debugSettings};
  session=training?null:new Session({...loadout,difficulty:$('difficulty').value,profile});
  game=session?session.game:new Game(loadout);panelStage=null;shownDeaths=0;handled.clear();
  started=true;game.paused=false;$('menu').classList.add('hidden');document.querySelector('.stage').classList.remove('menu-open');
  $('apply').classList.toggle('hidden',!training);$('training-camp').classList.toggle('hidden',!training);
  for(const id of ['dungeon-level','weapon-level','boon','training'])$(id).disabled=!training;
  $('retry-button').innerHTML=training?'<kbd>R</kbd> 重开':'<kbd>R</kbd> 复起（计死亡）';
  $('pause-description').textContent=training?'战斗已暂停。调整配置会开始新的一轮。':'出征武器、等级与构筑已锁定。R 主动重试同样计死亡并消耗复起。';
  renderer.updatePortrait(selectedCharacter);focusCanvas();syncSession();toast(training?'单房训练 · 无限重试，不发永久奖励':'第 1 层 · 三房后抽取武器；整备点可撤离',2800);
}
function toCamp(){
  started=false;session=null;game=new Game({debug:debugSettings});handled.clear();panelStage=null;
  for(const id of ['pause-dialog','help-dialog','node-dialog','result-dialog','map-dialog'])$(id).classList.add('hidden');
  $('menu').classList.remove('hidden');document.querySelector('.stage').classList.add('menu-open');input.clear();refreshCollection();$('start').focus();
}
function pause(show=true){
  if(!started||session&&['node','checkpoint','result'].includes(session.run.stage))return;
  game.paused=show;$('pause-dialog').classList.toggle('hidden',!show);$('help-dialog').classList.add('hidden');
  input.clear();accumulator=0;
  if(show){$('recent-log').textContent=recentLog();$('resume').focus();}else focusCanvas();
}
function showHelp(){
  if(!$('map-dialog').classList.contains('hidden'))closeMap();
  helpReturn=!$('camp-dialog').classList.contains('hidden')?'camp':!started?'menu':!$('node-dialog').classList.contains('hidden')?'node':!$('result-dialog').classList.contains('hidden')?'result':game.paused?'pause':'play';
  game.paused=true;for(const id of ['pause-dialog','node-dialog','result-dialog','camp-dialog'])$(id).classList.add('hidden');
  $('help-dialog').classList.remove('hidden');input.clear();$('close-help').focus();
}
function closeHelp(){
  $('help-dialog').classList.add('hidden');
  if(helpReturn==='node'||helpReturn==='result'||helpReturn==='camp')$(`${helpReturn}-dialog`).classList.remove('hidden');
  else if(helpReturn==='pause')pause(true);else if(helpReturn==='play')pause(false);else game.paused=false;
}
function retry(){
  if(session){if(!['combat','boss'].includes(session.run.stage))return;session.retry();game=session.game;syncSession();if(session.run.stage!=='result')focusCanvas();}
  else {game.reset('manual-retry');handled.clear();input.clear();toast('房间已重置 · 护势与专注恢复');}
}
function recentLog(){
  const all=[...game.history,game.log],last=all.flatMap(l=>l.hits.map(h=>`第${l.attempt}次：${h.source} [${h.attack}]`));
  return last.length?`最近受击：${last.slice(-3).join(' / ')}`:'暂无受击。按 Tab 查看动作与敌人应对。';
}
function refreshHint(){
  const d=Number($('dungeon-level').value)||20,w=Number($('weapon-level').value)||20;
  $('config-hint').textContent=`普通敌人本体：${hitsForLevels(d,w)} 次有效命中 · 盾卫需先创造窗口`;
}
function riskText(run){
  if(run.difficulty==='hard')return `高难：继续不会结算。每次死亡都清空当时全部未结算武器进度（当前 ${amount(run.pendingTotal)} 点），包括可复起的死亡。已带出的收藏不受影响。剩余复起 ${run.revives} 次。`;
  const next=run.stage==='checkpoint'?4:run.floor===3||run.floor===6?run.floor:run.floor+1;
  const forfeited=run.pending.filter(r=>r.floor>=next).reduce((n,r)=>n+r.amount,0),eligible=run.pendingTotal-forfeited,rate=failureRate(next),kept=Math.round(eligible*(1-rate)*100)/100;
  return `继续不会结算。若在第 ${next} 层最终失败：${forfeited?`该层 ${amount(forfeited)} 点不带出；`:''}此前 ${amount(eligible)} 点扣 ${rate*100}%，保留 ${amount(kept)} 点。普通可复起死亡不扣奖励；剩余复起 ${run.revives} 次。`;
}
function showNode(){
  const r=session.run,checkpoint=r.stage==='checkpoint',floor=FLOORS[r.floor-1];
  $('node-title').textContent=checkpoint?'断碑之后 · 仍可归来':`第 ${r.floor} 层 · ${floor.name}整备点`;
  const loot=r.pending.find(item=>item.floor===r.floor),q=loot&&QUALITIES[loot.quality];
  $('node-flavor').textContent=checkpoint?'断碑守卫已倒下。第 4 层以后，守阵将更加密集。':'守卫留下了一份武器收藏。带回守望营地，下一趟便可使用。';
  $('node-reward').textContent=checkpoint?'首领已击败 · 本层进度继续保持未结算':loot?`本层抽取：${q.name} · ${WEAPONS[loot.weapon].name} +100点`:'本层奖励已在高难死亡中丢失';$('node-reward').style.color=q?.color||'';
  $('node-loot').classList.toggle('hidden',checkpoint||!loot);if(loot){$('node-loot').style.setProperty('--quality',q.color);$('node-loot').innerHTML=`<span class="loot-icon">${{blade:'╱',glaive:'⚔',bow:'➶',staff:'✦',rapier:'➝',hammer:'⚒'}[loot.weapon]}</span><div><small>${q.name} · 随机武器收藏</small><b>${WEAPONS[loot.weapon].name}</b><span>${WEAPONS[loot.weapon].description}</span></div><strong>+1<small>100 点 · 尚未带出</small></strong>`;}
  $('node-total').textContent=`未结算合计 ${amount(r.pendingTotal)} 点`;
  $('node-progress').textContent=loot?(()=>{const points=profile.collection[loot.weapon][loot.quality],pending=r.pending.filter(i=>i.weapon===loot.weapon&&i.quality===loot.quality).reduce((n,i)=>n+i.amount,0),total=points+pending;return `若全额带出：${q.name}${WEAPONS[loot.weapon].name} ${amount(points)} → ${amount(total)} 点 · ${points<100&&total>=100?'可在营地新解锁':`入藏共 ${Math.floor(total/100)} 件`}。继续深入不会自动结算。`;})():'继续深入不会自动结算；已有收藏不受本趟损失影响。';
  $('node-total').title=r.pending.map(item=>`${QUALITIES[item.quality].name}${WEAPONS[item.weapon].name} ${amount(item.amount)}`).join(' / ');
  $('build-picker').classList.toggle('hidden',checkpoint);
  const checked=document.querySelector(`input[name=build][value=${r.build==='base'?'swift':r.build}]`);if(checked)checked.checked=true;
  $('node-risk').textContent=riskText(r);$('withdraw').classList.toggle('hidden',r.floor===6);
  $('continue-run').innerHTML=checkpoint?'进入第 4 层 <span>→</span>':r.floor===3?'挑战断碑守卫 <span>→</span>':r.floor===6?'挑战古树王庭 <span>→</span>':'继续深入 <span>→</span>';
  $('node-dialog').classList.remove('hidden');input.clear();(r.floor===6?$('continue-run'):$('withdraw')).focus();
}
function showResult(){
  const r=session.run,res=r.result;profile=structuredClone(r.profile);let saved=true;
  const changes=collectionChanges(session.entryProfile,r.profile);
  if(savedSession!==session){try{localStorage.setItem('forestbound-collection-v1',JSON.stringify(profile));}catch{saved=false;}savedSession=session;}
  $('result-title').textContent={victory:'王庭静息 · 远征完成',withdraw:'平安归来 · 全额带出',failure:'远征止步 · 收获结算'}[res.outcome];
  $('result-summary').textContent=`${r.difficulty==='hard'?'高难':'普通'} · ${CHARACTERS[r.character].name} · ${QUALITIES[r.quality].name}${WEAPONS[r.weapon].name} · 第 ${res.floor} 层 · 清理 ${res.rooms} 个战斗房 · 死亡 ${res.deaths} 次`;
  $('result-stats').innerHTML=`<div><span>本次带出</span><b>+${amount(res.kept)}</b><small>武器收藏进度</small></div><div><span>结算损失</span><b>${amount(res.lost)}</b><small>含失败层不发放 ${amount(res.forfeited)}</small></div><div><span>高难死亡已丢失</span><b>${amount(res.deathLoss)}</b><small>已结算收藏始终保留</small></div>`;
  $('result-rule').textContent=res.outcome==='failure'?`${r.deaths.at(-1)?.source||'势尽'}。${r.difficulty==='hard'?'高难每次死亡按100%丢失当时全部未结算奖励。':`第 ${res.floor} 层最终失败扣除率 ${res.rate*100}%；此前有效奖励 ${amount(res.eligible)} 点，扣除 ${amount(res.eligible-res.kept)} 点，保留 ${amount(res.kept)} 点。`}本次临时构筑已清除。`:'当前未结算奖励已全额转为永久收藏，本次临时构筑已清除。';
  $('result-collection').textContent=`${changes.map(item=>`${QUALITIES[item.quality].name}${WEAPONS[item.weapon].name} +${amount(item.added)}点`).join('；')||'本次没有武器带出'}。${CHARACTERS[r.character].name}天赋点 +${res.talentPoints}。回守望营地配置。${saved?'已保存在本机浏览器。':'本机保存失败，请导出记录；当前页面仍保留收藏。'}`;
  $('result-unlocks').innerHTML=changes.map(c=>`<article class="collection-gain" style="--quality:${QUALITIES[c.quality].color}"><span class="gain-kind">${c.unlocked?'✦ 新解锁':c.count?'✓ 重复收藏':'◇ 收集中'}</span><b>${QUALITIES[c.quality].name} · ${WEAPONS[c.weapon].name}</b><strong>+${amount(c.added)} 点</strong><small>${c.count?`已入藏 ×${c.count} · `:''}${c.remainder?`下一件 ${amount(c.remainder)} / 100 · 还差 ${amount(c.remaining)} 点`:'下一件 0 / 100'}${c.unlocked?' · 下趟可装备':''}</small><div class="collection-track"><i style="width:${c.remainder}%"></i></div></article>`).join('');
  const pace=session.report().pace.seconds;
  $('result-pace').textContent=`本趟用时 · 战斗 ${amount(pace.combat+pace.boss)}s · 探索/过门 ${amount(pace.exploration+pace.exit)}s · 整备 ${amount(pace.preparation)}s · 地图 ${amount(pace.map)}s · 重试 ${amount(pace.retry)}s（暂停另记）`;
  $('result-dialog').classList.remove('hidden');$('back-title').focus();input.clear();refreshCollection();
}
function syncSession(){
  if(!session)return;if(game!==session.game){game=session.game;handled.clear();}
  const r=session.run;
  if(r.deaths.length>shownDeaths){shownDeaths=r.deaths.length;handled.clear();toast(`势尽 · ${r.deaths.at(-1).source} · ${r.stage==='result'?'复起耗尽':`已复起，剩余 ${r.revives} 次`}${r.difficulty==='hard'?' · 未结算奖励已清空':''}`,3200);}
  if(panelStage!==r.stage){panelStage=r.stage;for(const id of ['node-dialog','result-dialog'])$(id).classList.add('hidden');
    if(['node','checkpoint','result'].includes(r.stage)){game.paused=true;$('pause-dialog').classList.add('hidden');if(r.stage==='result')showResult();else showNode();}}
}
function continueRun(){
  if(!session)return;const r=session.run;
  if(r.stage==='checkpoint')session.continue();else session.choose(document.querySelector('input[name=build]:checked').value,'continue');
  syncSession();if(['combat','boss'].includes(r.stage)){focusCanvas();toast(r.stage==='boss'?'首领：招架 / 反弹三次 → 核心暴露时重斩处决':'新房间 · 护势、专注与冷却恢复',2500);}
}
function exportReport(){
  const report={...(session?session.report():game.report()),environment:{userAgent:navigator.userAgent,gamepad:input.padName||null,input:input.device},playtest:{testers:[],note:'自动记录仅供诊断；操作理解、受击归因和路线需由真实试玩者补充。'}};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`forestbound-${session?'expedition':`attempts-${game.attempt}`}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('试玩记录已导出');
}
$('start').onclick=()=>begin();$('training-start').onclick=()=>begin(true);$('back-title').onclick=toCamp;$('training-camp').onclick=toCamp;
$('continue-run').onclick=continueRun;$('withdraw').onclick=()=>{session.withdraw();syncSession();};
$('weapon-select').onchange=e=>{
  previewWeapon=e.target.value;
  if(collectionCount(profile,previewWeapon)>0){
    if(selectedWeapon!==previewWeapon)selectedQuality=Object.keys(QUALITIES).reverse().find(q=>ownedQuality(profile,previewWeapon,q));
    selectedWeapon=previewWeapon;saveCamp();
  }
  refreshCollection();
};
$('camp-open').onclick=openCamp;$('camp-close').onclick=closeCamp;
$('character-picker').onclick=e=>{const button=e.target.closest('[data-character]');if(!button)return;selectedCharacter=button.dataset.character;saveCamp();renderCamp();};
for(let slot=0;slot<2;slot++)$(`skill-slot-${slot}`).onchange=e=>{const skills=profile.characters[selectedCharacter].skills,id=e.target.value;if(skills[1-slot]===id)skills[1-slot]=skills[slot];skills[slot]=id;saveCamp();renderCamp();};
$('talent-tree').onclick=e=>{const button=e.target.closest('[data-talent]');if(button&&learnTalent(profile,selectedCharacter,button.dataset.talent)){saveCamp();renderCamp();}};
$('talent-reset').onclick=()=>{resetTalents(profile,selectedCharacter);saveCamp();renderCamp();};
$('camp-weapons').onclick=e=>{const button=e.target.closest('[data-weapon]');if(!button||button.disabled)return;selectedWeapon=button.dataset.weapon;previewWeapon=selectedWeapon;selectedQuality=button.dataset.quality;saveCamp();renderCamp();};
$('difficulty').onchange=()=>{$('departure-risk').textContent=$('difficulty').value==='hard'?'高难：每次死亡清空全部未结算奖励，复起时也会丢失。':'普通：复起不扣奖励；最终失败按失败层扣除此前收获。';};
$('pause-button').onclick=()=>{if(!$('map-dialog').classList.contains('hidden'))closeMap();else pause(!game.paused);};$('resume').onclick=()=>pause(false);
for(const id of ['help-button','menu-help','show-help'])$(id).onclick=showHelp;
$('close-help').onclick=closeHelp;$('retry-button').onclick=()=>{if(started){retry();pause(false);}};
for(const id of ['dungeon-level','weapon-level'])$(id).oninput=refreshHint;
$('apply').onclick=()=>{if(session)return;const levels={};for(const [id,key] of [['dungeon-level','dungeonLevel'],['weapon-level','weaponLevel']]){const n=Number($(id).value);if(!Number.isInteger(n)||n<1||n>99){toast('等级请输入 1–99 的整数');$(id).focus();return;}levels[key]=n;}Object.assign(game.options,levels);game.options.boon=$('boon').value;game.options.training=$('training').value;retry();pause(false);};
$('sound').onchange=e=>audio.enabled=e.target.checked;$('shake').onchange=e=>renderer.shake=e.target.checked;
function syncDebugControls(){
  game.syncDebug();renderer.debug=debugSettings.enabled&&debugSettings.showHitboxes;
  for(const [id,key]of debugFields){$(id).checked=debugSettings[key];$(id).disabled=key!=='enabled'&&!debugSettings.enabled;}
  $('debug-panel').classList.toggle('hidden',!renderer.debug);
  $('debug-mode-badge').classList.toggle('hidden',!debugSettings.enabled);
  const active=[['invincible','无敌'],['infiniteFocus','无限专注'],['noCooldowns','无冷却']].filter(([key])=>debugSettings[key]).map(([,label])=>label);
  $('debug-mode-badge').textContent=`DEBUG · ${active.join(' · ')||'辅助已关闭'}`;
}
for(const [id,key]of debugFields)$(id).onchange=e=>{debugSettings[key]=e.target.checked;syncDebugControls();};
$('export').onclick=exportReport;$('result-export').onclick=exportReport;
function events(){
  const pending=game.events.filter(e=>!handled.has(e.id));for(const e of feedbackEvents(pending))audio.play(e.type);
  for(const e of pending){handled.add(e.id);
    if(e.type==='shrine')toast('星泉祈愿 · 护势 +1 / 专注 +40 · 本房已使用',2500);
    if(e.type==='hurt')toast(`护势破损 · ${e.text}`,2200);
    if(e.type==='death'&&!session){$('death-source').textContent=e.text;toast(`势尽 · ${e.text} · 已自动重开`,3000);}
    if(e.type==='focus')toast('敌方时间 × 0.4',1000);if(e.type==='focus-end')toast('敌方时间恢复',1000);
    if(e.type==='skill')toast(`${SKILLS[e.text].name} · ${SKILLS[e.text].description}`,1500);
    if(e.type==='clear')toast('守卫已击败 · 前往右侧传送门',2200);
    if(e.type==='core-open')toast(WEAPONS[game.player.weapon].ranged?'核心暴露 · 继续远程削血压制':'三次共鸣 · 核心暴露！用重斩处决',2500);if(e.type==='execute')toast('共鸣处决',2000);}
}
function updateHud(){
  const p=game.player,r=session?.run,remaining=game.enemies.filter(e=>e.alive).length,floor=r&&FLOORS[r.floor-1];
  const brief=roomBrief(game);
  document.querySelector('.status').classList.toggle('hidden',!debugSettings.enabled);document.querySelector('.level-info').classList.toggle('hidden',!debugSettings.enabled);
  document.querySelector('.mission h2').textContent=brief.title;$('room-tip').textContent=brief.tip;
  $('expedition-strip').classList.toggle('hidden',!r);$('world-caption').classList.toggle('hidden',!!game.boss);
  $('chapter-number').textContent=r?`${r.floor}-${game.boss?'首领':r.room}`:started?'训练':'六层';$('chapter-name').textContent=floor?.name||'雾林遗迹';
  $('map-name').textContent=floor?.name||'雾林遗迹';$('map-stage').textContent=r?`${r.floor}-${game.boss?'B':r.room}`:'训练';
  $('quest-label').textContent=r?`QUEST · ${r.floor}-${game.boss?'B':r.room}`:'QUEST · W0';
  $('world-caption').firstChild.textContent=floor?.name||'青翠边境';
  $('world-caption').lastElementChild.textContent=r?['浅色遗迹 · 林间起点','藤蔓吊桥 · 高低双路','古碑残柱 · 圣所守阵','月色长廊 · 反弹破阵','琥珀晶簇 · 精英密阵','巨树根心 · 王庭终点'][r.floor-1]:'FOREST RUINS';
  document.querySelector('.vital-title small').textContent=WEAPONS[p.weapon].name;
  if(r){$('route-label').textContent=`${r.floor}层 · ${game.boss?'首领房':`房间 ${r.room}/3 → 整备`}`;$('revives-value').textContent=r.revives;$('pending-value').textContent=amount(r.pendingTotal);$('settled-value').textContent=`共${Object.keys(WEAPONS).reduce((n,w)=>n+collectionCount(profile,w),0)}件`;}
  $('character-name').textContent=CHARACTERS[p.character].name;$('guard-text').textContent=`护势 ${p.guard} / ${p.maxGuard}${p.barrier?' · 屏障':''}`;
  if($('guard-slots').children.length!==p.maxGuard)$('guard-slots').innerHTML=Array.from({length:p.maxGuard},(_,n)=>`<i id="guard-${n+1}"></i>`).join('');
  for(let n=1;n<=p.maxGuard;n++)$(`guard-${n}`).classList.toggle('lost',p.guard<n);
  $('focus-value').textContent=p.focus;$('focus-fill').style.width=`${p.focus}%`;$('phase').textContent=phaseNames[game.phase];$('remaining').textContent=String(remaining).padStart(2,'0');
  $('objective').textContent=game.phase==='complete'&&!r?'训练完成 · R 再次挑战':brief.goal;
  if(game.boss&&game.phase==='combat')$('objective').textContent='读懂预警 · 削血或三共鸣处决';
  if(game.options.training!=='all'&&game.phase!=='dead')$('objective').textContent=`训练 · ${ENEMY[game.options.training].name}（非标准遭遇）`;
  const t=game.log.realSeconds??game.combatFrames/60;$('timer').textContent=`${String(Math.floor(t/60)).padStart(2,'0')}:${(t%60).toFixed(1).padStart(4,'0')}`;
  $('enemy-dots').innerHTML=game.enemies.map(e=>`<i class="${e.alive?'':'dead'}"></i>`).join('');
  $('map-player').setAttribute('cx',p.x*10);$('map-player').setAttribute('cy',180-(p.y+.9)*10);
  $('map-geometry').setAttribute('d',mapGeometry(game));
  $('map-shrine').innerHTML=game.shrine?'<path d="M'+game.shrine.x*10+' '+(180-game.shrine.y*10-13)+'l5 6-5 6-5-6Z" fill="'+(game.shrine.used?'#678d8c':'#baf5e1')+'"/>':'';
  $('map-enemies').innerHTML=game.enemies.filter(e=>e.alive).map(e=>`<rect x="${e.x*10-2}" y="${180-(e.y+.9)*10-2}" width="4" height="4" fill="#f7c590"/>`).join('');
  $('action-state').textContent=p.action?(WEAPONS[p.weapon].ranged?({light1:'普通射击',light2:'连续射击',air:'空中射击',heavy:'蓄力射击'}[p.action.kind]||names[p.action.kind]):p.action.kind==='heavy'?(p.weapon==='rapier'?'贯穿直刺':p.weapon==='glaive'?'踏步重劈':p.weapon==='hammer'?'碎盾重砸':names.heavy):names[p.action.kind]):p.castTime?'施展战技':p.grounded?Math.abs(p.vx)>.1?'移动':'待机':'腾空';
  $('attempt').textContent=r?`${{base:'基础',swift:'迅步',breaker:'破阵',reflector:'返照'}[r.build]} · 锁定武器`:`尝试 ${String(game.attempt).padStart(2,'0')}`;
  for(const [kind,id,label] of [['light','light-ability'],['heavy','heavy-ability'],['dodge','dodge-ability','dodge-cd'],['parry','parry-ability','parry-state'],['skill0','focus-ability','focus-cd'],['skill1','second-ability','skill2-cd']]){const state=abilityState(game,kind),el=$(id);el.dataset.state=state.state;el.style.setProperty('--recharge',`${Math.max(0,state.progress)*100}%`);el.title=`${state.label}${state.cost?` · 消耗 ${state.cost} 专注`:''}`;el.classList.toggle('unready',state.state!=='ready');if(label)$(label).textContent=state.label;}
  for(let slot=0;slot<2;slot++)$(`skill${slot+1}-name`).textContent=SKILLS[game.build.skills[slot]].name;
  const ranged=WEAPONS[p.weapon].ranged;document.querySelector('.sword-icon').nextElementSibling.innerHTML=`${ranged?'射击':p.weapon==='hammer'?'轻砸':'轻斩'}<small>左键</small>`;document.querySelector('.heavy-icon').nextElementSibling.innerHTML=`${ranged?'蓄力':p.weapon==='rapier'?'直刺':p.weapon==='hammer'?'重砸':'重斩'}<small>右键</small>`;
  $('focus-border').classList.toggle('active',p.slow>0);
  $('focus-border').firstElementChild.textContent='时流减缓 · ENEMY TIME × 0.4';
  $('d-level').textContent=game.options.dungeonLevel;$('w-level').textContent=game.options.weaponLevel;
  $('device').textContent=input.padName?`${input.device} · 手柄已连接`:'键鼠已就绪';
  $('death-flash').classList.toggle('show',game.phase==='dead'&&r?.stage!=='result');if(game.phase==='dead')$('death-source').textContent=game.log.death?.source||'';
  const cleared=game.phase==='clear'||game.phase==='complete';$('clear-card').classList.toggle('show',cleared);
  if(cleared){$('clear-detail').textContent=`用时 ${(game.log.realClearSeconds??game.log.clearSeconds??0).toFixed(2)} 秒 · 受击 ${game.log.hits.length} 次 · 招架 ${game.log.parries.success} 次`;$('clear-card').querySelector('h2').textContent=game.phase==='complete'&&!r?'关卡完成！':'遗迹入口已开启';}
  $('exit-hint').textContent=r?'走入右侧传送门 · 进入下一房间或整备点':'前往右侧传送门结束本关 · R 再试一次';
  const b=game.boss;$('boss-hud').classList.toggle('hidden',!b?.alive);
  if(b?.alive){$('boss-name').textContent=b.name;$('boss-life').textContent=`${Math.max(0,b.hp)} / ${b.maxHp} · 共鸣 ${b.seals} / 3`;$('boss-fill').style.width=`${Math.max(0,b.hp/b.maxHp*100)}%`;
    $('boss-instruction').textContent=b.state==='exposed'?`核心暴露 ${(b.stun/60).toFixed(1)}s · ${ranged?'远程继续削血':'近身重斩处决'}`:b.state==='attack'?`${b.move.name} · ${b.move.kind==='doom'?'离开红区，或在落雷时闪避':b.move.kind==='sigil'?'符箭可反弹':'可招架，或闪避绕背'}`:ranged?'远程削血 · 招架或反弹可打断首领':'招架或反弹累积三次共鸣 → 核心暴露时重斩';}
  if(renderer.debug){const a=p.action;$('debug-panel').textContent=`FRAME ${game.frame} · ${game.phase} | x ${p.x.toFixed(2)} y ${p.y.toFixed(2)} | ${a?`${a.kind} ${a.t}/${game.moves[a.kind].end}`:'idle'} | 敌时 ×${p.slow?.4:1} | ${game.options.weapon} · ${game.options.boon}`;}
}
function step(controls){if(session){session.tick(controls);syncSession();}else game.tick(controls);}
function draw(){renderer.draw(game);updateHud();events();if(performance.now()>toastUntil)$('toast').classList.remove('show');}
function navigateMenus(){
  const m=input.menu||{},overlay=[...document.querySelectorAll('.overlay')].find(el=>!el.classList.contains('hidden'));
  if(overlay){const els=[...overlay.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length);
    const direction=(m.down&&!previousMenu.down||m.right&&!previousMenu.right)?1:(m.up&&!previousMenu.up||m.left&&!previousMenu.left)?-1:0;
    if(direction&&els.length){const current=els.indexOf(document.activeElement);els[(current+direction+els.length)%els.length].focus();}
    if(m.confirm&&!previousMenu.confirm){const el=overlay.contains(document.activeElement)?document.activeElement:els[0];if(el instanceof HTMLSelectElement){el.selectedIndex=(el.selectedIndex+1)%el.options.length;el.dispatchEvent(new Event('change'));}else el?.click();}
    if(m.back&&!previousMenu.back){if(overlay.id==='help-dialog')closeHelp();else if(overlay.id==='pause-dialog')pause(false);else if(overlay.id==='camp-dialog')closeCamp();else if(overlay.id==='map-dialog')closeMap();}}previousMenu={...m};
}
function loop(time){
  const controls=input.read();navigateMenus();
  if(input.map){input.map=false;if(!$('map-dialog').classList.contains('hidden'))closeMap();else openMap();}
  if(input.pause){input.pause=false;if(!$('map-dialog').classList.contains('hidden'))closeMap();else if(!$('camp-dialog').classList.contains('hidden'))closeCamp();else if(started){if(!$('help-dialog').classList.contains('hidden'))closeHelp();else pause(!game.paused);}}
  if(input.help){input.help=false;if(!$('help-dialog').classList.contains('hidden'))closeHelp();else showHelp();}
  if(input.retry){input.retry=false;if(started&&$('map-dialog').classList.contains('hidden')){retry();pause(false);}}
  const rawDelta=previousTime?(time-previousTime)/1000:0,delta=Math.min(rawDelta,.1);previousTime=time;
  if(!manualClock&&started&&session)session.recordTime(rawDelta,{mapOpen:!$('map-dialog').classList.contains('hidden')});
  if(timedGame!==game||timedAttempt!==game.attempt){timedGame=game;timedAttempt=game.attempt;realSeconds=0;pausedSeconds=0;}
  if(!manualClock&&started&&game.phase==='combat'){if(game.paused)pausedSeconds+=rawDelta;else realSeconds+=rawDelta;game.log.realSeconds=realSeconds;game.log.pausedSeconds=pausedSeconds;}
  if(!manualClock&&started&&!game.paused){accumulator+=delta;while(accumulator>=1/60){step(controls);input.consume();accumulator-=1/60;}if(['clear','complete'].includes(game.phase)&&game.log.realClearSeconds===undefined)game.log.realClearSeconds=realSeconds;}else accumulator=0;
  draw();requestAnimationFrame(loop);
}
if(testMode)window.__neka={get game(){return game;},get session(){return session;},input,renderer,advance(n,controls={}){for(let i=0;i<n;i++)step(i?{move:controls.move,down:controls.down,aim:controls.aim,aimTarget:controls.aimTarget}:controls);draw();},render(){draw();},clock(manual){manualClock=manual;accumulator=0;},snapshot(){return {phase:game.phase,attempt:game.attempt,player:{...game.player},remaining:game.enemies.filter(e=>e.alive).length,log:game.log,expedition:session?.run.report()};}};
syncDebugControls();refreshCollection();draw();requestAnimationFrame(loop);
