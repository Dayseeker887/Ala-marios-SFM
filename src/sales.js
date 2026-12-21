import { quantities, summarize, read, save } from './domain.js';

export const paymentLabels = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia' };
export const cents = value => Math.round(Number(value) * 100);
export const cashDifference = (expected, counted) => (cents(counted) - cents(expected)) / 100;
export function cashReconciliation(summary, counted) {
  if (counted == null || counted === '') return null;
  return {
    counted: cents(counted) / 100,
    differenceBeforeAdjustments: cashDifference(summary.payments.cash, counted),
    difference: cashDifference(summary.expected, counted)
  };
}
export const restaurantDay = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Santo_Domingo'
}).format(now);

export function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(n => n.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function dailySummary(session, sales, movements = []) {
  const payment = { cash: 0, card: 0, transfer: 0 };
  const products = new Map();
  for (const sale of sales.filter(item => item.status !== 'voided')) {
    payment.cash += sale.cash_cents ?? (sale.payment === 'cash' ? cents(sale.total) : 0);
    payment.card += sale.card_cents ?? (sale.payment === 'card' ? cents(sale.total) : 0);
    payment.transfer += sale.transfer_cents ?? (sale.payment === 'transfer' ? cents(sale.total) : 0);
    for (const line of sale.items) {
      const key = line.product_id || line.name;
      const row = products.get(key) || { name: line.name, quantity: 0, revenue: 0 };
      row.quantity += line.quantity;
      row.revenue += cents(line.subtotal);
      products.set(key, row);
    }
  }
  const adjustment = movements.reduce((sum, row) => sum + (row.kind === 'in' ? 1 : -1) * cents(row.amount), 0);
  const opening = cents(session?.opening || 0);
  const expected = opening + payment.cash + adjustment;
  return {
    total: Object.values(payment).reduce((a, b) => a + b, 0) / 100,
    payments: Object.fromEntries(Object.entries(payment).map(([key, value]) => [key, value / 100])),
    opening: opening / 100, adjustment: adjustment / 100, expected: expected / 100,
    difference: session?.counted == null ? null : cashDifference(expected / 100, session.counted),
    units: [...products.values()].reduce((sum, row) => sum + row.quantity, 0),
    products: [...products.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)).map(row => ({ ...row, revenue: row.revenue / 100 }))
  };
}

export function saleItems(cart, products) {
  const amounts = quantities(cart);
  if (Object.keys(amounts).length !== Object.keys(cart).length) throw Error('Revisa las cantidades.');
  const summary = summarize(amounts, products);
  if (!summary.valid) throw Error('Selecciona productos disponibles.');
  return summary.items.map(item => ({ product_id: item.id, name: item.name, quantity: item.quantity, price: item.price, subtotal: item.cents / 100 }));
}

function amount(value, allowZero = true) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < (allowZero ? 0 : .01) || number > 99999999.99 || Math.abs(number * 100 - cents(number)) > .00001) throw Error('Revisa el importe.');
  return cents(number) / 100;
}

