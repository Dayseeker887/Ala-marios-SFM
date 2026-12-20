import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createOwnerPreview} from './owner-preview.mjs';
import {createLocalBilling} from './local-billing.mjs';
const root=resolve('dist');
await stat(resolve(root,'index.html'));
const billing=createLocalBilling();
const ownerPreview=await createOwnerPreview({billing});
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg'};
const server=http.createServer(async(req,res)=>{
 try{const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 if(ownerPreview&&await ownerPreview(req,res,path))return;
 const file=resolve(root,'.'+(path==='/'?'/index.html':path));
 if(!file.startsWith(root+sep)||!['GET','HEAD'].includes(req.method))throw Error();
 const bytes=await readFile(file);res.writeHead(200,{'Content-Type':(types[extname(file)]||'application/octet-stream'),'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404);res.end('No encontrado')}
});
const host=process.env.HOST||'127.0.0.1';
server.listen(Number(process.env.PORT||4173),host,()=>console.log('Menú en http://'+host+':'+server.address().port));
