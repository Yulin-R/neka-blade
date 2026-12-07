// Practice settings are transient. Formal combat never enables this data.
export const PRACTICE_DEFAULTS = Object.freeze({
  enabled:false, invincible:false, hitFeedback:true, autoRevive:false,
  dodgeFrames:10, parryFrames:null, protectionFrames:45,
  focusCost:50, focusDuration:1, focusCooldown:3, enemyTimeRate:.4,
  focusGain:1, bossHp:null,
  bossSkills:Object.freeze({cleave:true,sigil:true,doom:true,rush:true}),
  doomCount:null, bossWarning:null, bossInterval:1,
  resonanceCount:3, coreDuration:3, skipFirstPhase:false,
});
const bounded=(value,min,max,fallback,integer=false)=>{
  if(value===null||value===''||!Number.isFinite(Number(value)))return fallback;
  const result=Math.min(max,Math.max(min,Number(value)));
  return integer?Math.round(result):result;
};
export function normalizePracticeOptions(raw={}){
  const defaults=()=>({...PRACTICE_DEFAULTS,bossSkills:{...PRACTICE_DEFAULTS.bossSkills}});
  if(!raw||raw.enabled!==true)return defaults();
  const p=defaults();p.enabled=true;
  for(const key of ['invincible','autoRevive'])p[key]=raw[key]===true;
  p.hitFeedback=raw.hitFeedback!==false;
  for(const [key,min,max,integer]of [
    ['dodgeFrames',0,60,true],['parryFrames',0,60,true],['protectionFrames',0,120,true],
    ['focusCost',0,100,true],['focusDuration',.5,10,false],['focusCooldown',0,10,false],
    ['enemyTimeRate',.05,1,false],['focusGain',0,5,false],
    ['bossHp',1,99,true],['doomCount',1,5,true],['bossWarning',.3,3,false],
    ['bossInterval',.5,2,false],['resonanceCount',1,5,true],['coreDuration',1,10,false],
  ])p[key]=bounded(raw[key],min,max,p[key],integer);
  for(const key of Object.keys(p.bossSkills))p.bossSkills[key]=raw.bossSkills?.[key]!==false;
  // The original bosses have no first/second health phase. Do not invent one.
  p.skipFirstPhase=false;
  return p;
}
