import * as api from './api.js';
import {clean as e,money,normalize,summarize,quantities,read,save,whatsappLink} from './domain.js';
import {config} from './config.js';
import {getOpeningStatus, hoursSummary, currentRestaurantDay, restaurantHours} from './hours.js';

const app=document.querySelector('#app'),dialog=document.querySelector('#dialog');
const cacheKey='ala.catalog.v3.'+(config.url||'local');
let data, live=false, category='all', search='', cart=quantities(read(localStorage,'ala.cart',{}));
let draft={method:'pickup',customer:'',phone:'',address:'',zone_id:'',notes:''};
let pending=read(sessionStorage,'ala.pending',null), receipt=read(sessionStorage,'ala.receipt',null), busy=false, review=null;
let toastTimer, adminModule;
const href=()=>location.hash.slice(1)||'inicio';
const byId=id=>document.getElementById(id);
function tell(msg){byId('toast').textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>byId('toast').textContent='',3800)}
function modal(html){byId('modal-body').innerHTML=html;if(!dialog.open)dialog.showModal();dialog.querySelector('button')?.focus()}
dialog.querySelector('.close').onclick=()=>dialog.close();
dialog.addEventListener('click',ev=>{if(ev.target===dialog)dialog.close()});
function count(){
 const total=Object.values(cart).reduce((s,n)=>s+n,0);
 byId('count').textContent=total;
 const order=byId('quick-order');
 if(order&&data){const s=summarize(cart,data.products);order.hidden=!total;order.querySelector('span').textContent=`${total} ${total===1?'producto':'productos'}`;order.querySelector('strong').textContent=money(s.subtotal)}
}
function setQty(id,n){if(busy||pending)return tell('Resuelve primero el pedido pendiente de verificación.');
  if(n>99)return tell('El máximo por producto es 99.');
  if(n<=0)delete cart[id];else cart[id]=n;
  save(localStorage,'ala.cart',cart);review=null;count();
}
function applyData(next){data=next;byId('brand').textContent=data.settings.name;byId('logo').src=data.settings.logo;byId('footer-hours').textContent=hoursSummary;count()}
async function refresh(){const next=await api.catalog();applyData(next);save(localStorage,cacheKey,next);live=true;connection()}
function connection(){
  const bar=byId('connection');
  bar.hidden=navigator.onLine && (!api.configured||live);
  bar.textContent=!navigator.onLine?'Sin conexión · Puedes consultar el menú guardado.':'Sin conexión con el restaurante · Se muestra el menú guardado.';
}
function ready(){return navigator.onLine && live && data.settings.accepting && !!data.settings.whatsapp}
function whyClosed(){return !navigator.onLine?'Conéctate para enviar tu pedido.':!live||!data.settings.accepting?'La recepción de pedidos está desactivada.':'Falta configurar el WhatsApp del restaurante.'}
const action=(label,cmd,id='',cls='')=>`<button type="button" class="${cls}" data-action="${cmd}" data-id="${e(id)}">${label}</button>`;
function productControl(p){
 const n=cart[p.id]||0;
 if(!p.available||p.price==null)return '<span class="muted">No disponible</span>';
 if(!n)return `<button class="plus" aria-label="Agregar ${e(p.name)}" data-action="add" data-id="${e(p.id)}">+</button>`;
 return `<div class="stepper"><button aria-label="Quitar una unidad de ${e(p.name)}" data-action="minus" data-id="${e(p.id)}">−</button><b aria-live="polite">${n}</b><button aria-label="Agregar ${e(p.name)}" data-action="add" data-id="${e(p.id)}">+</button></div>`;
}
function menuCards(){
 const q=normalize(search);
 const groups=data.categories.filter(c=>c.id!=='cat-retired'&&(category==='all'||category===c.id)).map(c=>{
   const products=data.products.filter(p=>p.category_id===c.id&&normalize(p.name+' '+p.description+' '+c.name).includes(q));
   if(!products.length)return '';
   return `<section class="group"><div class="section-head"><h3>${e(c.name)}</h3></div><div class="grid">${products.map(p=>`<article class="card"><button class="photo" data-action="detail" data-id="${e(p.id)}" aria-label="Ver detalles de ${e(p.name)}"><img loading="lazy" src="${e(p.image)}" alt="Referencia de ${e(p.name)}"></button><div class="card-body"><button class="title" data-action="detail" data-id="${e(p.id)}">${e(p.name)}</button>${p.description?`<p class="clamp">${e(p.description)}</p>`:''}<div class="card-foot"><strong>${p.price==null?'Precio pendiente':money(p.price)}</strong><div class="product-control" data-product="${e(p.id)}">${productControl(p)}</div></div></div></article>`).join('')}</div></section>`;
 });return groups.join('')||'<p class="blank">No encontramos productos. Prueba con otra búsqueda o categoría.</p>';
}
function storefront(){
 const hero=href()==='inicio'?`<section class="wrap hero"><div class="hero-image" role="img" aria-label="La Tabla de parrilla"></div><div class="hero-wrap"><div class="hero-copy"><p>San Francisco de Macorís</p><h1>Hecho a<br><em>la Mario.</em></h1><a class="primary" href="#menu">Explorar menú <span aria-hidden="true">↗</span></a></div></div></section>`:'';
 const compactNames={'Smash burgers y sándwiches':'Burgers','Burritos y tacos':'Burritos / Tacos','Para los pequeños':'Niños'};
 app.innerHTML=hero+`<div class="wrap menu"><div class="menu-head"><h2>Nuestro menú</h2><label class="search"><span aria-hidden="true">⌕</span><input id="search" aria-label="Buscar productos" type="search" placeholder="¿Qué se te antoja?" value="${e(search)}"></label></div><nav class="chips" aria-label="Categorías">${[{id:'all',name:'Todo'},...data.categories.filter(c=>c.id!=='cat-retired')].map(c=>`<button data-action="category" data-id="${e(c.id)}" aria-label="${e(c.name)}" aria-pressed="${c.id===category}"><span class="category-full">${e(c.name)}</span><span class="category-compact" aria-hidden="true">${e(compactNames[c.name]||c.name)}</span></button>`).join('')}</nav><div id="cards">${menuCards()}</div></div><a href="#pedido" id="quick-order" hidden><span></span><b>Ver pedido →</b><strong></strong></a>`;
 byId('search').oninput=ev=>{search=ev.target.value;byId('cards').innerHTML=menuCards()};
 count();
}
function updateProduct(p){
 const control=[...app.querySelectorAll('[data-product]')].find(el=>el.dataset.product===p.id);
 if(control){control.innerHTML=productControl(p);control.querySelector('button:last-child')?.focus({preventScroll:true})}
}
function panel(title,content){app.innerHTML='<div class="wrap narrow"><a href="#menu" class="back">Volver al menú</a><h1>'+e(title)+'</h1>'+content+'</div>'}
function cartPage(){
 const s=summarize(cart,data.products);
 panel('Mi pedido',!s.items.length?'<p>Tu carrito está vacío.</p><a class="primary" href="#menu">Explorar el menú</a>':
 s.items.map(i=>`<div class="line"><div><strong>${e(i.name)}</strong><small>${i.available?money(i.price)+' por unidad':'Ya no disponible'}</small><div class="qty">${action('−','minus',i.id)} <b>${i.quantity}</b> ${action('+','add',i.id)}</div></div><div class="right"><strong>${money(i.cents/100)}</strong>${action('Eliminar','remove',i.id,'link')}</div></div>`).join('')+`<p class="total">Subtotal <strong>${money(s.subtotal)}</strong></p>`+
 (pending?'<a class="primary" href="#checkout">Verificar pedido pendiente</a>':s.valid?'<a class="primary" href="#checkout">Continuar al checkout</a>':'<p>Retira los productos no disponibles para continuar.</p>')+action('Vaciar carrito','empty','','link'));
}
function formField(label,name,attrs='',val=draft[name]){return `<label>${label}<input name="${name}" value="${e(val)}" ${attrs}></label>`}
function checkout(){
 if(pending){panel('Verificar pedido','<p>Quedó pendiente la respuesta del servidor. Consulta el resultado con el mismo identificador.</p>'+action('Verificar pedido','submit','','primary'));return}
 const s=summarize(cart,data.products), cfg=data.settings, zones=data.zones.filter(z=>z.active);
 if(!s.valid){cartPage();return}
 if(review){const r=review;panel('Revisa tu pedido',`<div class="box"><strong>${e(r.customer)}</strong><p>${e(r.phone)} · ${r.method==='pickup'?'Recogida':'A domicilio'}</p>${r.method==='delivery'?'<p>'+e(r.address)+' · '+e(zones.find(z=>z.id===r.zone_id)?.name)+'</p>':''}<p>${e(r.notes)}</p></div>${s.items.map(i=>`<p class="total"><span>${i.quantity} × ${e(i.name)}</span>${money(i.cents/100)}</p>`).join('')}<p class="total">Delivery <span>${money(r.fee)}</span></p><h2 class="total">Total <span>${money((Math.round(s.subtotal*100)+Math.round(r.fee*100))/100)}</span></h2>${ready()?action('Confirmar pedido','submit','','primary'):'<p class="notice">'+whyClosed()+'</p>'}${action('Editar datos','edit','','link')}`);return}
 const methods=[...(cfg.pickup?['pickup']:[]),...(cfg.delivery&&zones.length?['delivery']:[])];
 if(!methods.includes(draft.method))draft.method=methods[0]||'';
 panel('Datos del pedido',`<form id="checkout" class="form">${formField('Nombre','customer','required minlength="2" maxlength="100" autocomplete="name"')}${formField('Teléfono','phone','type="tel" required maxlength="24" autocomplete="tel"')}<label>Método de entrega<select name="method">${methods.map(m=>`<option value="${m}" ${m===draft.method?'selected':''}>${m==='pickup'?'Recogida en el restaurante':'Entrega a domicilio'}</option>`).join('')}</select></label>${draft.method==='delivery'?`<label>Zona de entrega<select name="zone_id" required>${zones.map(z=>`<option value="${e(z.id)}" ${z.id===draft.zone_id?'selected':''}>${e(z.name)} · ${money(z.fee)}</option>`).join('')}</select></label>${formField('Dirección','address','required minlength="5" maxlength="300" autocomplete="street-address"')}`:''}<label>Observaciones (opcional)<textarea name="notes" maxlength="500">${e(draft.notes)}</textarea></label>${!ready()?'<p class="notice">'+whyClosed()+'</p>':''}<button class="primary" ${!methods.length?'disabled':''}>Revisar pedido</button></form>`);
 const form=byId('checkout');form.elements.method.onchange=()=>{Object.assign(draft,Object.fromEntries(new FormData(form)));checkout()};
 form.onsubmit=ev=>{ev.preventDefault();Object.assign(draft,Object.fromEntries(new FormData(form)));
 const phone=draft.phone.replace(/[\s()+-]/g,'');if(!/^\d{8,15}$/.test(phone))return tell('Escribe un teléfono válido con 8 a 15 dígitos.');
 if(draft.customer.trim().length<2)return tell('Revisa el nombre.');
 const delivery=draft.method==='delivery';if(delivery&&draft.address.trim().length<5)return tell('Revisa la dirección.');
 review={customer:draft.customer.trim(),phone,method:draft.method,address:delivery?draft.address.trim():'',zone_id:delivery?draft.zone_id:'',notes:draft.notes.trim(),
 fee:delivery?Number(zones.find(z=>z.id===draft.zone_id).fee):0,items:s.items.map(({id,quantity,price})=>({id,quantity,price}))};checkout();window.scrollTo(0,0)};
}
async function submit(){
 if(busy)return;if(!navigator.onLine)return tell('Conéctate para verificar el pedido.');
 if(!pending && (!ready()||!review))return;
 if(!pending){pending={key:crypto.randomUUID(),payload:review};if(!save(sessionStorage,'ala.pending',pending)){pending=null;return tell('Habilita el almacenamiento de sesión para confirmar el pedido.')}}
 busy=true;panel('Verificando pedido','<p>Esperando la respuesta del restaurante…</p>');
 try{receipt=await api.place(pending.key,pending.payload);save(sessionStorage,'ala.receipt',receipt);
   cart={};save(localStorage,'ala.cart',cart);pending=null;save(sessionStorage,'ala.pending',null);review=null;draft.customer=draft.phone=draft.notes=draft.address='';count();location.hash='recibo';
 }catch(err){if(err.status>=400&&err.status<500&&err.status!==408&&err.status!==429){
     pending=null;save(sessionStorage,'ala.pending',null);review=null;try{await refresh()}catch{live=false;connection()}
   }tell(err.message);if(href()==='checkout')checkout();
 }finally{busy=false}
}
function receiptPage(){if(!receipt)return panel('Pedido','<p>No hay un recibo en esta sesión.</p>');
 const r=receipt;panel('Pedido registrado',`<p>Estado al registrar: <b>${e(r.status)}</b></p><p class="id">Pedido ${e(r.id)}</p>${r.items.map(i=>`<p class="total"><span>${i.quantity} × ${e(i.name)}</span>${money(i.subtotal)}</p>`).join('')}<p class="total">Delivery <span>${money(r.fee)}</span></p><p class="total">Total <strong>${money(r.total)}</strong></p><p>Abre WhatsApp y pulsa enviar para compartir el pedido con el restaurante.</p><a class="primary" target="_blank" rel="noopener noreferrer" href="${e(whatsappLink(r))}">Abrir WhatsApp</a>`)}
