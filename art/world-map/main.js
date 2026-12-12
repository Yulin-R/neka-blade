import * as P from '/pixelcore/pixelcore.js';
import { makeArt, MAP_DATA, WIDTH, HEIGHT, SEED } from './art.js';
const art = makeArt(P);
P.registerPalette('watch-chart', P.buildPalette({ colors: art.colors }));
const theme=P.createUiTheme({ink:0x202f2b,fill:0x2b3935,frame:0x939061,frameLo:0x3d4b3c,text:0xe2d2aa,textHi:0xf0daa0,textDim:0xb0a578,textOff:0x747550,accent:0xd7b869});
const names={camp:'WATCH CAMP','forest-court':'FOREST COURT','stele-outskirts':'STELE OUTSKIRTS','court-depths':'NOT OPEN'};
const scene=view=>app=>{
  const hits=P.createUiHits({theme});
  hits.add('world',16,12,120,19);hits.add('forest',144,12,120,19);
  for(const n of MAP_DATA.views[view].nodes){hits.add(n.id,n.x-50,n.y+31,100,17);if(n.availability!=='available')hits.setDisabled(n.id,true);}
  let picked='';
  return {camera:{x:0,y:0},enter(){
    const baked=P.bakeScene({seed:SEED,view:[WIDTH,HEIGHT],size:[WIDTH,HEIGHT],layers:[{name:'play',z:.52,parallax:1,finish:true}],stages:[{name:'map-table',paint(ctx){art.chart(ctx.layers.play,view);art.routes(ctx.layers.play,view);for(const n of MAP_DATA.views[view].nodes)art.icon(ctx.layers.play,n.icon,n.x-32,n.y-32);}}]});
    app.renderer.setEnvironment({...art.env,palette:'watch-chart',bloom:{intensity:0,halo:0}});app.renderer.preloadPalette('watch-chart');app.setLayers(baked);
  },update(){const id=hits.update(app.input);if(!id)return;picked=id;if(id==='world'||id==='forest')app.switchTo(id);else if(id==='forest-court')app.switchTo('forest');},
  drawUi(ui){
    P.panel(ui,8,5,624,34,theme.panels.strip);
    for(const id of ['world','forest']){const r=hits.rect(id);P.drawButton(ui,r.x,r.y,r.w,r.h,id==='world'?'WORLD CHART':'FOREST COURT',hits.state(id),theme);}
    P.uiText(ui,'OLD WATCH CHART',480,17,theme);
    P.uiText(ui,view==='world'?'UNCHARTED':'UNSURVEYED',view==='world'?447:506,view==='world'?134:202,theme);
    for(const n of MAP_DATA.views[view].nodes){const r=hits.rect(n.id);P.drawButton(ui,r.x,r.y,r.w,r.h,names[n.id],hits.state(n.id),theme);}
    P.panel(ui,8,301,624,49,theme.panels.window);
    P.uiText(ui,view==='world'?'KNOWN ROAD: WATCH CAMP TO FOREST COURT':'STELE OUTSKIRTS: THREE ROOMS - REST - LEAVE OR BOSS',20,313,theme);
    P.uiText(ui,picked==='camp'?'CAMP: TRAINING / CRAFTING / STORY ARCHIVE':'OTHER REGIONS REMAIN UNCHARTED. DEPTHS ARE NOT OPEN.',20,332,theme);
    P.drawPointer(ui,app.input.pointer,theme);
  },render(){},inspect:()=>({view,picked,hover:hits.hover,focus:hits.focus,lamps:0}),boxes:()=>['world','forest',...MAP_DATA.views[view].nodes.map(n=>n.id)].map(id=>{const r=hits.rect(id);return{name:id,state:hits.state(id),...r};})};
};
const initial=new URLSearchParams(location.search).get('scene')==='forest'?'forest':'world';
const app=await P.createApp({canvas:document.getElementById('view'),width:WIDTH,height:HEIGHT,seed:SEED,scenes:{world:scene('world'),forest:scene('forest')},initial,input:{preset:'menu'}});
app.start();
