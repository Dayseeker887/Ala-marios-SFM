export const money = value => 'RD$ ' + Number(value).toLocaleString('es-DO',{maximumFractionDigits:2});
export const clean = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const statuses = ['Pendiente','Confirmado','En preparación','Listo para recoger','En camino','Entregado','Cancelado'];
export function quantities(value) {
  return Object.fromEntries(Object.entries(value || {}).filter(([id,n]) => /^[\w-]{1,64}$/.test(id) && Number.isInteger(n) && n>0 && n<=99));
}
export function summarize(cart, products) {
  const items = Object.entries(quantities(cart)).map(([id,quantity]) => {
    const p=products.find(p=>p.id===id);
    return {id,quantity,name:p?.name || 'Producto retirado',price:p?.price,available:!!p?.available && p.price!=null,
      cents:p?.price==null ? 0 : Math.round(p.price*100)*quantity};
  });
  return {items,count:items.reduce((sum,i)=>sum+i.quantity,0),subtotal:items.reduce((sum,i)=>sum+i.cents,0)/100,valid:items.length>0 && items.every(i=>i.available)};
}
export function whatsappLink(order) {
  if(!/^[1-9]\d{7,14}$/.test(order.whatsapp)) throw Error('WhatsApp sin configurar');
  const lines=['Hola, '+order.restaurant,'Pedido '+order.id,'Cliente: '+order.customer,'Teléfono: '+order.phone,'',
    ...order.items.map(i=>i.quantity+' × '+i.name+' · '+money(i.subtotal)), '',
    'Subtotal: '+money(order.subtotal),'Delivery: '+money(order.fee),'Total: '+money(order.total),
    order.method==='delivery'?'Entrega a domicilio: '+order.address+' · '+order.zone_name:'Recogida en el restaurante'];
  if(order.notes) lines.push('Observaciones: '+order.notes);
  return 'https://wa.me/'+order.whatsapp+'?text='+encodeURIComponent(lines.join('\n'));
}
export function read(store,key,fallback) {
  try {return JSON.parse(store.getItem(key)) ?? fallback} catch {return fallback}
}
export function save(store,key,value) {
  try {if(value===null)store.removeItem(key);else store.setItem(key,JSON.stringify(value));return true} catch {return false}
}