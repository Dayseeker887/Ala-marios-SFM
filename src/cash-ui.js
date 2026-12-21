import { clean as e, money, normalize, summarize, read, save } from './domain.js';
import { cashReconciliation, dailySummary, paymentLabels, restaurantDay, requestId } from './sales.js';
import { cashOperation, cashReport, previewCashReport, previewCashOperation, billingReport, billingOperate, clientDemo } from './api.js';

const dateLabel = value => new Intl.DateTimeFormat('es-DO', { dateStyle:'short', timeStyle:'short', timeZone:'America/Santo_Domingo' }).format(new Date(value));
const number = sale => typeof sale.number === 'number' ? `ALM-${String(sale.number).padStart(6,'0')}` : sale.number;
const amountField = (name, value='') => `<input type="number" name="${name}" min="0" max="99999999.99" step="0.01" value="${e(value)}" required inputmode="decimal">`;
const button = (label, action, id='', style='secondary') => `<button type="button" class="${style}" data-cash="${action}" data-id="${e(id)}">${label}</button>`;
const methodOptions = Object.entries(paymentLabels).map(([id,label])=>`<option value="${id}">${label}</option>`).join('');

function cashAudit(summary, counted) {
  const audit = cashReconciliation(summary, counted);
  const difference = audit?.difference;
  const valid = audit != null;
  const breakdown = valid ? `<div class="cash-audit-breakdown"><div class="total"><span>Efectivo contado</span><b>${money(audit.counted)}</b></div><div class="total"><span>− Ventas en efectivo</span><b>${money(summary.payments.cash)}</b></div><div class="total"><span>Diferencia frente a las ventas</span><b>${money(audit.differenceBeforeAdjustments)}</b></div><div class="total"><span>− Fondo inicial</span><b>${money(summary.opening)}</b></div><div class="total"><span>− Movimientos netos</span><b>${money(summary.adjustment)}</b></div></div>` : '';
  return `${breakdown}<div class="cash-audit-values"><div class="${valid&&difference>0?'cash-audit-surplus':''}"><span>Sobrante real de caja</span><strong>${valid?money(Math.max(0,difference)):'—'}</strong></div><div class="${valid&&difference<0?'cash-audit-shortage':''}"><span>Faltante real de caja</span><strong>${valid?money(Math.max(0,-difference)):'—'}</strong></div></div><p class="cash-audit-status">${!valid?'Introduce el efectivo que tienes físicamente en caja.':difference===0?'Caja cuadrada ✔':difference>0?'SOBRANTE · Hay más efectivo del esperado':'FALTANTE · Falta efectivo en caja'}</p>`;
}

export function canDemo() {
  return location.hostname === 'localhost' || location.hostname === '127.0.0.1' || /^10\.\d+\.\d+\.\d+$|^192\.168\.\d+\.\d+$|^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(location.hostname);
}

