import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { restaurantDay } from '../src/sales.js';

const schema = await readFile(resolve('supabase/migrations/005_local_billing.sql'), 'utf8');
const cents = value => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 99999999.99) throw Error('Revisa el importe.');
  return Math.round(amount * 100);
};
const pesos = value => value / 100;

export function createLocalBilling(path = resolve('.tmp/restaurant-billing.sqlite')) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  db.exec(schema);
  const one = sql => db.prepare(sql);

  const mode = () => one("SELECT value FROM app_settings WHERE key='test_mode'").get()?.value === 'true' ? 'test' : 'live';
  function report(day, selectedMode = mode()) {
    const opening = one('SELECT * FROM cash_openings WHERE day=? AND mode=?').get(day,selectedMode) || null;
    const closing = one('SELECT * FROM cash_closings WHERE day=? AND mode=?').get(day,selectedMode) || null;
    const invoices = one('SELECT * FROM invoices WHERE day=? AND mode=? ORDER BY created_at').all(day,selectedMode).map(invoice => ({
      ...invoice,
      items: one('SELECT product_id,name,quantity,unit_cents,subtotal_cents FROM invoice_items WHERE invoice_id=?').all(invoice.id)
        .map(item => ({ ...item, price: pesos(item.unit_cents), subtotal: pesos(item.subtotal_cents) })),
      total: pesos(invoice.total_cents),
      payment: invoice.payment === 'mixed' ? 'mixed' : invoice.payment
    }));
    const movements = one('SELECT * FROM cash_movements WHERE day=? AND mode=? ORDER BY created_at').all(day,selectedMode)
      .map(row => ({ ...row, amount: pesos(row.amount_cents), note: row.concept }));
    const paid = invoices.filter(invoice => invoice.status === 'paid');
    const cash = paid.reduce((sum, invoice) => sum + invoice.cash_cents, 0);
    const card = paid.reduce((sum, invoice) => sum + invoice.card_cents, 0);
    const transfer = paid.reduce((sum, invoice) => sum + invoice.transfer_cents, 0);
    const adjustment = movements.reduce((sum, item) => sum + (item.kind === 'in' ? 1 : -1) * item.amount_cents, 0);
    const expected = (opening?.opening_cents || 0) + cash + adjustment;
    const products = new Map();
    for (const invoice of paid) for (const item of invoice.items) {
      const row = products.get(item.product_id) || { name: item.name, quantity: 0, revenue: 0 };
      row.quantity += item.quantity;
      row.revenue += item.subtotal_cents;
      products.set(item.product_id, row);
    }
    return {
      session: opening && { day, opening: pesos(opening.opening_cents), opened_at: opening.opened_at,
        counted: closing ? pesos(closing.counted_cents) : null, closed_at: closing?.closed_at || null },
      closing, sales: invoices, movements,
      products: [...products.values()].map(row => ({ ...row, revenue: pesos(row.revenue) })),
      summary: { total: pesos(cash + card + transfer), payments: { cash: pesos(cash), card: pesos(card), transfer: pesos(transfer) },
        adjustment: pesos(adjustment), expected: pesos(expected), units: [...products.values()].reduce((sum, item) => sum + item.quantity, 0), products: [...products.values()].map(row => ({ ...row, revenue: pesos(row.revenue) })) }
    };
  }

  function operate(action, payload, user) {
    const day = action === 'close' ? payload.day : restaurantDay();
    const selectedMode = mode();
    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      let result;
      const opened = one('SELECT day FROM cash_openings WHERE day=? AND mode=?').get(day,selectedMode);
      const closed = one('SELECT day FROM cash_closings WHERE day=? AND mode=?').get(day,selectedMode);
      if (action === 'open') {
        if (day !== restaurantDay() || opened) throw Error('La caja ya fue abierta o la fecha no es hoy.');
        one('INSERT INTO cash_openings VALUES(?,?,?,?,?)').run(day,selectedMode,cents(payload.opening),now,user);
        result = { day, opening: payload.opening, opened_at: now, counted: null, closed_at: null };
      } else {
        if (!opened || closed) throw Error('Abre una caja vigente para registrar operaciones.');
        if (action === 'sale') {
          const items = payload.items || [];
          const subtotal = items.reduce((sum, item) => sum + cents(item.price) * item.quantity, 0);
          const discount = cents(payload.discount || 0), tip = cents(payload.tip || 0);
          const taxable = Math.max(0, subtotal - discount);
          const tax = payload.itbis ? Math.round(taxable * .18) : 0;
          const total = taxable + tax + tip;
          const cash = cents(payload.cash || 0), card = cents(payload.card || 0), transfer = cents(payload.transfer || 0);
          if (!items.length || cash + card + transfer !== total) throw Error('Los pagos deben sumar el total de la factura.');
          const seq = one('SELECT COUNT(*) AS count FROM invoices WHERE day=? AND mode=?').get(day,selectedMode).count + 1;
          const id = randomUUID(), number = day.replaceAll('-', '') + '-' + String(seq).padStart(4, '0');
          one('INSERT INTO invoices VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL)').run(id,day,selectedMode,number,now,'paid',payload.payment,cash,card,transfer,subtotal,discount,tip,tax,total);
          const insertItem = one('INSERT INTO invoice_items(invoice_id,product_id,name,quantity,unit_cents,subtotal_cents) VALUES(?,?,?,?,?,?)');
          for (const item of items) insertItem.run(id,item.id,item.name,item.quantity,cents(item.price),cents(item.price)*item.quantity);
          result = { id, number, created_at: now, status: 'paid', payment: payload.payment, total: pesos(total), items: items.map(item => ({ ...item, subtotal: item.price * item.quantity })) };
        } else if (action === 'void') {
          if (!payload.reason?.trim()) throw Error('Escribe el motivo de anulación.');
          const invoice = one("SELECT * FROM invoices WHERE id=? AND status='paid'").get(payload.invoice_id);
          if (!invoice) throw Error('No se encontró la factura pagada.');
          one("UPDATE invoices SET status='voided',void_reason=? WHERE id=?").run(payload.reason.trim(), invoice.id);
          result = { id: invoice.id, status: 'voided' };
        } else if (action === 'movement') {
          if (!['in','out'].includes(payload.kind) || !payload.concept?.trim()) throw Error('Completa el movimiento y su concepto.');
          const id = randomUUID(); one('INSERT INTO cash_movements VALUES(?,?,?,?,?,?,?,?)').run(id,day,selectedMode,payload.kind,cents(payload.amount),payload.concept.trim(),now,user);
          result = { id, kind: payload.kind, amount: payload.amount, note: payload.concept.trim(), created_at: now };
        } else if (action === 'close') {
          const expected = report(day,selectedMode).summary.expected, counted = cents(payload.counted);
          one('INSERT INTO cash_closings VALUES(?,?,?,?,?,?,?)').run(day,selectedMode,counted,cents(expected),counted-cents(expected),now,user);
          result = report(day,selectedMode).session;
        } else throw Error('Operación inválida.');
      }
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return { report, operate, setting(key) { return one('SELECT value FROM app_settings WHERE key=?').get(key)?.value; }, setSetting(key,value) { one('INSERT INTO app_settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(value)); } };
}
