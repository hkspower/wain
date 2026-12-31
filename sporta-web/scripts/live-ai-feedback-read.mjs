#!/usr/bin/env node
// READ-ONLY: prints the Sporta AI feedback record of the live shop (settings row 'assistant_feedback').
// The session is set READ ONLY before the one SELECT. The questions in the row were masked by the server when they were
// stored (cards, codes, e-mails, order and phone numbers). Run as a one-shot job with the store config mounted:
//   node scripts/live-ai-feedback-read.mjs --config /run/sporta-api-config.php
import { MySQL, credentials, scrub } from './db-schema-live-diff.mjs'

const i = process.argv.indexOf('--config')
const creds = credentials({ config: i >= 0 ? process.argv[i + 1] : null })
const conn = new MySQL(creds)
try {
  await conn.connect()
  await conn.query('set session transaction read only')
  const r = await conn.query("select value from settings where name = 'assistant_feedback'")
  const raw = r.rows?.[0]?.[0]
  if (!raw) { console.log('FEEDBACK_NONE no row yet (nobody has voted)') } else {
    const d = JSON.parse(raw)
    const rest = { ...d }; delete rest.unhelpful; delete rest.items
    console.log('FEEDBACK_SUMMARY ' + JSON.stringify(rest).slice(0, 600))
    const items = d.unhelpful ?? d.items ?? []
    console.log('FEEDBACK_UNHELPFUL ' + items.length)
    for (const it of items) console.log('Q ' + JSON.stringify(it).slice(0, 700))
  }
  console.log('FEEDBACK_READ_OK')
} catch (e) { console.log('FEEDBACK_READ_FAIL ' + scrub(e.message, [creds.password])); process.exitCode = 1 } finally { try { conn.end() } catch { /* closed */ } }
