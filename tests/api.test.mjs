import test from 'node:test';
import assert from 'node:assert/strict';
import {config} from '../src/config.js';
// A transport fixture exercises the HTTP client, without credentials or live customer records.
config.url='https://restaurant.example.test';config.key='public-qa';
const api=await import('../src/api.js');
const ok=value=>new Response(JSON.stringify(value));
test('checkout transmite la clave de reintento y devuelve el recibo del servidor',async t=>{
 const data={items:[{id:'x',price:25,quantity:2}]},receipt={id:'id-servidor',total:50};
 t.mock.method(globalThis,'fetch',async(url,options)=>{
 assert.equal(new URL(url).pathname,'/rest/v1/rpc/place_order');assert.equal(options.cache,'no-store');
 assert.deepEqual(JSON.parse(options.body),{request_key:'retry-1',payload:data});return ok(receipt)});
 assert.deepEqual(await api.place('retry-1',data),receipt);
});
test('se rechaza lectura de pedidos sin sesión antes de hacer la petición',async()=>{
 api.forgetSession();await assert.rejects(api.orders(''),/Inicia sesión/);
});
test('una cuenta autenticada sin perfil administrativo pierde la sesión',async t=>{
 t.mock.method(globalThis,'fetch',async url=>ok(url.includes('/token')?{access_token:'session'}:url.includes('is_admin')?false:{}));
 await assert.rejects(api.login('operador@example.test','fixture'),/no tiene acceso/);
 await assert.rejects(api.orders(''),/Inicia sesión/);
});
test('admin filtra por fecha dominicana, pagina y detecta cambios concurrentes',async t=>{
 t.mock.method(globalThis,'fetch',async(url,options)=>{
 if(url.includes('/token'))return ok({access_token:'session'});
 assert.equal(options.headers.Authorization,'Bearer session');
 if(url.includes('is_admin'))return ok(true);
 if(options.method==='PATCH'){assert(url.includes('status=eq.Pendiente'));assert.deepEqual(JSON.parse(options.body),{status:'Confirmado'});return ok([])}
 assert(url.includes('offset=30'));assert(url.includes('2026-12-03T04:00:00.000Z'));assert(url.includes('2026-12-04T04:00:00.000Z'));return ok([]);
 });
 await api.login('operador@example.test','fixture');assert.deepEqual(await api.orders('2026-12-03',1),[]);
 await assert.rejects(api.modifyStatus('id','Pendiente','Confirmado'),/pedido cambió/);api.forgetSession();
});