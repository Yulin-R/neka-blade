// Practice settings are transient. Formal combat never enables this data.
export const PRACTICE_DEFAULTS = Object.freeze({
  enabled:false, invincible:false, hitFeedback:true, reviveCount:2, guardCount:2,
  dodgeFrames:10, parryFrames:null, protectionFrames:45,
  focusCost:50, focusDuration:1, focusCooldown:3, enemyTimeRate:.4, focusGain:1,
});
const bounded=(value,min,max,fallback,integer=false)=>{
  if(value===null||value===''||!Number.isFinite(Number(value)))return fallback;
  const result=Math.min(max,Math.max(min,Number(value)));
  return integer?Math.round(result):result;
};
// 21 is the explicit unlimited position after the twenty finite counts.
export const practiceLimit=value=>value>20?Infinity:value;
export function normalizeGuardCount(value){
  if(typeof value!=='number'||!Number.isFinite(value)||!Number.isInteger(value)||value<1){
    throw new RangeError('护势数量必须是大于或等于 1 的整数；超过 20 为无限。');
  }
  return Math.min(value,21);
}
export function normalizePracticeOptions(raw={}){
  const p={...PRACTICE_DEFAULTS};
  // Validate even when the settings are disabled: malformed values must never
  // be hidden by a toggle or silently clamped into a playable configuration.
  const guardCount=raw!=null&&Object.hasOwn(raw,'guardCount')?normalizeGuardCount(raw.guardCount):p.guardCount;
  if(!raw||raw.enabled!==true)return p;
  p.enabled=true;p.invincible=raw.invincible===true;p.hitFeedback=raw.hitFeedback!==false;p.guardCount=guardCount;
  for(const [key,min,max,integer]of [
    ['reviveCount',0,21,true],
    ['dodgeFrames',0,60,true],['parryFrames',0,60,true],['protectionFrames',0,120,true],
    ['focusCost',0,100,true],['focusDuration',.5,10,false],['focusCooldown',0,10,false],
    ['enemyTimeRate',.05,1,false],['focusGain',0,5,false],
  ]){
    p[key]=key==='reviveCount'&&Number(raw[key])>20?21:bounded(raw[key],min,max,p[key],integer);
  }
  return p;
}
