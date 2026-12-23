(function(root){
'use strict';
const D=root.FOREST_DATA,C=Object.fromEntries(D.components.map(c=>[c.id,c])),S=root.FOREST_SVGS||{};
const clone=v=>JSON.parse(JSON.stringify(v)),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const overlap=(a,b,p=0)=>a.x<b.x+b.w+p&&a.x+a.w+p>b.x&&a.y<b.y+b.h+p&&a.y+a.h+p>b.y;
const hash=s=>{let h=2166136261;for(const c of String(s)){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0};
const hash64=s=>{let h=1469598103934665603n;for(const c of String(s)){h^=BigInt(c.codePointAt(0));h=BigInt.asUintN(64,h*1099511628211n)}return h.toString(16).padStart(16,'0')};
function assetFingerprint(){return hash64(Object.keys(S).sort().map(id=>id+'|'+S[id].w+'x'+S[id].h+'|'+S[id].body).join('\n'))}
function random(seed){let a=hash(seed);return()=>{a+=0x6d2b79f5;let t=Math.imul(a^a>>>15,a|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
const snap=v=>Math.round(v/32)*32;
function instance(component,x,y,w,h,extra={}){const c=C[component];return{uid:'',component,x,y,w:w??c.w,h:h??c.h,locked:false,...extra}}
function ranges(){return Object.fromEntries(D.components.map(c=>[c.id,{min:c.range[0],max:c.range[1],locked:false}]))}
function assignIds(items){const counts={};for(const i of items)i.uid=i.component+'-'+(counts[i.component]=(counts[i.component]||0)+1);return items}
function componentRules(model){return D.components.map(c=>{const r=model.ranges?.[c.id]||{min:c.range[0],max:c.range[1],locked:false};return c.id+':'+r.min+'-'+r.max+(r.locked?'L':'')}).join('|')}
function loadPreset(id){const p=D.presets.find(p=>p.id===id)||D.presets[1];return{schemaVersion:3,generatorVersion:D.generatorVersion,project:D.project,code:'PROJECT-'+p.id,room:p.id,name:p.label,instances:assignIds(clone(p.instances)),ranges:ranges(),generationNotes:[],provenance:'项目碰撞基线；装饰为组件示例'}}
function seedFrame(base){const explicit=base.instances.filter(i=>i.locked||base.ranges?.[i.component]?.locked);const required=explicit.filter(i=>C[i.component]?.required);const fixed=explicit.filter(i=>!C[i.component]?.required);
 const frame=[...fixed,...required];if(!frame.some(i=>i.component==='ground'))frame.unshift(instance('ground',0,480,1024,96));if(!frame.some(i=>i.component==='entry'))frame.push(instance('entry',64,416,32,64));if(!frame.some(i=>i.component==='exit'))frame.push(instance('exit',960,416,32,64));
 return{...clone(base),room:'FREE',name:'王庭自由拼装',instances:assignIds(frame),provenance:'组件规则随机生成；项目基线仅供参考'};}
function grid(items){const solid=Array.from({length:18},()=>Array(32).fill(0)),one=solid.map(r=>r.slice());
 for(const i of items){const collision=C[i.component]?.collision;if(!['solid','oneWay'].includes(collision))continue;for(let y=Math.floor(i.y/32);y<Math.ceil((i.y+(collision==='oneWay'?1:i.h))/32);y++)for(let x=Math.floor(i.x/32);x<Math.ceil((i.x+i.w)/32);x++)if(x>=0&&x<32&&y>=0&&y<18)(collision==='solid'?solid:one)[y][x]=1}
 for(const i of items.filter(i=>C[i.component]?.collision==='carve'))for(let y=Math.floor(i.y/32);y<Math.ceil((i.y+i.h)/32);y++)for(let x=Math.floor(i.x/32);x<Math.ceil((i.x+i.w)/32);x++)if(x>=0&&x<32&&y>=0&&y<18){solid[y][x]=0;one[y][x]=0}
 return{solid,one};}
function surfaces(items){const g=grid(items),out=[];for(let y=0;y<18;y++){let start=-1;for(let x=0;x<=32;x++){const on=x<32&&(g.one[y][x]||g.solid[y][x]&&(y===0||!g.solid[y-1][x]));if(on&&start<0)start=x;if(!on&&start>=0){out.push({x:start*32,y:y*32,w:(x-start)*32,h:0});start=-1}}}return out}
function floorAt(items,x){return surfaces(items).filter(s=>x>=s.x&&x<=s.x+s.w).sort((a,b)=>b.y-a.y)[0]}
function bodyBlocked(g,x,feet){const left=x-11,right=x+11,top=feet-50;for(let y=Math.max(0,Math.floor(top/32));y<=Math.min(17,Math.floor((feet-.01)/32));y++)for(let tx=Math.max(0,Math.floor(left/32));tx<=Math.min(31,Math.floor((right-.01)/32));tx++)if(g.solid[y][tx])return true;return false}
function jumpEdge(a,b,g){if(a===b)return true;if(a.y-b.y>96.1)return false;const gap=Math.max(b.x-(a.x+a.w),a.x-(b.x+b.w),0);if(gap>224)return false;
 const starts=[a.x+12,a.x+a.w/2,a.x+a.w-12];const targets=[b.x+12,b.x+b.w/2,b.x+b.w-12];
 for(const start of starts)for(const target of targets){if(start<11||start>1013)continue;let x=start,y=a.y,vy=-384;for(let tick=0;tick<90;tick++){const oldY=y;vy+=768/60;x+=Math.sign(target-x)*Math.min(224/60,Math.abs(target-x));y+=vy/60;if(x<11||x>1013)break;if(vy>=0){const hit=[];for(let row=Math.max(0,Math.floor(oldY/32));row<=Math.min(17,Math.ceil(y/32));row++){const sy=row*32;if(oldY<=sy+.01&&y>=sy&&((g.solid[row]?.[Math.floor((x-10)/32)]||g.solid[row]?.[Math.floor((x+10)/32)])||(g.one[row]?.[Math.floor((x-10)/32)]||g.one[row]?.[Math.floor((x+10)/32)])))hit.push(sy)}if(hit.length){const land=Math.min(...hit);if(land===b.y&&x>=b.x+11&&x<=b.x+b.w-11&&!bodyBlocked(g,x,land))return true;break}}if(bodyBlocked(g,x,y)||y>626)break;}}
 return false;}
function traversal(items){const ss=surfaces(items),g=grid(items);const entry=items.find(i=>i.component==='entry'),exit=items.find(i=>i.component==='exit');if(!entry||!exit)return{ok:false,detail:'入口或出口缺失',unreachable:[]};
 const locate=i=>ss.findIndex(s=>Math.abs(s.y-(i.y+i.h))<2&&i.x+i.w/2>=s.x+11&&i.x+i.w/2<=s.x+s.w-11);
 const from=locate(entry),to=locate(exit);if(from<0||to<0)return{ok:false,detail:'入口／出口脚下没有匹配落脚面',unreachable:[]};
 const seen=new Set([from]),queue=[from];while(queue.length){const at=queue.shift();for(let n=0;n<ss.length;n++)if(!seen.has(n)&&jumpEdge(ss[at],ss[n],g)){seen.add(n);queue.push(n)}}return{ok:seen.has(to),detail:seen.has(to)?'主路通过基础跳跃轨迹近似检查':'主路断开，出口不可达',unreachable:ss.filter((s,i)=>!seen.has(i)),surfaceCount:ss.length};}
function validate(model){const items=model.instances,errors=[],warnings=[];const g=grid(items);if(items.length>300)errors.push('实例数量超过 300');for(const id of ['entry','exit'])if(items.filter(i=>i.component===id).length!==1)errors.push(id==='entry'?'必须恰好有一个入口':'必须恰好有一个出口');
 for(const i of items){const c=C[i.component];if(!c){errors.push('未知组件 '+i.component);continue}if(![i.x,i.y,i.w,i.h].every(Number.isFinite)||i.w<=0||i.h<=0||i.x<0||i.y<0||i.x+i.w>1024||i.y+i.h>576)errors.push(c.label+' 超出边界或尺寸非法');if(['solid','oneWay','carve'].includes(c.collision)&&[i.x,i.y,i.w,i.h].some(v=>v%32))errors.push(c.label+' 必须对齐 32px 网格');}
 for(const i of items.filter(i=>['entry','exit'].includes(i.component))){if(bodyBlocked(g,i.x+i.w/2,i.y+i.h))errors.push(C[i.component].label+' 净空被实体遮挡')}
 const t=errors.length?{ok:false,detail:'先修复结构错误',unreachable:[]}:traversal(items);if(!t.ok)errors.push(t.detail);if(t.unreachable.length)warnings.push(t.unreachable.length+' 段可站面未通过基础动作到达检查');
 const structs=items.filter(i=>['solid','oneWay'].includes(C[i.component]?.collision));for(let a=0;a<structs.length;a++)for(let b=a+1;b<structs.length;b++)if(overlap(structs[a],structs[b]))warnings.push('结构存在相交：'+C[structs[a].component].label+' / '+C[structs[b].component].label);
 for(const i of items.filter(i=>['melee','ranged','boss'].includes(i.component))){const s=surfaces(items).find(s=>Math.abs(s.y-(i.y+i.h))<2&&i.x>=s.x&&i.x+i.w<=s.x+s.w);if(!s)warnings.push(C[i.component].label+' 未完整贴合站立面');}
 if(model.room==='BOSS'&&items.some(i=>C[i.component]?.collision==='oneWay'||['melee','ranged','gap'].includes(i.component)))warnings.push('首领房含额外平台、缺口或普通候选区，需要单独运行验收');
 return{ok:!errors.length,errors:[...new Set(errors)],warnings:[...new Set(warnings)],traversal:t,grid:g};}
function count(items,id){return items.filter(i=>i.component===id).length}
function candidate(c,items,r){const rr=(min,max)=>min+Math.floor(r()*(max-min+1)),ss=surfaces(items).filter(s=>s.w>=Math.min(c.w,128));let w=c.w,h=c.h,x,y;
 if(c.id==='ground')return instance(c.id,0,480,1024,96);
 if(c.placement==='gap'){w=rr(1,3)*32;h=96;x=rr(7,24)*32;y=480;}
 else if(c.placement==='platform'){w=rr(2,6)*32;h=32;x=rr(6,Math.floor((928-w)/32))*32;y=[384,416][rr(0,1)];}
 else if(c.placement==='block'){w=rr(2,4)*32;h=32;x=rr(7,24)*32;y=448;}
 else if(c.placement==='ceiling'){x=rr(0,Math.floor((1024-w)/32))*32;y=0;}
 else if(c.placement==='support'){const p=items.filter(i=>C[i.component]?.collision==='oneWay')[rr(0,Math.max(0,items.filter(i=>C[i.component]?.collision==='oneWay').length-1))];if(!p)return null;x=clamp(p.x+(r()<.5?0:p.w-w),0,1024-w);y=p.y+32;h=Math.min(h,480-y);if(h<=0)return null;}
 else {const options=ss.filter(s=>s.w>=Math.min(w,128)&&(c.category!=='marker'||s.w>=w));if(!options.length)return null;const s=options[rr(0,options.length-1)];if(c.id==='boss'){w=Math.min(512,s.w);h=160}x=s.x+Math.floor(r()*Math.max(1,s.w-w)/16)*16;y=s.y-h;}
 return instance(c.id,x,y,w,h);
}
function placeable(i,items){const c=C[i.component];if(i.x<0||i.y<0||i.x+i.w>1024||i.y+i.h>576)return false;const safe=items.filter(i=>['entry','exit'].includes(i.component)).map(i=>({x:i.x-48,y:i.y-32,w:i.w+96,h:i.h+32}));if(safe.some(s=>overlap(i,s)))return false;
 if(c.category==='structure'){if(items.some(s=>C[s.component]?.category==='structure'&&s.component!=='ground'&&overlap(i,s,16)))return false;if(c.collision==='oneWay'&&items.some(s=>C[s.component]?.collision==='solid'&&overlap(i,s)))return false;}
 else if(c.category!=='marker'){if(items.some(s=>C[s.component]?.category!=='structure'&&C[s.component]?.category!=='marker'&&overlap(i,s,8)))return false;}
 return true;
}
function generate(base,seed,mode='all',region=null,onlyId=null){const freeSeed=mode==='all'&&!region&&!onlyId;const source=freeSeed?seedFrame(base):base;const m=clone(source),stream=String(seed)+'|'+componentRules(m),r=random(stream);m.code=seed;m.randomSeed=seed;m.name=freeSeed?'王庭自由拼装':m.name;m.provenance=freeSeed?'组件规则随机生成；项目基线仅供参考':'SVG 组件随机候选';m.generationNotes=[];
 const editable=i=>!i.locked&&!m.ranges[i.component]?.locked&&!['entry','exit'].includes(i.component)&&(!onlyId||i.component===onlyId)&&(mode!=='decoration'||['decoration','landmark'].includes(C[i.component].category))&&(!region||(i.x>=region.x&&i.y>=region.y&&i.x+i.w<=region.x+region.w&&i.y+i.h<=region.y+region.h));
 const kept=m.instances.filter(i=>!editable(i));const inScope=c=>(!onlyId||c.id===onlyId)&&(mode!=='decoration'||['decoration','landmark'].includes(c.category))&&!m.ranges[c.id]?.locked&&!['entry','exit'].includes(c.id);
 let items=clone(kept);if(!items.some(i=>i.component==='ground')){items.unshift(instance('ground',0,480,1024,96));}
 // Random streams use explicit code; all resulting instances are stored in the recipe.
 const order=[...D.components].sort((a,b)=>((a.category==='structure'?0:a.category==='marker'?2:1)-(b.category==='structure'?0:b.category==='marker'?2:1))||a.id.localeCompare(b.id));
 for(const c of order){if(!inScope(c)||c.id==='ground')continue;const rule=m.ranges[c.id]||{min:0,max:0};let min=clamp(Math.floor(rule.min),0,64),max=clamp(Math.floor(rule.max),min,64);
 const wanted=min+Math.floor(r()*(max-min+1)),existing=count(items,c.id);let done=existing;for(let n=existing;n<wanted&&items.length<300;n++){let placed=false;for(let tryN=0;tryN<80;tryN++){const i=candidate(c,items,r);if(!i||region&&!(i.x>=region.x&&i.y>=region.y&&i.x+i.w<=region.x+region.w&&i.y+i.h<=region.y+region.h)||!placeable(i,items))continue;if(c.category==='structure'&&!traversal([...items,i]).ok)continue;items.push(i);done++;placed=true;break}if(!placed)break}
 if(done<wanted)m.generationNotes.push(c.label+'：目标 '+wanted+'，实际 '+done+'（空间／锁定约束）');if(existing>max)m.generationNotes.push(c.label+'：锁定实例 '+existing+' 超过上限 '+max);
 }
 m.instances=assignIds(items); // Preserve immutable IDs for retained instances, even when another type rerolls.
 const reserved=new Set(kept.map(i=>i.uid));for(let n=0;n<m.instances.length;n++){const i=m.instances[n],old=kept.find(k=>k.component===i.component&&k.x===i.x&&k.y===i.y&&k.w===i.w&&k.h===i.h);if(old)i.uid=old.uid;else{let uid='gen-'+hash(seed+'|'+n).toString(36);while(reserved.has(uid))uid+='x';i.uid=uid;reserved.add(uid)}}
 const v=validate(m);if(!v.ok){m.instances=clone(freeSeed?source.instances:base.instances);m.generationNotes.unshift('生成未通过结构检查，保留原布局：'+v.errors.join('；'));m.provenance=freeSeed?'组件规则随机生成；项目基线仅供参考':base.provenance}return m;
}
function validateImport(value){if(!value||value.schemaVersion!==3||!Array.isArray(value.instances)||value.instances.length>300)throw Error('需要 v3 地图配方，最多 300 个实例');const m=clone(value),uids=new Set();for(const i of m.instances){if(!C[i.component])throw Error('未知组件 '+i.component);if(![i.x,i.y,i.w,i.h].every(Number.isFinite)||i.x<0||i.y<0||i.w<=0||i.h<=0||i.x+i.w>1024||i.y+i.h>576)throw Error('实例坐标或尺寸不合法');if(typeof i.uid!=='string'||uids.has(i.uid))throw Error('实例编号缺失或重复');if(typeof i.locked!=='boolean')throw Error('实例锁定字段不合法');uids.add(i.uid)}m.ranges={...ranges(),...m.ranges};for(const rule of Object.values(m.ranges))if(!Number.isInteger(rule.min)||!Number.isInteger(rule.max)||rule.min<0||rule.max<rule.min||rule.max>64||typeof rule.locked!=='boolean')throw Error('组件数量范围应为 0～64');return m;}
function recipeInstances(m){return m.instances.map(i=>({uid:String(i.uid),component:i.component,x:i.x,y:i.y,w:i.w,h:i.h,locked:Boolean(i.locked)})).sort((a,b)=>[a.component,a.x,a.y,a.w,a.h,a.uid].map(String).join('|').localeCompare([b.component,b.x,b.y,b.w,b.h,b.uid].map(String).join('|')))}
function recipeRanges(m){return Object.fromEntries(D.components.map(c=>{const r=m.ranges?.[c.id]||{min:c.range[0],max:c.range[1],locked:false};return[c.id,{min:r.min,max:r.max,locked:Boolean(r.locked)}]}))}
function recipePayload(m){return{schemaVersion:4,libraryId:D.libraryId||'forest-court-svg',generatorVersion:D.generatorVersion,project:D.project,canvas:{width:D.size.w,height:D.size.h,grid:D.size.grid},assetFingerprint:assetFingerprint(),metadata:{name:m.name||'完整地图配方',room:m.room||'FREE'},instances:recipeInstances(m),ranges:recipeRanges(m)}}
function bytesToBase64(bytes){let binary='';for(const b of bytes)binary+=String.fromCharCode(b);return btoa(binary)}
function base64ToBytes(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0))}
function recipeCode(m){const json=JSON.stringify(recipePayload(m));return'FC4.'+bytesToBase64(new TextEncoder().encode(json))+'.'+hash64(json)}
function decodeRecipe(code,base){const text=String(code||'').replace(/\s+/g,''),parts=text.split('.');if(parts.length!==3||parts[0]!=='FC4')throw Error('需要 FC4 完整地图码；普通文字种子已移除');let json,payload;try{json=new TextDecoder().decode(base64ToBytes(parts[1]));if(hash64(json)!==parts[2])throw Error('checksum');payload=JSON.parse(json)}catch{throw Error('地图码损坏、校验失败或不是有效的 FC4 格式')}if(payload.schemaVersion!==4||!Array.isArray(payload.instances)||!payload.ranges)throw Error('地图码版本或字段不完整');const m=validateImport({schemaVersion:3,generatorVersion:payload.generatorVersion||D.generatorVersion,project:payload.project||D.project,name:payload.metadata?.name||'完整地图配方',room:payload.metadata?.room||'FREE',instances:payload.instances,ranges:payload.ranges,generationNotes:[],provenance:'FC4 完整地图码载入'});if(payload.assetFingerprint&&payload.assetFingerprint!==assetFingerprint())m.generationNotes.push('素材库指纹与地图码不同；已按当前 SVG 素材载入实例');return m}
function geometrySignature(m){return JSON.stringify(grid(m.instances))}
function matches(m){const g=grid(m.instances),score=p=>{const pg=grid(p.instances);let common=0,total=0;for(let y=0;y<18;y++)for(let x=0;x<32;x++)for(const key of ['solid','one']){if(g[key][y][x]||pg[key][y][x])total++;if(g[key][y][x]&&pg[key][y][x])common++}return Math.round(common/Math.max(1,total)*100)};return D.presets.map(p=>({id:p.id,label:p.label,score:score(p)})).sort((a,b)=>b.score-a.score)}
root.ForestEngine={C,D,clone,clamp,overlap,hash,random,snap,instance,ranges,loadPreset,grid,surfaces,floorAt,traversal,validate,generate,validateImport,recipeCode,decodeRecipe,geometrySignature,matches,candidate,placeable,componentRules,assetFingerprint};
})(globalThis);
