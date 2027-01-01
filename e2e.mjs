/* Walks every station in every language in a real browser, then checks offline use. Needs a running `npm run preview`. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const URL_ = process.env.URL ?? 'http://127.0.0.1:4173', SHOTS = process.env.SHOTS
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const errs = []
const page = async opt => { const c = await b.newContext({ baseURL: URL_, permissions: ['microphone'], ...opt }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('response', r => r.status() >= 400 && errs.push(`${r.status()} ${r.url()}`)); await p.goto('/'); return p }
const M = { viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true }
const btn = (p, n) => p.getByRole('button', { name: n }).first()
async function walk(lang) {
  const p = await page(M); p.setDefaultTimeout(6000)
  await btn(p, lang).click()
  for (const s of ['Alphabet', 'New', 'Recall', 'Ear', 'Drill', 'Mission', 'Fluency', 'Story']) {
    if (s === 'Alphabet' && lang !== 'Russian') continue
    await p.goto('/#/practice'); await p.locator('.stations button', { has: p.locator(`b:text-is("${s}")`) }).click()
    let steps = 0
    for (; steps < 400; steps++) {
      if (await p.locator('h1:text-is("Done")').count()) break
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 0, `${lang} ${s} overflows by ${over}`)
      if (s === 'Alphabet' && steps > 40) { await btn(p, 'Skip').click(); continue }
      if (s === 'Ear') { const o = p.locator('.pair button:enabled'); if (await o.count()) await o.first().click({ timeout: 900 }).catch(() => {}); else { const n = p.locator('.fix .main'); if (await n.count()) await n.click({ timeout: 900 }).catch(() => {}); else await p.waitForTimeout(100) } if (steps > 30) { await btn(p, 'Skip').click() } continue }
      if (SHOTS && steps === (s === 'Drill' ? 2 : 1)) await p.screenshot({ path: `${SHOTS}/${lang}-${s}.png` })
      const opt = p.locator('.opts button:enabled')
      if (await opt.count()) { await opt.first().click(); continue }
      if (s === 'Story') { await p.locator('.stage > .plain, .stage > .quiet').last().click(); continue }
      if (s === 'Mission' && await p.locator('.script').count()) { await btn(p, 'Continue').click(); continue }
      await p.locator('.stage .main').last().click()
    }
    assert(steps < 400, `${lang} ${s} never ended`)
    await btn(p, 'Finish').click()
  }
  const db = await p.evaluate(() => JSON.parse(localStorage['fieldwork.v1'])), k = { Spanish: 'es', French: 'fr', Russian: 'ru' }[lang], x = db.by[k]
  assert(Object.keys(x.cards).length >= 12 && Object.keys(x.drills).length === 8 && x.missions[1] === 1 && x.stories[1] === 1 && x.fluency.length === 1, lang + ' progress saved')
  for (const h of ['course', 'progress', 'method', 'settings', 'today']) { await p.goto('/#/' + h); await p.waitForTimeout(100); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h + ' overflows'); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${lang}-${h}.png` }) }
  console.log(lang, 'ok'); await p.context().close()
}
async function typed() {
  const p = await page({ viewport: { width: 1100, height: 800 } }); p.setDefaultTimeout(6000)
  await p.getByRole('slider').focus(); await p.keyboard.press('Home'); assert.equal(await p.getByRole('slider').getAttribute('aria-valuenow'), '10')
  await btn(p, 'Start session').click(); await p.getByRole('button', { name: 'Type it' }).click()
  const said = {}
  for (let i = 0; i < 3; i++) { said[await p.locator('.meaning').innerText()] = await p.locator('.cue .t').innerText(); await p.locator('.stage .main').last().click() }
  for (let i = 0; i < 3; i++) { const q = await p.locator('.cue').innerText(); await p.locator('form input').fill(said[q].toLowerCase()); await p.keyboard.press('Enter'); await p.locator('.marks .main', { hasText: 'Got it' }).waitFor(); await p.keyboard.press('Enter') }
  await p.locator('.stage .ask', { hasText: 'Listen' }).waitFor()
  await p.reload(); assert.equal(await p.evaluate(() => Object.keys(JSON.parse(localStorage['fieldwork.v1']).by.es.cards).length), 3)
  console.log('typing ok'); await p.context().close()
}
async function offline() {
  const p = await page(M); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(800)
  await p.locator('.left .speaker').click(); await p.waitForTimeout(1200)
  await p.context().setOffline(true); await p.reload(); await p.getByRole('button', { name: 'Start session' }).waitFor()
  const src = await p.evaluate(async () => { const c = await caches.open('audio-v1'); const k = (await c.keys())[0]?.url; if (!k) return null; const r = await fetch(k, { headers: { range: 'bytes=0-1' } }); return [r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength] })
  assert(src, 'audio cached'); assert.equal(src[0], 206); assert.equal(src[2], 2)
  console.log('offline ok', src[1]); await p.context().close()
}
const r = await Promise.allSettled([walk('Spanish'), walk('French'), walk('Russian'), typed(), offline()])
await b.close()
for (const x of r) if (x.status === 'rejected') errs.push(x.reason.message.slice(0, 600))
if (errs.length) { console.log([...new Set(errs)].join('\n')); process.exit(1) }
console.log('all browser checks passed')
