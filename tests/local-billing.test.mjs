import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalBilling } from '../scripts/local-billing.mjs';
import { restaurantDay } from '../src/sales.js';

function setup(opening = 1500) {
  const billing = createLocalBilling(':memory:');
  billing.operate('open', { opening }, 'admin');
  return billing;
}
function sale(billing, { payment='cash', cash=3500, card=0, transfer=0, price=3500, discount=0, tip=0 } = {}) {
  billing.operate('sale', { payment, cash, card, transfer, discount, tip, items: [{ id:'item', name:'Factura de prueba', quantity:1, price }] }, 'admin');
  return billing.report(restaurantDay()).summary.expected;
}

test('el arqueo cuadra, informa sobrante y faltante', () => {
  const billing=setup();
  assert.equal(sale(billing),5000);
  assert.equal(7800-5000,2800);
  assert.equal(5000-5000,0);
  assert.equal(4500-5000,-500);
});

test('entradas y retiros ajustan el efectivo esperado', () => {
  const billing=setup(); sale(billing);
  billing.operate('movement',{kind:'out',amount:500,concept:'Pago a proveedor'},'admin');
  assert.equal(billing.report(restaurantDay()).summary.expected,4500);
  billing.operate('movement',{kind:'in',amount:200,concept:'Cambio añadido'},'admin');
  assert.equal(billing.report(restaurantDay()).summary.expected,4700);
});

test('las facturas anuladas dejan de sumar y pagos mixtos solo cuentan efectivo', () => {
  const billing=setup();
  const expected=sale(billing,{payment:'mixed',cash:1000,card:2500});
  assert.equal(expected,2500);
  const invoice=billing.report(restaurantDay()).sales[0];
  billing.operate('void',{invoice_id:invoice.id,reason:'Venta de prueba anulada'},'admin');
  assert.equal(billing.report(restaurantDay()).summary.expected,1500);
});

test('descuento y propina forman parte del total que entra en efectivo', () => {
  const billing=setup(0);
  const expected=sale(billing,{price:4000,discount:500,tip:300,cash:3800});
  assert.equal(expected,3800);
});

test('el modo de prueba separa aperturas y facturas del modo operativo', () => {
  const billing=setup(100);
  sale(billing,{price:50,cash:50});
  billing.setSetting('test_mode',false);
  assert.equal(billing.report(restaurantDay()).session,null);
  billing.operate('open',{opening:900},'admin');
  assert.equal(billing.report(restaurantDay()).summary.expected,900);
  billing.setSetting('test_mode',true);
  assert.equal(billing.report(restaurantDay()).summary.expected,150);
});

test('varios cortes del mismo día conservan su fondo, ventas y cierre', () => {
  const billing=setup(2500), day=restaurantDay();
  sale(billing,{price:5546,cash:5546});
  const first=billing.report(day).session.id;
  assert.throws(()=>billing.operate('open',{opening:8050},'admin'));
  const closed=billing.operate('close',{day,sessionId:first,counted:8050},'admin');
  assert.equal(closed.difference,4);
  const second=billing.operate('open',{opening:8050},'admin');
  assert.notEqual(second.id,first);
  assert.equal(billing.report(day).summary.expected,8050);
  assert.equal(billing.report(day).summary.total,0);
  assert.equal(sale(billing,{price:700,cash:700}),8750);
  const report=billing.report(day);
  assert.equal(report.dayTotal,6246);
  assert.equal(report.sessions.length,2);
  assert.equal(report.sales[0].number,`${day.replaceAll('-','')}-0002`);
  const history=billing.report(day,undefined,first);
  assert.equal(history.summary.expected,8046);
  assert.equal(history.session.counted,8050);
  assert.equal(history.summary.difference,4);
  assert.throws(()=>billing.operate('void',{invoice_id:history.sales[0].id,reason:'Anterior'},'admin'));
  assert.throws(()=>billing.operate('close',{day,sessionId:first,counted:8050},'admin'));
  billing.operate('close',{day,sessionId:second.id,counted:8750},'admin');
  assert.equal(billing.report(day).session.difference,0);
});
