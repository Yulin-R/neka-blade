import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const { createFigure } = await import(pathToFileURL(join(homedir(), '.codex/skills/pixelcore/assets/engine/anim/figure.js')).href);
const OUT = fileURLToPath(new URL('.', import.meta.url));
const C = { ink:0x161c29, steelDark:0x536578, steel:0x94a8b6, edge:0xd2dce0,
  woodDark:0x5b4c45, wood:0x947555, woodLight:0xb99a6d, gold:0xd6b279,
  wrap:0x3e5962, ivory:0xe2d9c9, green:0x648570, leaf:0x9fb390,
  crystal:0x82ced7, crystalLight:0xc4e8e0, violet:0x82718e, coral:0xcf827b };
const hex = value => '#' + value.toString(16).padStart(6,'0');
const esc = value => String(value).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const weapons = [
  {id:'blade',name:'巡行刀',tag:'轻快 · 短单刃',note:'微弧短刃，短护手与柄端坠带；快斩时轮廓保持紧凑。',grip:[32,52],tip:[33,28]},
  {id:'longblade',name:'坠星长刀',tag:'蓄势 · 双手长刃',note:'宽长符纹刀身，低持后拖，刀身前端贴地；用拖曳姿态表达重量，攻击前再抬刀。',grip:[32,52],support:[32,61],tip:[33,6]},
  {id:'rapier',name:'风针细剑',tag:'精准 · 细刃弧护手',note:'笔直银青窄刃，金色弧护手；重刺方向从剑尖就能读出。',grip:[32,52],tip:[32,14]},
  {id:'hammer',name:'裂岩重锤',tag:'破盾 · 厚金属锤头',note:'倒角金属头、金箍和木长柄；用集中块面表达重量。',grip:[32,52],support:[32,61],head:[32,24]},
  {id:'bow',name:'林弦弓',tag:'贯穿 · 叶梢弯木',note:'弓身向外拱、弓梢向内收，弦在靠角色的一侧；箭头朝外，留出清楚的弓腹负形。',grip:[28,36],support:[38,36],stringEnds:[[31,14],[31,58]],aim:[9,36]},
  {id:'staff',name:'星枝法杖',tag:'覆盖 · 月冠枝托',note:'开口枝托夹住小晶体；冠与晶体之间留出负形，不靠大光球。',grip:[32,50],crystal:[32,16],aim:[32,2]},
];

