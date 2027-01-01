/* Walks every station in every language in a real browser, then checks offline use. Needs a running `npm run preview`. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const URL_ = process.env.URL ?? 'http://127.0.0.1:4173', SHOTS = process.env.SHOTS
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const errs = []
const page = async opt => { const c = await b.newContext({ baseURL: URL_, permissions: ['microphone'], ...opt }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('response', r => r.status() >= 400 && errs.push(`${r.status()} ${r.url()}`)); await p.goto('/'); return p }
const M = { viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true }
const btn = (p, n) => p.getByRole('button', { name: n }).first()
const enter = async (p, lang) => { await p.locator('.choices button', { hasText: lang }).click(); await p.locator('.choices button', { hasText: 'None' }).click(); await btn(p, 'Continue').click(); await p.locator('.choices button', { hasText: 'Without AI' }).click(); await btn(p, 'Start lesson').waitFor() }
async function walk(lang) {
  const p = await page(M); p.setDefaultTimeout(6000)
  await enter(p, lang)
  for (const s of ['Letters', 'New', 'Recall', 'Ear', 'Drill', 'Mission', 'Fluency', 'Story']) {
    if (s === 'Letters' && lang !== 'Russian') continue
    await p.goto('/#/practice'); await p.locator('.stations button', { has: p.locator(`b:text-is("${s}")`) }).click()
    let steps = 0
    for (; steps < 400; steps++) {
      if (await p.locator('.station').innerText().catch(() => '') !== s) break // the minutes left over go to another station
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 0, `${lang} ${s} overflows by ${over}`)
      if (s === 'Letters' && steps > 40) break
      if (s === 'Ear') { const o = p.locator('.pair button:enabled'); if (await o.count()) await o.first().click({ timeout: 900 }).catch(() => {}); else { const n = p.locator('.fix .main'); if (await n.count()) await n.click({ timeout: 900 }).catch(() => {}); else await p.waitForTimeout(100) } if (steps > 30) break; continue }
      if (SHOTS && steps === (s === 'Drill' ? 2 : 1)) await p.screenshot({ path: `${SHOTS}/${lang}-${s}.png` })
      const opt = p.locator('.opts button:enabled')
      if (await opt.count()) { await opt.first().click(); continue }
      if (s === 'Story') { await p.locator('.stage > .plain, .stage > .quiet').last().click(); continue }
      if (s === 'Mission' && await p.locator('.script').count()) { await btn(p, 'Continue').click(); continue }
      await p.locator('.stage .main').last().click()
    }
    assert(steps < 400, `${lang} ${s} never ended`)
    await btn(p, /End lesson|Close/).click()
  }
  const db = await p.evaluate(() => JSON.parse(localStorage['fieldwork.v1'])), k = { Spanish: 'es', French: 'fr', Russian: 'ru' }[lang], x = db.by[k]
  assert(Object.keys(x.cards).length >= 12 && Object.keys(x.drills).length === 8 && x.missions[1] === 1 && x.stories[1] === 1 && x.fluency.length === 1, lang + ' progress saved')
  for (const h of ['plan', 'pace', 'method', 'you', 'today']) { await p.goto('/#/' + h); await p.waitForTimeout(100); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h + ' overflows'); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${lang}-${h}.png` }) }
  console.log(lang, 'ok'); await p.context().close()
}
async function typed() {
  const p = await page({ viewport: { width: 1100, height: 800 } }); p.setDefaultTimeout(6000)
  await enter(p, 'Spanish'); await p.getByRole('slider').focus(); await p.keyboard.press('End'); assert.equal(await p.getByRole('slider').getAttribute('aria-valuenow'), '6')
  await btn(p, 'Start lesson').click(); await p.getByRole('button', { name: 'Type it' }).click()
  const said = {}
  for (let i = 0; i < 3; i++) { said[await p.locator('.meaning').innerText()] = await p.locator('.cue .t').innerText(); await p.locator('.stage .main').last().click() }
  for (let i = 0; i < 3; i++) { const q = await p.locator('.cue').innerText(); await p.locator('form input').fill(said[q].toLowerCase()); await p.keyboard.press('Enter'); await p.locator('.marks .main', { hasText: 'Got it' }).waitFor(); await p.keyboard.press('Enter') }
  await p.locator('.stage .ask', { hasText: 'Listen' }).waitFor()
  await p.reload(); assert.equal(await p.evaluate(() => Object.keys(JSON.parse(localStorage['fieldwork.v1']).by.es.cards).length), 3)
  console.log('typing ok'); await p.context().close()
}
async function offline() {
  const p = await page(M); await enter(p, 'Spanish'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(800)
  await btn(p, 'Start lesson').click(); await p.waitForTimeout(1200)
  await p.context().setOffline(true); await p.reload(); await p.getByRole('button', { name: 'Start lesson' }).waitFor()
  const src = await p.evaluate(async () => { const c = await caches.open('audio-v1'); const k = (await c.keys())[0]?.url; if (!k) return null; const r = await fetch(k, { headers: { range: 'bytes=0-1' } }); return [r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength] })
  assert(src, 'audio cached'); assert.equal(src[0], 206); assert.equal(src[2], 2)
  console.log('offline ok', src[1]); await p.context().close()
}
/** One whole lesson on a sped-up clock: it must stop at ten minutes and move the plan on. */
async function whole() {
  const p = await page(M); p.setDefaultTimeout(6000); await p.clock.install(); await p.reload(); await enter(p, 'French'); await btn(p, 'Start lesson').click()
  const seen = []; let n = 0
  for (; n < 500; n++) {
    if (await p.locator('h1:text-is("Lesson done")').count()) break
    const st = await p.locator('h1.station').innerText(); if (seen.at(-1) !== st) seen.push(st)
    if (st === 'Payout') { const pull = p.getByRole('button', { name: /^Pull/ }); if (await pull.count()) { await pull.click(); await p.clock.runFor(2500) } else await p.locator('.reels .main').click(); continue }
    const ear = p.locator('.pair button:enabled'); if (await ear.count()) await ear.first().click(); else if (await p.locator('.stage .main').count()) await p.locator('.stage .main').last().click()
    await p.clock.runFor(8000)
  }
  assert(n < 500, 'lesson never ended'); const d = await p.evaluate(() => JSON.parse(localStorage['fieldwork.v1']).by.fr)
  assert.equal(d.lesson, 1); assert.equal(d.done.length, 1); assert(d.done[0].sec >= 520 && d.done[0].sec <= 690, `lesson took ${d.done[0].sec}s`); assert(seen.includes('Payout'))
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/done.png`, fullPage: true })
  await btn(p, 'Finish').click(); await p.getByText('1 of 2 done today').waitFor(); await p.goto('/#/pace'); await p.getByText('On pace').waitFor()
  console.log('whole lesson ok', d.done[0].sec, seen.join(' > ')); await p.context().close()
}
async function quiz() {
  const p = await page(M); p.setDefaultTimeout(6000); await p.locator('.choices button', { hasText: 'Russian' }).click(); await p.locator('.choices button', { hasText: 'Some' }).click()
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/quiz.png` })
  for (let i = 0; i < 20 && !await p.locator('.marks').count(); i++) await btn(p, 'I don’t know').click()
  await p.locator('h1', { hasText: 'Start from the beginning' }).waitFor(); await btn(p, 'Continue').click(); await p.getByRole('slider').waitFor()
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/goal.png` })
  console.log('quiz ok'); await p.context().close()
}
/** The AI picker, against a stand-in for the browser's own model. */
async function ai() {
  const c = await b.newContext({ baseURL: URL_, ...M }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(6000)
  await p.addInitScript(() => { window.LanguageModel = { availability: async o => (o.expectedInputs[0].languages.includes('ru') ? 'unavailable' : 'available'), create: async () => ({ destroy() {}, async *promptStreaming(t) { yield* t === 'stop' ? ['Good work.\nI went home | ', 'Fui a casa'] : ['Hola. ', '¿Qué tal?'] } }) } })
  await p.goto('/'); await enter(p, 'Spanish'); await p.goto('/#/practice'); assert(await p.getByRole('radio', { name: /No AI/ }).isChecked())
  await p.getByRole('radio', { name: /Browser/ }).check(); await btn(p, 'Begin the scene').click(); await p.getByText('Hola. ¿Qué tal?').waitFor()
  await p.getByLabel('Your line in Spanish').fill('bien'); await btn(p, 'Send').click(); await p.locator('.chat .user').waitFor(); await btn(p, 'End and correct me').click()
  await btn(p, 'Add 1 correction to my phrases').click(); await p.getByText('1 added').waitFor(); if (SHOTS) await p.screenshot({ path: `${SHOTS}/ai.png`, fullPage: true })
  await p.getByLabel('Language').selectOption('ru'); assert(await p.getByRole('radio', { name: /Browser/ }).isDisabled())
  console.log('ai ok'); await c.close()
}
const all = { whole, ai, quiz, typed, offline, Spanish: () => walk('Spanish'), French: () => walk('French'), Russian: () => walk('Russian') }, only = process.argv.slice(2)
const r = await Promise.allSettled(Object.entries(all).filter(([k]) => !only.length || only.includes(k)).map(([, f]) => f()))
await b.close()
for (const x of r) if (x.status === 'rejected') errs.push(x.reason.message.slice(0, 600))
if (errs.length) { console.log([...new Set(errs)].join('\n')); process.exit(1) }
console.log('all browser checks passed')
