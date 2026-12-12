// Original procedural surfaces. The same recipes feed offline PNGs and the GPU review.
export const TILE_SIZE = 32;
export const SEED = 20261210;
export const TILE_NAMES = [
  'grass-top-a','grass-top-b','grass-top-c','grass-top-d','grass-left','grass-right','grass-inner-left','grass-inner-right',
  'soil-a','soil-b','soil-c','soil-root','soil-left','soil-right','soil-bottom-left','soil-bottom-right',
  'soil-bottom-a','soil-bottom-b','soil-bottom-c','soil-bottom-d','stone-top-a','stone-top-b','stone-top-left','stone-top-right',
  'stone-a','stone-b','stone-left','stone-right','stone-bottom-left','stone-bottom','stone-bottom-right','stone-carved',
  'wood-left','wood-a','wood-b','wood-right','wood-post','wood-junction','root-left','root-right',
  'moss-top-a','moss-top-b','moss-left','moss-right','stone-inner-left','stone-inner-right','stone-step-left','stone-step-right',
];
export const PROPS = [
  ['court-arch',240,272],['root-tree',208,352],['column-tall',64,160],['column-broken',80,112],
  ['crown-stele',80,112],['fern-a',64,48],['fern-b',64,48],['bush-a',96,64],['bush-b',96,64],
  ['grass-a',48,24],['grass-b',48,24],['root-fan',128,64],['vine-long',48,144],['vine-short',48,96],
  ['spring',96,80],['court-banner',64,128],['mushrooms',48,40],['flowers',48,40],
  ['boulder-a',96,64],['boulder-b',80,48],['root-crown',128,96],['lantern',32,64],
  ['canopy-left',288,176],['canopy-right',256,160],
].map(([name,w,h],i)=>({name,w,h,seed:SEED+i*37}));
export const ROOM = {
  width:32,height:18,
  islands:[{x:0,y:15,w:8,h:3,family:'grass'},{x:13,y:15,w:7,h:3,family:'grass'},{x:24,y:14,w:8,h:4,family:'grass'},
    {x:16,y:11,w:5,h:2,family:'stone'},{x:27,y:12,w:3,h:2,family:'stone'}],
  bridges:[{x:8,y:13,w:6},{x:20,y:9,w:4}],
  props:[['canopy-left',100,176,1],['canopy-right',950,160,1],['root-tree',76,480,1],['court-arch',526,480,1],['column-tall',918,448,1],
    ['column-broken',462,480,1],['crown-stele',784,448,1],['court-banner',154,480,1],
    ['fern-a',50,480,1],['fern-b',745,480,1],['bush-a',220,480,1],['bush-b',960,448,1],
    ['boulder-a',130,480,1],['boulder-b',602,480,1],['grass-a',12,480,1],['grass-b',552,480,1],
    ['mushrooms',415,480,1],['flowers',860,448,1],['root-fan',766,576,1],
    ['spring',710,288,1],['vine-long',406,416,1],['vine-short',540,352,1],['lantern',306,416,1]],
};
export function roomTiles(){
  const solid=Array(576).fill(0),oneway=Array(576).fill(0);
  const id=name=>TILE_NAMES.indexOf(name)+1;
  for(const a of ROOM.islands) for(let dy=0;dy<a.h;dy++) for(let dx=0;dx<a.w;dx++){
    let name; const left=dx===0,right=dx===a.w-1,bottom=dy===a.h-1;
    if(a.family==='grass') name=dy===0?(left?'grass-left':right?'grass-right':TILE_NAMES[(dx+Math.floor(a.x/2))%4]):bottom?(left?'soil-bottom-left':right?'soil-bottom-right':'soil-bottom-'+['a','b','c','d'][dx%4]):left?'soil-left':right?'soil-right':['soil-a','soil-b','soil-c','soil-root'][(dx+dy)%4];
    else name=dy===0?(left?'stone-top-left':right?'stone-top-right':dx%2?'stone-top-a':'stone-top-b'):bottom?(left?'stone-bottom-left':right?'stone-bottom-right':'stone-bottom'):left?'stone-left':right?'stone-right':dx%2?'stone-a':'stone-b';
    solid[(a.y+dy)*32+a.x+dx]=id(name);
  }
  for(const a of ROOM.bridges)for(let dx=0;dx<a.w;dx++)oneway[a.y*32+a.x+dx]=id(dx===0?'wood-left':dx===a.w-1?'wood-right':dx%2?'wood-a':'wood-b');
  return {solid,oneway};
}
export function makeArt(P){
  P.setFrame(1024,576);
  const ramps={
    soil:[0x253634,0x344340,0x4b5143,0x62604b,0x79725a,0x93866c,0xada17f],
    leaf:[0x153c38,0x215344,0x326c4d,0x478555,0x65a95c,0x91c873,0xc8df92],
    stone:[0x394e51,0x526667,0x70817b,0x93a293,0xb5bea6,0xd6d9b9,0xf0e8c9],
    bark:[0x2b3935,0x3d4b3c,0x596044,0x747550,0x939061,0xb0a578,0xd1c397],
    teal:[0x1a454a,0x26636a,0x37858a,0x55aca6,0x8ed4be,0xc7eed1,0xf4f4ce],
    gold:[0x65513c,0x8b6d42,0xaf8c52,0xd7b869,0xf0daa0],
    sky:[0x82b9c1,0x9ac8cd,0xadd2cf,0xc1ddd1,0xd9e8d5,0xe9edd8],
    far:[0x558d83,0x6a9e8e,0x7eaf9b,0x9bc3aa,0xb7d4b7],
  };
  const key=P.keyLight({azimuth:135,elevation:25,intensity:1.05,caster:60});
  const env=P.mergeEnv({ambient:{near:[.18,.20,.18],far:[.28,.32,.29]},sun:{color:[1,.84,.62],intensity:1.05},litClamp:1,occlusion:{fill:.28,key:.35},gi:{sky:[0,0,0]},bloom:{intensity:0,halo:0},grade:{exposure:1,contrast:1,saturation:1}},key);
  const colors=Object.values(ramps).flat();
  const rng=seed=>{let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};};
  function surf(pb,shape,family='stone',body=3,form=null,extra={}){
    P.paintSurface(pb,shape,form??P.formRelief({shape,round:3,bulge:.8,tilt:.45,seed:11}),{ramp:ramps[family],body,occ:0,vary:0,wear:0, ...extra},{z:.42,ztest:false,origin:[shape.x,shape.y]});
  }
  const rect=(pb,x,y,w,h,f,b,extra={})=>surf(pb,P.shapeRect(x,y,w,h),f,b,P.formFlat(),extra);
  const poly=(pb,pts,f,b,extra={})=>surf(pb,P.shapePoly(pts),f,b,null,extra);
  const stroke=(pb,pts,width,f,b=3)=>surf(pb,P.shapeCurve(pts,{width,tension:.4}),f,b,P.formRound({of:'cylinderX',box:[Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(4,Math.max(...pts.map(p=>p[0]))-Math.min(...pts.map(p=>p[0]))),Math.max(4,Math.max(...pts.map(p=>p[1]))-Math.min(...pts.map(p=>p[1])))]}));
  function leaf(pb,x,y,w,h,seed=1,f='leaf',b=3){
    const shape=P.shapeEdge(P.shapeBlob(x,y,w/2,h/2,{amp:.16,lobes:7,seed}),{kind:'scallop',amp:Math.max(1,Math.round(w/36)),cell:Math.max(3,Math.round(w/14)),seed:seed+7});
    surf(pb,shape,f,b,P.formRound({of:'dome',box:[x-w/2,y-h/2,w,h],bands:3,cut:[.23,.72],tilt:[.8,.05,-.65]}));
    if(f==='leaf'&&w>=25){
      const R=rng(seed);
      for(let i=0;i<Math.max(3,Math.floor(w/10));i++){
        const u=(R()-.5)*.68,v=(R()-.5)*.54,lw=Math.max(5,Math.min(13,w*.13)),lh=Math.max(3,Math.min(6,h*.13));
        const px=Math.round(x+u*w),py=Math.round(y+v*h),s=i%2?1:-1;
        const blade=P.shapePoly([[px-lw/2,py+lh/2],[px-lw*.15,py-lh*.45],[px+lw/2,py-s*lh*.32],[px+lw*.1,py+lh*.55]]);
        surf(pb,blade,f,Math.min(5,b+i%2),P.formRound({of:'dome',box:[px-lw/2,py-lh/2,lw,lh],bands:3,cut:[.25,.70]}));
      }
    }
  }
  function canopy(pb,cx,cy,w,h,seed,body){
    const R=rng(seed),pts=[];
    for(let i=0;i<=10;i++){const t=i/10,bulge=Math.sin(t*Math.PI);pts.push([Math.round(cx-w/2+w*t),Math.round(cy-h*.16-h*.46*bulge+(R()-.5)*h*.20)]);}
    for(let i=10;i>=0;i--){const t=i/10;pts.push([Math.round(cx-w/2+w*t),Math.round(cy+h*.25*Math.sin(t*Math.PI)+(R()-.5)*h*.15)]);}
    const shape=P.shapeEdge(P.shapePoly(pts),{kind:'scallop',cell:8,amp:2,seed});
    surf(pb,shape,'far',body,P.formFlat(),{light:{unlit:true}});
  }
  function stone(pb,x,y,w,h,seed=1,body=3){
    const s=P.shapeEdge(P.shapeRect(x,y,w,h),{kind:'chip',amp:2,cell:8,share:.15,seed});
    surf(pb,s,'stone',body,P.formBevel(s,{width:3,profile:'chamfer',tilt:.45}),{pattern:P.patternOf('courses',{cell:[24,16],joint:1,jitter:.1,seed,relief:1})});
  }
  function fern(pb,cx,foot,span,height,seed){
    const R=rng(seed);
    for(let side of [-1,1])for(let j=0;j<3;j++){
      const x=cx+side*(span*.30+j*4),y=foot-height*(.45+j*.21);
      stroke(pb,[[cx,foot],[cx+side*10,foot-height*.45],[x,y]],2,'leaf',2);
      for(let k=1;k<6;k++){const t=k/6,px=cx+(x-cx)*t,py=foot+(y-foot)*t-8*Math.sin(t*Math.PI);const len=(1-t)*11+3;
        poly(pb,[[px,py],[px-side*len,py-5],[px-side*len+2,py-1],[px,py+2]],'leaf',3+Math.floor(R()*2));
        poly(pb,[[px,py],[px+side*len*.6,py-8],[px+side*len*.5,py-3],[px,py+2]],'leaf',3+Math.floor(R()*2));}
    }
  }
  function tile(pb,name,x=0,y=0){
    const seed=SEED+TILE_NAMES.indexOf(name)*97,R=rng(seed),isStone=name.startsWith('stone')||name.startsWith('moss');
    if(name.startsWith('wood')||name.startsWith('root')){
      const post=name==='wood-post'||name==='wood-junction';
      if(post){surf(pb,P.shapeRect(x+11,y,10,32),'bark',3,P.formRound({of:'cylinder',box:[x+11,y,10,32]}),{pattern:P.patternOf('streaks',{along:'v',cell:[5,20],seed})});if(name==='wood-post')return;}
      let pts=[[x,y],[x+32,y],[x+32,y+11],[x+26,y+15],[x+16,y+13],[x+7,y+16],[x,y+11]];
      if(name.endsWith('left'))pts=[[x+3,y],[x+32,y],[x+32,y+12],[x+15,y+15],[x+4,y+11],[x,y+5]];
      if(name.endsWith('right'))pts=[[x,y],[x+29,y],[x+32,y+5],[x+28,y+12],[x+17,y+15],[x,y+12]];
      surf(pb,P.shapePoly(pts),'bark',3,P.formRound({of:'cylinderX',box:[x,y,32,16],bands:4}),{pattern:P.patternOf('streaks',{along:'u',cell:[22,4],amount:.38,seed})});
      rect(pb,x+(name.endsWith('left')?3:0),y, name.endsWith('left')||name.endsWith('right')?29:32,2,'leaf',4);
      if(name==='wood-a'||name==='root-left')stroke(pb,[[x+5,y+12],[x+12,y+18],[x+21,y+22],[x+27,y+19]],3,'bark',2);return;
    }
    const fill=isStone?'stone':'soil';
    const face=isStone?P.formRidged(P.formFlat(),{along:'u',period:16,profile:'step',depth:2,tilt:.75}):P.formHeight(P.formFlat(),{height:(u,v)=>2*Math.sin(v*Math.PI/8),tilt:[.4,.85]});
    surf(pb,P.shapeRect(x,y,32,32),fill,isStone?3:2,face,{pattern:P.patternOf(isStone?'courses':'grain',{cell:isStone?[24,16]:[24,12],seed,step:-1,jitter:.12,relief:1,small:0})});
    // Continuous strata and bed joints, with decoration kept away from joining edges.
    if(!isStone){for(const yy of [12,25])rect(pb,x,y+yy,32,2,'soil',1);for(let i=0;i<4;i++){const xx=4+Math.floor(R()*22),yy=4+Math.floor(R()*24);rect(pb,x+xx,y+yy,3+Math.floor(R()*5),2,'soil',3);}}
    else {rect(pb,x,y+15,32,1,'stone',1);rect(pb,x+15,y+1,1,13,'stone',2);rect(pb,x+7,y+17,1,13,'stone',2);}
    if(name==='soil-root'){stroke(pb,[[x+7,y+1],[x+11,y+8],[x+17,y+16],[x+14,y+29]],3,'bark',2);stroke(pb,[[x+15,y+15],[x+24,y+21],[x+27,y+26]],2,'bark',2);}
    const top=name.startsWith('grass')||name.includes('top')||name.includes('step');
    if(top){
      const grass=!isStone||name.startsWith('moss');
      rect(pb,x,y,32,grass?6:4,grass?'leaf':'stone',grass?4:5);
      rect(pb,x,y+(grass?6:4),32,2,grass?'leaf':'stone',grass?1:2);
      if(grass)for(let k=0;k<7;k++){const xx=2+Math.floor(R()*27);poly(pb,[[x+xx,y+3],[x+xx-2,y+7],[x+xx+2,y+11],[x+xx+4,y+4]],'leaf',2+Math.floor(R()*3));rect(pb,x+xx,y+1,3,2,'leaf',5);}
    }
    if(name.includes('left'))rect(pb,x,y+8,2,24,fill,isStone?2:1);
    if(name.includes('right'))rect(pb,x+30,y+8,2,24,fill,isStone?1:0);
    if(name.includes('bottom')){rect(pb,x,y+29,32,3,fill,0);for(let i=0;i<4;i++)rect(pb,x+3+i*7,y+26,4,3,fill,1);}
    if(name.includes('inner')){rect(pb,x+(name.endsWith('left')?0:26),y,6,12,'leaf',2);}
    if(name==='stone-carved'){stroke(pb,[[x+16,y+6],[x+9,y+13],[x+16,y+23],[x+23,y+13],[x+16,y+6]],2,'teal',2);rect(pb,x+15,y+9,2,15,'gold',2);}
    const clear=(xx,yy)=>{const o=((y+yy)*pb.w+x+xx)*4;pb.aux.fill(0,o,o+4);pb.albedo.fill(0,o,o+4);};
    if(name==='grass-left'||name==='stone-top-left'||name==='moss-left')for(let yy=0;yy<5;yy++)for(let xx=0;xx<Math.max(0,4-Math.floor(yy/2)*2);xx++)clear(xx,yy);
    if(name==='grass-right'||name==='stone-top-right'||name==='moss-right')for(let yy=0;yy<5;yy++)for(let xx=0;xx<Math.max(0,4-Math.floor(yy/2)*2);xx++)clear(31-xx,yy);
    if(name.includes('bottom-left'))for(let yy=27;yy<32;yy++)for(let xx=0;xx<Math.floor((yy-26)/2)*2;xx++)clear(xx,yy);
    if(name.includes('bottom-right'))for(let yy=27;yy<32;yy++)for(let xx=0;xx<Math.floor((yy-26)/2)*2;xx++)clear(31-xx,yy);
    if(name.includes('inner'))for(let yy=0;yy<8;yy++)for(let xx=0;xx<8;xx++)clear(name.endsWith('left')?xx:31-xx,yy);
  }
  function prop(pb,name,w,h,seed){
    const R=rng(seed),cx=w/2,foot=h-1;
    if(name.startsWith('canopy-')){
      const right=name.endsWith('right'),sx=right?w:0,ex=right?20:w-20;
      stroke(pb,[[sx,h*.14],[w*.55,h*.28],[ex,h*.40]],18,'bark',1);
      for(let i=0;i<8;i++){const x=right?46+i*(w-64)/7:18+i*(w-72)/7,y=(18+(i%3)*22+(right?(7-i):i)*4)*h/144;
        leaf(pb,x,y,(72+(i%2)*17)*w/256,(53+(i%3)*8)*h/144,seed+i,'leaf',1+i%2);
        if(i%2===0)leaf(pb,x-9,y-9,42*w/256,26*h/144,seed+i+20,'leaf',3);
      }
      return;
    }
    if(name==='court-arch'){
      for(const side of [-1,1]){const bx=cx+side*78-16;stone(pb,bx,104,32,164,seed+side);stone(pb,bx-7,245,46,22,seed+4);
        for(let i=0;i<6;i++){const angle=Math.PI*(.04+i*.16),px=cx+side*Math.cos(angle/2)*80,py=110-Math.sin(angle/2)*80;stone(pb,px-17,py-15,34,29,seed+i,3+(i%2));}}
      stone(pb,cx-22,20,44,34,seed,4);
      poly(pb,[[cx-24,25],[cx-36,3],[cx-13,15],[cx,0],[cx+13,15],[cx+36,3],[cx+24,25]],'gold',2);
      stroke(pb,[[25,267],[42,209],[41,145],[74,71],[120,40],[185,75],[203,150]],7,'bark',2);
      for(const [x,y]of[[41,145],[64,82],[176,72],[197,140]]){leaf(pb,x,y,34,18,seed+x,'leaf',2);}
      return;
    }
    if(name==='root-tree'){
      stroke(pb,[[cx,foot],[cx+9,foot-77],[cx-5,foot-155],[cx+10,foot-240],[cx-12,58]],34,'bark',2);
      for(const [sx,ex,ey]of[[-1,15,126],[1,190,108],[-1,44,50]])stroke(pb,[[cx,218],[cx+sx*22,157],[ex,ey]],14,'bark',2);
      for(let i=0;i<5;i++)stroke(pb,[[cx,foot-56],[cx+(i-2)*15,foot-19],[cx+(i-2)*35,foot]],8,'bark',2);
      for(const [x,y,ww,hh]of[[59,86,115,66],[125,42,134,69],[161,104,88,57],[40,140,83,53],[112,108,114,70]]){leaf(pb,x,y,ww,hh,seed+x,'leaf',2);leaf(pb,x-8,y-8,ww*.75,hh*.65,seed+y,'leaf',3);}
      for(let i=0;i<4;i++)stroke(pb,[[cx-10+i*6,170],[cx-16+i*7,235],[cx-10+i*5,310]],2,'bark',3);
      for(let i=0;i<7;i++){const xx=20+R()*(w-40),yy=35+R()*95;leaf(pb,xx,yy,23+R()*16,12+R()*8,seed+i*11,'leaf',4);}
      return;
    }
    if(name.startsWith('column')){
      const bh=h-24;stone(pb,8,h-18,w-16,17,seed,3);stone(pb,14,14,w-28,bh,seed,3);
      for(let x=20;x<w-17;x+=10)rect(pb,x,20,3,bh-9,'stone',2);
      stone(pb,5,6,w-10,16,seed+1,4);
      leaf(pb,w*.64,14,w*.56,20,seed,'leaf',3);stroke(pb,[[w*.7,12],[w*.60,48],[w*.72,80]],3,'bark',2);
      return;
    }
    if(name==='crown-stele'){
      stone(pb,9,h-17,w-18,16,seed,3);poly(pb,[[15,h-17],[13,30],[27,10],[cx,3],[w-15,28],[w-17,h-17]],'stone',3,{pattern:P.patternOf('courses',{cell:[28,22],seed})});
      stroke(pb,[[cx,31],[cx-15,51],[cx,73],[cx+15,51],[cx,31]],3,'teal',2);
      stroke(pb,[[cx-15,43],[cx-15,32],[cx-3,41],[cx,29],[cx+5,41],[cx+16,32],[cx+15,43]],2,'gold',3);
      leaf(pb,22,h-20,36,17,seed,'leaf',2);return;
    }
    if(name.startsWith('fern')){fern(pb,cx,foot,w-8,h-5,seed);return;}
    if(name.startsWith('bush')){for(let i=0;i<7;i++){const x=15+R()*(w-30),y=h-16-R()*26;leaf(pb,x,y,31+R()*19,24+R()*11,seed+i,'leaf',2+i%3);}return;}
    if(name.startsWith('grass')){for(let i=0;i<8;i++){const x=5+R()*(w-10);poly(pb,[[x-3,foot],[x-7,foot-7],[x-4,foot-4],[x-2,foot-17-R()*5],[x+2,foot-4],[x+6,foot-10],[x+4,foot]],'leaf',2+i%3);}return;}
    if(name==='root-fan'||name==='root-crown'){
      for(let i=0;i<6;i++){const side=i%2?-1:1,x=cx+side*(20+Math.floor(i/2)*12);stroke(pb,[[cx,foot],[cx+side*12,foot-h*.4],[x,foot-h*.65],[x+side*20,foot-h*.9]],5+i%3,'bark',2+i%2);}
      if(name==='root-crown')for(let i=0;i<4;i++)leaf(pb,25+i*26,h*.48,30,16,seed+i,'leaf',3);return;
    }
    if(name.startsWith('vine')){
      stroke(pb,[[cx,1],[cx-8,h*.32],[cx+2,h*.62],[cx-3,h-5]],3,'bark',2);
      for(let i=0;i<7;i++){const y=12+i*(h-22)/7,side=i%2?1:-1;poly(pb,[[cx,y],[cx+side*18,y+4],[cx+side*12,y+14],[cx,y+10]],'leaf',2+i%3);}return;
    }
    if(name==='spring'){
      stone(pb,7,h-24,w-14,21,seed,3);stone(pb,18,h-35,w-36,14,seed+1,4);
      const pool=P.shapeEllipse(cx,h-29,28,6);surf(pb,pool,'teal',4,P.formFlat(),{emis:32});
      poly(pb,[[cx,h-68],[cx-10,h-50],[cx,h-36],[cx+10,h-50]],'teal',4,{emis:55});
      for(const side of [-1,1])stroke(pb,[[cx+side*30,h-15],[cx+side*35,h-34],[cx+side*20,h-53]],4,'bark',2);
      leaf(pb,16,h-20,25,14,seed,'leaf',3);leaf(pb,w-16,h-18,24,14,seed+1,'leaf',3);return;
    }
    if(name==='court-banner'){
      stroke(pb,[[12,foot],[12,8],[w-4,8]],4,'bark',3);
      poly(pb,[[18,12],[w-8,12],[w-8,h-32],[w-22,h-18],[18,h-32]],'teal',2,{pattern:P.patternOf('weave',{cell:4,step:0})});
      stroke(pb,[[35,34],[25,49],[35,68],[45,49],[35,34]],3,'gold',3);return;
    }
    if(name==='mushrooms'||name==='flowers'){
      for(let i=0;i<4;i++){const x=7+i*10,y=foot-3-(i%2)*8;stroke(pb,[[x,y],[x-2,y-14]],2,'leaf',2);
        if(name==='mushrooms')leaf(pb,x-2,y-15,15,9,seed+i,'gold',2+i%2);
        else{for(let k=0;k<4;k++)leaf(pb,x-2+Math.cos(k*Math.PI/2)*4,y-15+Math.sin(k*Math.PI/2)*4,6,5,seed+k,'gold',3);}}return;
    }
    if(name.startsWith('boulder')){
      const shape=P.shapeBlob(cx,h*.60,w*.46,h*.37,{amp:.16,lobes:5,seed});
      surf(pb,shape,'stone',2,P.formFacet(P.formRelief({shape,round:10,bulge:3,seed,tilt:.6}),{cell:22,seed,tilt:.35}));
      stroke(pb,[[cx+12,h*.46],[cx+7,h*.60],[cx+18,h*.73]],2,'stone',1);
      leaf(pb,cx-8,h*.33,w*.6,18,seed,'leaf',3);return;
    }
    if(name==='lantern'){
      stroke(pb,[[cx,1],[cx,20]],2,'bark',2);stone(pb,6,25,20,30,seed,2);
      rect(pb,11,31,10,17,'gold',3,{emis:28});poly(pb,[[4,28],[cx,19],[w-4,28]],'stone',3);return;
    }
  }
  function background(pb,kind){
    const W=1024,H=576,R=rng(SEED+kind.length*7);
    if(kind==='sky'){
      rect(pb,0,0,W,H,'sky',0,{light:{unlit:true}});
      for(let band=1;band<6;band++){
        const edge=[];for(let x=0;x<=W;x+=32)edge.push([x,Math.round(band*H/6+Math.sin(x*.004+band)*7)]);
        poly(pb,[...edge,[W,H],[0,H]],'sky',band,{light:{unlit:true}});
      }
      for(const [x,y,w,h]of[[234,86,156,22],[464,137,188,25],[842,68,139,20]])for(let i=0;i<3;i++)leaf(pb,x+i*28,y-(i%2)*7,w*.48,h+i%2*6,SEED+i,'sky',5);return;
    }
    if(kind==='far'){
      const horizon=[];for(let x=0;x<=W;x+=24)horizon.push([x,365+Math.round(Math.sin(x*.006)*35+Math.cos(x*.019)*12)]);
      poly(pb,[[0,H],...horizon,[W,H]],'far',3,{light:{unlit:true}});
      for(let i=0;i<10;i++){const x=i*116-15,y=315+R()*70;poly(pb,[[x-7,H],[x-4,y+90],[x+9,y],[x+24,y+110],[x+29,H]],'far',2,{light:{unlit:true}});
        canopy(pb,x+15,y+22,140+R()*40,78+R()*30,SEED+i*7,3+i%2);}
      return;
    }
    for(let i=0;i<5;i++){const x=i*267-90,y=115+R()*130;
      poly(pb,[[x+24,H],[x+43,y+145],[x+34,y+53],[x+52,y+44],[x+64,y+145],[x+75,H]],'far',1,{light:{unlit:true}});
      stroke(pb,[[x+52,y+180],[x+106,y+105],[x+147,y+64]],8,'far',1);
      for(let j=0;j<3;j++)canopy(pb,x+5+j*46,y+35+(j%2)*32,157+R()*54,102+R()*27,SEED+i*13+j,2+i%2);
    }
    for(const [x,y]of[[272,371],[816,354]]){
      rect(pb,x,y,22,205,'far',3,{light:{unlit:true}});rect(pb,x+106,y-24,22,229,'far',3,{light:{unlit:true}});
      const arch=P.shapeCurve([[x+10,y+12],[x+30,y-31],[x+76,y-44],[x+118,y-14]],{width:13,tension:.45});
      surf(pb,arch,'far',3,P.formFlat(),{light:{unlit:true}});
    }
  }
  return {ramps,colors,env,tile,prop,background};
}
