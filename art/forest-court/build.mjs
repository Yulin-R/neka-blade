import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { makeArt,TILE_NAMES,PROPS,ROOM,roomTiles,SEED } from './art.js';
const skill=process.env.PIXELCORE_DIR??path.join(homedir(),'.codex/skills/pixelcore');
const P=await import(pathToFileURL(path.join(skill,'assets/engine/pixelcore.js')));
const {encodePNG,decodePNG}=await import(pathToFileURL(path.join(skill,'scripts/lib/png.mjs')));
const root=new URL('./',import.meta.url),out=new URL('assets/',root);
await mkdir(out,{recursive:true});
const art=makeArt(P),palette=art.colors.map(c=>[c>>16,c>>8&255,c&255]),files=[];
const save=async(name,value)=>{files.push(name);await writeFile(new URL(name,out),/\.(json|tsj)$/.test(name)?JSON.stringify(value,null,2)+'\n':encodePNG(value));};
const newImage=(w,h)=>({width:w,height:h,data:new Uint8Array(w*h*4)});
function quantize(image,pb){
  const cache=new Map();
  for(let i=0;i<pb.w*pb.h;i++){const o=i*4;if(pb.aux[o]===0){image.data.fill(0,o,o+4);continue;}
    const rgb=image.data[o]*65536+image.data[o+1]*256+image.data[o+2];let c=cache.get(rgb);
    if(!c){let score=Infinity;for(const p of palette){const d=2*(p[0]-image.data[o])**2+3*(p[1]-image.data[o+1])**2+(p[2]-image.data[o+2])**2;if(d<score){score=d;c=p;}}cache.set(rgb,c);}
    image.data.set([...c,255],o);
  }return image;
}
const render=pb=>quantize(P.shadeBuffer(pb,art.env),pb);
function copy(dst,src,x,y){for(let yy=0;yy<src.height;yy++)for(let xx=0;xx<src.width;xx++){const tx=x+xx,ty=y+yy;if(tx<0||ty<0||tx>=dst.width||ty>=dst.height)continue;const si=(yy*src.width+xx)*4;if(src.data[si+3])dst.data.set(src.data.subarray(si,si+4),(ty*dst.width+tx)*4);}}
function diagnostics(pb){
  const normal=newImage(pb.w,pb.h),albedo=newImage(pb.w,pb.h);
  for(let i=0;i<pb.w*pb.h;i++){let o=i*4;if(!pb.aux[o])continue;albedo.data.set([...pb.albedo.subarray(o,o+3),255],o);normal.data.set([pb.aux[o+2],pb.aux[o+3],255,255],o);}
  return {normal,albedo};
}
const terrainBaked=newImage(256,192),terrainAlbedo=newImage(256,192),terrainNormal=newImage(256,192);
for(let i=0;i<TILE_NAMES.length;i++){const pb=new P.PixelBuf(32,32);art.tile(pb,TILE_NAMES[i]);const x=i%8*32,y=Math.floor(i/8)*32;copy(terrainBaked,render(pb),x,y);const d=diagnostics(pb);copy(terrainAlbedo,quantize(d.albedo,pb),x,y);copy(terrainNormal,d.normal,x,y);}
await save('terrain.png',terrainAlbedo);
await save('terrain-baked.png',terrainBaked);
await save('terrain-normal.png',terrainNormal);
const propAtlas=newImage(1024,768),propBakedAtlas=newImage(1024,768),propNormalAtlas=newImage(1024,768),frames={},renderedProps=new Map();let x=2,y=2,row=0;
for(const def of [...PROPS].sort((a,b)=>b.h-a.h)){
  if(x+def.w+2>1024){x=2;y+=row+4;row=0;}if(y+def.h+2>768)throw Error('atlas overflow');
  const pb=new P.PixelBuf(def.w,def.h);art.prop(pb,def.name,def.w,def.h,def.seed);const image=render(pb),d=diagnostics(pb);renderedProps.set(def.name,image);copy(propBakedAtlas,image,x,y);copy(propAtlas,quantize(d.albedo,pb),x,y);copy(propNormalAtlas,d.normal,x,y);
  frames[def.name]={frame:{x,y,w:def.w,h:def.h},rotated:false,trimmed:false,spriteSourceSize:{x:0,y:0,w:def.w,h:def.h},sourceSize:{w:def.w,h:def.h},pivot:{x:.5,y:1}};
  x+=def.w+4;row=Math.max(row,def.h);
}
await save('props.png',propAtlas);
await save('props-baked.png',propBakedAtlas);
await save('props-normal.png',propNormalAtlas);
await save('props.json',{frames,meta:{app:'林境远征 · pixelcore procedural export',version:'1.0',image:'props.png',format:'RGBA8888',size:{w:1024,h:768},scale:'1'}});
const backgrounds={};
for(const kind of ['sky','far','mid']){const pb=new P.PixelBuf(1024,576);art.background(pb,kind);const image=render(pb);backgrounds[kind]=image;await save('background-'+kind+'.png',image);}
const tiles=TILE_NAMES.map((name,id)=>({id,name,family:name.startsWith('wood')||name.startsWith('root')?'rootwood':name.startsWith('stone')||name.startsWith('moss')?'limestone':'grass-soil',collision:name==='wood-post'?'none':name.startsWith('wood')||name.startsWith('root')?'oneWay':'solid'}));
const ts={name:'forest-court',type:'tileset',version:'1.10',tiledversion:'1.11.2',tilewidth:32,tileheight:32,tilecount:48,columns:8,margin:0,spacing:0,image:'terrain.png',imagewidth:256,imageheight:192,tiles:tiles.map(t=>({id:t.id,type:t.family,properties:[{name:'collides',type:'bool',value:t.collision!=='none'},{name:'oneWay',type:'bool',value:t.collision==='oneWay'},{name:'name',type:'string',value:t.name}]}))};
await save('forest-court.tsj',ts);
const grid=roomTiles();
const layer=(name,data,id)=>({id,name,type:'tilelayer',width:32,height:18,x:0,y:0,opacity:1,visible:true,data});
const room={type:'map',version:'1.10',tiledversion:'1.11.2',orientation:'orthogonal',renderorder:'right-down',infinite:false,width:32,height:18,tilewidth:32,tileheight:32,nextlayerid:4,nextobjectid:ROOM.props.length+1,tilesets:[{firstgid:1,...ts}],layers:[layer('Solid',grid.solid,1),layer('OneWay',grid.oneway,2),{id:3,name:'Props',type:'objectgroup',x:0,y:0,opacity:1,visible:true,objects:ROOM.props.map(([name,x,y],i)=>({id:i+1,name,type:'decoration',x,y,width:0,height:0,point:true,properties:[{name:'frame',type:'string',value:name}]}))}],properties:[{name:'region',type:'string',value:'森之王庭'},{name:'role',type:'string',value:'art-and-collision-sample'}]};
await save('sample-room.json',room);
// Scene-only cast: compute it after assembly, so reusable tiles retain no neighbouring object's shadow.
const shadowReceiver=new P.PixelBuf(1024,576),shadowCasters=new P.PixelBuf(1024,576);
function stampBuffer(dst,pb,x,y){x=Math.round(x);y=Math.round(y);for(let yy=0;yy<pb.h;yy++)for(let xx=0;xx<pb.w;xx++){const px=x+xx,py=y+yy,si=(yy*pb.w+xx)*4;if(px<0||py<0||px>=dst.w||py>=dst.h||!pb.aux[si])continue;const di=(py*dst.w+px)*4;dst.albedo.set(pb.albedo.subarray(si,si+4),di);dst.aux.set(pb.aux.subarray(si,si+4),di);}}
for(const data of [grid.solid,grid.oneway])for(let i=0;i<data.length;i++)if(data[i]){const pb=new P.PixelBuf(32,32);art.tile(pb,TILE_NAMES[data[i]-1]);stampBuffer(shadowReceiver,pb,i%32*32,Math.floor(i/32)*32);}
for(const [name,x,y]of ROOM.props){if(!/^(root-tree|court-arch|column|boulder|crown-stele)/.test(name))continue;const d=PROPS.find(p=>p.name===name),pb=new P.PixelBuf(d.w,d.h);art.prop(pb,name,d.w,d.h,d.seed);stampBuffer(shadowCasters,pb,x-d.w/2,y-d.h);}
const shadowPx=P.bakeCast(shadowReceiver,{from:shadowCasters,dir:art.env.sun.dir,length:156,spread:.035,soft:1,levels:2,strength:.3});
const shadowImage=newImage(1024,576);
for(let i=0;i<1024*576;i++){const alpha=shadowReceiver.mat?.[i*2+1]??0;if(alpha)shadowImage.data.set([20,40,36,alpha],i*4);}
await save('sample-room-shadow.png',shadowImage);
const scene=newImage(1024,576);for(const kind of ['sky','far','mid'])copy(scene,backgrounds[kind],0,0);
for(const [name,px,py]of ROOM.props){const img=renderedProps.get(name);if(name==='court-arch'||name==='root-tree'||name.startsWith('column')||name==='court-banner')copy(scene,img,Math.round(px-img.width/2),py-img.height);}
for(const data of [grid.solid,grid.oneway])for(let i=0;i<data.length;i++)if(data[i]){const ti=data[i]-1,sx=ti%8*32,sy=Math.floor(ti/8)*32,img=newImage(32,32);for(let yy=0;yy<32;yy++)img.data.set(terrainBaked.data.subarray(((sy+yy)*256+sx)*4,((sy+yy)*256+sx+32)*4),yy*128);copy(scene,img,i%32*32,Math.floor(i/32)*32);}
for(const [name,px,py]of ROOM.props){if(name==='court-arch'||name==='root-tree'||name.startsWith('column')||name==='court-banner')continue;const img=renderedProps.get(name);copy(scene,img,Math.round(px-img.width/2),py-img.height);}
await writeFile(new URL('preview.png',root),encodePNG(scene));
await mkdir(new URL('diagnostics/',root),{recursive:true});
await writeFile(new URL('diagnostics/terrain-albedo.png',root),encodePNG(terrainAlbedo));
await writeFile(new URL('diagnostics/terrain-normal.png',root),encodePNG(terrainNormal));
const reference=decodePNG(await readFile(new URL('../../docs/design/character-references-20261210/revision3/native-scale.png',root)));
const hero=newImage(72,72);for(let yy=0;yy<72;yy++)hero.data.set(reference.data.subarray(yy*reference.width*4,(yy*reference.width+72)*4),yy*72*4);
await save('reference-hero.png',hero);
const heroNormal=newImage(hero.width,hero.height);
for(let i=0;i<hero.width*hero.height;i++){const o=i*4;if(hero.data[o+3])heroNormal.data.set([128,128,255,255],o);}
await save('reference-hero-normal.png',heroNormal);
await save('tile-names.json',Object.fromEntries(tiles.map(t=>[t.name,t.id])));
await writeFile(new URL('manifest.json',out),JSON.stringify({region:'森之王庭',id:'forest-court',version:3,seed:SEED,tileSize:32,columns:8,margin:0,spacing:0,pixelsPerWorldUnit:32,lighting:'terrain.png and props.png are unlit albedo for Phaser normal-mapped 2D lighting; matching -normal.png files are required',normalMaps:{terrain:'terrain-normal.png',props:'props-normal.png',hero:'reference-hero-normal.png'},bakedFallbacks:{terrain:'terrain-baked.png',props:'props-baked.png'},roomLighting:{shadow:'sample-room-shadow.png',direction:art.env.sun.dir,shadowPx,scene:'sample-room.json',rebuildAfterLayoutChange:true},palette:art.colors.map(c=>'#'+c.toString(16).padStart(6,'0')),tiles,props:PROPS.map(d=>({name:d.name,width:d.w,height:d.h,origin:[.5,1]})),backgrounds:[{file:'background-sky.png',parallax:0},{file:'background-far.png',parallax:.22},{file:'background-mid.png',parallax:.5}],files},null,2)+'\n');
console.log(JSON.stringify({tiles:tiles.length,props:PROPS.length,files:files.length,output:new URL('assets/',root).pathname}));
