import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cashDifference, cashReconciliation, dailySummary, demoRegister, restaurantDay } from '../src/sales.js';

const { products }=JSON.parse(await readFile('src/menu.json','utf8'));
function memoryStorage(){const values=new Map();return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}}
test('caja: tres golosas y cuatro burritos, cobro de efectivo y cierre sin diferencias',()=>{
 const storage=memoryStorage(),register=demoRegister(storage,products),day=restaurantDay();
 register.operate('open',{opening:1000},'open');
 const sale={payment:'cash',items:[{id:'plato-15',quantity:3,price:500},{id:'plato-14',quantity:4,price:600}]};
 const receipt=register.operate('sale',sale,'sale-one');
 assert.equal(receipt.total,3900);
 assert.deepEqual(register.operate('sale',sale,'sale-one'),receipt);
 assert.throws(()=>register.operate('sale',{...sale,payment:'card'},'sale-one'));
 register.operate('sale',{payment:'card',items:[{id:'plato-19',quantity:1,price:350}]},'sale-two');
 register.operate('movement',{kind:'out',amount:400,note:'Insumos'},'withdrawal');
 const { session,sales,movements }=demoRegister(storage,products).report(day);
 const summary=dailySummary(session,sales,movements);
 assert.equal(summary.total,4250);assert.equal(summary.expected,4500);assert.equal(summary.payments.cash,3900);
 assert.equal(summary.products.find(p=>p.name==='La Golosa del Barrio').quantity,3);
 assert.equal(summary.products.find(p=>p.name==='Burricharrón').quantity,4);
 assert.equal(sales.length,2);
 register.operate('close',{counted:4500},'close');
 const closed=register.report(day);assert.equal(dailySummary(closed.session,closed.sales,closed.movements).difference,0);
 assert.throws(()=>register.operate('sale',sale,'late-sale'));
});
test('caja rechaza precios cambiados, cantidades inválidas, retiros excesivos y doble apertura',()=>{
 const register=demoRegister(memoryStorage(),products);
 register.operate('open',{opening:100},'start');
 assert.throws(()=>register.operate('open',{opening:50},'second'));
 assert.throws(()=>register.operate('sale',{payment:'cash',items:[{id:'plato-15',quantity:1,price:1}]},'wrong-price'));
 assert.throws(()=>register.operate('sale',{payment:'cash',items:[{id:'plato-15',quantity:-1,price:500}]},'wrong-quantity'));
 assert.throws(()=>register.operate('movement',{kind:'out',amount:101,note:'retiro'},'overdraw'));
 assert.equal(register.report(restaurantDay()).sales.length,0);
});
test('el día de caja corresponde a República Dominicana',()=>{
 assert.equal(restaurantDay(new Date('2026-12-20T03:59:00Z')),'2026-12-19');
 assert.equal(restaurantDay(new Date('2026-12-20T04:00:00Z')),'2026-12-20');
});
test('arqueo calcula sobrante, faltante y caja cuadrada sin errores de centavos',()=>{
 assert.equal(cashDifference(3200,3800),600);
 assert.equal(cashDifference(3200,3000),-200);
 assert.equal(cashDifference(3200,3200),0);
 assert.equal(cashDifference(3200.10,3200.30),.20);
});
test('arqueo distingue diferencia frente a ventas y sobrante real con fondo inicial',()=>{
 const summary=dailySummary({opening:2500},[{status:'paid',payment:'cash',total:5546,items:[]}]);
 assert.equal(summary.expected,8046);
 assert.deepEqual(cashReconciliation(summary,8900),{counted:8900,differenceBeforeAdjustments:3354,difference:854});
 assert.deepEqual(cashReconciliation(summary,5547),{counted:5547,differenceBeforeAdjustments:1,difference:-2499});
 assert.equal(cashReconciliation(summary,8046).difference,0);
 const noOpening=dailySummary({opening:0},[{status:'paid',payment:'cash',total:5546,items:[]}]);
 assert.equal(cashReconciliation(noOpening,8900).difference,3354);
 const adjusted=dailySummary({opening:2500},[{status:'paid',payment:'cash',total:5546,items:[]},{status:'paid',payment:'card',total:1000,items:[]}],[{kind:'in',amount:100},{kind:'out',amount:200}]);
 assert.equal(cashReconciliation(adjusted,8900).difference,954);
});
