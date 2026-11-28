/**
 * PAISAA · Gmail → payment popup
 *
 * Forwards credit-card / bank transaction alert emails to PAISAA, which shows them as the
 * "add to ledger" popup in the app. Runs inside your own Gmail account; only mails matching
 * QUERY are read, and only their sender, subject and text (first 2000 chars) are sent.
 *
 * Setup (once):
 *   1. https://script.google.com → New project → paste this file.
 *   2. In the PAISAA app: Settings → Email alerts → Create Gmail token → Copy. Paste it into TOKEN below.
 *   3. Adjust QUERY to your banks' alert senders if needed.
 *   4. Run `setup` once (approve the Gmail permission). It checks every 5 minutes from then on.
 */
const TOKEN = 'PASTE_TOKEN_HERE'
const ENDPOINT = 'https://paisaa-api.duckdns.org/api/alerts/ingest'
const QUERY = [
  'newer_than:2d',
  '(from:alerts@hdfcbank.net OR from:alerts@hdfcbank.bank.in OR from:donotreply.sbiatm@alerts.sbi.co.in',
  ' OR from:credit_cards@icicibank.com OR from:credit_cards@icici.bank.in OR from:alerts@axisbank.com',
  ' OR from:noreply@scapia.cards OR from:alerts@scapia.cards OR from:scapiacards@federalbank.co.in',
  ' OR subject:("credit card" transaction) OR subject:(debited) OR subject:(spent))',
].join('')
const LABEL = 'paisaa-sent'   // marks mails already forwarded, so nothing is sent twice

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('forward').timeBased().everyMinutes(5).create()
  forward()
}

function forward() {
  const done = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL)
  const threads = GmailApp.search(`${QUERY} -label:${LABEL}`, 0, 25)
  if (!threads.length) return
  const items = []
  threads.forEach(th => th.getMessages().forEach(m => items.push({
    id: m.getId(),
    date: m.getDate().toISOString(),
    from: m.getFrom(),
    subject: m.getSubject(),
    body: m.getPlainBody().replace(/\s+/g, ' ').slice(0, 2000),
  })))
  const res = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Paisaa-Token': TOKEN }, payload: JSON.stringify({ items }),
  })
  if (res.getResponseCode() !== 200) throw new Error(`PAISAA ${res.getResponseCode()}: ${res.getContentText()}`)
  done.addToThreads(threads)
}
