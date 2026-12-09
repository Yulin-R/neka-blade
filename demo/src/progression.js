import { WEAPONS } from './weapons.js';
import { CHARACTERS, TALENTS } from './characters.js';
export const QUALITIES={common:{name:'普通',color:'#b7c9bc',weight:60,power:1},fine:{name:'精良',color:'#85d5a0',weight:25,power:1.15},rare:{name:'稀有',color:'#8fc9f5',weight:12,power:1.35},epic:{name:'史诗',color:'#d5a5f2',weight:3,power:1.6}};
export const rounded=n=>Math.round(n*100)/100;
export const defaultProfile=()=>({version:2,loadout:{character:'wanderer',weapon:'blade',quality:'common'},collection:Object.fromEntries(Object.keys(WEAPONS).map(w=>[w,Object.fromEntries(Object.keys(QUALITIES).map(q=>[q,w==='blade'&&q==='common'?100:0]))])),
  characters:Object.fromEntries(Object.entries(CHARACTERS).map(([id,c])=>[id,{points:3,talents:[],skills:c.skills.slice(0,2)}]))});
export function loadProfile(raw){
  const out=defaultProfile();
  try{const p=JSON.parse(raw);
    if(p?.version===1&&Number.isFinite(p.glaivePoints)&&p.glaivePoints>=0){out.collection.glaive.common=rounded(p.glaivePoints);return out;}
    if(p?.version!==2)return out;
    for(const w of Object.keys(WEAPONS))for(const q of Object.keys(QUALITIES)){const n=p.collection?.[w]?.[q];if(Number.isFinite(n)&&n>=0)out.collection[w][q]=rounded(n);}
    out.collection.blade.common=Math.max(100,out.collection.blade.common);
    if(CHARACTERS[p.loadout?.character])out.loadout.character=p.loadout.character;
    if(ownedQuality(out,p.loadout?.weapon,p.loadout?.quality)){out.loadout.weapon=p.loadout.weapon;out.loadout.quality=p.loadout.quality;}
    for(const [id,c] of Object.entries(out.characters)){const stored=p.characters?.[id];if(!stored)continue;
      if(Number.isInteger(stored.points)&&stored.points>=0)c.points=stored.points;
      for(const t of TALENTS)if(stored.talents?.includes(t.id)&&t.requires.every(r=>c.talents.includes(r)))c.talents.push(t.id);
      if(stored.skills?.length===2&&new Set(stored.skills).size===2&&stored.skills.every(s=>CHARACTERS[id].skills.includes(s)))c.skills=[...stored.skills];
    }
  }catch{}return out;
}
export const collectionPoints=(p,w)=>rounded(Object.values(p.collection[w]).reduce((n,v)=>n+v,0));
export const collectionCount=(p,w)=>Object.values(p.collection[w]).reduce((n,v)=>n+Math.floor(v/100),0);
export const ownedQuality=(p,w,q)=>!!QUALITIES[q]&&p.collection[w]?.[q]>=100;
export function weaponDropChances(profile){
  const weapons=Object.keys(WEAPONS),count=weapons.length;
  const unlocked=new Set(weapons.filter(w=>Object.keys(QUALITIES).some(q=>{
    const points=profile?.collection?.[w]?.[q];return Number.isFinite(points)&&points>=100;
  })));
  const locked=count-unlocked.size,base=1/count;
  // Halve the original equal share once, then distribute the remainder to locked types.
  // An absent profile preserves equal sampling for standalone callers.
  return Object.fromEntries(weapons.map(w=>[w,!locked||!unlocked.size?base:unlocked.has(w)?base/2:base+unlocked.size*base/(2*locked)]));
}
export function rollReward(floor,random=Math.random,profile){
  const chances=Object.entries(weaponDropChances(profile));
  let weapon=chances.at(-1)[0],weaponPick=random();
  for(const [id,chance]of chances){weaponPick-=chance;if(weaponPick<0){weapon=id;break;}}
  let pick=random()*100,quality='common';for(const [id,q]of Object.entries(QUALITIES)){pick-=q.weight;if(pick<0){quality=id;break;}}
  return {id:`node-${floor}`,floor,weapon,quality,amount:100};
}
export function learnTalent(profile,character,id){
  const c=profile.characters[character],t=TALENTS.find(t=>t.id===id);
  if(!c||!t||c.talents.includes(id)||c.points<t.cost||!t.requires.every(r=>c.talents.includes(r)))return false;
  c.points-=t.cost;c.talents.push(id);return true;
}
export function resetTalents(profile,character){
  const c=profile.characters[character];if(!c)return;
  c.points+=TALENTS.filter(t=>c.talents.includes(t.id)).reduce((n,t)=>n+t.cost,0);c.talents=[];
}
