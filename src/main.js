import { Game, ENEMY, hitsForLevels } from './combat.js';
import { WEAPONS } from './weapons.js';
import { Session } from './session.js';
import { defaultProfile, loadProfile, failureRate } from './expedition.js';
import { FLOORS } from './levels.js';
import { BUILD_NAMES, roomsForFloor, totalStars, isFloorUnlocked, isRoomUnlocked, setFloorBuild, resetFloorBuild, ChallengeSession, PracticeExpeditionSession } from './modes.js';
import { normalizePracticeOptions } from './practice.js';
import { Input } from './input.js';
import { Renderer } from './forest.js';
import { Audio } from './audio.js';
const $=id=>document.getElementById(id),canvas=$('game'),input=new Input(canvas),renderer=new Renderer(canvas),audio=new Audio();
const PROFILE_KEY='forestbound-yulin-0.33-v1',REWARDS=[100,50,75,100,125,150],testMode=new URLSearchParams(location.search).has('test');
let profile=defaultProfile(),lastSaved=null;try{lastSaved=localStorage.getItem(PROFILE_KEY);profile=loadProfile(lastSaved);}catch{}
let game=new Game(),session=null,started=false,mode='expedition',menuPage='home';
let selectedWeapon='blade',selectedBuild='swift',pendingSetup=null,confirmAction=null,returnDialog=null,helpReturn=null;
let practiceOptions=normalizePracticeOptions({}),panelStage=null,savedSession=null,shownDeaths=0,handled=new Set();
let toastUntil=0,previousTime=0,accumulator=0,visualFrame=0,manualClock=testMode,previousMenu={},timedGame=game,timedAttempt=game.attempt,realSeconds=0,pausedSeconds=0;
const amount=n=>Number((n||0).toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2}),isPractice=()=>mode.endsWith('practice');
const collectionPoints=targetMode=>targetMode==='challenge'?profile.challengeGlaivePoints:profile.glaivePoints;
const stars=n=>n===undefined?'—':n===2?'★★':n===1?'★☆':'☆☆';
const names={light1:'轻斩 · 一段',light2:'轻斩 · 二段',air:'空中斩',heavy:'破防重斩',dodge:'闪避',parry:'招架',hurt:'受击硬直'};
const modeNames={expedition:'正式远征',challenge:'关卡模式','single-practice':'单房训练','room-practice':'关卡训练','expedition-practice':'远征训练'};
function toast(text,duration=2400){$('toast').textContent=text;$('toast').classList.add('show');toastUntil=performance.now()+duration;}
function focusCanvas(){input.clear();canvas.focus({preventScroll:true});audio.unlock();}
function persistProfile(next=profile){profile=loadProfile(JSON.stringify(next));const raw=JSON.stringify(profile);if(raw===lastSaved)return;try{localStorage.setItem(PROFILE_KEY,raw);lastSaved=raw;}catch{toast('本机保存失败；当前页面仍保留进度，可导出记录。',5000);}}
function hideDialogs(){for(const el of document.querySelectorAll('.dialog-overlay'))el.classList.add('hidden');input.clear();accumulator=0;}
function currentDialog(){return [...document.querySelectorAll('.dialog-overlay')].find(el=>!el.classList.contains('hidden'))?.id||null;}
function openDialog(id){if(started)game.paused=true;hideDialogs();$(id).classList.remove('hidden');$(id).querySelector('button:not(:disabled),input,select')?.focus();}
function closeDialog(){hideDialogs();if(started){game.paused=false;focusCanvas();}}
function pageHeader(label,title,description){return `<div class="page-heading"><div><span class="eyebrow">${label}</span><h2>${title}</h2><p>${description}</p></div><span class="version-tag">0.33</span></div>`;}
function renderHub(page=menuPage){document.getElementById('toast').classList.remove('show');toastUntil=0;
  menuPage=page;for(const [id,key] of [['nav-home','home'],['nav-challenge','challenge'],['nav-practice','practice']])$(id).classList.toggle('active',page===key||(key==='practice'&&page==='room-practice'));
  const content=$('hub-content');
  if(page==='home'){
    content.innerHTML=pageHeader('THE VERDANT RUINS','雾林之后，王庭之前。','选择你的出发方式，读懂每一次出手。')+`<div class="camp-grid"><section class="expedition-feature"><div class="feature-top"><span class="pill">六层遗迹 / 两场首领</span><span class="feature-coordinate">RUINS / 06</span></div><div class="feature-copy"><span class="eyebrow">RISK & RETURN</span><h3>一趟远征，一次抉择。</h3><p>三房清理后在整备点停留。带着收获归来，或向森林深处继续。</p><button class="primary" id="start">准备远征 <span>→</span></button></div></section><div class="camp-aside"><section class="collection-card"><span class="eyebrow">YOUR COLLECTION</span><h3>远征武器收藏</h3><b id="collection-title">巡行刀 ×1${profile.glaivePoints>=100?` · 坠星长刀 ×${Math.floor(profile.glaivePoints/100)}`:''}</b><p id="collection-progress">长刀收藏进度 ${amount(profile.glaivePoints)} / 100 点</p><div class="collection-track"><i style="width:${Math.min(100,profile.glaivePoints)}%"></i></div><small>${profile.glaivePoints>=100?'坠星长刀已解锁，可选择出征。':'第一层整备点获得100点，撤离后解锁。'}</small></section><button class="mode-card" id="challenge-start"><span>02 / CHALLENGE</span><h3>关卡模式 <b>↗</b></h3><p>逐房通关解锁，独立保存星级、构筑与武器收藏。</p><small>${totalStars(profile)} / 40 星 · 最远第 ${profile.challengeMaxFloor||1} 层</small></button><button class="mode-card" id="training-start"><span>03 / PRACTICE</span><h3>练习模式 <b>↗</b></h3><p>单房、选房与完整远征，全武器可用。</p><small>无收益 · 不存档</small></button></div></div><div class="hub-foot"><span>两点护势 · 每房恢复</span><span>正式难度保持不变</span><span>进度保存在本机浏览器</span></div>`;
    $('start').onclick=()=>showSetup({mode:'expedition'});$('challenge-start').onclick=()=>renderHub('challenge');$('training-start').onclick=()=>renderHub('practice');
  }else if(page==='practice'){
    content.innerHTML=pageHeader('PRACTICE / NO REWARDS','把下一次，练得更从容。','所有武器直接使用；训练不改变收藏、星级及两种正式模式的进度。')+`<div class="practice-intro"><span>∞</span><div><b>不限次数，不带出收获。</b><p>无约束与数值调节只在练习中出现，返回营地后全部清除。</p></div></div><button id="practice-selection-settings" class="practice-settings-link">无约束 · 先调节再出发 <span>→</span></button><div class="practice-cards"><button class="practice-card" id="single-practice"><span>01 / BASIC</span><div class="practice-mark">◇</div><h3>单房训练</h3><p>固定六敌与基础地形。<br>自由调节等级、强化和单类敌人。</p><small>基础动作 <b>→</b></small></button><button class="practice-card" id="room-practice"><span>02 / SELECT</span><div class="practice-mark">⌘</div><h3>关卡训练</h3><p>任意层、任意房直接进入。<br>含两场首领，每房自由选择构筑。</p><small>针对练习 <b>→</b></small></button><button class="practice-card" id="expedition-practice"><span>03 / FULL ROUTE</span><div class="practice-mark">⤳</div><h3>远征训练</h3><p>完整六层与整备流程。<br>默认两次复起，可在出发前调节。</p><small>路线熟悉 <b>→</b></small></button></div><p class="atlas-note">关卡训练、远征训练与无约束面向熟练度练习及调试。正式难度保持原样。</p>`;
    $('practice-selection-settings').onclick=()=>openPractice('menu');$('single-practice').onclick=()=>showSetup({mode:'single-practice'});$('room-practice').onclick=()=>renderHub('room-practice');$('expedition-practice').onclick=()=>showSetup({mode:'expedition-practice'});
  }else{
    const training=page==='room-practice';
    content.innerHTML=pageHeader(training?'PRACTICE / ROOM SELECT':'CHALLENGE / ROOM SELECT',training?'选一房，专心练。':'关卡图鉴',training?'全部房间与首领开放，每房构筑自由选择。':'')+`
      ${training?'':`<div class="challenge-progress"><section class="collection-card challenge-collection"><span class="eyebrow">WEAPON COLLECTION</span><h3>武器解锁进度</h3><b>巡行刀 · 已解锁</b><p id="challenge-collection-progress">坠星长刀 ${Math.min(100,profile.challengeGlaivePoints)} / 100 点${profile.challengeGlaivePoints>=100?' · 已解锁':''}</p><div class="collection-track"><i style="width:${Math.min(100,profile.challengeGlaivePoints)}%"></i></div></section><section class="challenge-points-card"><span class="eyebrow">CHALLENGE POINTS</span><h3>关卡点数</h3><b id="challenge-points">${amount(profile.challengeGlaivePoints)}<small> 点</small></b><p>已结算 · 关卡独立收藏</p></section></div>`}
      ${training?'<button id="room-practice-settings" class="practice-settings-link">无约束 · 选房前调节 <span>→</span></button>':''}
      <div class="floor-list">${FLOORS.map((floor,index)=>{
        const n=index+1,unlocked=training||isFloorUnlocked(profile,n),build=profile.floorBuilds?.[n];
        return `<section class="floor-row ${unlocked?'':'locked'}" data-floor="${n}"><div class="floor-heading"><span class="floor-index">${String(n).padStart(2,'0')}</span><h3>${floor.name}</h3></div><div class="room-list">${roomsForFloor(n).map(room=>{const roomUnlocked=training||isRoomUnlocked(profile,n,room.room);return `<button class="room-button ${room.room==='boss'?'boss-room':''}" data-room="${room.room}" data-room-id="${room.id}" data-floor="${n}" ${roomUnlocked?'':'disabled'} title="${roomUnlocked?'':unlocked?'通关前一房后解锁':'通关上一层末房后解锁'}"><span>${room.label}</span>${!training?`<b class="stars ${profile.roomStars?.[room.id]===undefined?'unplayed':''}" aria-label="${profile.roomStars?.[room.id]===undefined?'未挑战':`${profile.roomStars[room.id]}星`}">${roomUnlocked?stars(profile.roomStars?.[room.id]):'锁定'}</b>`:'<b>→</b>'}</button>`;}).join('')}</div>${!training&&n>1?`<div class="floor-build"><span>构筑：<b>${BUILD_NAMES[build]||'未选择'}</b></span><button class="text-button" data-reset="${n}" ${unlocked?'':'disabled'}>重选构筑 ↻</button></div>`:''}</section>`;
      }).join('')}</div>`;
    if(training)$('room-practice-settings').onclick=()=>openPractice('menu');
    for(const button of content.querySelectorAll('[data-room]'))button.onclick=()=>showSetup({mode:training?'room-practice':'challenge',floor:Number(button.dataset.floor),room:button.dataset.room==='boss'?'boss':Number(button.dataset.room)});
    for(const button of content.querySelectorAll('[data-reset]'))button.onclick=()=>{const floor=Number(button.dataset.reset);$('confirm-copy').textContent=`确认后清空第 ${floor} 层构筑，下次进入本层任意房时重新选择。星星记录与点数不会受到影响。`;confirmAction=()=>{resetFloorBuild(profile,floor);persistProfile();hideDialogs();renderHub();};openDialog('confirm-dialog');};
  }
  content.scrollTop=0;
}
function showSetup(options){
  if(options.mode==='challenge'&&!isRoomUnlocked(profile,options.floor,options.room)){toast('本房尚未解锁，请先通关前一房；首领房需先通关本层房间 3。',4000);return;}
  pendingSetup=options;
  const practice=options.mode.endsWith('practice'),challenge=options.mode==='challenge',advancing=options.advance===true;
  const expedition=['expedition','expedition-practice'].includes(options.mode);
  selectedWeapon=advancing?session.weapon:'blade';
  selectedBuild=advancing&&practice?session.build||'base':practice?'base':'swift';
  document.querySelector('#setup-build-options [data-build=base]').classList.toggle('hidden',!practice);
  document.querySelector('#setup-dialog .weapon-picker').classList.toggle('hidden',advancing&&challenge);
  $('difficulty-row').classList.toggle('hidden',!expedition);$('difficulty').disabled=!expedition;
  if(!expedition)$('difficulty').value='normal';
  $('setup-title').textContent=options.floor?`第 ${options.floor} 层 · ${options.room==='boss'?'首领房':`房间 ${options.room}`}`:modeNames[options.mode];
  $('setup-eyebrow').textContent=practice?'PRACTICE / NO REWARDS':'PREPARE YOUR BLADE';
  $('setup-description').textContent=practice?'全武器可用 · 默认两次复起 · 出发前可调节 · 不保存训练记录':advancing?'选择下一层构筑后继续。当前武器保持不变。':challenge?'清房后走入右侧传送门继续，每房独立计星；整层通关到整备点，撤离后点数计入关卡收藏。':'武器整趟锁定。每趟两次复起，正式战斗数值保持原样。';
  const points=collectionPoints(options.mode);
  $('weapon-select').innerHTML=Object.entries(WEAPONS).map(([key,weapon])=>`<option value="${key}" ${!practice&&key!=='blade'&&points<100?'disabled':''}>${weapon.name}${!practice&&key!=='blade'&&points<100?' · 尚未解锁':''}</option>`).join('');
  $('setup-practice').classList.toggle('hidden',!practice);$('setup-practice').open=false;
  if(practice){$('setup-practice-fields').append($('practice-editor'));renderPracticeControls();}
  $('setup-build').classList.toggle('hidden',!(practice||challenge&&options.floor>1&&!profile.floorBuilds?.[options.floor]));
  $('setup-build-label').textContent=challenge?'选择本层构筑 · 本层其他房间沿用':'练习构筑 · 每房可自由选择';
  $('setup-cancel').textContent=advancing?'返回选房':'返回';
  $('setup-confirm').innerHTML=advancing&&challenge?'选好构筑，继续前进 <span>→</span>':'进入战斗 <span>→</span>';
  updatePicks();updateDepartureRisk();openDialog('setup-dialog');
}
function cancelSetup(){
  const advancing=pendingSetup?.advance;pendingSetup=null;
  if(advancing)returnToSelection();else hideDialogs();
}
function updatePicks(){
  $('weapon-select').value=selectedWeapon;
  const weapon=WEAPONS[selectedWeapon],moves=weapon.moves;
  $('weapon-name').textContent=weapon.name;$('weapon-summary').textContent=weapon.description;
  $('weapon-details').innerHTML=`<span>轻斩起手 <b>${moves.light1.start} 帧</b></span><span>重斩距离 <b>${moves.heavy.range}</b></span><span>招架窗口 <b>${moves.parry.active} 帧</b></span>`;
  const practice=pendingSetup?.mode.endsWith('practice'),points=collectionPoints(pendingSetup?.mode);
  $('weapon-lock').textContent=practice?'练习全武器可用 · 不写入解锁':selectedWeapon==='blade'?'初始武器 · 始终可用':points>=100?'已加入本模式收藏': '本模式首层撤离带出 100 点后解锁';
  for(const b of $('setup-build-options').querySelectorAll('[data-build]'))b.classList.toggle('selected',b.dataset.build===selectedBuild);
}
function updateDepartureRisk(){
  const setup=pendingSetup;if(!setup)return;
  $('departure-risk').textContent=setup.mode.endsWith('practice')?'练习不产生点数、星星、收藏或武器解锁。成功后可重复挑战或继续，失败可本房复活。':setup.mode==='challenge'?`本层${setup.floor===1?'不提供构筑':`构筑：${BUILD_NAMES[profile.floorBuilds?.[setup.floor]]||'首次选择后按层保存'}`}。成功后走传送门继续；失败可从入口重打，历史最佳星级保留。整层连续清理才获得本层奖励；中途返回或刷新放弃未结算点数。`:$('difficulty').value==='hard'?'高难：每次死亡清空全部未结算奖励，复起时也会丢失。':'普通：复起不扣奖励；最终失败按失败层扣除此前收获。';
}
function launch(){
  const setup=pendingSetup;if(!setup)return;
  try{
    if(setup.advance){
      if(mode==='room-practice')session.weapon=selectedWeapon;
      if(!session.advance(selectedBuild))return;
      game=session.game;if(mode==='challenge')persistProfile(session.profile);
    }else{
      mode=setup.mode;practiceOptions=normalizePracticeOptions(setup.mode.endsWith('practice')?practiceOptions:{});
      const opts={weapon:selectedWeapon,difficulty:['expedition','expedition-practice'].includes(mode)?$('difficulty').value:'normal',profile};
      if(mode==='expedition')session=new Session(opts);
      else if(mode==='challenge'||mode==='room-practice'){
        if(mode==='challenge'&&setup.floor>1&&!profile.floorBuilds?.[setup.floor]){setFloorBuild(profile,setup.floor,selectedBuild);persistProfile();}
        session=new ChallengeSession({...opts,floor:setup.floor,room:setup.room,build:mode==='challenge'?(profile.floorBuilds?.[setup.floor]||'base'):selectedBuild,practice:mode==='room-practice',practiceOptions});
      }else if(mode==='expedition-practice')session=new PracticeExpeditionSession({...opts,build:selectedBuild,practiceOptions});
      else session=null;
      game=session?session.game:new Game({weapon:selectedWeapon,boon:selectedBuild,practiceMode:true,practice:practiceOptions,autoRetry:false});
      shownDeaths=0;
    }
  }catch(error){toast(error.message,5000);return;}
  pendingSetup=null;panelStage=null;handled.clear();started=true;hideDialogs();$('menu').classList.add('hidden');
  document.querySelector('.stage').classList.remove('menu-open');game.paused=false;syncSession();
  if(!currentDialog())focusCanvas();updateControlLabels();
  toast(`${modeNames[mode]} · ${isPractice()?'无收益 · 成功后选择重打或继续':mode==='challenge'?'成功后走入传送门 · 每房独立计星':'每房恢复护势与专注'}`,3000);
}
function toCamp(page='home'){
  if(started&&mode==='expedition'&&session?.run)persistProfile(session.run.profile);
  if(started&&mode==='challenge'&&session?.profile)persistProfile(session.profile);
  started=false;session=null;game=new Game();mode='expedition';handled.clear();panelStage=null;pendingSetup=null;
  practiceOptions=normalizePracticeOptions({});hideDialogs();$('menu').classList.remove('hidden');
  document.querySelector('.stage').classList.add('menu-open');renderHub(page);$('nav-home').focus();
}
function returnToSelection(){toCamp(mode==='challenge'?'challenge':mode==='room-practice'?'room-practice':isPractice()?'practice':'home');}
function pause(show=true){
  if(!started||currentDialog()==='retry-dialog'||session?.run&&['node','checkpoint','result'].includes(session.run.stage)||session?.completed||session?.needsRevive||session?.awaitingAdvance)return;
  if(!show){closeDialog();return;}
  $('pause-description').textContent=isPractice()?'训练不保存。成功后可重打或继续，失败可本房复活。无约束返回营地即清除。':mode==='challenge'?'清房后走入传送门继续。本趟默认两次复起，耗尽后再死亡则失败结算；中途返回或刷新会放弃未结算点数。星级、解锁和已结算收藏保留。':'主动重开计一次死亡并消耗复起。中途返回不带出未结算奖励。';
  const single=mode==='single-practice';
  $('training-config').classList.toggle('hidden',!single);$('apply').classList.toggle('hidden',!single);$('config-hint').classList.toggle('hidden',!single);
  if(single){$('dungeon-level').value=game.options.dungeonLevel;$('weapon-level').value=game.options.weaponLevel;$('boon').value=game.options.boon;$('training').value=game.options.training;refreshHint();}
  $('recent-log').textContent=recentLog();document.querySelectorAll('.practice-only').forEach(el=>el.classList.toggle('hidden',!isPractice()));
  openDialog('pause-dialog');$('resume').focus();
}
function recentLog(){const hits=[...game.history,game.log].flatMap(l=>l.hits.map(h=>h.source));return hits.length?`最近受击：${hits.slice(-3).join(' / ')}`:'暂无受击。招架与闪避需要重新按下。';}
function refreshHint(){$('config-hint').textContent=`普通敌人本体：${hitsForLevels(Number($('dungeon-level').value)||20,Number($('weapon-level').value)||20)} 次有效命中 · 调整后从入口重开`;}
function retry(){if(!started)return;hideDialogs();panelStage=null;if(session){session.retry();game=session.game;syncSession();if(!currentDialog()){game.paused=false;focusCanvas();}}else{game.requestRetry();handled.clear();syncSession();}}
function reviveState(){
  const owner=session||game;
  const total=owner.totalRevives??2,remaining=owner.remainingRevives??session?.run?.revives??2;
  return {owner,total,remaining,used:owner.revivesUsed??Math.max(0,total-remaining),can:owner.canRevive===true};
}
function showAttemptResult(){
  const result=session?.roomResult||session?.result,practice=isPractice();
  const success=result?.outcome==='clear'||!session&&['clear','complete'].includes(game.phase),revives=reviveState();
  $('retry-eyebrow').textContent=practice?'PRACTICE / NO REWARDS':'CHALLENGE / BEST RECORD';
  $('retry-title').textContent=success?'房间完成':revives.remaining>0?'势尽 · 是否复起？':'本次挑战失败 · 复起耗尽';
  const budget=revives.total===Infinity?`已消耗 ${revives.used} / 无限`:`剩余复起 ${revives.remaining} / 总复起 ${revives.total}`;
  $('retry-detail').textContent=success?(mode==='single-practice'?'本房练习完成，可重复本房或返回。':'默认继续下一段路线，也可重复本房。构筑与练习参数保留。'):practice?`${budget}。复起会消耗次数并恢复本房；本房复活会重新开始本房的新一轮练习，复起预算恢复，不保存训练成绩。`:`${result?.source?result.source+'。':''}${budget}。复起继续本趟挑战；耗尽后再次势尽则按远征规则结算失败。历史最佳成绩保留。`;
  $('challenge-stars').textContent=practice?'':stars(result?.stars??0);$('challenge-stars').classList.toggle('hidden',practice);
  $('retry-room').textContent=success?'重复本房':'本房复活';$('retry-room').classList.toggle('hidden',!success&&!practice);
  $('retry-return').textContent=mode==='challenge'?'返回选房':'返回';
  const canAdvance=success&&mode!=='single-practice',canRevive=!success&&revives.can;
  $('retry-next').classList.toggle('hidden',!canAdvance);$('retry-revive').classList.toggle('hidden',!canRevive);
  $('retry-revive').textContent=revives.total===Infinity?`复起 · 已消耗 ${revives.used} / 无限`:`复起 · 剩余 ${revives.remaining} / 总复起 ${revives.total}`;
  let nextLabel='下一房间';
  if(mode==='room-practice'&&!session.nextRoom)nextLabel='结束训练';
  if(mode==='expedition-practice'){const r=session.run;nextLabel=r.stage==='boss-exit'?(r.floor===6?'完成训练':'继续前进'):r.room===3?'前往整备点':'下一房间';}
  $('retry-next').textContent=nextLabel;$('retry-unconstrained').classList.toggle('hidden',!practice);
  const defaultId=canAdvance?'retry-next':canRevive?'retry-revive':practice||success?'retry-room':'retry-return';
  for(const id of ['retry-next','retry-revive','retry-room','retry-return'])$(id).classList.toggle('primary',id===defaultId);
  openDialog('retry-dialog');$(defaultId).focus();
}
function finishAttemptAction(){if(session)game=session.game;handled.clear();syncSession();if(!currentDialog()){game.paused=false;focusCanvas();}}
function reviveAttempt(){if(!started)return;const {owner,can}=reviveState();if(!can||!owner.revive())return;hideDialogs();panelStage=null;finishAttemptAction();}
function repeatAttempt(){
  if(!started)return;
  const success=['clear','complete'].includes(game.phase)||session?.awaitingAdvance;
  if(!success&&!isPractice())return;
  hideDialogs();panelStage=null;
  if(!success){(session||game).restartRoom();}
  else if(isPractice()&&session?.repeatRoom)session.repeatRoom();
  else if(session)session.retry();else game.restartRoom();
  finishAttemptAction();
}

