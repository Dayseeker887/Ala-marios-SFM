import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {quantities,summarize,normalize,clean,whatsappLink,money,read,save} from '../src/domain.js';
const menu=JSON.parse(await readFile('src/menu.json','utf8'));
test('catálogo actualizado, siete categorías, 30 productos con precio e imagen',async()=>{
 assert.equal(menu.products.length,30);assert.equal(menu.categories.length,7);assert.equal(new Set(menu.products.map(p=>p.id)).size,30);
 assert.equal(menu.products.find(p=>p.id==='plato-19').price,350);
 assert.equal(menu.products.find(p=>p.id==='plato-1').price,2300);
 assert(menu.products.every(p=>p.price>0));
 for(const p of menu.products){assert(menu.categories.some(c=>c.id===p.category_id));assert((await stat(p.image)).size>1000)}
});
test('el carrito descarta cantidades fuera de rango y calcula líneas y total',()=>{
 assert.deepEqual(quantities({a:1,b:-2,c:100,d:0,e:'2'}),{a:1});
 const summary=summarize({'plato-1':2,'plato-26':3},menu.products);
 assert.equal(summary.count,5);assert.equal(summary.subtotal,4825);assert.equal(summary.items[1].cents,22500);assert(summary.valid);
 assert.equal(summarize({},menu.products).valid,false);
});
test('retirados, agotados y precio pendiente bloquean el resumen',()=>{
 for(const p of [undefined,{id:'a',available:false,price:10},{id:'a',available:true,price:null}]){
 assert.equal(summarize({a:2},p?[p]:[]).valid,false)}
});
test('cantidades por centavos y precios en pesos dominicanos',()=>{
 assert.equal(summarize({a:3},[{id:'a',price:1.15,available:true}]).subtotal,3.45);assert.match(money(75),/RD\$ 75/);
});
test('búsqueda ignora tildes y las fichas escapan contenido editable',()=>{
 assert.equal(normalize('  SÁNDWICH  '),'sandwich');assert.equal(clean('<a "x">'),'&lt;a &quot;x&quot;&gt;');
});
test('WhatsApp utiliza identificador y totales del recibo del servidor',()=>{
 const receipt={id:'pedido-1',whatsapp:'18095550100',restaurant:'Restaurante QA',customer:'Ana',phone:'8095550101',items:[{name:'Refrescos',quantity:2,subtotal:150}],total:185.5,subtotal:150,fee:35.5,method:'delivery',address:'Calle QA',zone_name:'Zona QA',notes:'Llamar'};
 const url=new URL(whatsappLink(receipt));assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/18095550100');
 for(const value of ['pedido-1','Ana','2 × Refrescos','150','185','Calle QA','Zona QA','Llamar','8095550101'])assert(url.searchParams.get('text').includes(value));
 assert.throws(()=>whatsappLink({...receipt,whatsapp:''}));
});
test('recuperación de almacenamiento corrupto o sin cuota',()=>{
 const store={getItem:()=>'{',setItem(){throw Error()}};assert.deepEqual(read(store,'x',{}),{});assert.equal(save(store,'x',{}),false);
});
test('compilación incluye iconos PNG y cada recurso de la caché',async()=>{
 const manifest=JSON.parse(await readFile('dist/manifest.webmanifest','utf8'));
 for(const icon of manifest.icons){const png=await readFile('dist/'+icon.src);assert.equal(png.toString('ascii',1,4),'PNG');assert.equal(png.readUInt32BE(16),Number(icon.sizes.split('x')[0]))}
 const sw=await readFile('dist/sw.js','utf8');const entries=JSON.parse(sw.match(/const FILES=(\[.*?\]);/)[1]);
 assert(entries.includes('src/admin.js'));assert(entries.includes('src/themes.css'));for(const p of entries)assert((await stat('dist/'+p)).isFile());
 assert(!entries.some(p=>p.startsWith('.env')||p.endsWith('.sql')));assert(!sw.includes('__VERSION__'));
});
