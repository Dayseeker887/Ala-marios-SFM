import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const sw=await readFile('dist/sw.js','utf8');
test('service worker real precarga el menú y resuelve navegación sin red',async()=>{
 const scope='https://qa.example/restaurant/',listeners={},values=new Map(),cached=new Map();
 const cache={addAll:async files=>{for(const f of files)values.set(new URL(f,scope).href,await readFile('dist/'+f))},
 match:async req=>values.get(req.url||req)};
 const caches={open:async key=>{cached.set(key,cache);return cache},keys:async()=>[...cached.keys()],delete:async key=>cached.delete(key)};
 vm.runInNewContext(sw,{URL,caches,fetch:()=>{throw Error('Sin red')},self:{registration:{scope},location:new URL(scope),clients:{claim(){}},skipWaiting(){},addEventListener:(k,f)=>listeners[k]=f}});
 let result;await listeners.install({waitUntil:p=>result=p});await result;
 listeners.activate({waitUntil:p=>result=p});await result;
 function get(path,mode='cors',method='GET'){result=null;listeners.fetch({request:{method,mode,url:new URL(path,scope).href},respondWith:p=>result=p});return result}
 assert.match((await get('./','navigate')).toString(),/ALA MARIOS SFM/);
 assert.equal(JSON.parse((await get('src/menu.json')).toString()).products.length,30);
 assert((await get('images/ref-prensao.jpg')).length>1000);
 assert.equal(get('https://qa.supabase.co/rest/v1/orders'),null);assert.equal(get('./rpc/place_order','cors','POST'),null);
});