function nextPracticeRoom(){
  if(!started||!isPractice())return;
  if(mode==='room-practice'){
    const next=session.nextRoom;
    if(!next){returnToSelection();toast('本轮关卡训练结束 · 无收益');return;}
    showSetup({mode,floor:next.floor,room:next.room,advance:true});return;
  }
  if(mode==='expedition-practice'&&session.awaitingAdvance){
    hideDialogs();panelStage=null;
    if(!session.advance())return;
    game=session.game;handled.clear();syncSession();
    if(!currentDialog()){game.paused=false;focusCanvas();}
  }
}
function riskText(r){if(r.difficulty==='hard')return `每次死亡清空全部未结算进度（当前 ${amount(r.pendingTotal)} 点），包括可复起死亡。剩余复起 ${r.revives} 次。`;const next=r.stage==='checkpoint'?4:r.floor===3||r.floor===6?r.floor:r.floor+1;return `继续不会结算。第 ${next} 层最终失败按 ${failureRate(next)*100}% 扣除此前有效收获；失败层奖励不发放。普通复起死亡不扣奖励。剩余复起 ${r.revives} 次。`;}
function showChallengeNode(){
  const r=session.ledger,checkpoint=r.stage==='checkpoint',reward=r.pending.find(entry=>entry.floor===session.floor)?.amount||0;
  $('node-eyebrow').textContent='CHALLENGE / REST STOP';
  $('node-title').textContent=checkpoint?'断碑之后 · 关卡整备':`第 ${session.floor} 层 · ${FLOORS[session.floor-1].name}整备点`;
  $('node-flavor').textContent=FLOORS[session.floor-1].subtitle;
  $('node-reward').textContent=checkpoint?'首领已击败 · 星级与下一层解锁已保存':reward?`本层奖励：关卡长刀 +${amount(reward)} 点`:'本轮未连续完成本层三房 · 本层奖励 0 点';
  $('node-total').textContent=`关卡未结算合计 ${amount(r.pendingTotal)} 点`;
  $('node-reward-note').textContent='撤离后计入关卡收藏 · 与远征点数、武器完全独立';
  $('build-picker').classList.add('hidden');
  $('node-risk').textContent='继续挑战不会立即结算；本趟两次复起，耗尽后再次死亡按远征规则结算。中途返回或刷新会放弃未结算点数；星级与解锁保留。每轮每层仅获得一次奖励。';
  $('withdraw').classList.toggle('hidden',session.floor===6);
  $('node-camp').classList.add('hidden');
  $('continue-run').innerHTML=`${checkpoint?'进入第 4 层':session.floor===3?'挑战断碑守卫':session.floor===6?'挑战古树王庭':'继续挑战下一层'} <span>→</span>`;
  openDialog('node-dialog');$('continue-run').focus();
}
function showChallengeResult(){$('back-title').textContent='返回关卡选房';
  const r=session.ledger,res=r.result;persistProfile(session.profile);
  $('result-eyebrow').textContent='THE CHALLENGE LEDGER';
  $('result-title').textContent=res.outcome==='victory'?'王庭静息 · 关卡挑战完成':res.outcome==='failure'?'关卡止步 · 复起耗尽':'平安归来 · 关卡收获带出';
  $('result-summary').textContent=`关卡模式 · ${WEAPONS[session.weapon].name} · 第 ${session.floor} 层`;
  $('result-stats').innerHTML=`<div><span>本次带出</span><b>+${amount(res.kept)}</b><small>关卡武器收藏进度</small></div><div><span>关卡收藏</span><b>${amount(profile.challengeGlaivePoints)}</b><small>满 100 点解锁关卡长刀</small></div><div><span>关卡星级</span><b>${totalStars(profile)} / 40</b><small>历史最佳成绩已保存</small></div>`;
  $('result-rule').textContent=res.outcome==='failure'?`本趟复起已耗尽，按远征普通难度规则结算；带出 ${amount(res.kept)} 点，损失 ${amount(res.lost)} 点。历史最佳星级与解锁保留，两种模式收藏分别保存。`:'本次奖励已全额计入关卡收藏；远征的进度、点数与武器不受影响。本层已选构筑与逐房解锁保留。';
  $('result-collection').textContent=`关卡长刀收藏 ${amount(profile.challengeGlaivePoints)} 点。${profile.challengeGlaivePoints>=100?'关卡坠星长刀已解锁。':'首层完整清理并撤离可带出 100 点。'}已保存在本机浏览器。`;
  openDialog('result-dialog');
}
function continueChallenge(){
  if(!session?.atRest)return;
  if(session.nextStatus==='build-required'){
    const next=session.nextRoom;showSetup({mode:'challenge',floor:next.floor,room:next.room,advance:true});return;
  }
  if(!session.advance())return;
  game=session.game;panelStage=null;handled.clear();persistProfile(session.profile);hideDialogs();syncSession();
  if(!currentDialog()){game.paused=false;focusCanvas();}
}
function showNode(){if(mode==='challenge'){showChallengeNode();return;}const r=session.run,checkpoint=r.stage==='checkpoint',training=mode==='expedition-practice';$('node-eyebrow').textContent=training?'PRACTICE / REST STOP':'A QUIET PLACE TO DECIDE';$('node-title').textContent=checkpoint?'断碑之后 · 向月色前行':`第 ${r.floor} 层 · ${FLOORS[r.floor-1].name}整备点`;$('node-flavor').textContent=FLOORS[r.floor-1].subtitle;$('node-reward').textContent=training?'训练整备点 · 不产生任何奖励':checkpoint?'首领已击败 · 进度继续保持未结算':`本层奖励：坠星长刀 +${REWARDS[r.floor-1]} 点`;$('node-total').textContent=training?'恢复节奏，选择下一步。':`未结算合计 ${amount(r.pendingTotal)} 点`;$('node-reward-note').textContent=training?'构筑仅对本次训练生效':'尚未带出 · 本次锁定武器不会改变';$('build-picker').classList.toggle('hidden',checkpoint);const checked=document.querySelector(`input[name=build][value=${r.build==='base'?'swift':r.build}]`);if(checked)checked.checked=true;$('node-risk').textContent=training?'复起次数沿路线保留，默认两次。耗尽后本次练习失败，可本房复活开始新一轮练习；无收益、不存档。':riskText(r);$('withdraw').classList.toggle('hidden',training||r.floor===6);$('node-camp').classList.toggle('hidden',!training);$('continue-run').innerHTML=`${checkpoint?'进入第 4 层':r.floor===3?'挑战断碑守卫':r.floor===6?'挑战古树王庭':'继续深入'} <span>→</span>`;openDialog('node-dialog');}
function showResult(){if(mode==='challenge'){showChallengeResult();return;}$('back-title').textContent='回到营地';const r=session.run,res=r.result,training=mode==='expedition-practice';if(!training&&savedSession!==session){persistProfile(r.profile);savedSession=session;}$('result-eyebrow').textContent=training?'PRACTICE COMPLETE':'THE EXPEDITION LEDGER';$('result-title').textContent=training?'训练结束（无收益）':{victory:'王庭静息 · 远征完成',withdraw:'平安归来 · 全额带出',failure:'远征止步 · 收获结算'}[res.outcome];$('result-summary').textContent=`${r.difficulty==='hard'?'高难':'普通'} · ${WEAPONS[r.weapon].name} · 第 ${r.floor} 层`;$('result-stats').innerHTML=training?'<div><span>训练路线</span><b>6 / 6</b><small>完整六层与两场首领</small></div><div><span>本次收获</span><b>无收益</b><small>未保存任何训练记录</small></div>':`<div><span>本次带出</span><b>+${amount(res.kept)}</b><small>武器收藏进度</small></div><div><span>结算损失</span><b>${amount(res.lost)}</b><small>含失败层 ${amount(res.forfeited)}</small></div><div><span>高难死亡已丢失</span><b>${amount(res.deathLoss)}</b><small>永久收藏保留</small></div>`;$('result-rule').textContent=training?'无点数、无星级、无武器解锁。训练构筑与无约束参数在返回后清除。':res.outcome==='failure'?`${r.deaths.at(-1)?.source||'势尽'}。${r.difficulty==='hard'?'高难每次死亡清空全部未结算进度。':`最终失败扣除率 ${res.rate*100}%，保留 ${amount(res.kept)} 点。`}本趟构筑已清除。`:'未结算奖励已全额转为永久收藏，本趟构筑已清除。';$('result-collection').textContent=training?'':`收藏总进度 ${amount(profile.glaivePoints)} 点。${profile.glaivePoints>=100?'坠星长刀已解锁。':''}已保存在本机浏览器。`;openDialog('result-dialog');}
function syncSession(){
  if(!session){
    if(started&&mode==='single-practice'&&(game.retryReady||['dead','complete'].includes(game.phase))&&panelStage!=='attempt-result'){
      panelStage='attempt-result';showAttemptResult();
    }
    return;
  }
  if(game!==session.game){game=session.game;handled.clear();panelStage=null;}
  if(!session.run){
    if(mode==='challenge'){
      persistProfile(session.profile);
      if(session.ledger.result){
        if(panelStage!=='challenge-result'){panelStage='challenge-result';showChallengeResult();}
      }else if(session.atRest){
        const stage=`challenge-${session.floor}-${session.ledger.stage}`;
        if(panelStage!==stage){panelStage=stage;showChallengeNode();}
      }else if(session.needsRevive){
        if(panelStage!=='revive'){panelStage='revive';showAttemptResult();}
      }else if(session.awaitingAdvance){
        const status=session.nextStatus;
        if(status==='build-required'){
          if(panelStage!=='next-build'){
            panelStage='next-build';const next=session.nextRoom;
            showSetup({mode:'challenge',floor:next.floor,room:next.room,advance:true});
          }
        }else if(status==='locked'||status==='end'){
          const next=session.nextRoom;toCamp('challenge');
          toast(status==='locked'?`第 ${next.floor} 层尚未解锁，请先通关上一层末房；第三层需击败首领。`:'林境遗迹挑战完成 · 最佳星级已保存',4000);
        }
      }
    }else if(session.completed&&panelStage!=='attempt-result'){
      panelStage='attempt-result';showAttemptResult();
    }
    return;
  }
  const r=session.run;
  if(mode==='expedition'&&r.profile.maxFloor>profile.maxFloor)persistProfile(r.profile);
  if(session.needsRevive){
    if(panelStage!=='revive'){panelStage='revive';showAttemptResult();}
    return;
  }
  if(mode==='expedition-practice'&&session.awaitingAdvance){
    if(panelStage!=='attempt-result'){panelStage='attempt-result';showAttemptResult();}
    return;
  }
  if(r.deaths.length>shownDeaths){
    shownDeaths=r.deaths.length;handled.clear();
    if(mode==='expedition')toast(`势尽 · ${r.deaths.at(-1).source} · ${r.stage==='result'?'复起耗尽':`已复起，剩余 ${r.revives} 次`}`,3000);
  }
  if(panelStage!==r.stage){
    panelStage=r.stage;
    if(['node','checkpoint','result'].includes(r.stage)){if(r.stage==='result')showResult();else showNode();}
    else hideDialogs();
  }
}
function continueRun(){if(mode==='challenge'){continueChallenge();return;}if(!session?.run)return;const r=session.run;if(r.stage==='checkpoint')session.continue();else session.choose(document.querySelector('input[name=build]:checked').value,'continue');syncSession();if(['combat','boss'].includes(r.stage)){game.paused=false;focusCanvas();toast(r.stage==='boss'?'招架或反弹积累共鸣，核心暴露时重斩处决':'新房间 · 护势、专注与冷却恢复',2800);}}
function exportReport(){const report={...(session?session.report():game.report()),mode,environment:{userAgent:navigator.userAgent,gamepad:input.padName||null,input:input.device},playtest:{testers:[],note:'自动记录仅供诊断，不代表真人体验验收。'}},url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download=`forestbound-033-${mode}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('记录已导出');}

const tuning=[['reviveCount','复起数量',0,21,1,2,'0–20 次；超过 20 为无限（最右端）'],['guardCount','护势数量',1,21,1,2,'1–20 点；超过 20 为无限（最右端）'],['dodgeFrames','闪避无敌帧',0,60,1,10,'60：无限翻滚保护'],['parryFrames','招架有效窗（帧）',0,60,1,7,'默认：巡行7帧 / 长刀5帧；60：持续招架'],['protectionFrames','受击保护（帧）',0,120,1,45,'120：持续保护；致命落雷除外'],['focusCost','凝神消耗',0,100,1,50,'0：不消耗专注'],['focusDuration','凝神持续（秒）',.5,10,.5,1,'10：持续凝神'],['focusCooldown','凝神冷却（秒）',0,10,.5,3,'0：无冷却'],['enemyTimeRate','凝神时敌方倍率',.05,1,.05,.4,'越小敌人行动越慢'],['focusGain','专注获取倍率',0,5,.25,1,'击杀与成功防御']];
function tuningMarkup(items){return items.map(([key,label,min,max,step,value,note])=>`<label class="tuning-field"><span>${label}<output id="value-${key}"></output></span><input id="tune-${key}" data-tune="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"><small>${note}</small></label>`).join('');}
$('practice-numbers').innerHTML=tuningMarkup(tuning);
function practiceValueLabel(key,value){if(value===null)return '默认';if(['reviveCount','guardCount'].includes(key))return value>20?'无限':String(value);if((key==='dodgeFrames'||key==='parryFrames')&&value>=60||key==='protectionFrames'&&value>=120||key==='focusDuration'&&value>=10)return '∞';if((key==='focusCost'||key==='focusCooldown')&&value===0)return key==='focusCost'?'∞ 不消耗':'∞ 无冷却';return String(value);}
function renderPracticeControls(){
  $('practice-enabled').checked=practiceOptions.enabled;
  for(const key of ['invincible','hitFeedback'])$(`practice-${key}`).checked=practiceOptions[key];
  for(const [key,,,,,fallback] of tuning){const value=practiceOptions[key];$(`tune-${key}`).value=value??(key==='parryFrames'?(selectedWeapon==='glaive'?5:7):fallback);$(`value-${key}`).textContent=practiceValueLabel(key,value);}
  for(const el of $('practice-fields').querySelectorAll('input'))el.disabled=!practiceOptions.enabled;
  $('practice-fields').classList.toggle('tuning-disabled',!practiceOptions.enabled);
}
function applyPractice(){practiceOptions=normalizePracticeOptions(practiceOptions);if(started){if(session?.setPracticeOptions)session.setPracticeOptions(practiceOptions);else game.setPracticeOptions(practiceOptions);}renderPracticeControls();}
function openPractice(origin){if(started&&!isPractice())return;returnDialog=origin==='menu'?'menu':currentDialog()||'pause-dialog';$('practice-dialog').querySelector('.sticky-actions').before($('practice-editor'));renderPracticeControls();openDialog('practice-dialog');}
function closePractice(){hideDialogs();if(returnDialog==='menu'){renderHub(menuPage);}else if(returnDialog==='retry-dialog'){showAttemptResult();}else if(returnDialog)openDialog(returnDialog);else if(started){game.paused=false;focusCanvas();}returnDialog=null;}
function changePractice(patch){
  const previous=practiceOptions;
  try{const next=normalizePracticeOptions({...practiceOptions,...patch});practiceOptions=next;applyPractice();$('practice-error').classList.add('hidden');}
  catch(error){practiceOptions=previous;renderPracticeControls();$('practice-error').textContent=error.message;$('practice-error').classList.remove('hidden');}
}
$('practice-enabled').onchange=e=>changePractice({enabled:e.target.checked});
for(const key of ['invincible','hitFeedback'])$(`practice-${key}`).onchange=e=>changePractice({[key]:e.target.checked});
for(const el of document.querySelectorAll('[data-tune]'))el.oninput=()=>changePractice({[el.dataset.tune]:Number(el.value)});
$('practice-defaults').onclick=()=>{practiceOptions=normalizePracticeOptions({});applyPractice();$('practice-error').classList.add('hidden');toast('已恢复默认数值');};$('practice-close').onclick=closePractice;

const bindingNames={left:'向左移动',right:'向右移动',down:'向下 / 穿平台',jump:'跳跃',light:'轻斩',heavy:'重斩',dodge:'闪避',parry:'招架',focus:'凝神',retry:'重开房间',pause:'暂停',help:'操作指南'};
function bindingLabel(action){return input.bindingLabel?input.bindingLabel(action):input.bindings?.[action]||action;}
function renderBindings(){$('keybind-grid').innerHTML=Object.entries(bindingNames).map(([key,label])=>`<button data-binding="${key}"><span>${label}</span><kbd>${bindingLabel(key)}</kbd></button>`).join('');for(const el of $('keybind-grid').querySelectorAll('[data-binding]'))el.onclick=async()=>{if(!input.awaitBinding)return;const action=el.dataset.binding;el.querySelector('kbd').textContent='请按键…';const result=await input.awaitBinding(action);renderBindings();updateControlLabels();if(!result.cancelled)toast(`${bindingNames[action]} → ${bindingLabel(action)}`);};}
function updateControlLabels(){document.querySelectorAll('.abilities kbd').forEach((el,i)=>el.textContent=bindingLabel(['light','heavy','dodge','parry','focus'][i]));$('command-keys').innerHTML=`<kbd>${bindingLabel('left')} / ${bindingLabel('right')}</kbd> 移动 <span></span><kbd>${bindingLabel('jump')}</kbd> 跳跃 <span></span><kbd>左 / 右键</kbd> 轻 / 重斩 <span></span><kbd>${bindingLabel('dodge')}</kbd> 闪避 <span></span><kbd>${bindingLabel('parry')}</kbd> 招架`;$('retry-button').innerHTML=`<kbd>${bindingLabel('retry')}</kbd> ${mode==='expedition'?'复起（计死亡）':'重开'}`;}
function showHelp(){if(currentDialog()==='help-dialog'){closeHelp();return;}helpReturn=currentDialog()||(!started?'menu':'play');renderBindings();openDialog('help-dialog');}
function closeHelp(){input.cancelBinding?.();hideDialogs();if(helpReturn==='play'){game.paused=false;focusCanvas();}else if(helpReturn&&helpReturn!=='menu'&&helpReturn!=='help-dialog'&&document.getElementById(helpReturn))openDialog(helpReturn);helpReturn=null;}
$('reset-bindings').onclick=()=>{input.cancelBinding?.();input.resetBindings?.();renderBindings();updateControlLabels();};
$('nav-home').onclick=()=>renderHub('home');$('nav-challenge').onclick=()=>renderHub('challenge');$('nav-practice').onclick=()=>renderHub('practice');$('setup-cancel').onclick=cancelSetup;$('setup-confirm').onclick=launch;$('difficulty').onchange=updateDepartureRisk;$('weapon-select').onchange=e=>{selectedWeapon=e.target.value;updatePicks();};for(const el of $('setup-build-options').querySelectorAll('[data-build]'))el.onclick=()=>{selectedBuild=el.dataset.build;updatePicks();};$('confirm-cancel').onclick=()=>{confirmAction=null;hideDialogs();};$('confirm-ok').onclick=()=>{confirmAction?.();confirmAction=null;};$('back-title').onclick=()=>toCamp(isPractice()?'practice':'home');$('training-camp').onclick=returnToSelection;$('node-camp').onclick=()=>toCamp('practice');$('continue-run').onclick=continueRun;$('withdraw').onclick=()=>{session.withdraw();syncSession();};$('pause-button').onclick=()=>{if(started)pause(!game.paused);};$('resume').onclick=()=>pause(false);for(const id of ['help-button','menu-help','show-help'])$(id).onclick=showHelp;$('close-help').onclick=closeHelp;$('retry-button').onclick=()=>{if(started&&!currentDialog())retry();};$('retry-revive').onclick=reviveAttempt;$('retry-room').onclick=repeatAttempt;$('retry-next').onclick=nextPracticeRoom;$('retry-return').onclick=returnToSelection;for(const id of ['pause-unconstrained','retry-unconstrained'])$(id).onclick=openPractice;for(const id of ['dungeon-level','weapon-level'])$(id).oninput=refreshHint;
$('apply').onclick=()=>{if(mode!=='single-practice')return;const levels={};for(const [id,key] of [['dungeon-level','dungeonLevel'],['weapon-level','weaponLevel']]){const n=Number($(id).value);if(!Number.isInteger(n)||n<1||n>99){toast('等级请输入1–99的整数');$(id).focus();return;}levels[key]=n;}Object.assign(game.options,levels,{boon:$('boon').value,training:$('training').value});game.restartRoom();hideDialogs();panelStage=null;handled.clear();game.paused=false;focusCanvas();};$('sound').onchange=e=>audio.enabled=e.target.checked;$('shake').onchange=e=>renderer.shake=e.target.checked;$('debug').onchange=e=>{renderer.debug=e.target.checked;$('debug-panel').classList.toggle('hidden',!renderer.debug);};$('export').onclick=exportReport;$('result-export').onclick=exportReport;

function events(){for(const e of game.events){if(handled.has(e.id))continue;handled.add(e.id);audio.play(e.type);if(e.type==='hurt')toast(`受击 · ${e.text}`);if(e.type==='focus')toast(`凝神 · 敌方时间 ×${game.practice?.enabled?game.practice.enemyTimeRate:.4}`,1000);if(e.type==='core-open')toast('核心暴露 · 近身重斩处决',2500);if(e.type==='execute')toast('共鸣处决',1800);}}
function updateHud(){
  const p=game.player,r=session?.run,room=game.options.room,remaining=game.enemies.filter(e=>e.alive).length,floorNumber=r?.floor||room?.floor,floor=floorNumber&&FLOORS[floorNumber-1],route=floor?`${floorNumber}-${game.boss?'首领':r?.room||room.index}`:'W0';
  $('chapter-number').textContent=started?route:'0.33';$('chapter-name').textContent=started?modeNames[mode]:'遗迹图鉴';$('map-name').textContent=floor?.name||'基础训练';$('map-stage').textContent=route;$('quest-label').textContent=`${isPractice()?'PRACTICE':'QUEST'} · ${route}`;$('world-caption').firstChild.textContent=floor?.name||'青翠边境';$('world-caption').classList.toggle('hidden',!!game.boss);document.querySelector('.vital-title small').textContent=WEAPONS[p.weapon].name;
  $('expedition-strip').classList.toggle('hidden',!started);$('route-label').textContent=`${modeNames[mode]}${floorNumber?` · ${floorNumber}层${game.boss?'首领':`房${r?.room||room.index}`}`:''}`;const expedition=mode==='expedition',economy=expedition||mode==='challenge',ledger=expedition?r:session?.ledger;for(const id of ['pending-value','settled-value'])$(id).parentElement.classList.toggle('hidden',!economy);$('revives-value').parentElement.classList.remove('hidden');const budget=reviveState();$('revives-value').textContent=budget.total===Infinity?`消耗 ${budget.used} / 无限`:`${budget.remaining} / ${budget.total}`;if(economy&&ledger){$('pending-value').textContent=amount(ledger.pendingTotal);const points=collectionPoints(mode);$('settled-value').textContent=`刀×1${points>=100?` 长刀×${Math.floor(points/100)}`:''} · ${amount(points)}点`;}
  const guardLimit=game.guardLimit??2;
  const unlimitedGuard=guardLimit===Infinity;
  $('guard-text').textContent=unlimitedGuard?`消耗护势 ${game.guardSpent} / 无限`:`护势 ${p.guard} / ${guardLimit}`;
  const guardPips=unlimitedGuard?1:Math.max(2,guardLimit),guardKey=`${guardLimit}:${p.guard}`;
  if($('guard-pips').dataset.state!==guardKey){
    $('guard-pips').classList.toggle('charged',unlimitedGuard);
    $('guard-pips').innerHTML=Array.from({length:guardPips},(_,i)=>`<i id="guard-${i+1}" class="${unlimitedGuard?'charged':i>=p.guard?'lost':''}"></i>`).join('');
    $('guard-pips').dataset.state=guardKey;
  }
  $('focus-value').textContent=amount(p.focus);$('focus-fill').style.width=`${p.focus}%`;$('phase').textContent={observe:'观察',combat:'交战',dead:'势尽',clear:'清房',complete:'完成'}[game.phase];$('remaining').textContent=String(remaining).padStart(2,'0');$('objective').textContent=game.phase==='observe'?'向前移动，开始本房战斗':game.phase==='combat'?`击败守卫 ${game.enemies.length-remaining} / ${game.enemies.length}`:game.phase==='dead'?'势尽 · 等待重试':game.phase==='complete'?'房间完成':'入口已开启 · 走入右侧传送门';if(game.boss&&game.phase==='combat')$('objective').textContent='读懂预警 · 削血或共鸣处决';if(game.options.training!=='all'&&game.phase!=='dead')$('objective').textContent=`训练 · ${ENEMY[game.options.training]?.name||''}`;
  const t=game.log.realSeconds??game.combatFrames/60;$('timer').textContent=`${String(Math.floor(t/60)).padStart(2,'0')}:${(t%60).toFixed(1).padStart(4,'0')}`;$('enemy-dots').innerHTML=game.enemies.map(e=>`<i class="${e.alive?'':'dead'}"></i>`).join('');$('map-player').setAttribute('cx',p.x*10);$('map-player').setAttribute('cy',180-(p.y+.9)*10);$('map-geometry').setAttribute('d',game.boss?'M0 170H320':'M0 170H320M70 145H130M160 120H230M140 170V150H150V170');$('map-enemies').innerHTML=game.enemies.filter(e=>e.alive).map(e=>`<rect x="${e.x*10-2}" y="${180-(e.y+.9)*10-2}" width="4" height="4" fill="#f7c590"/>`).join('');$('action-state').textContent=p.action?names[p.action.kind]:p.grounded?Math.abs(p.vx)>.1?'移动':'待机':'腾空';$('attempt').textContent=`${BUILD_NAMES[game.options.boon]||'基础'} · ${isPractice()?'仅练习':'锁定武器'}`;
  const practice=game.practice?.enabled?game.practice:null,cost=practice?.focusCost??50;$('dodge-cd').textContent=p.dodgeCd?`${(p.dodgeCd/60).toFixed(1)}s`:'就绪';$('focus-cd').textContent=p.slow?'凝神中':p.focusCd?`${(p.focusCd/60).toFixed(1)}s`:p.focus<cost?'专注不足':`${cost} 专注`;$('focus-ability').classList.toggle('unready',!p.slow&&(p.focus<cost||p.focusCd>0));$('focus-border').classList.toggle('active',p.slow>0&&!currentDialog());$('focus-border').firstElementChild.textContent=`凝神 · ENEMY TIME × ${practice?.enemyTimeRate??.4}`;$('d-level').textContent=game.options.dungeonLevel;$('w-level').textContent=game.options.weaponLevel;$('device').textContent=input.padName?`${input.device} · 手柄已连接`:'键鼠已就绪';$('mode-footer').textContent=started?`${modeNames[mode]}${isPractice()?' · 无收益 · 不存档':''}`:'林境遗迹 · 三种出发方式';
  $('death-flash').classList.toggle('show',game.phase==='dead'&&!currentDialog());if(game.phase==='dead')$('death-source').textContent=game.log.death?.source||'';const cleared=game.phase==='clear'||game.phase==='complete';$('clear-card').classList.toggle('show',cleared&&!currentDialog());if(cleared){$('clear-detail').textContent=`用时 ${(game.log.realClearSeconds??game.log.clearSeconds??0).toFixed(2)} 秒 · 受击 ${game.log.hits.length} 次`;$('clear-card').querySelector('h2').textContent='遗迹入口已开启';}$('exit-hint').textContent=mode==='challenge'?'走入右侧传送门 · 继续挑战':r?'走入右侧传送门 · 继续前进':isPractice()?'走入右侧传送门 · 进入下一步':'在完成窗口选择重复挑战或返回';
  const b=game.boss;$('boss-hud').classList.toggle('hidden',!b?.alive);if(b?.alive){const seals=3;$('boss-name').textContent=b.name;$('boss-life').textContent=`${Math.max(0,b.hp)} / ${b.maxHp} · 共鸣 ${b.seals} / ${seals}`;$('boss-fill').style.width=`${Math.max(0,b.hp/b.maxHp*100)}%`;$('boss-instruction').textContent=b.state==='exposed'?`核心暴露 ${(b.stun/60).toFixed(1)}s · 近身重斩处决`:b.state==='attack'?`${b.move.name} · ${b.move.kind==='doom'?'离开红区或命中时翻滚':b.move.kind==='sigil'?'符箭可反弹':'可招架或闪避绕背'}`:`招架或反弹累积 ${seals} 次共鸣，暴露核心`;}
  if(renderer.debug)$('debug-panel').textContent=`FRAME ${game.frame} · ${game.phase} | x ${p.x.toFixed(2)} y ${p.y.toFixed(2)} | ${game.options.weapon} · ${game.options.boon}${practice?' | 无约束':''}`;
}
function step(controls){if(session)session.tick(controls);else game.tick(controls);syncSession();}
function draw(){renderer.draw(game,visualFrame);updateHud();events();if(performance.now()>toastUntil||currentDialog())$('toast').classList.remove('show');}
function escapeAction(){
  const id=currentDialog();
  if(id==='help-dialog')closeHelp();else if(id==='practice-dialog')closePractice();else if(id==='setup-dialog')cancelSetup();
  else if(id==='confirm-dialog')$('confirm-cancel').click();else if(id==='pause-dialog')pause(false);else if(!id&&started)pause(true);
}
function navigateMenus(){const m=input.menu||{},overlay=currentDialog()?$(currentDialog()):!started?$('menu'):null;if(overlay){const els=[...overlay.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length),direction=(m.down&&!previousMenu.down||m.right&&!previousMenu.right)?1:(m.up&&!previousMenu.up||m.left&&!previousMenu.left)?-1:0;if(direction&&els.length){const current=els.indexOf(document.activeElement);els[(current+direction+els.length)%els.length].focus();}if(m.confirm&&!previousMenu.confirm){const el=overlay.contains(document.activeElement)?document.activeElement:els[0];if(el instanceof HTMLSelectElement){el.selectedIndex=(el.selectedIndex+1)%el.options.length;el.dispatchEvent(new Event('change'));}else el?.click();}if(m.back&&!previousMenu.back)escapeAction();}previousMenu={...m};}
function loop(time){const controls=input.read();navigateMenus();if(input.pause){input.pause=false;escapeAction();}if(input.help){input.help=false;if(currentDialog()==='help-dialog')closeHelp();else showHelp();}if(input.retry){input.retry=false;if(started&&!currentDialog())retry();}const rawDelta=previousTime?(time-previousTime)/1000:0,delta=Math.min(rawDelta,.1);previousTime=time;if(timedGame!==game||timedAttempt!==game.attempt){timedGame=game;timedAttempt=game.attempt;realSeconds=0;pausedSeconds=0;}if(!manualClock&&started&&game.phase==='combat'){if(game.paused)pausedSeconds+=rawDelta;else realSeconds+=rawDelta;game.log.realSeconds=realSeconds;game.log.pausedSeconds=pausedSeconds;}if(!manualClock&&started&&!game.paused){accumulator+=delta;while(accumulator>=1/60){step(controls);input.consume();accumulator-=1/60;if(game.paused)break;}if(['clear','complete'].includes(game.phase)&&game.log.realClearSeconds===undefined)game.log.realClearSeconds=realSeconds;}else accumulator=0;if(!manualClock&&!game.paused)visualFrame+=delta*60;draw();requestAnimationFrame(loop);}
if(testMode)window.__neka={get game(){return game;},get session(){return session;},get profile(){return profile;},get mode(){return mode;},input,renderer,advance(n,controls={}){for(let i=0;i<n;i++)step(i?{move:controls.move,down:controls.down}:controls);draw();},render(frame=0){visualFrame=frame;draw();},clock(manual){manualClock=manual;accumulator=0;},snapshot(){return {mode,phase:game.phase,attempt:game.attempt,player:{...game.player},remaining:game.enemies.filter(e=>e.alive).length,log:game.log,expedition:session?.run?.report(),result:session?.result,profile};}};
if(lastSaved!==null)persistProfile();
renderHub('home');updateControlLabels();draw();requestAnimationFrame(loop);
