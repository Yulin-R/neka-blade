import * as P from '/pixelcore/pixelcore.js';
import {makeArt,PROPS,ROOM,TILE_NAMES,roomTiles,SEED} from './art.js';
const art=makeArt(P),grid=roomTiles();
P.registerPalette('court',P.buildPalette({colors:art.colors}));
function stamp(dst,src,x,y){x=Math.round(x);y=Math.round(y);for(let yy=0;yy<src.h;yy++)for(let xx=0;xx<src.w;xx++){const dx=x+xx,dy=y+yy;if(dx<0||dy<0||dx>=dst.w||dy>=dst.h)continue;const si=(yy*src.w+xx)*4,di=(dy*dst.w+dx)*4;if(src.aux[si]){dst.albedo.set(src.albedo.subarray(si,si+4),di);dst.aux.set(src.aux.subarray(si,si+4),di);}}}
const scene=app=>({camera:{x:0,y:0},enter(){
  const baked=P.bakeScene({seed:SEED,view:[1024,576],size:[1024,576],layers:[{name:'sky',z:1,parallax:0},{name:'far',z:.92,parallax:.22},{name:'mid',z:.68,parallax:.5},{name:'play',z:.42,parallax:1,finish:true},{name:'fore',z:.24,parallax:1.1}],stages:[{name:'court',paint(ctx){
    for(const kind of ['sky','far','mid']){art.background(ctx.layers[kind],kind);for(let i=0;i<1024*576;i++){const o=i*4;if(ctx.layers[kind].aux[o])ctx.layers[kind].aux[o]=kind==='sky'?255:kind==='far'?235:173;}}
    const dst=ctx.layers.play;
    for(const [name,x,y]of ROOM.props){const d=PROPS.find(p=>p.name===name),pb=new P.PixelBuf(d.w,d.h);art.prop(pb,name,d.w,d.h,d.seed);const behind=/court-arch|root-tree|column|banner/.test(name);if(/^(root-tree|court-arch|column|boulder|crown-stele)/.test(name))for(let i=0;i<d.w*d.h;i++){const o=i*4;if(pb.aux[o])pb.albedo[o+3]=P.OCC_CAST;}if(!behind){for(let i=0;i<d.w*d.h;i++)if(pb.aux[i*4])pb.aux[i*4]=61;stamp(ctx.layers.fore,pb,x-d.w/2,y-d.h);}else stamp(dst,pb,x-d.w/2,y-d.h);}
    for(const data of [grid.solid,grid.oneway])for(let i=0;i<data.length;i++)if(data[i]){const pb=new P.PixelBuf(32,32);art.tile(pb,TILE_NAMES[data[i]-1]);for(let p=0;p<32*32;p++){const o=p*4;if(pb.aux[o])pb.albedo[o+3]=255;}stamp(dst,pb,i%32*32,Math.floor(i/32)*32);}
  }}]});
  app.renderer.setEnvironment({...art.env,palette:'court',shafts:{enabled:true,dir:art.env.sun.dir,color:[1,.9,.75],intensity:.62,levels:3,sky:.12,zNear:.55,zFar:.96,streak:{scale:36,contrast:.26,speed:0}},fog:{near:[.55,.7,.61],far:[.65,.79,.67],start:.7,amount:.15},bloom:{intensity:0,halo:0}});app.renderer.preloadPalette('court');app.setLayers(baked);
},render(r){
  r.fx.style({blend:'add',lit:false,gain:.85,z:.415});
  for(const [x0,y0,x1,y1,r0,r1,alpha]of[[82,190,382,490,12,58,.2],[255,200,565,510,15,76,.17],[452,204,752,504,13,64,.15]])
    r.fx.plume(x0,y0,x1,y1,r0,r1,0xffedc3,alpha,0,0.12);
  for(const [x,y,radius]of[[382,438,112],[565,472,132],[817,432,118]])r.addLight({x,y,color:[1,.92,.78],intensity:.42,radius,kind:'point',soft:true,aspect:.4,gi:.16});
},inspect:()=>({region:'forest-court',tiles:TILE_NAMES.length,props:PROPS.length}),boxes:()=>[]});
const app=await P.createApp({canvas:document.getElementById('view'),width:1024,height:576,seed:SEED,scenes:{main:scene},initial:'main'});app.start();