export async function renderCash(root, context, { demo=false, order=null, view='sales' }={}) {
  const isCut=view==='cut';
  const cashPath='#admin/caja';
  const cutPath='#admin/corte';
  const adapter = demo ? {report:billingReport,operate:billingOperate} : {report:cashReport,operate:(action,payload,id)=>cashOperation(id,action,payload)};
  const pendingKey = demo ? 'ala.cash.preview.pending' : 'ala.cash.pending';
  let pending = read(sessionStorage,pendingKey,null);
  let day = restaurantDay(), sessionId = null, report, cart = {}, query = '', category = 'all', payment = 'cash', busy = false, linkedOrder = order, discount=0, tip=0;
  const products = context.data.products.filter(p=>p.available && p.price!=null && p.category_id!=='cat-retired');
  const categoryOptions = context.data.categories.filter(c=>products.some(p=>p.category_id===c.id));
  const current = () => day === restaurantDay();
  const isOpen = () => current() && report.session && !report.session.closed_at;
  const canOpen = () => current() && (!report.session || (demo && !report.sessions?.some(session=>!session.closed_at)));
  const summary = () => dailySummary(report.session,report.sales,report.movements);
  function receipt(sale) {
    context.modal(`<div class="cash-receipt"><h2>${e(context.data.settings.name)}</h2><p>${demo?'Factura de demostración':'Factura'} · ${e(sale.number||number(sale))}</p><p>${dateLabel(sale.created_at)}</p>
      ${sale.items.map(i=>`<div class="total"><span>${i.quantity} × ${e(i.name)}<small>${money(i.price)} / ud.</small></span><strong>${money(i.subtotal)}</strong></div>`).join('')}
      ${Number(sale.fee)?`<div class="total">Delivery <strong>${money(sale.fee)}</strong></div>`:''}<h2 class="total">Total <strong>${money(sale.total)}</strong></h2><p>Pago: ${e(paymentLabels[sale.payment]||'Mixto')}</p>${sale.status==='voided'?`<p class="form-error">ANULADA · ${e(sale.void_reason||'')}</p>`:''}${button('Imprimir comprobante','print','','primary')}</div>`);
    context.dialog.querySelector('[data-cash="print"]').onclick=()=>window.print();
  }
  function catalog() {
    const list = products.filter(p=>(category==='all'||p.category_id===category)&&normalize(p.name).includes(normalize(query)));
    return list.map(p=>`<button type="button" class="cash-product" data-cash="add" data-id="${e(p.id)}"><img src="${e(p.image)}" alt=""><span><strong>${e(p.name)}</strong><small>${money(p.price)}</small></span><b aria-hidden="true">+</b></button>`).join('') || '<p class="blank">No se encontraron productos.</p>';
  }
  function salePanel() {
    const s = summarize(cart,products);
    const lines = linkedOrder ? linkedOrder.order_items.map(i=>`<div class="total"><span>${i.quantity} × ${e(i.name)}</span><b>${money(i.subtotal)}</b></div>`).join('') : s.items.map(i=>`<div class="cash-ticket-line"><div><strong>${e(i.name)}</strong><small>${money(i.price)} por unidad</small><div class="qty">${button('−','less',i.id)}<b>${i.quantity}</b>${button('+','add',i.id)}</div></div><b>${money(i.cents/100)}</b></div>`).join('');
    const total = linkedOrder ? Number(linkedOrder.total) : s.subtotal;
    const taxable=Math.max(0,total-Number(discount));
    const invoiceTotal=taxable+(report.itbis?Math.round(taxable*18)/100:0)+Number(tip);
    return `<h3>${linkedOrder?'Facturar pedido':'Nueva factura'}</h3>${linkedOrder?`<p>${e(linkedOrder.customer)} · ${e(linkedOrder.status)}</p>${button('Cancelar selección','unlink')}`:''}${lines||'<p class="muted">Toca un producto para empezar.</p>'}${linkedOrder&&Number(linkedOrder.fee)?`<div class="total">Delivery <b>${money(linkedOrder.fee)}</b></div>`:''}<div class="form"><label>Descuento opcional${amountField('discount',discount)}</label><label>Propina opcional${amountField('tip',tip)}</label></div><div class="cash-ticket-total"><span>Total a cobrar</span><strong>${money(invoiceTotal)}</strong></div><form id="cash-sale" class="form"><label>Forma de pago<select name="payment"><option value="cash">Efectivo</option><option value="card">Tarjeta</option><option value="transfer">Transferencia</option><option value="mixed">Mixto</option></select></label><div class="payment-split"><label>Efectivo recibido${amountField('cash',payment==='cash'?invoiceTotal:0)}</label><label>Tarjeta${amountField('card',payment==='card'?invoiceTotal:0)}</label><label>Transferencia${amountField('transfer',payment==='transfer'?invoiceTotal:0)}</label><output id="cash-change">Cambio RD$ 0</output></div><button class="primary" ${(!linkedOrder&&!s.valid)||pending||busy?'disabled':''}>Confirmar factura</button></form>`;
  }
  function dashboard() {
    const s=summary();
    return `<div class="cash-stats"><article><small>${demo?'Ventas de esta caja':'Ventas del día'}</small><strong>${money(s.total)}</strong><span>${report.sales.filter(sale=>sale.status!=='voided').length} comprobantes · ${s.units} unidades</span>${demo?`<span>Total de ventas del día: ${money(report.dayTotal??s.total)}</span>`:''}</article><article class="cash-highlight"><small>Efectivo esperado</small><strong>${money(s.expected)}</strong><span>Fondo + cobros + movimientos</span></article><article><small>Tarjeta y transferencias</small><strong>${money(s.payments.card+s.payments.transfer)}</strong><span>Tarjeta ${money(s.payments.card)} · Transferencia ${money(s.payments.transfer)}</span></article></div>`;
  }
  function reportPanel() {
    const s=summary();
    const audit=report.session?`<div class="cash-audit"><h3>Arqueo de caja</h3><p class="muted">Cuenta todo el efectivo físico, incluyendo el fondo inicial. El sobrante o faltante se calcula contra el efectivo esperado de ${money(s.expected)}.</p>${report.session.closed_at?`<div id="cash-audit-result" aria-live="polite">${cashAudit(s,report.session.counted)}</div>`:`<form id="cash-close" class="form"><label>Efectivo contado en caja${amountField('counted')}</label><div id="cash-audit-result" aria-live="polite">${cashAudit(s,null)}</div><button class="secondary" ${pending?'disabled':''}>Cerrar caja del día</button></form>`}</div>`:'';
    return `<div class="cash-report-grid"><section class="cash-panel"><h3>Productos vendidos</h3>${s.products.length?s.products.map(p=>`<div class="total"><span>${e(p.name)} <small>× ${p.quantity}</small></span><strong>${money(p.revenue)}</strong></div>`).join(''):'<p class="muted">Todavía no hay ventas.</p>'}</section><section class="cash-panel"><h3>Resumen de caja</h3><div class="total">Fondo inicial <b>${money(report.session?.opening||0)}</b></div><div class="total">Ventas en efectivo <b>${money(s.payments.cash)}</b></div><div class="total">Movimientos netos <b>${money(s.adjustment)}</b></div><div class="total">Efectivo esperado <b>${money(s.expected)}</b></div>${audit}</section></div>
    <section class="cash-panel"><h3>Comprobantes</h3>${report.sales.length?[...report.sales].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(sale=>`<div class="total"><div><strong>${e(sale.number||number(sale))}</strong><small>${dateLabel(sale.created_at)} · ${e(paymentLabels[sale.payment]||'Mixto')} · ${sale.status==='voided'?'Anulada':'Pagada'}</small></div><b>${money(sale.total)}</b>${button('Ver','receipt',sale.id)}${sale.status!=='voided'&&isOpen()?button('Anular','void',sale.id):''}</div>`).join(''):'<p class="muted">Sin comprobantes todavía.</p>'}</section>
    <section class="cash-panel"><h3>Entradas y retiros</h3>${isOpen()?`<form id="cash-movement" class="cash-movement form"><label>Tipo<select name="kind"><option value="in">Entrada</option><option value="out">Retiro</option></select></label><label>Monto${amountField('amount')}</label><label>Motivo<input name="note" maxlength="200" required placeholder="Ej. compra de insumos"></label><button class="secondary" ${pending?'disabled':''}>Registrar</button></form>`:''}${report.movements.length?[...report.movements].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(m=>`<div class="total"><span>${e(m.note)}<small>${dateLabel(m.created_at)} · ${m.kind==='in'?'Entrada':'Retiro'}</small></span><strong>${m.kind==='out'?'−':'+'}${money(m.amount)}</strong></div>`).join(''):'<p class="muted">Sin movimientos todavía.</p>'}${isCut?button('Imprimir corte','print-cut'):''}</section>`;
  }
  function refreshSalePanel() {
    const panel=root.querySelector('#cash-ticket');
    if(panel){panel.innerHTML=salePanel();panel.querySelector('[name="payment"]').value=payment}
  }
  function draw() {
    if(!root.isConnected)return;
    const status=!report.session?'Sin abrir':report.session.closed_at?'Cerrada':'Abierta';
    const history=demo&&isCut&&report.sessions?.length?`<section class="cash-panel"><label class="stack">Caja del día<select id="cash-session">${report.sessions.map((session,index)=>`<option value="${e(session.id)}" ${session.id===report.session?.id?'selected':''}>Caja ${index+1} · ${dateLabel(session.opened_at)} · ${session.closed_at?'Cerrada':'Abierta'}</option>`).join('')}</select></label></section>`:'';
    root.innerHTML=`<div class="cash-head"><div><h1>${isCut?'Corte del día':'Caja y ventas'}</h1><span class="cash-status ${report.session&&!report.session.closed_at?'open':''}">${status}</span></div>${isCut?`<label>Fecha <input type="date" id="cash-day" max="${restaurantDay()}" value="${e(day)}"></label>`:`<a href="${cutPath}" class="secondary">Abrir corte del día</a>`}</div>
    ${demo?`<section class="cash-panel billing-settings"><label><input type="checkbox" id="test-mode" ${report.testMode?'checked':''} ${clientDemo?'disabled':''}> Modo de prueba</label><label><input type="checkbox" id="itbis-enabled" ${report.itbis?'checked':''}> ITBIS 18% en facturas nuevas</label>${clientDemo?'<p class="notice">Demostración pública · Las ventas y los cortes se guardan en este navegador.</p>':report.testMode?'<p class="notice">Modo de prueba · Las facturas se guardan separadas de los datos anteriores.</p>':''}</section>`:''}
    ${pending?`<div class="notice">Hay una operación pendiente de verificar. ${button('Verificar operación','retry')}</div>`:''}${history}${dashboard()}
    ${canOpen()?`<section class="cash-panel"><h3>${report.session?'Abrir nueva caja':'Abrir caja'}</h3>${report.session?'<p>El corte anterior está guardado. Introduce el efectivo físico disponible para la nueva apertura.</p>':''}<form id="cash-open" class="form cash-open"><label>Fondo inicial en efectivo${amountField('opening')}</label><button class="primary" ${pending?'disabled':''}>${report.session?'Abrir nueva caja':'Abrir caja'}</button></form></section>`:''}
    ${!isCut&&isOpen()?`<div class="cash-pos"><section class="cash-panel"><h3>Productos</h3><div class="cash-filters"><input id="cash-search" type="search" aria-label="Buscar producto" placeholder="Buscar producto" value="${e(query)}"><select id="cash-category" aria-label="Filtrar categoría"><option value="all">Todas las categorías</option>${categoryOptions.map(c=>`<option value="${e(c.id)}" ${category===c.id?'selected':''}>${e(c.name)}</option>`).join('')}</select></div><div class="cash-products" id="cash-products">${catalog()}</div></section><section class="cash-panel cash-ticket" id="cash-ticket">${salePanel()}</section></div>`:''}${isCut?reportPanel():''}`;
    const selector=root.querySelector('[name="payment"]');if(selector)selector.value=payment;
  }
  async function load() { report=await adapter.report(day,sessionId);draw() }
  async function submitOperation(action,payload) {
    if(busy)return;
    if(!pending){pending={ action,payload:demo&&action!=='open'?{...payload,sessionId:report.session?.id}:payload,id:requestId() };if(!save(sessionStorage,pendingKey,pending)){pending=null;throw Error('No se pudo guardar la solicitud.')}}
    busy=true;
    root.querySelectorAll('button').forEach(b=>b.disabled=true);
    try {
      const operation=pending;
      const result=await adapter.operate(operation.action,operation.payload,operation.id);
      pending=null;save(sessionStorage,pendingKey,null);
      if(operation.action==='open')sessionId=null;
      if(operation.action==='sale'){cart={};linkedOrder=null;}
      await load();
      context.tell(operation.action==='sale'?'Venta registrada.':'Caja actualizada.');
      if(operation.action==='sale'&&root.isConnected)receipt(result);
    } catch(err) {
      if(err.status>=400&&err.status<500&&![408,429].includes(err.status)){pending=null;save(sessionStorage,pendingKey,null)}
      context.tell(err.message);draw();
    } finally {busy=false;if(root.isConnected)draw()}
  }
  root.onclick=async ev=>{
    const b=ev.target.closest('[data-cash]');if(!b||busy)return;
    const {cash:action,id}=b.dataset;
    if(action==='receipt'){const sale=report.sales.find(s=>s.id===id);if(sale)receipt(sale);return}
    if(action==='print-cut'){window.print();return}
    if(action==='void'){const reason=window.prompt('Motivo obligatorio para anular la factura:');if(reason?.trim())await submitOperation('void',{invoice_id:id,reason});return}
    if(action==='retry'&&pending){await submitOperation(pending.action,pending.payload);return}
    if(pending||!isOpen())return;
    if(action==='unlink'){linkedOrder=null;refreshSalePanel();return}
    if(linkedOrder)return;
    if(action==='add'||action==='less'){
      if(!products.some(p=>p.id===id))return;
      const next=(cart[id]||0)+(action==='add'?1:-1);
      if(next>99){context.tell('Máximo de 99 unidades por producto.');return}
      if(next<1)delete cart[id];else cart[id]=next;
      refreshSalePanel();
    }
  };
  root.oninput=ev=>{
    if(ev.target.id==='cash-search'){query=ev.target.value;root.querySelector('#cash-products').innerHTML=catalog()}
    if(['discount','tip','cash','card','transfer'].includes(ev.target.name)){
      if(ev.target.name==='discount')discount=Number(ev.target.value)||0;
      if(ev.target.name==='tip')tip=Number(ev.target.value)||0;
      const taxable=Math.max(0,summarize(cart,products).subtotal-discount),total=taxable+(report.itbis?Math.round(taxable*18)/100:0)+tip;
      const received=Number(root.querySelector('[name="cash"]')?.value)||0;
      const output=root.querySelector('#cash-change');if(output)output.textContent=`Cambio ${money(Math.max(0,received-total))}`;
      const totalNode=root.querySelector('.cash-ticket-total strong');if(totalNode)totalNode.textContent=money(total);
    }
    if(ev.target.name==='counted'){
      const counted=ev.target;
      const value=counted.value!==''&&counted.validity.valid?counted.value:null;
      root.querySelector('#cash-audit-result').innerHTML=cashAudit(summary(),value);
    }
  };
  root.onchange=async ev=>{
    if(ev.target.id==='cash-day'){day=ev.target.value;sessionId=null;try{await load()}catch(err){context.tell(err.message)}}
    if(ev.target.id==='cash-session'){sessionId=ev.target.value;try{await load()}catch(err){context.tell(err.message)}}
    if(ev.target.id==='cash-category'){category=ev.target.value;root.querySelector('#cash-products').innerHTML=catalog()}
    if(ev.target.name==='payment'){payment=ev.target.value;const taxable=Math.max(0,summarize(cart,products).subtotal-discount),total=taxable+(report.itbis?Math.round(taxable*18)/100:0)+tip;for(const method of ['cash','card','transfer']){const field=root.querySelector(`[name="${method}"]`);if(field)field.value=ev.target.value===method?total:0}}
    if(ev.target.id==='test-mode'||ev.target.id==='itbis-enabled'){
      await adapter.operate('settings',{testMode:root.querySelector('#test-mode')?.checked??report.testMode,itbis:root.querySelector('#itbis-enabled')?.checked??report.itbis},requestId());
      sessionId=null;await load();
    }
  };
  root.onsubmit=async ev=>{
    ev.preventDefault();if(busy||pending)return;
    const f=new FormData(ev.target);
    try {
      if(ev.target.id==='cash-open')await submitOperation('open',{opening:Number(f.get('opening'))});
      if(ev.target.id==='cash-sale'){
        const s=summarize(cart,products);
        if(!linkedOrder&&!s.valid)return;
        const taxable=Math.max(0,s.subtotal-discount),total=taxable+(report.itbis?Math.round(taxable*18)/100:0)+tip;
        const method=f.get('payment'),received=Number(f.get('cash')||0),cash=method==='cash'?total:Math.min(total,received),card=method==='card'?total:Number(f.get('card')||0),transfer=method==='transfer'?total:Number(f.get('transfer')||0);
        if((method==='cash'&&received<total)||Math.round((cash+card+transfer)*100)!==Math.round(total*100))throw Error('Los pagos deben sumar el total.');
        await submitOperation('sale',{payment:method,items:s.items.map(({id,quantity,price,name})=>({id,quantity,price,name})),discount,tip,itbis:report.itbis,cash,card,transfer});
      }
      if(ev.target.id==='cash-movement'){
        const note=f.get('note');
        await submitOperation('movement',{kind:f.get('kind'),amount:Number(f.get('amount')),...(demo?{concept:note}:{note})});
      }
      if(ev.target.id==='cash-close'){
        const counted=Number(f.get('counted'));
        if(!window.confirm(`¿Cerrar la caja con ${money(counted)} contados?`))return;
        await submitOperation('close',{counted,day});
      }
    }catch(err){context.tell(err.message)}
  };
  await load();
}
