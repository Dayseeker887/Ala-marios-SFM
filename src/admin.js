import * as api from './api.js';
import {clean as e,money,statuses} from './domain.js';
import {renderCash,canDemo} from './cash-ui.js';
let authorized=false, preview=false, ctx, generation=0, day='', page=0, rows=[], locked=false;
let selectedOrder=null;
const tabs={caja:'Caja y ventas',corte:'Corte',pedidos:'Pedidos',productos:'Productos',categorias:'Categorías',zonas:'Zonas',configuracion:'Configuración'};
const nameOf={products:'producto',categories:'categoría',delivery_zones:'zona'};
const sel=(a,b)=>a===b?'selected':'';
const check=(label,key,v)=>`<label class="check"><input type="checkbox" name="${key}" ${v?'checked':''}>${label}</label>`;
const field=(label,key,v,attrs='')=>`<label>${label}<input name="${key}" value="${e(v??'')}" ${attrs}></label>`;
const area=(label,key,v,attrs='')=>`<label>${label}<textarea name="${key}" ${attrs}>${e(v??'')}</textarea></label>`;
const fileField=label=>`<label>${label}<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>`;
const date=value=>new Intl.DateTimeFormat('es-DO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Santo_Domingo'}).format(new Date(value));
const button=(label,cmd,table='',id='')=>`<button type="button" class="secondary" data-ad="${cmd}" data-table="${table}" data-id="${e(id)}">${label}</button>`;
const errors='<p class="form-error" role="alert"></p>';
function updateNavigation(){
 const corte=document.getElementById('corte-nav'),login=document.getElementById('login-nav'),footer=document.getElementById('login-nav-footer');
 corte.hidden=!authorized;
 login.textContent=authorized?'Administrar':'Iniciar sesión';
 if(footer)footer.textContent=authorized?'Administración':'Iniciar sesión';
}
export async function initialize(){
 if(api.configured)authorized=api.hasAdminSession();
 else if(api.clientDemo||canDemo()){
   try{const session=await api.previewSession();preview=session?.enabled===true;authorized=preview&&session.authorized===true}catch{preview=false;authorized=false}
 }
 updateNavigation();
}
export function leave(){generation++;rows=[];ctx=null}
window.addEventListener('sessionexpired',()=>{authorized=false;rows=[];selectedOrder=null;updateNavigation();if(ctx){ctx.dialog.close();ctx.route()}});
function loginPage(){
 const enabled=api.configured||preview;
 ctx.app.innerHTML=`<div class="wrap narrow owner-login"><div class="owner-login-panel"><h1>Iniciar sesión</h1>${api.clientDemo?'<p class="notice">Demostración pública. Usuario: <b>admin</b> · Contraseña: <b>admin</b>. Registra únicamente ventas de prueba en este navegador.</p>':''}<form class="form" id="login">${field(preview?'Usuario o correo electrónico':'Correo electrónico','email','',`type="${preview?'text':'email'}" required autocomplete="username" maxlength="254"`)}${field('Contraseña','password','','type="password" required autocomplete="current-password" maxlength="256"')}${errors}<button class="primary" ${enabled?'':'disabled'}>Iniciar sesión</button></form>${!enabled?'<p class="notice">El acceso administrativo está pendiente de configuración.</p>':''}<a href="#menu" class="back">Volver al menú</a></div></div>`;
 const f=document.querySelector('#login');
 if(enabled)bind(f,async values=>{
  const current=ctx;
  try{if(preview)await api.previewLogin(values.get('email').trim(),values.get('password'));else await api.login(values.get('email').trim(),values.get('password'))}
  catch(err){if(err.status===429)throw err;throw Error(preview?'Usuario o contraseña incorrectos.':'Correo o contraseña incorrectos.');}
  authorized=true;updateNavigation();if(ctx!==current)return;if(preview)await current.route();else await reload();
 });
}
function bind(form,work){
 form.onsubmit=async ev=>{ev.preventDefault();if(locked)return;const data=new FormData(form);
 const btn=form.querySelector('button:not([type="button"])');const msg=form.querySelector('.form-error');if(msg)msg.textContent='';
 locked=true;if(btn)btn.disabled=true;
 try{await work(data)}catch(err){if(msg?.isConnected)msg.textContent=err.message;else ctx?.tell(err.message)}
 finally{locked=false;if(btn)btn.disabled=false}};
}
function productFields(p){
 return field('Nombre','name',p.name,'required maxlength="120"')+`<label>Categoría<select name="category_id" required>${ctx.data.categories.map(c=>`<option value="${e(c.id)}" ${sel(c.id,p.category_id)}>${e(c.name)}</option>`).join('')}</select></label>`+
 area('Descripción','description',p.description,'maxlength="2000"')+field('Precio en RD$ (vacío si está pendiente)','price',p.price,'type="number" min=".01" max="99999999.99" step=".01"')+fileField(p.id?'Reemplazar foto (opcional)':'Fotografía del producto')+
 field('Posición','position',p.position??0,'type="number" step="1" required')+check('Disponible','available',p.available??true);
}
function itemList(table,records){return button('Crear '+nameOf[table],'edit',table)+records.map(r=>`<article class="line">${table==='products'?'<img src="'+e(r.image)+'" alt="">':''}<div><b>${e(r.name)}</b><small> ${table==='products'?(r.price==null?'Precio pendiente':money(r.price))+' · '+(r.available?'Disponible':'Agotado'):table==='categories'?'Posición '+r.position:money(r.fee)+' · '+(r.active?'Activa':'Inactiva')}</small></div><div class="actions">${button('Editar','edit',table,r.id)}${button('Eliminar','delete',table,r.id)}</div></article>`).join('')}
function records(table){return table==='categories'?ctx.data.categories:table==='products'?ctx.data.products:ctx.data.zones}
async function reload(){const current=ctx;if(!current)return;await current.refresh();if(ctx===current)await current.route()}
function edit(table,id){
 const item=records(table).find(r=>r.id===id)||{};
 const fields=table==='products'?productFields(item):field('Nombre','name',item.name,'required maxlength="100"')+(table==='categories'?field('Posición','position',item.position??0,'type="number" required step="1"'):
 field('Tarifa de delivery en RD$','fee',item.fee,'type="number" min="0" max="99999999.99" step=".01" required')+check('Zona activa','active',item.active??true));
 ctx.modal(`<h2>${id?'Editar':'Crear'} ${nameOf[table]}</h2><form class="form" id="edit-record">${fields}${errors}<button class="primary">Guardar</button></form>`);
 bind(document.querySelector('#edit-record'),async f=>{
  const body={name:f.get('name').trim()};
  if(table==='delivery_zones')Object.assign(body,{fee:Number(f.get('fee')),active:f.has('active')});
  else body.position=Number(f.get('position'));
  if(table==='products'){const file=f.get('photo');
    if(!item.image&&!file.size)throw Error('Selecciona una fotografía.');
    Object.assign(body,{category_id:f.get('category_id'),description:f.get('description').trim(),price:f.get('price')===''?null:Number(f.get('price')),available:f.has('available'),image:file.size?await api.upload(file):item.image});
  }
  await api.mutate(table,id||null,body);ctx?.dialog.close();await reload();
 });
}
function confirmDelete(table,id){
 const r=records(table).find(x=>x.id===id);
 ctx.modal('<h2>Eliminar '+e(r.name)+'</h2><form class="form" id="delete-record"><p>'+ (table==='categories'?'La categoría debe estar vacía. Mueve sus productos desde la pestaña Productos.':'Esta operación elimina el registro del catálogo.')+'</p>'+errors+'<button class="primary">Confirmar eliminación</button></form>');
 bind(document.querySelector('#delete-record'),async()=>{await api.mutate(table,id,null,'DELETE');ctx?.dialog.close();await reload()});
}
function settings(c){return `<form class="form" id="settings">${field('Nombre comercial','name',c.name,'required maxlength="100"')}${fileField('Reemplazar logo (opcional)')}${field('WhatsApp con código de país (solo dígitos)','whatsapp',c.whatsapp,'inputmode="tel" pattern="[1-9][0-9]{7,14}" maxlength="15"')}${area('Horarios','hours',c.hours)}${area('Información del restaurante','info',c.info)}${check('Ofrecer recogida','pickup',c.pickup)}${check('Ofrecer entrega a domicilio','delivery',c.delivery)}${check('Recibir pedidos','accepting',c.accepting)}${errors}<button class="primary">Guardar configuración</button></form>`}
function bindSettings(){
 const c=ctx.data.settings;
 bind(document.querySelector('#settings'),async f=>{
  const body={};for(const k of ['name','whatsapp','hours','info'])body[k]=f.get(k).trim();
  for(const k of ['pickup','delivery','accepting'])body[k]=f.has(k);
  if(body.accepting&&(!body.whatsapp||!(body.pickup||body.delivery)))throw Error('Configura WhatsApp y al menos un método de entrega.');
  if(body.accepting&&body.delivery&&!ctx.data.zones.some(z=>z.active))throw Error('Crea una zona activa con su tarifa.');
  body.logo=f.get('photo').size?await api.upload(f.get('photo')):c.logo;
  await api.mutate('restaurant_settings',1,body);await reload();ctx?.tell('Configuración guardada.');
 });
}
function orderCards(){
 const filter=`<div class="filter"><label>Fecha del restaurante <input type="date" id="filter-date" value="${e(day)}"></label>${button('Actualizar','reload')}${day?button('Todas las fechas','all'):''}</div>`;
 return filter+rows.map(o=>`<details><summary>${e(o.customer)} · ${money(o.total)} · ${e(o.status)}<small> · ${date(o.created_at)}</small></summary>
 <p class="id">Pedido ${e(o.id)}</p><p>${e(o.phone)} · ${o.method==='pickup'?'Recogida':e(o.address)+' · '+e(o.zone_name)}</p><p>${e(o.notes)}</p>
 ${o.order_items.map(i=>`<div class="total"><span>${i.quantity} × ${e(i.name)} · ${money(i.price)}</span><b>${money(i.subtotal)}</b></div>`).join('')}
 <p>Subtotal ${money(o.subtotal)} · Delivery ${money(o.fee)} · Total ${money(o.total)}</p>
 ${o.status!=='Cancelado'?button('Cobrar en caja','charge','orders',o.id):''}
 <form class="form state" data-id="${e(o.id)}"><label>Estado<select name="status">${statuses.map(s=>`<option ${sel(s,o.status)}>${s}</option>`).join('')}</select></label>${errors}<button class="secondary">Guardar estado</button></form><h3>Historial</h3>
 ${o.order_history.slice().sort((a,b)=>a.changed_at.localeCompare(b.changed_at)).map(h=>'<p>'+date(h.changed_at)+' · '+e(h.status)+'</p>').join('')}</details>`).join('')+
 (!rows.length?'<p class="blank">No hay pedidos para esta consulta.</p>':'')+'<div class="actions">'+(page?button('Página anterior','prev'):'')+(rows.length===30?button('Página siguiente','next'):'')+'</div>';
}
export async function render(context){
 ctx=context;const version=++generation;if(!authorized){loginPage();return}
 const tab=location.hash.split('/')[1]||'caja';
 const visibleTabs=preview?{caja:tabs.caja,corte:tabs.corte}:tabs;
 ctx.app.innerHTML=`<div class="wrap admin"><div class="admin-head"><h1>Administración</h1>${button('Cerrar sesión','logout')}</div><nav class="tabs">${Object.entries(visibleTabs).map(([k,v])=>`<a href="#admin/${k}" ${k===tab?'aria-current="page"':''}>${v}</a>`).join('')}</nav><div id="admin-body">Cargando…</div></div>`;
 const body=document.getElementById('admin-body');
 try{
  if(tab==='caja'||tab==='corte'){const order=tab==='caja'?selectedOrder:null;selectedOrder=null;await renderCash(body,context,{demo:preview,order,view:tab==='corte'?'cut':'sales'})}
  else if(preview){body.innerHTML='<p class="notice">Modo de prueba · Esta sección muestra los datos de demostración.</p>'+itemList('categories',ctx.data.categories)+itemList('products',ctx.data.products)+itemList('delivery_zones',ctx.data.zones)}
  else if(tab==='pedidos'){const next=await api.orders(day,page);if(version!==generation)return;rows=next;body.innerHTML=orderCards();
   document.getElementById('filter-date').onchange=ev=>{day=ev.target.value;page=0;ctx.route()};
   body.querySelectorAll('.state').forEach(f=>bind(f,async data=>{const o=rows.find(o=>o.id===f.dataset.id);await api.modifyStatus(o.id,o.status,data.get('status'));await ctx?.route()}));
  }else if(tab==='configuracion'){body.innerHTML=settings(ctx.data.settings);bindSettings()}
  else if(['productos','categorias','zonas'].includes(tab)){const table={productos:'products',categorias:'categories',zonas:'delivery_zones'}[tab];body.innerHTML=itemList(table,records(table))}
  else body.textContent='Elige una sección del panel.';
 }catch(err){if(version===generation)body.innerHTML='<p class="form-error">'+e(err.message)+'</p>'+button('Reintentar','reload')}
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-ad]');if(!ctx||!authorized||!b||locked)return;
 try{
  const {ad,table,id}=b.dataset;
  if(ad==='logout'){try{if(preview)await api.previewLogout();else await api.logout()}finally{rows=[];selectedOrder=null;authorized=false;updateNavigation();ctx?.dialog.close();ctx?.route()}}
  else if(ad==='charge'){selectedOrder=rows.find(o=>o.id===id);if(selectedOrder)location.hash='admin/caja'}
  else if(ad==='edit')edit(table,id);else if(ad==='delete')confirmDelete(table,id);
  else {if(ad==='all'){day='';page=0}if(ad==='next')page++;if(ad==='prev')page=Math.max(0,page-1);await ctx.route()}
 }catch(err){ctx?.tell(err.message)}
});
