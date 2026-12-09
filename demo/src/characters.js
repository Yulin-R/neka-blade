export const SKILLS={
  focus:{name:'凝神',description:'敌方时间降至40%，持续1秒',cost:50,cooldown:180,kind:'slow',duration:60},
  windstep:{name:'疾风步',description:'向前翻滚，额外保护0.4秒',cost:25,cooldown:240,kind:'dash'},
  bladeWave:{name:'风刃',description:'发射破盾风刃，造成2点基础伤害',cost:30,cooldown:240,kind:'bolt',power:2},
  bulwark:{name:'森之壁',description:'3秒内抵挡一次普通伤害；不能挡致命落雷',cost:30,cooldown:360,kind:'barrier',duration:180},
  tremor:{name:'震地',description:'震击周围3.5米，破盾并造成2点基础伤害',cost:40,cooldown:300,kind:'area',power:2},
  restore:{name:'重整',description:'恢复一点护势',cost:50,cooldown:480,kind:'heal'},
  starburst:{name:'星芒',description:'向前发射三道星光，各造成1点基础伤害',cost:40,cooldown:240,kind:'fan',power:1},
  frost:{name:'霜时',description:'敌方时间降至40%，持续1.5秒',cost:40,cooldown:300,kind:'slow',duration:90},
  mend:{name:'星愈',description:'恢复一点护势并获得0.5秒保护',cost:60,cooldown:600,kind:'heal',protection:30},
};
export const CHARACTERS={
  wanderer:{name:'浪客',title:'风行的旅人',color:'#6e9cdd',shade:'#2a416f',light:'#a5caff',passive:'游心：成功招架或闪避额外回复5专注',skills:['focus','windstep','bladeWave']},
  warden:{name:'林卫',title:'林间守誓者',color:'#77aa71',shade:'#355c4b',light:'#c2d999',passive:'坚韧：最大护势增加1点',skills:['bulwark','tremor','restore']},
  mystic:{name:'星术师',title:'星光的织者',color:'#ad8ad5',shade:'#554571',light:'#e6c1f2',passive:'灵息：主动技能消耗减少10专注',skills:['starburst','frost','mend']},
};
export const TALENTS=[
  {id:'flow',name:'静心',description:'入房专注 +10',cost:1,requires:[],row:0},
  {id:'stride',name:'轻身',description:'移动速度 +10%',cost:1,requires:[],row:0},
  {id:'reserve',name:'节流',description:'技能消耗 -5',cost:1,requires:['flow'],row:1},
  {id:'rhythm',name:'回响',description:'技能冷却 -15%',cost:1,requires:['flow'],row:1},
  {id:'endurance',name:'不屈',description:'最大护势 +1',cost:1,requires:['stride'],row:1},
  {id:'mastery',name:'星林共鸣',description:'伤害型技能基础伤害 +1',cost:2,requires:['reserve','rhythm'],row:2},
];
export function characterBuild(character='wanderer',config={}){
  const id=CHARACTERS[character]?character:'wanderer',c=CHARACTERS[id];
  const talents=TALENTS.filter(t=>config.talents?.includes(t.id)).map(t=>t.id),has=id=>talents.includes(id);
  const skills=config.skills?.length===2&&new Set(config.skills).size===2&&config.skills.every(s=>c.skills.includes(s))?[...config.skills]:c.skills.slice(0,2);
  return {character:id,skills,talents,maxGuard:2+(id==='warden'?1:0)+(has('endurance')?1:0),startFocus:50+(has('flow')?10:0),speed:has('stride')?1.1:1,
    costReduction:(id==='mystic'?10:0)+(has('reserve')?5:0),cooldown:has('rhythm')?.85:1,skillPower:has('mastery')?1:0};
}
