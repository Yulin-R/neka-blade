import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {homedir} from 'node:os';
import {createRequire} from 'node:module';
const root=path.resolve(fileURLToPath(new URL('./',import.meta.url)));
const engine=path.join(process.env.PIXELCORE_DIR??path.join(homedir(),'.codex/skills/pixelcore'),'assets/engine');
const phaser=path.join(path.dirname(createRequire(import.meta.url).resolve('phaser/package.json')),'dist/phaser.js');
const port=Number(process.env.PX_PORT??8858);
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.tsj':'application/json','.png':'image/png','.css':'text/css','.md':'text/plain'};
http.createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(pathname==='/favicon.ico'){res.writeHead(204);res.end();return;}
  let base=root,relative=pathname.slice(1);if(pathname.startsWith('/pixelcore/')){base=engine;relative=pathname.slice(11);}
  const target=pathname==='/phaser.js'?phaser:path.resolve(base,relative+(pathname.endsWith('/')?'index.html':''));
  if(target!==phaser&&target!==base&&!target.startsWith(base+path.sep))throw Error('outside root');
  const bytes=await readFile(target);res.writeHead(200,{'content-type':types[path.extname(target)]??'application/octet-stream','cache-control':'no-store'});res.end(bytes);
}catch(error){res.writeHead(404,{'content-type':'text/plain'});res.end('Not found');}}).listen(port,'127.0.0.1',()=>console.log(`Forest Court http://127.0.0.1:${port}/phaser/; pixelcore review http://127.0.0.1:${port}/`));