function makeWeapon(meta) {
  const parts = Object.fromEntries(Object.entries(C).filter(([key]) => key !== 'ink').map(([key,color]) => [key,{ramp:[color,color],flat:true,seam:false}]));
  const f = createFigure({size:[96,96],root:[48,72],parts,outline:C.ink,selout:false,light:[-.6,-.8],maxRects:1024});
  f.begin({turn:1});
  const poly = (name, points) => f.poly(points.map(p=>p[0]),points.map(p=>p[1]),points.length,f.part[name]);
  const rect = (name,x,y,w,h) => poly(name,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
  if (meta.id === 'blade') {
    poly('gold',[[-1,-5],[-5,-8],[-8,-8],[-6,-11],[-2,-9],[1,-5]]);
    poly('steelDark',[[-2,6],[-2,20],[1,25],[5,23],[4,12],[2,6]]);
    poly('steel',[[-1,8],[-1,20],[1,23],[3,22],[3,12],[1,8]]);
    poly('edge',[[3,12],[4,21],[2,24],[1,23],[2,20],[2,13]]);
    rect('wrap',-1,-5,3,11); rect('ivory',-1,-3,3,2); rect('gold',-2,-6,5,2);
    poly('gold',[[-5,5],[-4,7],[4,7],[6,5],[4,4],[-4,4]]);
    rect('steel',-3,5,6,1);
  } else if (meta.id === 'longblade') {
    poly('steelDark',[[-4,10],[-4,42],[1,47],[7,44],[6,15],[3,10]]);
    poly('steel',[[-3,12],[-3,41],[1,45],[5,43],[4,16],[2,12]]);
    poly('edge',[[4,16],[5,42],[1,46],[0,44],[3,41],[3,17]]);
    rect('violet',-2,27,2,9); rect('gold',-2,33,4,2); rect('gold',-2,28,3,2);
    rect('woodDark',-2,-11,4,20); rect('wrap',-1,-9,3,16);
    for (const y of [-7,-2,3]) rect('ivory',-1,y,3,2);
    poly('gold',[[-6,9],[-7,7],[-2,7],[3,8],[7,11],[7,12],[2,10]]);
    rect('steel',-3,8,5,2); rect('gold',-2,-12,5,3);
  } else if (meta.id === 'rapier') {
    poly('steelDark',[[-1,5],[-1,35],[0,39],[2,35],[2,5]]);
    poly('edge',[[0,8],[0,35],[1,37],[1,8]]);
    rect('steel',-1,10,1,23);
    poly('gold',[[-5,3],[-6,7],[-4,10],[0,10],[5,7],[5,2],[2,-2],[1,-1],[3,3],[3,6],[0,8],[-3,7],[-3,4]]);
    rect('wrap',-1,-6,3,10); rect('ivory',-1,-3,3,2);
    rect('gold',-2,-7,5,2); rect('gold',-4,4,8,2);
  } else if (meta.id === 'hammer') {
    rect('woodDark',-2,-11,5,39); rect('wood',-1,-9,3,35); rect('woodLight',-1,5,1,15);
    rect('wrap',-2,-6,5,13); rect('ivory',-1,-3,3,2); rect('ivory',-1,2,3,2);
    poly('steelDark',[[-13,24],[-10,35],[9,36],[13,32],[12,24],[8,22],[-9,22]]);
    poly('steel',[[-11,26],[-9,33],[8,34],[11,31],[10,26],[7,24],[-8,24]]);
    poly('edge',[[-10,29],[-9,33],[7,34],[9,32],[-6,31],[-7,26]]);
    poly('steelDark',[[7,25],[11,27],[11,31],[8,33],[6,31],[6,26]]);
    rect('gold',-2,23,4,12); rect('woodLight',-1,25,2,7);
    rect('steelDark',-8,25,3,3); rect('gold',-2,-12,5,2);
  } else if (meta.id === 'bow') {
    const limb=(name,points)=>poly(name,points.map(([x,y])=>[-x,y]));
    limb('woodDark',[[0,0],[-3,7],[-8,15],[-7,21],[-3,24],[-2,21],[-5,16],[-1,8],[3,1],[3,-1],[-1,-8],[-5,-16],[-2,-21],[-3,-24],[-7,-21],[-8,-15],[-3,-7]]);
    limb('wood',[[-1,0],[-4,8],[-7,15],[-6,20],[-4,21],[-5,16],[-2,8],[2,0],[-2,-8],[-5,-16],[-4,-21],[-6,-20],[-7,-15],[-4,-8]]);
    limb('green',[[-5,16],[-9,20],[-8,25],[-4,23],[-2,19]]);
    limb('leaf',[[-7,20],[-7,23],[-5,22],[-4,19]]);
    limb('green',[[-5,-16],[-9,-20],[-8,-25],[-4,-23],[-2,-19]]);
    limb('leaf',[[-7,-20],[-7,-23],[-5,-22],[-4,-19]]);
    rect('wrap',-1,-4,4,8); rect('gold',-1,2,4,2); rect('ivory',-1,-2,4,2);
  } else {
    poly('woodDark',[[-2,-14],[-2,24],[-5,29],[-4,32],[1,27],[2,-13]]);
    poly('wood',[[-1,-12],[-1,24],[-4,30],[-3,30],[1,25],[1,-12]]);
    rect('wrap',-2,-5,4,12); rect('ivory',-1,-3,3,2); rect('gold',-2,6,4,3);
    poly('woodDark',[[-2,26],[-8,30],[-9,36],[-6,41],[-4,39],[-6,34],[-4,31],[1,28],[5,31],[6,35],[4,39],[6,41],[9,36],[8,31],[3,27]]);
    poly('woodLight',[[-3,28],[-6,31],[-7,35],[-6,38],[-5,34],[-3,31],[1,29]]);
    poly('gold',[[2,28],[5,31],[7,35],[6,39],[8,36],[7,31],[3,27]]);
    poly('violet',[[-3,34],[0,39],[3,34],[0,30]]);
    poly('crystal',[[-2,34],[0,38],[2,34],[0,31]]); rect('crystalLight',-1,34,2,2);
    rect('gold',-2,-14,4,2);
  }
  f.finish();
  const boxes=[];
  f.draw({rect(x,y,w,h,color){boxes.push({x,y,w,h,color:hex(color)});}},...meta.grip);
  // Keep the taut one-pixel cord visible above the figure kit's silhouette edge.
  if(meta.id==='bow') for(let y=14;y<=58;y++) {
    const x=Math.round(31+7*(1-Math.abs(y-36)/22));
    boxes.push({x,y,w:1,h:1,color:hex(C.ivory)});
  }
  assert.equal(f.stats().dropped,0);
  return {...meta,boxes,colors:new Set(gridOf(boxes,64,72).filter(Boolean)).size,bounds:bounds(boxes)};
}

function bounds(boxes) {
  const x=Math.min(...boxes.map(r=>r.x)), y=Math.min(...boxes.map(r=>r.y));
  return [x,y,Math.max(...boxes.map(r=>r.x+r.w))-x,Math.max(...boxes.map(r=>r.y+r.h))-y];
}
function gridOf(boxes,w,h) {
  const grid=Array(w*h).fill(null);
  for(const r of boxes) for(let y=r.y;y<r.y+r.h;y++) for(let x=r.x;x<r.x+r.w;x++) if(x>=0&&y>=0&&x<w&&y<h) grid[y*w+x]=r.color;
  return grid;
}
function runs(grid,w,h) {
  const result=[];
  for(let y=0;y<h;y++) for(let x=0;x<w;) {
    const color=grid[y*w+x], start=x++;
    while(x<w&&grid[y*w+x]===color) x++;
    if(color) result.push({x:start,y,w:x-start,h:1,color});
  }
  return result;
}
function line(grid,a,b,width,color) {
  const dx=b[0]-a[0],dy=b[1]-a[1], length=dx*dx+dy*dy;
  for(let y=Math.max(0,Math.floor(Math.min(a[1],b[1])-width));y<Math.min(88,Math.max(a[1],b[1])+width);y++) {
    for(let x=Math.max(0,Math.floor(Math.min(a[0],b[0])-width));x<Math.min(96,Math.max(a[0],b[0])+width);x++) {
      const t=length?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/length)):0;
      if((x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2<=(width/2)**2) grid[y*96+x]=color;
    }
  }
}

