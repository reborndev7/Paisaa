// node --test test/cards.test.mjs  — card dues. All figures are made up.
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
    { key: 'a', label: 'Card A', modes: ['Card A'], statement_day: 14, due_day: 3 },
    { key: 'b', label: 'Card B', modes: ['Card B'], statement_day: 19, due_day: 6 },
    { key: 'c', label: 'Card C', modes: ['Card C'], statement_day: 16, due_day: 3 },
  ]))
  const e = d.prepare(`INSERT INTO expenses (date, amount, payment_mode, category, description, card_key) VALUES (?,?,?,?,?,?)`)
  for (const r of expenses) e.run(...r)
  const i = d.prepare(`INSERT INTO income (date, amount, account, description) VALUES (?,?,?,?)`)
  for (const r of income) i.run(...r)
  return d
}
const card = (d, k) => cardStatus(d, null, '2026-12-15').cards.find(c => c.key === k)

test('bill logged as an income into the card is not a refund', () => {
  const d = db([
    ['2026-12-01', 1000, 'Card A', 'Food', 'x', null],
    ['2026-11-30', 9000, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Card A', 'a'],
  ], [['2026-11-30', 9000, 'Card A', 'Credit Card Bill']])
  assert.equal(card(d, 'a').billed_due, 1000)
  assert.equal(card(d, 'a').status, 'due')
})

test('a real refund still lowers the statement', () => {
  const d = db([['2026-12-01', 5000, 'Card A', 'Food', 'x', null]], [['2026-12-05', 1000, 'Card A', 'refund']])
  assert.equal(card(d, 'a').billed_due, 4000)
})

test('spends on the statement day go to the next statement', () => {
  const d = db([
    ['2026-11-20', 1000, 'Card A', 'Food', 'x', null],
    ['2026-12-14', 500, 'Card A', 'Food', 'x', null],
    ['2026-11-18', 200, 'Card C', 'Food', 'x', null],
  ])
  const a = card(d, 'a')
  assert.deepEqual([a.billed_due, a.unbilled, a.outstanding, a.due_date], [1000, 500, 1500, '2027-01-03'])
  assert.deepEqual([card(d, 'c').billed_due, card(d, 'c').outstanding], [0, 200])
})

test('paid statement short only by late spends: those move to unbilled', () => {
  const d = db([
    ['2026-11-01', 2000, 'Card B', 'Food', 'x', null],
    ['2026-11-18', 600, 'Card B', 'Food', 'x', null],      // posts after the statement cut
    ['2026-11-24', 2000, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Card B', 'b'],
    ['2026-12-01', 100, 'Card B', 'Food', 'x', null],
  ])
  assert.deepEqual([card(d, 'b').billed_due, card(d, 'b').unbilled], [0, 700])
})

test('an unpaid or short-paid statement still shows as due', () => {
  const d = db([
    ['2026-11-01', 2000, 'Card B', 'Food', 'x', null],
    ['2026-11-18', 600, 'Card B', 'Food', 'x', null],
    ['2026-11-24', 500, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Card B', 'b'],
  ])
  assert.equal(card(d, 'b').billed_due, 2100)
  assert.equal(card(db([['2026-11-18', 600, 'Card B', 'Food', 'x', null]]), 'b').billed_due, 600)
})

test('a bill paid only on the card side counts as a payment, not a refund', () => {
  const d = db([
    ['2026-10-25', 3000, 'Card B', 'Food', 'x', null],
    ['2026-11-24', 3000, 'UPI', 'Credit Card Bill', 'Credit Card Bill - Card B', 'b'],
    ['2026-11-25', 700, 'Card B', 'Food', 'x', null],
  ], [['2026-10-30', 4000, 'Card B', 'Bill payment']])   // paid the previous statement
  const b = card(d, 'b')
  assert.deepEqual([b.statement_amount, b.billed_due, b.outstanding], [3000, 0, 700])
})
