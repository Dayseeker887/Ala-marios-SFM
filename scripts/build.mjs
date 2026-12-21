import {cp,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join,relative} from 'node:path';
const clientDemo=process.argv.includes('--client-demo');
const output=clientDemo?'.tmp/netlify-demo':'dist';
const url=clientDemo?'':(process.env.SUPABASE_URL||'').replace(/\/$/,'');
const key=clientDemo?'':process.env.SUPABASE_PUBLISHABLE_KEY||'';
if(Boolean(url)!==Boolean(key))throw Error('Configura la URL y la clave publicable juntas');
if(url){const u=new URL(url);if(!['https:'].includes(u.protocol)&&!(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw Error('Se requiere HTTPS');
 if(!/^sb_publishable_[\w-]+$/.test(key)){let role;try{role=JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role}catch{}
 if(role!=='anon')throw Error('Solo se admite una clave publicable o anon')}}
const files=['index.html','manifest.webmanifest','logo-ala-mario.jpg','icons','src','images'];
await mkdir(output,{recursive:true});
for(const f of files)await cp(f,join(output,f),{recursive:true});
await writeFile(join(output,'src/config.js'),'export const config = '+JSON.stringify({url,key,...(clientDemo?{clientDemo:true}:{})})+';\n');
const catalog=JSON.parse(await readFile('src/menu.json','utf8'));
for(const p of catalog.products)await readFile(p.image);
async function collect(dir){
 const output=[];for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())output.push(...await collect(path));else output.push(path)}return output;
}
const expected=['index.html','manifest.webmanifest','logo-ala-mario.jpg',...await collect('src'),...await collect('images'),...await collect('icons')].map(p=>p.replaceAll('\\','/')).sort();
const paths=(await collect(output)).map(p=>relative(output,p).replaceAll('\\','/')).filter(p=>p!=='sw.js').sort();
if(JSON.stringify(paths)!==JSON.stringify(expected))throw Error('dist contiene archivos ajenos a esta compilación. Revisa la carpeta antes de publicar.');
const hash=createHash('sha256');for(const p of paths){hash.update(p);hash.update(await readFile(resolve(output,p)))}
const template=await readFile('sw.js','utf8');hash.update(template);
await writeFile(join(output,'sw.js'),template.replace("'__VERSION__'",JSON.stringify(hash.digest('hex').slice(0,14))).replace("['__FILES__']",JSON.stringify(paths)).replace("'__MEDIA_ORIGIN__'",JSON.stringify(url?new URL(url).origin:'')));
console.log(paths.length+' recursos · '+(clientDemo?'demostración de caja en el navegador':url?'Supabase configurado':'menú local con checkout desactivado'));