const source=readFileSync(new URL('../character-references-20261210/revision3/native-scale.svg',import.meta.url),'utf8');
const groups=[...source.matchAll(/<g transform="translate\(\d+ 0\)">([\s\S]*?)<\/g>/g)];
const heroes=[{id:'wanderer',name:'浪客',cloth:'#314a6a',light:'#547a9e'},{id:'warden',name:'林卫',cloth:'#334f49',light:'#648570'},{id:'mystic',name:'星术师',cloth:'#4b435d',light:'#82718e'}].map((hero,i)=>({
  ...hero,boxes:[...groups[i][1].matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" fill="(#[a-f0-9]+)"\/>/g)].map(m=>({x:+m[1],y:+m[2],w:+m[3],h:+m[4],color:m[5]}))
}));
const art=weapons.map(makeWeapon);

function makeFit(hero,weapon) {
  const original=gridOf(hero.boxes,72,72), grid=Array(96*88).fill(null);
  // Imply the hold through placement; keep the source pose and quiet its bright palms.
  const hiddenHands=[];
  for(let y=0;y<72;y++) for(let x=0;x<72;x++) {
    const hand=y>=48&&y<=54&&((x>=20&&x<=26)||(x>=46&&x<=53))&&original[y*72+x]===hex(C.ivory);
    grid[(y+8)*96+x+20]=hand?hero.cloth:original[y*72+x];
    if(hand) hiddenHands.push([x+20,y+8]);
  }
  const poses={blade:[43,56,-24],longblade:[48,54,-108],rapier:[43,56,-22],hammer:[43,54,-32],bow:[43,47,0],staff:[43,55,-14]};
  const [gx,gy,degrees]=poses[weapon.id],angle=degrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const point=([x,y])=>[Math.round(gx+(x-weapon.grip[0])*c-(y-weapon.grip[1])*s),Math.round(gy+(x-weapon.grip[0])*s+(y-weapon.grip[1])*c)];
  const grips=[point(weapon.grip),...(weapon.support?[point(weapon.support)]:[])];
  const weaponPixels=gridOf(weapon.boxes,64,72), laid=Array(96*88).fill(null);
  for(let y=0;y<88;y++) for(let x=0;x<96;x++) {
    const dx=x-gx,dy=y-gy;
    const sx=Math.round(weapon.grip[0]+dx*c+dy*s),sy=Math.round(weapon.grip[1]-dx*s+dy*c);
    if(sx>=0&&sy>=0&&sx<64&&sy<72) laid[y*96+x]=weaponPixels[sy*64+sx];
  }
  if(weapon.id==='bow') {
    const [ax,ay]=point(weapon.aim);
    line(laid,[ax,ay],point(weapon.support),1,hex(C.woodLight));
    line(laid,[ax,ay],[ax+3,ay-2],2,hex(C.edge)); line(laid,[ax,ay],[ax+3,ay+2],2,hex(C.edge));
  }
  for(let i=0;i<grid.length;i++) if(laid[i]) grid[i]=laid[i];
  const eyePixelsPreserved=original.every((color,i)=>!['#82ced7','#c4e8e0'].includes(color)||grid[(Math.floor(i/72)+8)*96+i%72+20]===color);
  return {id:hero.id+':'+weapon.id,hero:hero.id,weapon:weapon.id,holding:'implied',pose:weapon.id==='longblade'?'ground-drag':'ready',grips,hiddenHands,eyePixelsPreserved,weaponBounds:bounds(runs(laid,96,88)),weaponBoxes:runs(laid,96,88),boxes:runs(grid,96,88)};
}
const fits=heroes.flatMap(hero=>art.map(weapon=>makeFit(hero,weapon)));
const markup=boxes=>boxes.map(r=>'<rect x="'+r.x+'" y="'+r.y+'" width="'+r.w+'" height="'+r.h+'" fill="'+r.color+'"/>').join('');
const text=(value,x,y,size=16,color='#e2ddd1',extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+color+'" '+extra+'>'+esc(value)+'</text>';
const rect=(x,y,w,h,color,r=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+color+'"/>';
const group=(boxes,x,y,scale=1)=>'<g shape-rendering="crispEdges" transform="translate('+x+' '+y+') scale('+scale+')">'+markup(boxes)+'</g>';
function svg(w,h,title,body,background=true) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(title)+'"><title>'+esc(title)+'</title>'+(background?rect(0,0,w,h,'#222c35'):'')+'<g font-family="Microsoft YaHei,system-ui,sans-serif">'+body+'</g></svg>';
}

let board=text('NEKA BLADE  /  FIELD ARMORY',40,43,14,'#9baeb6','letter-spacing="3"');
board+=text('林境武备 · 六把共享武器',40,88,32)+text('外形提案 01',1240,50,15,'#d6b279','text-anchor="end"');
board+=text('钢青 × 木褐 × 淡金  ·  同一原生像素比例  ·  保留已有动作身份',40,119,16,'#a8b9bf');
for(let i=0;i<art.length;i++) {
  const weapon=art[i],x=28+i%3*416,y=146+Math.floor(i/3)*420;
  board+=rect(x,y,392,400,'#293741',5);
  board+=text('0'+(i+1)+' / '+weapon.tag,x+20,y+30,15,'#a8b9bf');
  const rootY=weapon.id==='bow'?y+194:y+262;
  board+=group(weapon.boxes,x+196-weapon.grip[0]*5,rootY-weapon.grip[1]*5,5);
  board+=text(weapon.name,x+20,y+355,25);
  board+=text(weapon.bounds[2]+'×'+weapon.bounds[3]+' px  /  '+weapon.colors+' 色  /  5×',x+20,y+383,14,'#9baeb6');
}
board+=text('1× / 原生像素对照',40,1014,15,'#a8b9bf');
for(let i=0;i<art.length;i++) board+=group(art[i].boxes,264+i*148,1010,1);
board+=text('静态形态与配装方案 · 三角色共享六武器 · 未修改数值、命中范围或游戏素材',40,1130,15,'#9baeb6');
writeFileSync(join(OUT,'weapons.svg'),svg(1280,1160,'六武器外形总览',board));

let fitting=text('EQUIPMENT STUDY  /  SHARED LOADOUTS',36,42,14,'#9baeb6','letter-spacing="3"');
fitting+=text('三角色 · 十八种等比例配装',36,86,30);
fitting+=text('长刀低持拖地 · 弓身朝外／弦靠内 · 省略具象持械手 / 正面姿态示意，统一 2×',36,119,15,'#a8b9bf');
for(let col=0;col<6;col++) fitting+=text(art[col].name,128+col*204,157,18,'#d6b279','text-anchor="middle"');
for(let row=0;row<3;row++) {
  const y=184+row*266;
  fitting+=text(heroes[row].name,36,y+16,19,'#a8dce1');
  for(let col=0;col<6;col++) {
    const x=28+col*204;
    fitting+=rect(x,y+30,196,208,'#293741',4);
    fitting+=rect(x+12,y+183,172,2,'#4b6068');
    fitting+=group(fits[row*6+col].boxes,x+2,y+39,2);
  }
}
fitting+=text('用武器与身体的位置关系表达持有；外形长度不是命中距离。动态动作、转身和场景内比例另验。',36,1010,15,'#9baeb6');
writeFileSync(join(OUT,'fits.svg'),svg(1280,1040,'三角色六武器十八种静态配装',fitting));
let native='';
for(let i=0;i<art.length;i++) {
  const weapon=art[i];
  native+=group(weapon.boxes,i*64,0);
  writeFileSync(join(OUT,weapon.id+'.svg'),svg(64,72,weapon.name,group(weapon.boxes,0,0),false));
}
writeFileSync(join(OUT,'native-scale.svg'),svg(384,72,'六武器原生像素条',native,false));
const data={version:1,cell:[64,72],fitCell:[96,88],weapons:art,heroes,fits};
writeFileSync(join(OUT,'assets.json'),JSON.stringify(data,null,2)+String.fromCharCode(10));
writeFileSync(join(OUT,'data.js'),'window.WEAPON_STUDY = '+JSON.stringify(data)+';'+String.fromCharCode(10));
console.log(JSON.stringify({weapons:art.map(({id,bounds,colors})=>({id,bounds,colors})),fits:fits.length,holding:'implied',eyes:fits.every(f=>f.eyePixelsPreserved)},null,2));