async function route(){
 if(!data)return;if(dialog.open)dialog.close();const path=href();
 if(adminModule){await adminModule.initialize();if(href()!==path)return;}
 if(path==='corte'||path==='admin/corte')byId('corte-nav').setAttribute('aria-current','page');else byId('corte-nav').removeAttribute('aria-current');
 if(!path.startsWith('admin')&&adminModule)adminModule.leave();
 if(path==='inicio'||path==='menu')storefront();
 else if(path==='pedido')cartPage();else if(path==='checkout')checkout();else if(path==='recibo')receiptPage();
 else if(path==='corte'||path==='caja-demo')location.hash=path==='corte'?'admin/corte':'admin/caja';
 else if(path==='restaurante'){const c=data.settings,status=getOpeningStatus(),today=currentRestaurantDay();panel(c.name,`<p>San Francisco de Macorís</p>${c.info?'<p>'+e(c.info)+'</p>':'<p>Parrilla, hamburguesas, burritos, tacos y bebidas. Explora nuestro menú y arma tu pedido.</p>'}<h2>Horario</h2><p class="hours-status ${status.isOpen?'is-open':'is-closed'}"><strong>${status.label}</strong>${status.nextOpening?` · ${status.nextOpening}`:''}</p><ul class="hours-list">${restaurantHours.weekdays.map(day=>`<li ${day.id===today?'aria-current="date"':''}><span>${day.label}</span><span>${day.open?'6:00 PM – 11:00 PM':'Cerrado'}</span></li>`).join('')}</ul>${c.whatsapp?'<a class="primary" rel="noopener noreferrer" target="_blank" href="https://wa.me/'+e(c.whatsapp)+'">Contactar por WhatsApp</a>':''}`)}
 else if(/^admin(?:\/|$)/.test(path)){adminModule=await import('./admin.js');if(href()===path)await adminModule.render({app,data,refresh,tell,modal,dialog,route})}
 else panel('Página no encontrada','<p>Elige una sección desde el menú principal.</p>');
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-action]');if(!b||!data)return;
 const id=b.dataset.id,a=b.dataset.action,p=data.products.find(p=>p.id===id);
 if(a==='category'){category=id;app.querySelectorAll('[data-action="category"]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.id===id)));byId('cards').innerHTML=menuCards();b.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})}
 if(a==='detail'&&p)modal(`<img class="detail-pic" src="${e(p.image)}" alt="Fotografía de referencia"><h2>${e(p.name)}</h2><p>${e(p.description)}</p><p><strong>${p.price==null?'Precio pendiente':money(p.price)}</strong></p>${p.price!=null&&p.available?action('Agregar al pedido','add',p.id,'primary'):'No disponible'}`);
 if(a==='add'&&p?.available&&p.price!=null){setQty(id,(cart[id]||0)+1);if(dialog.open)dialog.close();if(href()==='pedido')cartPage();else updateProduct(p)}
 if(a==='remove'||a==='minus'){setQty(id,a==='remove'?0:(cart[id]||0)-1);if(href()==='pedido')cartPage();else if(p)updateProduct(p)}
 if(a==='empty' && !pending && !busy){modal('<h2>¿Vaciar el carrito?</h2>'+action('Vaciar carrito','empty-confirm','','primary')+action('Conservar pedido','close','','link'))}
 if(a==='empty-confirm'&&!pending&&!busy){cart={};save(localStorage,'ala.cart',cart);review=null;count();dialog.close();cartPage()}
 if(a==='close')dialog.close();if(a==='edit'){review=null;checkout()}if(a==='submit')submit();
});
window.addEventListener('hashchange',()=>{route();window.scrollTo(0,0);app.focus({preventScroll:true})});
window.addEventListener('offline',()=>{live=false;connection();if(href()==='checkout'&&!busy)checkout()});
window.addEventListener('online',async()=>{try{if(api.configured)await refresh()}catch{live=false}connection();if(!busy)route()});
async function init(){
 applyData((api.configured&&read(localStorage,cacheKey,null))||await (await fetch('./src/menu.json')).json());
 adminModule=await import('./admin.js');
 connection();await route();
 if(api.configured){try{await refresh();if(!href().startsWith('admin')&&!busy&&!review && document.activeElement?.closest('form')==null)await route()}catch{connection()}}
 if('serviceWorker' in navigator)try{await navigator.serviceWorker.register('./sw.js')}catch{tell('La consulta sin conexión no está disponible en este navegador.')}
}
init().catch(()=>{app.textContent='No se pudo cargar el menú. Recarga la página con conexión.'});
