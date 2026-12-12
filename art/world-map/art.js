export const WIDTH = 640, HEIGHT = 360, SEED = 20261210;
export const RAMPS = {
  paper: [0x6a624d,0x83775a,0x9e8e6c,0xb9a781,0xd0be96,0xe2d2aa,0xeee2bf],
  wood: [0x202f2b,0x2b3935,0x3d4b3c,0x596044,0x747550,0x939061,0xb0a578],
  leaf: [0x153c38,0x215344,0x326c4d,0x478555,0x65a95c,0x91c873,0xc8df92],
  ground: [0x3c4b37,0x556044,0x747550,0x939061,0xb0a578,0xc6b88c,0xd7cda5],
  stone: [0x394e51,0x526667,0x70817b,0x93a293,0xb5bea6,0xd6d9b9,0xf0e8c9],
  gold: [0x65513c,0x8b6d42,0xaf8c52,0xd7b869,0xf0daa0,0xf2e5ba],
  ink: [0x394b43,0x526350,0x748269,0x96a082,0xb4b598]
};
const req = () => ({ minLevel: null, recommendedLevel: null, story: [], normalClear: null });
export const MAP_DATA = {
  version: 1, id: 'old-watch-chart', size: [WIDTH, HEIGHT], seed: SEED,
  notes: 'Concept selection map. Only 断碑外缘 is the V1 route; numeric gates pending; no expedition launched by this package.',
  views: {
    world: {
      title: '巡守旧图', subtitle: '营地周边 · 已知道路',
      base: 'world-base.png', routesImage: 'world-routes.png',
      blankLabel: { x: 470, y: 143, text: '未绘区域', subtext: '道路尚不详' },
      outline: [[34,262],[48,190],[74,137],[140,101],[215,99],[292,120],[335,166],[309,218],[244,257],[133,274]],
      nodes: [
        { id: 'camp', name: '守望营地', subtitle: '整备据点', kind: 'camp', icon: 'camp', x:124, y:226, availability:'available', requirements:req(), description:'修习与天赋 · 起步制作 · 主线与档案', action:'camp' },
        { id: 'forest-court', name: '森之王庭', subtitle: '已知：断碑外缘', kind:'region',icon:'court',x:266,y:165,availability:'available',requirements:req(),description:'旧王庭外围的巡守道路，调查从断碑外缘开始。',action:'open-forest' }
      ],
      routes: [{ id:'camp-court',style:'known',points:[[124,226],[156,220],[172,205],[187,208],[211,191],[237,179],[266,165]] }]
    },
    forest: {
      title: '森之王庭', subtitle: '断碑外缘 · 巡守路线',
      base:'forest-base.png', routesImage:'forest-routes.png',
      blankLabel:{x:539,y:211,text:'未绘区域',subtext:'等待后续调查'},
      outline:[[35,264],[49,172],[80,108],[148,76],[244,68],[349,78],[442,113],[483,164],[454,223],[365,259],[248,279],[113,281]],
      nodes:[
        {id:'camp',name:'守望营地',subtitle:'返回整备',kind:'camp',icon:'camp',x:102,y:239,availability:'available',requirements:req(),description:'回到旧庭驿站，整备后再次出发。',action:'camp'},
        {id:'stele-outskirts',name:'断碑外缘',subtitle:'三房 · 整备 · 首领',kind:'dungeon',icon:'stele',x:283,y:183,availability:'available',requirements:req(),description:'鹿径入口 → 断桥夹道 → 棘枪前庭 → 整备；撤离或挑战断碑守卫。',action:'route-preview'},
        {id:'court-depths',name:'王庭深处',subtitle:'尚未开放',kind:'direction',icon:'unknown',x:437,y:105,availability:'unreleased',requirements:req(),description:'残响来自更深处；这一方向尚未开放。',action:null}
      ],
      routes:[
        {id:'camp-outskirts',style:'known',points:[[102,239],[136,226],[160,232],[190,209],[220,213],[248,197],[283,183]]},
        {id:'toward-depths',style:'future',points:[[283,183],[312,173],[338,153],[373,145],[399,126],[437,105]]}
      ]
    }
  },
  files:['world-base.png','forest-base.png','world-routes.png','forest-routes.png','landmark-camp.png','landmark-court.png','landmark-stele.png','landmark-unknown.png']
};
function rng(seed) { let s = seed >>> 0; return () => { s=(Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; }; }
export function makeArt(P) {
  P.setFrame(WIDTH,HEIGHT);
  const key=P.keyLight({azimuth:135,elevation:42,intensity:1});
  const env=P.mergeEnv({ambient:{near:[.24,.27,.23],far:[.24,.27,.23]},sun:{color:[1,.94,.79],intensity:1},gi:{sky:[0,0,0]},occlusion:{fill:.25,key:.25},bloom:{intensity:0,halo:0},fog:{amount:0},litClamp:1,grade:{exposure:1,contrast:1,saturation:1}},key);
  const sunMax=env.sun.color.map(c=>c*env.sun.intensity*1.6);
  const colors=[...new Set([...Object.values(RAMPS).flat(),...P.mixRamps([RAMPS.paper,RAMPS.ground],[sunMax],{fill:env.ambient.near,steps:12,from:0,to:1,litClamp:1}).flat()])];
  const paint=(pb,shape,family,body=3,form=null,opts={})=>P.paintSurface(pb,shape,form??P.formRelief({shape,round:4,bulge:.35,tilt:.6,seed:SEED}),{ramp:RAMPS[family],body,occ:0,vary:0,wear:0,...opts},{z:.52,ztest:false,origin:[shape.x,shape.y]});
  const rect=(pb,x,y,w,h,f,b=3,opts={})=>paint(pb,P.shapeRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h)),f,b,P.formFlat(),opts);
  const poly=(pb,points,f,b=3,form=null,opts={})=>paint(pb,P.shapePoly(points.map(([x,y])=>[Math.round(x),Math.round(y)])),f,b,form,opts);
  const line=(pb,points,width,f,b=3,opts={})=>paint(pb,P.shapeCurve(points,{width,tension:.2}),f,b,P.formFlat(),opts);
  function foliage(pb,x,y,w,h,seed,body=3) {
    const shape=P.shapeEdge(P.shapeBlob(x,y,w/2,h/2,{amp:.20,lobes:5+seed%4,seed}),{kind:'scallop',amp:2,cell:6+seed%4,seed});
    paint(pb,shape,'leaf',body,P.formRound({of:'dome',box:[x-w/2,y-h/2,w,h],bands:4,cut:[.2,.72],tilt:[.65,.2,-.4]}));
    const R=rng(seed);
    for(let i=0;i<Math.floor(w/13);i++) {
      const px=x+(R()-.5)*w*.62,py=y+(R()-.5)*h*.5;
      const blade=P.shapePoly([[px-4,py+1],[px-1,py-3],[px+5,py-2],[px+3,py+2]]);
      paint(pb,blade,'leaf',body,P.formRound({of:'dome',box:[px-4,py-3,9,5],bands:3}));
    }
  }
  function pine(pb,x,y,w,h,seed) {
    const foot=y+h/2;
    paint(pb,P.shapeRect(x-2,foot-4,4,12),'wood',2,P.formRound({of:'cylinder',box:[x-2,foot-4,4,12]}));
    const points=[[x-1,y-h/2],[x+w*.22,y-h*.12],[x+w*.12,y-h*.1],[x+w*.38,y+h*.15],[x+w*.26,y+h*.17],[x+w*.47,y+h*.42],[x+w*.12,y+h*.45],[x-w*.46,y+h*.42],[x-w*.25,y+h*.14],[x-w*.35,y+h*.11],[x-w*.12,y-h*.12],[x-w*.21,y-h*.16]];
    const shape=P.shapeEdge(P.shapePoly(points),{kind:'chip',cell:5,amp:1,seed});
    paint(pb,shape,'leaf',2+(seed%2),P.formRound({of:'cone',box:[x-w/2,y-h/2,w,h],bands:4,tilt:[.75,.1,-.55]}));
  }
  function rock(pb,x,y,w,h,seed) {
    const shape=P.shapeEdge(P.shapeRect(x,y,w,h),{kind:'chip',amp:2,cell:6,seed});
    paint(pb,shape,'stone',3,P.formBevel(shape,{width:3,profile:'chamfer',tilt:.7}),{pattern:P.patternOf('courses',{cell:[10,6],joint:1,jitter:.1,seed,relief:1})});
  }
  function chart(pb,view) {
    const shape=P.shapeRect(0,0,WIDTH,HEIGHT);
    paint(pb,shape,'wood',1,P.formRidged(P.formFlat(),{along:'v',period:32,profile:'step',depth:1,tilt:.65}),{pattern:P.patternOf('streaks',{along:'u',cell:[160,12],seed:SEED,amount:.08,step:-1,relief:.3})});
    const paper=P.shapeEdge(P.shapePoly([[20,47],[155,46],[211,50],[344,46],[416,49],[620,46],[623,134],[619,199],[623,286],[500,284],[402,289],[271,284],[166,288],[18,284],[20,214],[16,139]]),{kind:'chip',amp:2,cell:25,seed:47});
    paint(pb,paper,'paper',3,P.formHeight(P.formFlat(),{height:(u,v)=>4*Math.sin(u/70)+2*Math.sin(v/70),tilt:[.12,.02,-.10]}));
    const fibres=rng(71);
    for(let i=0;i<60;i++) {
      const x=34+Math.floor(fibres()*566),y=63+Math.floor(fibres()*206),len=8+Math.floor(fibres()*17);
      const s=P.shapeRect(x,y,len,2);
      paint(pb,s,'paper',3,P.formHeight(P.formFlat(),{height:(u,v)=>.8*Math.sin(u/7),tilt:[.08,.01,-.07]}));
    }
    // Large crease normals model the paper rather than painted highlights.
    for(const x of [214,415]) {
      const fold=P.shapeRect(x-6,51,12,230);
      paint(pb,fold,'paper',3,P.formHeight(P.formFlat(),{height:(u,v)=>1.2*Math.cos(u*Math.PI/12),tilt:[.22,.01,-.18]}));
    }
    const land=P.shapeEdge(P.shapePoly(MAP_DATA.views[view].outline),{kind:'scallop',cell:13,amp:3,seed:SEED+3});
    paint(pb,land,'ground',3,P.formHeight(P.formFlat(),{height:(u,v)=>3*Math.sin(u/40)+2*Math.cos(v/40),tilt:[.22,.01,-.18]}));
    const stands=view==='world'
      ? [[84,166,62,40],[132,132,65,46],[196,128,70,44],[220,164,52,35],[274,133,43,33],[82,222,43,28],[175,246,58,30],[263,234,44,28]]
      : [[85,151,60,42],[135,117,59,43],[197,104,72,42],[267,106,68,39],[339,109,59,39],[395,157,57,35],[365,223,67,37],[302,243,59,28],[212,249,56,31],[147,193,49,29]];
    for(const [i,[x,y,w,h]] of stands.entries()) {
      const R=rng(SEED+i*73+(view==='forest'?333:0));
      for(let j=0;j<3;j++) {
        const tx=Math.round(x+(j-1)*w*.28+(R()-.5)*7),ty=Math.round(y+(j%2)*9+(R()-.5)*6);
        const tw=13+Math.floor(R()*19),th=17+Math.floor(R()*21);
        paint(pb,P.shapeRect(tx-2,ty+th*.35,4,11),'wood',2,P.formRound({of:'cylinder',box:[tx-2,ty,4,24]}));
        if((i+j)%4===0)pine(pb,tx,ty,tw,th,SEED+i*23+j);
        else foliage(pb,tx,ty,tw,th,SEED+i*23+j,2+(i+j)%2);
      }
    }
    // Quiet survey strokes lie only within the known land; blank paper has no invented geography.
    const marks=view==='world'?[[59,204,15],[103,258,18],[203,231,12],[294,203,12]]:[[60,210,16],[176,164,17],[255,142,17],[317,211,16],[412,198,17]];
    for(const [x,y,w] of marks) line(pb,[[x,y],[x+w,y-3]],2,'ink',2);
    if(view==='forest') { rock(pb,207,178,12,8,31);rock(pb,224,176,10,7,32);line(pb,[[219,180],[222,190]],4,'paper',2); }
    // Four chart fastening pins, a real raised form on the wooden surround.
    for(const [x,y] of [[28,58],[611,58],[28,274],[610,274]])paint(pb,P.shapeEllipse(x,y,3,3),'gold',3,P.formRound({of:'sphere',box:[x-3,y-3,6,6]}));
  }
  function icon(pb,name,ox=0,oy=0) {
    const x=ox,y=oy;
    if(name==='camp') {
      const roof=(cx,cy,w,h,seed)=>{
        poly(pb,[[cx-w/2,cy+h],[cx,cy],[cx+w/2,cy+h]],'gold',3,P.formPlane({origin:[cx,cy],pitch:40,yaw:25}));
        poly(pb,[[cx,cy],[cx+w/2,cy+h],[cx+3,cy+h]],'paper',3,P.formPlane({origin:[cx,cy],pitch:40,yaw:-30}));
        poly(pb,[[cx-4,cy+h],[cx,cy+h-10],[cx+5,cy+h]],'wood',1,P.formFlat());
        line(pb,[[cx-w/2-2,cy+h],[cx+w/2+3,cy+h]],2,'wood',2);
      };
      roof(x+24,y+15,30,26,1);roof(x+47,y+29,22,19,2);roof(x+12,y+35,18,16,3);
      line(pb,[[x+37,y+7],[x+37,y+26]],2,'wood',2);poly(pb,[[x+38,y+7],[x+50,y+10],[x+38,y+15]],'leaf',3);
      line(pb,[[x+26,y+53],[x+38,y+57]],3,'wood',2);line(pb,[[x+28,y+57],[x+37,y+52]],3,'wood',2);
      poly(pb,[[x+29,y+53],[x+28,y+47],[x+32,y+42],[x+34,y+48],[x+37,y+45],[x+36,y+54]],'gold',4,null,{emis:110});
    } else if(name==='court') {
      rock(pb,x+12,y+24,11,33,11);rock(pb,x+42,y+23,11,34,12);
      rock(pb,x+18,y+15,29,13,13);poly(pb,[[x+19,y+16],[x+26,y+8],[x+31,y+12],[x+37,y+7],[x+44,y+16]],'stone',3);
      foliage(pb,x+15,y+26,21,14,51,3);foliage(pb,x+50,y+49,23,16,52,2);
      line(pb,[[x+23,y+57],[x+23,y+31],[x+32,y+25],[x+42,y+31],[x+42,y+57]],2,'gold',2);
      rect(pb,x+30,y+18,4,5,'gold',4);
    } else if(name==='stele') {
      rock(pb,x+17,y+15,30,40,23);poly(pb,[[x+17,y+15],[x+24,y+6],[x+32,y+12],[x+41,y+7],[x+47,y+15]],'stone',3);
      line(pb,[[x+31,y+21],[x+24,y+31],[x+31,y+40],[x+39,y+30],[x+31,y+21]],2,'gold',3);
      line(pb,[[x+28,y+12],[x+31,y+20],[x+28,y+25]],2,'wood',1);
      rock(pb,x+9,y+52,44,8,24);foliage(pb,x+49,y+51,21,13,25,3);
    } else {
      rock(pb,x+18,y+39,29,17,91);rock(pb,x+22,y+25,20,18,92);
      poly(pb,[[x+21,y+25],[x+28,y+17],[x+36,y+23],[x+42,y+20],[x+42,y+27]],'stone',2);
      rect(pb,x+30,y+31,4,12,'ink',1);rect(pb,x+30,y+47,4,3,'ink',1);
      foliage(pb,x+16,y+50,24,14,93,2);
    }
  }
  function routes(pb,view) {
    const unlit={light:{unlit:true}};
    for(const route of MAP_DATA.views[view].routes) {
      if(route.style==='known') {
        line(pb,route.points,6,'paper',4,unlit);
        line(pb,route.points,3,'ink',0,unlit);
        continue;
      }
      for(let i=1;i<route.points.length;i++) {
        const [a,b]=[route.points[i-1],route.points[i]],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
        for(let s=0;s<=len;s+=2) {
          if(route.style==='future'&&Math.floor(s/6)%2)continue;
          const x=Math.round(a[0]+dx*s/len),y=Math.round(a[1]+dy*s/len);
          rect(pb,x-1,y-1,3,3,'ink',2,unlit);
        }
      }
    }
  }
  return { env,colors,chart,icon,routes };
}
