import { readFile,writeFile,readdir } from 'node:fs/promises';
import { join,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url)),data=JSON.parse(await readFile(join(root,'组件清单.json'),'utf8')),svgs={};
for(const name of await readdir(join(root,'组件'))){if(!name.endsWith('.svg'))continue;const svg=await readFile(join(root,'组件',name),'utf8');if(/<image|https?:\/\/(?!www.w3.org)/i.test(svg))throw Error('组件必须自包含纯 SVG：'+name);const box=svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);if(!box)throw Error('缺少 viewBox：'+name);const id=name.slice(0,-4);let body=svg.replace(/^.*?<svg[^>]*>/s,'').replace(/<\/svg>\s*$/,'').replace(/<title>.*?<\/title>/s,'');const ids=[...body.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);for(const old of ids){const safe=`${id}-${old}`;body=body.replaceAll(`id="${old}"`,`id="${safe}"`).replaceAll(`url(#${old})`,`url(#${safe})`).replaceAll(`href="#${old}"`,`href="#${safe}"`).replaceAll(`xlink:href="#${old}"`,`xlink:href="#${safe}"`)}svgs[id]={w:+box[1],h:+box[2],body};}
for(const c of data.components){if(!svgs[c.id])throw Error('缺少 SVG '+c.id);c.anchor={x:0,y:0};if(c.category==='structure')c.sockets=[{side:'left',x:0,y:0,type:c.collision},{side:'right',x:c.w,y:0,type:c.collision}];}
const p=data.presets.find(p=>p.id==='R1');p.instances.find(i=>i.component==='exit').y=384;
data.schemaVersion=3;data.generatorVersion='3.1.0';data.validation='基础轨迹近似；仍需正式运行验收';
for(const preset of data.presets)preset.visualStatus='碰撞基线还原；装饰为工具示例';
await writeFile(join(root,'组件清单.json'),JSON.stringify(data,null,2));
await writeFile(join(root,'组件资源.js'),'globalThis.FOREST_DATA='+JSON.stringify(data)+';\nglobalThis.FOREST_SVGS='+JSON.stringify(svgs)+';\n');
console.log(JSON.stringify({componentTypes:data.components.length,svgFiles:Object.keys(svgs).length,projectPresets:data.presets.length}));
