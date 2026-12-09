import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFile } from 'node:child_process';
const root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT??4173);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://127.0.0.1');
    const filename=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!filename.startsWith(root+path.sep)) {res.writeHead(403);res.end();return;}
    const ext=path.extname(filename);if(!types[ext]||filename.includes(`${path.sep}node_modules${path.sep}`)){res.writeHead(404);res.end();return;}
    const data=await readFile(filename);res.writeHead(200,{'Content-Type':types[ext],'Cache-Control':'no-store'});res.end(data);
  } catch {res.writeHead(404);res.end('Not found');}
});
server.on('error',error=>{
  console.error(error.code==='EADDRINUSE'?`端口 ${port} 已被占用。请关闭之前的游戏启动窗口，或释放该端口后重试。`:error.message);
  process.exitCode=1;
});
server.listen(port,'127.0.0.1',()=>{
  const url=`http://127.0.0.1:${port}`;
  console.log(`林境远征 · 雾林遗迹 ${url}`);
  if(process.argv.includes('--open')&&process.platform==='win32')execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],error=>{if(error)console.log(`请手动打开 ${url}`);});
});