// Isolated browser-only demonstration. Production writes use the authenticated RPC.
export function demoRegister(storage, products) {
  const key = 'ala.cash.demo.v1';
  const state = () => read(storage, key, { days: {}, requests: {} });
  const persist = value => { if (!save(storage, key, value)) throw Error('No se pudo guardar la caja de prueba.'); };
  function sessionsFor(ledger, day) {
    const prior = ledger.days[day];
    if (Array.isArray(prior)) return prior;
    if (!prior?.session) return [];
    return [{...prior,session:{...prior.session,id:prior.session.id||day+'-1'}}];
  }
  return {
    report(day, sessionId=null) {
      const ledger=state(), records=sessionsFor(ledger,day);
      const record=sessionId?records.find(row=>row.session.id===sessionId):records.at(-1);
      if(sessionId&&!record)throw Error('No se encontró esa caja.');
      return {...(record||{session:null,sales:[],movements:[]}),sessions:records.map(row=>row.session),
        dayTotal:records.reduce((total,row)=>total+cents(dailySummary(row.session,row.sales,row.movements).total),0)/100,
        testMode:true,itbis:ledger.itbis===true};
    },
    operate(action, payload, id) {
      const ledger = state();
      const prior = ledger.requests[id];
      if (prior) {
        if (prior.action !== action || JSON.stringify(prior.payload) !== JSON.stringify(payload)) throw Error('La solicitud ya se utilizó.');
        return prior.result;
      }
      const today = restaurantDay();
      const day = action === 'close' ? (payload.day || today) : today;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) throw Error('Fecha de caja inválida.');
      if(action==='settings'){
        ledger.itbis=payload.itbis===true;persist(ledger);return {testMode:true,itbis:ledger.itbis};
      }
      const records=sessionsFor(ledger,day);
      let record=records.at(-1);
      const now = new Date().toISOString();
      let result;
      if (action === 'open') {
        if (record?.session&&!record.session.closed_at) throw Error('La caja de hoy ya fue abierta.');
        record={session:{id,day,opening:amount(payload.opening),opened_at:now,counted:null,closed_at:null},sales:[],movements:[]};
        records.push(record);
        result = record.session;
      } else {
        if (!record?.session || record.session.closed_at || (payload.sessionId&&payload.sessionId!==record.session.id)) throw Error('Abre la caja antes de registrar operaciones.');
        if (action === 'sale') {
          if ((!Object.hasOwn(paymentLabels, payload.payment)&&payload.payment!=='mixed') || payload.order_id) throw Error('Método de pago inválido.');
          const cart = Object.fromEntries(payload.items.map(i => [i.id, i.quantity]));
          if (Object.keys(cart).length !== payload.items.length) throw Error('Producto repetido.');
          const items = saleItems(cart, products);
          if (items.some(i => i.price !== payload.items.find(p => p.id === i.product_id)?.price)) throw Error('El precio cambió.');
          const subtotal=items.reduce((sum,item)=>sum+cents(item.subtotal),0);
          const taxable=Math.max(0,subtotal-cents(amount(payload.discount??0)));
          const totalCents=taxable+(payload.itbis?Math.round(taxable*.18):0)+cents(amount(payload.tip??0));
          const payment={cash:0,card:0,transfer:0};
          if(['cash','card','transfer'].some(method=>payload[method]!==undefined)){
            for(const method of Object.keys(payment))payment[method]=cents(amount(payload[method]??0));
          }else if(payload.payment!=='mixed')payment[payload.payment]=totalCents;
          if(Object.values(payment).reduce((sum,value)=>sum+value,0)!==totalCents)throw Error('Los pagos deben sumar el total.');
          const sequence=records.reduce((sum,row)=>sum+row.sales.length,0)+1;
          result = { id, number: 'PRUEBA-' + day.replaceAll('-','') + '-' + String(sequence).padStart(4, '0'), created_at: now, status:'paid', payment: payload.payment, total:totalCents/100, cash_cents:payment.cash,card_cents:payment.card,transfer_cents:payment.transfer,fee: 0, items };
          record.sales.push(result);
        } else if(action==='void'){
          const sale=record.sales.find(row=>row.id===payload.invoice_id&&row.status!=='voided');
          if(!sale||!payload.reason?.trim())throw Error('Indica una factura vigente y el motivo de anulación.');
          sale.status='voided';sale.void_reason=payload.reason.trim();result={id:sale.id,status:sale.status};
        } else if (action === 'movement') {
          const note=payload.note??payload.concept??'';
          if (!['in', 'out'].includes(payload.kind) || !note.trim() || note.length > 200) throw Error('Indica el movimiento y su motivo.');
          const value = amount(payload.amount, false);
          if (payload.kind === 'out' && cents(value) > cents(dailySummary(record.session, record.sales, record.movements).expected)) throw Error('El retiro supera el efectivo esperado.');
          result = { id, kind: payload.kind, amount: value, note: note.trim(), created_at: now };
          record.movements.push(result);
        } else if (action === 'close') {
          record.session.counted = amount(payload.counted);
          record.session.closed_at = now;
          result = record.session;
        } else throw Error('Operación inválida.');
      }
      ledger.days[day] = records;
      ledger.requests[id] = { action, payload, result };
      persist(ledger);
      return result;
    }
  };
}
