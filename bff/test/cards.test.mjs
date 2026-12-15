// node --test test/cards.test.mjs  — card dues: double-logged bill payment and statement posting lag.
import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { cardStatus } from '../services/cards.js'

function db(expenses, income = []) {
  const d = new Database(':memory:')
  d.exec(`CREATE TABLE user_settings (key TEXT, value TEXT);
    CREATE TABLE expenses (id INTEGER PRIMARY KEY, date TEXT, amount REAL, payment_mode TEXT, category TEXT, description TEXT, card_key TEXT);
    CREATE TABLE income (id INTEGER PRIMARY KEY, date TEXT, amount REAL, account TEXT, description TEXT);`)
  d.prepare(`INSERT INTO user_settings VALUES ('credit_groups', ?)`).run(JSON.stringify([
    { key: 'hdfc', label: 'HDFC', modes: ['Credit Card'], statement_day: 14, due_day: 3 },
    { key: 'scapia', label: 'Scapia', modes: ['Scapia Rupay'], statement_day: 19, due_day: 6 },
    { key: 'amazon', label: 'Amazon Pay', modes: ['Amazon Pay CC'], statement_day: 16, due_day: 3 },
  ]))
  const e = d.prepare(`INSERT INTO expenses (date, amount, payment_mode, category, description, card_key) VALUES (?,?,?,?,?,?)`)
  for (const r of expenses) e.run(...r)
  const i = d.prepare(`INSERT INTO income (date, amount, account, description) VALUES (?,?,?,?)`)
  for (const r of income) i.run(...r)
  return d
}

test('bill logged as an income into the card is not a refund', () => {
  const d = db([
    ['2026-12-01', 5539, 'Credit Card', 'Shopping', 'Dress', null],
    ['2026-11-30', 45150, 'UPI', 'Credit Card Bill', 'Credit Card Bill - HDFC', 'hdfc'],
  ], [['2026-11-30', 45150, 'Credit Card', 'Credit Card Bill']])
  const hdfc = cardStatus(d, null, '2026-12-15').cards.find(c => c.key === 'hdfc')
  assert.equal(hdfc.billed_due, 5539)
  assert.equal(hdfc.status, 'due')
})

test('a real refund still lowers the statement', () => {
  const d = db([['2026-12-01', 5000, 'Credit Card', 'Shopping', 'Shoes', null]], [['2026-12-05', 1000, 'Credit Card', 'Shoes refund']])
  assert.equal(cardStatus(d, null, '2026-12-15').cards.find(c => c.key === 'hdfc').billed_due, 4000)
})

test('paid statement short only by late spends: those move to unbilled', () => {
  const d = db([
    ['2026-11-01', 20000, 'Scapia Rupay', 'Food', 'a', null],
    ['2026-11-18', 6000, 'Scapia Rupay', 'Food', 'b', null],     // posts after the 19 Nov statement
    ['2026-11-24', 20000, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Scapia', 'scapia'],
    ['2026-12-01', 1000, 'Scapia Rupay', 'Food', 'c', null],
  ])
  const s = cardStatus(d, null, '2026-12-15').cards.find(c => c.key === 'scapia')
  assert.equal(s.billed_due, 0)
  assert.equal(s.unbilled, 7000)
})

test('an unpaid or short-paid statement still shows as due', () => {
  const d = db([
    ['2026-11-01', 20000, 'Scapia Rupay', 'Food', 'a', null],
    ['2026-11-18', 6000, 'Scapia Rupay', 'Food', 'b', null],
    ['2026-11-24', 5000, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Scapia', 'scapia'],
  ])
  assert.equal(cardStatus(d, null, '2026-12-15').cards.find(c => c.key === 'scapia').billed_due, 21000)
  const unpaid = db([['2026-11-18', 6000, 'Scapia Rupay', 'Food', 'b', null]])
  assert.equal(cardStatus(unpaid, null, '2026-12-15').cards.find(c => c.key === 'scapia').billed_due, 6000)
})

// Real ledger rows vs the bank app on 15 Dec 2026: HDFC due 6,428 on 3 Jan, outstanding 8,999.36; Amazon outstanding 2,304.
test('matches the bank: statement-day spends go to the next statement', () => {
  const d = db([
    ['2026-11-18', 288, 'Credit Card', 'Lunch', 'Swiggy', null], ['2026-11-19', 827.68, 'Credit Card', 'Fun', 'Movie', null],
    ['2026-11-29', 290, 'Credit Card', 'Snacks', 'x', null], ['2026-12-02', 65, 'Credit Card', 'Me', 'x', null],
    ['2026-12-03', 563, 'Credit Card', 'Groceries', 'x', null], ['2026-12-10', 165, 'Credit Card', 'Groceries', 'x', null],
    ['2026-12-13', 4230, 'Credit Card', 'Me', 'x', null], ['2026-12-14', 2571, 'Credit Card', 'Bike', 'Bike Servicing', null],
    ['2026-11-30', 45150, 'UPI', 'Credit Card Bill', 'Credit Card Bill - HDFC', 'hdfc'],
    ['2026-11-16', 176.95, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Amazon Pay', null],
    ['2026-11-18', 1999, 'Amazon Pay CC', 'Bills', 'Claude', null], ['2026-11-20', 305, 'Amazon Pay CC', 'Groceries', 'x', null],
  ], [['2026-11-30', 45150, 'Credit Card', 'Credit Card Bill']])
  const { cards } = cardStatus(d, null, '2026-12-15')
  const hdfc = cards.find(c => c.key === 'hdfc'), amazon = cards.find(c => c.key === 'amazon')
  assert.deepEqual([hdfc.billed_due, hdfc.unbilled, hdfc.outstanding, hdfc.due_date], [6428.68, 2571, 8999.68, '2027-01-03'])
  assert.deepEqual([amazon.billed_due, amazon.outstanding], [0, 2304])
})

test('a bill paid only on the card side counts as a payment, not a refund', () => {
  const d = db([
    ['2026-10-25', 30000, 'Scapia Rupay', 'Food', 'a', null],
    ['2026-11-24', 30000, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Scapia', 'scapia'],
    ['2026-11-25', 7000, 'Scapia Rupay', 'Food', 'b', null],
  ], [['2026-10-30', 49447.76, 'Scapia Rupay', 'Billpayment Payment']])   // paid the previous statement
  const s = cardStatus(d, null, '2026-12-15').cards.find(c => c.key === 'scapia')
  assert.deepEqual([s.statement_amount, s.billed_due, s.outstanding], [30000, 0, 7000])
})
