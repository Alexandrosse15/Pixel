#!/usr/bin/env node
/**
 * Publication programmee : dit s'il faut redeployer le site.
 *
 * Un article dont `date` (et `time` optionnel, heure de Paris) est dans le futur
 * reste invisible tant que le site n'est pas reconstruit apres cette heure-la.
 * Ce script liste les articles devenus publiables depuis WINDOW_HOURS heures et
 * sort avec le code 0 s'il y en a (il faut redeployer), 1 sinon.
 * Aucune dependance : lisible par l'action GitHub sans npm ci.
 */
import fs from 'node:fs'
import path from 'node:path'

const DIR = path.join(process.cwd(), 'content/articles')
const windowHours = Number(process.env.WINDOW_HOURS || process.argv[2] || 14)
const now = Date.now()
const since = now - windowHours * 3600 * 1000

function parisTimestamp(date, time) {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!dm) return NaN
  const tm = /^(\d{1,2}):(\d{2})$/.exec(time || '') || [null, '0', '0']
  const guess = Date.UTC(+dm[1], +dm[2] - 1, +dm[3], +tm[1], +tm[2])
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(guess))
  const get = (t) => Number(parts.find((x) => x.type === t).value)
  const asParis = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return guess - (asParis - guess)
}

const due = []
const upcoming = []
for (const f of fs.readdirSync(DIR)) {
  if (!f.endsWith('.md') || f.startsWith('_')) continue
  const head = fs.readFileSync(path.join(DIR, f), 'utf8').slice(0, 3000)
  const date = /^date:\s*"?([^"\n]+)"?\s*$/m.exec(head)?.[1]
  const time = /^time:\s*"?([^"\n]+)"?\s*$/m.exec(head)?.[1]
  const ts = parisTimestamp(date, time)
  if (Number.isNaN(ts)) continue
  if (ts > since && ts <= now) due.push(`${f} (${date}${time ? ' ' + time : ''})`)
  else if (ts > now) upcoming.push(`${f} (${date}${time ? ' ' + time : ''})`)
}

console.log(`Fenetre : ${windowHours} h`)
console.log(`A publier maintenant : ${due.length}`)
for (const d of due) console.log(`  ${d}`)
console.log(`Encore programmes : ${upcoming.length}`)
for (const u of upcoming.sort()) console.log(`  ${u}`)
process.exit(due.length ? 0 : 1)
