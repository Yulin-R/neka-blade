import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import {makeArt,MAP_DATA,WIDTH,HEIGHT} from './art.js';
const skill=process.env.PIXELCORE_DIR??path.join(homedir(),'.codex/skills/pixelcore');
const P=await import(pathToFileURL(path.join(skill,'assets/engine/pixelcore.js')));
const {encodePNG}=await import(pathToFileURL(path.join(skill,'scripts/lib/png.mjs')));
const root=new URL('./',import.meta.url),out=new URL('assets/',root);
await mkdir(out,{recursive:true});await mkdir(new URL('diagnostics/',root),{recursive:true});
const art=makeArt(P),palette=art.colors.map(c=>[c>>16,c>>8&255,c&255]);
function render(pb){
  const image=P.shadeBuffer(pb,art.env),cache=new Map();
  for(let i=0;i<pb.w*pb.h;i++){
    const o=i*4;if(!pb.aux[o]){image.data.fill(0,o,o+4);continue;}
    const rgb=image.data[o]*65536+image.data[o+1]*256+image.data[o+2];let c=cache.get(rgb);
    if(!c){let best=Infinity;for(const color of palette){const d=2*(color[0]-image.data[o])**2+3*(color[1]-image.data[o+1])**2+(color[2]-image.data[o+2])**2;if(d<best){best=d;c=color;}}cache.set(rgb,c);}
    image.data.set([...c,255],o);
  }return image;
}
function composite(dst,src,x=0,y=0){for(let yy=0;yy<src.height;yy++)for(let xx=0;xx<src.width;xx++){const dx=x+xx,dy=y+yy;if(dx<0||dy<0||dx>=dst.width||dy>=dst.height)continue;const o=(yy*src.width+xx)*4;if(src.data[o+3])dst.data.set(src.data.subarray(o,o+4),(dy*dst.width+dx)*4);}}
const icons={};
for(const name of ['camp','court','stele','unknown']){const pb=new P.PixelBuf(64,64);art.icon(pb,name);icons[name]=render(pb);await writeFile(new URL('landmark-'+name+'.png',out),encodePNG(icons[name]));}
for(const view of ['world','forest']){
  const base=new P.PixelBuf(WIDTH,HEIGHT),routes=new P.PixelBuf(WIDTH,HEIGHT);art.chart(base,view);art.routes(routes,view);
  const image=render(base),routeImage=render(routes);
  await writeFile(new URL(view+'-base.png',out),encodePNG(image));await writeFile(new URL(view+'-routes.png',out),encodePNG(routeImage));
  const diag={width:WIDTH,height:HEIGHT,data:new Uint8Array(WIDTH*HEIGHT*4)};
  for(let i=0;i<WIDTH*HEIGHT;i++){const o=i*4;if(base.aux[o])diag.data.set([base.aux[o+2],base.aux[o+3],255,255],o);}
  await writeFile(new URL('diagnostics/'+view+'-normal.png',root),encodePNG(diag));
  const complete={...image,data:new Uint8Array(image.data)};composite(complete,routeImage);
  for(const n of MAP_DATA.views[view].nodes)composite(complete,icons[n.icon],n.x-32,n.y-32);
  await writeFile(new URL(view+'-preview.png',root),encodePNG(complete));
}
await writeFile(new URL('map-data.json',out),JSON.stringify(MAP_DATA,null,2)+'\n');
await writeFile(new URL('manifest.json',out),JSON.stringify({id:MAP_DATA.id,size:MAP_DATA.size,seed:MAP_DATA.seed,palette:art.colors.map(c=>'#'+c.toString(16).padStart(6,'0')),lighting:'baked upper-left key, no second lighting pass',origin:'map [0,0], icons [.5,.5]',files:[...MAP_DATA.files,'map-data.json']},null,2)+'\n');
console.log(JSON.stringify({maps:2,icons:4,files:MAP_DATA.files.length,colors:art.colors.length,size:MAP_DATA.size}));
