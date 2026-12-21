import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { dailySummary, restaurantDay } from '../src/sales.js';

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
  // Preserve the original daily records as the first session of each day.
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS cash_sessions (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, mode TEXT NOT NULL,
      opening_cents INTEGER NOT NULL, opened_at TEXT NOT NULL, opened_by TEXT NOT NULL,
      counted_cents INTEGER, expected_cents INTEGER, difference_cents INTEGER, closed_at TEXT, closed_by TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS cash_sessions_active ON cash_sessions(day,mode) WHERE closed_at IS NULL;
    INSERT OR IGNORE INTO cash_sessions
      SELECT o.day || ':' || o.mode, o.day, o.mode, o.opening_cents, o.opened_at, o.opened_by,
        c.counted_cents, c.expected_cents, c.difference_cents, c.closed_at, c.closed_by
      FROM cash_openings o LEFT JOIN cash_closings c ON o.day=c.day AND o.mode=c.mode;`);
    for (const table of ['invoices','cash_movements']) {
      if (!one(`PRAGMA table_info(${table})`).all().some(column => column.name === 'session_id')) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN session_id TEXT REFERENCES cash_sessions(id);`);
      }
      db.exec(`UPDATE ${table} SET session_id=day || ':' || mode WHERE session_id IS NULL;
        CREATE INDEX IF NOT EXISTS ${table}_session ON ${table}(session_id);`);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const mode = () => one("SELECT value FROM app_settings WHERE key='test_mode'").get()?.value === 'true' ? 'test' : 'live';
  function report(day, selectedMode = mode(), sessionId = null) {
    const sessions = one('SELECT * FROM cash_sessions WHERE day=? AND mode=? ORDER BY opened_at, rowid').all(day,selectedMode);
    const opening = sessionId ? sessions.find(session => session.id === sessionId) : sessions.at(-1);
    if (sessionId && !opening) throw Error('No se encontró esa caja.');
    const sessionView = row => ({id:row.id, day:row.day, opening:pesos(row.opening_cents), opened_at:row.opened_at,
      counted:row.counted_cents == null ? null : pesos(row.counted_cents), closed_at:row.closed_at,
      expected:row.expected_cents == null ? null : pesos(row.expected_cents), difference:row.difference_cents == null ? null : pesos(row.difference_cents)});
    const invoices = one('SELECT * FROM invoices WHERE session_id=? ORDER BY created_at').all(opening?.id ?? null).map(invoice => ({
      ...invoice,
      items: one('SELECT product_id,name,quantity,unit_cents,subtotal_cents FROM invoice_items WHERE invoice_id=?').all(invoice.id)
        .map(item => ({ ...item, price: pesos(item.unit_cents), subtotal: pesos(item.subtotal_cents) })),
      total: pesos(invoice.total_cents),
      payment: invoice.payment === 'mixed' ? 'mixed' : invoice.payment
    }));
    const movements = one('SELECT * FROM cash_movements WHERE session_id=? ORDER BY created_at').all(opening?.id ?? null)
      .map(row => ({ ...row, amount: pesos(row.amount_cents), note: row.concept }));
    const session = opening ? sessionView(opening) : null;
    const summary = dailySummary(session,invoices,movements);
    const daySales = one("SELECT COALESCE(SUM(total_cents),0) AS total FROM invoices WHERE day=? AND mode=? AND status='paid'").get(day,selectedMode);
    return {
      session, sessions:sessions.map(sessionView), dayTotal:pesos(daySales.total),
      closing: opening?.closed_at ? opening : null, sales: invoices, movements, products:summary.products, summary
    };
  }

  function operate(action, payload, user) {
    const day = action === 'close' ? payload.day : restaurantDay();
    const selectedMode = mode();
    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      let result;
      const opened = one('SELECT * FROM cash_sessions WHERE day=? AND mode=? AND closed_at IS NULL').get(day,selectedMode);
      if (action === 'open') {
        if (day !== restaurantDay() || opened) throw Error('La caja ya fue abierta o la fecha no es hoy.');
        const id = randomUUID();
        one('INSERT INTO cash_sessions(id,day,mode,opening_cents,opened_at,opened_by) VALUES(?,?,?,?,?,?)').run(id,day,selectedMode,cents(payload.opening),now,user);
        result = report(day,selectedMode,id).session;
      } else {
        if (!opened || (payload.sessionId && opened.id !== payload.sessionId)) throw Error('Abre una caja vigente para registrar operaciones.');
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
          one('INSERT INTO invoices(id,day,mode,number,created_at,status,payment,cash_cents,card_cents,transfer_cents,subtotal_cents,discount_cents,tip_cents,tax_cents,total_cents,session_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,day,selectedMode,number,now,'paid',payload.payment,cash,card,transfer,subtotal,discount,tip,tax,total,opened.id);
          const insertItem = one('INSERT INTO invoice_items(invoice_id,product_id,name,quantity,unit_cents,subtotal_cents) VALUES(?,?,?,?,?,?)');
          for (const item of items) insertItem.run(id,item.id,item.name,item.quantity,cents(item.price),cents(item.price)*item.quantity);
          result = { id, number, created_at: now, status: 'paid', payment: payload.payment, total: pesos(total), items: items.map(item => ({ ...item, subtotal: item.price * item.quantity })) };
        } else if (action === 'void') {
          if (!payload.reason?.trim()) throw Error('Escribe el motivo de anulación.');
          const invoice = one("SELECT * FROM invoices WHERE id=? AND session_id=? AND status='paid'").get(payload.invoice_id,opened.id);
          if (!invoice) throw Error('No se encontró la factura pagada.');
          one("UPDATE invoices SET status='voided',void_reason=? WHERE id=?").run(payload.reason.trim(), invoice.id);
          result = { id: invoice.id, status: 'voided' };
        } else if (action === 'movement') {
          if (!['in','out'].includes(payload.kind) || !payload.concept?.trim()) throw Error('Completa el movimiento y su concepto.');
          const id = randomUUID(); one('INSERT INTO cash_movements(id,day,mode,kind,amount_cents,concept,created_at,created_by,session_id) VALUES(?,?,?,?,?,?,?,?,?)').run(id,day,selectedMode,payload.kind,cents(payload.amount),payload.concept.trim(),now,user,opened.id);
          result = { id, kind: payload.kind, amount: payload.amount, note: payload.concept.trim(), created_at: now };
        } else if (action === 'close') {
          const expected = cents(report(day,selectedMode,opened.id).summary.expected), counted = cents(payload.counted);
          one('UPDATE cash_sessions SET counted_cents=?, expected_cents=?, difference_cents=?, closed_at=?, closed_by=? WHERE id=?').run(counted,expected,counted-expected,now,user,opened.id);
          result = report(day,selectedMode,opened.id).session;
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
