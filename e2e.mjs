/* Walks every station in every language in a real browser, then checks offline use. Needs a running `npm run preview`. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const URL_ = process.env.URL ?? 'http://127.0.0.1:4173', SHOTS = process.env.SHOTS
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const errs = []
const page = async opt => { const c = await b.newContext({ baseURL: URL_, permissions: ['microphone'], ...opt }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('response', r => r.status() >= 400 && errs.push(`${r.status()} ${r.url()}`)); await p.goto('/'); return p }
const M = { viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true }
const btn = (p, n) => p.getByRole('button', { name: n }).first()
const enter = async (p, lang) => { await p.locator('.choices button', { hasText: lang }).click(); await p.locator('.choices button', { hasText: 'None' }).click(); await btn(p, 'Continue').click(); await p.locator('.choices button', { hasText: 'Without AI' }).click(); await p.getByRole('button', { name: /Next lesson/ }).waitFor() }
const begin = async p => { await p.getByRole('button', { name: /Next lesson/ }).click(); await btn(p, /^Start/).click(); await p.locator('.lesson .ex').waitFor() }
/** Answers whatever is on screen. Returns the kind of exercise. */
async function step(p, tick) {
  const kind = await p.locator('main.ex').getAttribute('data-kind')
  if (await p.locator('.feedback .main').count()) await p.locator('.feedback .main').click()
  else if (kind === 'match') { for (const id of await p.locator('.match > div:first-child .tile').evaluateAll(a => a.map(x => x.dataset.id))) { await p.locator(`.match > div:first-child [data-id="${id}"]`).click(); await p.locator(`.match > div:last-child [data-id="${id}"]`).click() } await tick(600) }
  else if (kind === 'talk') await p.locator('.stage .main').click()
  else if (await p.locator('.ex .choices .tile:enabled').count()) await p.locator('.ex .choices .tile:enabled').first().click()
  else if (await p.locator('.bank .tile:enabled').count()) { await p.locator('.bank .tile:enabled').first().click(); await p.locator('.foot .main').click() }
  else await p.locator('.foot .main').click()
  return kind
}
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
      if (SHOTS && steps === (s === 'Drill' ? 2 : 1)) await p.screenshot({ animations: 'disabled', path: `${SHOTS}/${lang}-${s}.png` })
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
  for (const h of ['learn', 'goals', 'pace', 'you', 'method', 'customize']) { await p.goto('/#/' + h); await p.waitForTimeout(600); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h + ' overflows'); if (SHOTS) await p.screenshot({ animations: 'disabled', path: `${SHOTS}/${lang}-${h}.png` }) }
  console.log(lang, 'ok'); await p.context().close()
}
async function typed() {
  const p = await page({ viewport: { width: 1100, height: 800 } }); p.setDefaultTimeout(6000)
  await enter(p, 'Spanish'); await p.evaluate(() => { const d = JSON.parse(localStorage['fieldwork.v1']); d.set.input = 'type'; d.set.level = 'hard'; localStorage['fieldwork.v1'] = JSON.stringify(d) }); await p.reload(); await begin(p)
  const said = {}, right = async (...a) => { await p.locator('.feedback').waitFor(); assert.equal(await p.locator('.feedback').getAttribute('data-ok'), 'true', `${a.join(' | ')} was marked wrong: ${await p.locator('.feedback').innerText()}`) }; let typed = 0
  for (let i = 0; i < 60 && typed < 2; i++) {
    const kind = await p.locator('main.ex').getAttribute('data-kind')
    if (kind === 'meet') said[await p.locator('.meaning').innerText()] = await p.locator('.bubble .t').innerText()
    const q = ['say', 'build', 'choose'].includes(kind) && await p.locator('.say').innerText()
    if (q && !await p.locator('.feedback').count()) {
      const w = said[q], n = w.replace(/[.,;:!?¿¡]/g, '').trim()
      if (kind === 'say') { await p.locator('form input').fill(w.toLowerCase()); await p.keyboard.press('Enter'); await right(kind, q, w); typed++ }
      else if (kind === 'choose') { await p.locator('.choices .tile', { has: p.getByText(w, { exact: true }) }).first().click(); await right(kind, q, w) }
      else { const words = await p.locator('[data-letters]').count() ? [...n.split(' ').at(-1)] : n.split(' '); for (const x of words) await p.locator('.bank .tile:enabled').getByText(x, { exact: true }).first().click(); await p.keyboard.press('Enter'); await right(kind, q, w) }
      await p.keyboard.press('Enter'); await p.locator('.feedback').waitFor({ state: 'detached' }); continue
    }
    await step(p, ms => p.waitForTimeout(ms))
  }
  assert.equal(typed, 2, 'typed answers'); const n = await p.evaluate(() => Object.keys(JSON.parse(localStorage['fieldwork.v1']).by.es.cards).length); assert(n >= 2)
  await btn(p, 'End lesson').click(); await btn(p, 'Keep going').click(); await p.locator('.sheet').waitFor({ state: 'detached' }); await p.goBack(); await p.locator('.sheet').waitFor(); await p.locator('.sheet .quiet').click(); await p.locator('.stats').waitFor()
  console.log('typing ok'); await p.context().close()
}
async function offline() {
  const p = await page(M); await enter(p, 'Spanish'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(800)
  await begin(p); await p.waitForTimeout(1200)
  await p.context().setOffline(true); await p.reload(); await p.getByRole('button', { name: /Next lesson/ }).waitFor()
  const src = await p.evaluate(async () => { const c = await caches.open('audio-v2'); const k = (await c.keys())[0]?.url; if (!k) return null; const r = await fetch(k, { headers: { range: 'bytes=0-1' } }); return [r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength] })
  assert(src, 'audio cached'); assert.equal(src[0], 206); assert.equal(src[2], 2)
  console.log('offline ok', src[1]); await p.context().close()
}
/** One whole lesson on a sped-up clock: it must stop at ten minutes and move the plan on. */
async function whole() {
  const p = await page(M); p.setDefaultTimeout(6000); await p.clock.install(); await p.reload(); await enter(p, 'French'); if (SHOTS) await p.screenshot({ animations: 'disabled', path: `${SHOTS}/path.png` })
  await begin(p); const seen = new Set(); let n = 0
  for (; n < 500 && !await p.locator('.finish').count(); n++) {
    const kind = await step(p, ms => p.clock.runFor(ms)); if (SHOTS && !seen.has(kind)) { await p.clock.runFor(500); await p.screenshot({ animations: 'disabled', path: `${SHOTS}/x-${kind}.png` }) }
    seen.add(kind); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 0, `${kind} overflows by ${over}`); await p.clock.runFor(4000)
  }
  assert(n < 500, 'lesson never ended'); const d = await p.evaluate(() => JSON.parse(localStorage['fieldwork.v1'])), f = d.by.fr
  assert.equal(f.done.length, 1); assert(f.done[0].sec >= 600 && f.done[0].sec <= 680, `lesson took ${f.done[0].sec}s`); assert(d.game.q.lessons === 1 && d.game.streak === 1)
  for (let i = 0; i < 5 && await p.locator('.finish').count(); i++) { await p.clock.runFor(1500); if (SHOTS) await p.screenshot({ animations: 'disabled', path: `${SHOTS}/end${i}.png` }); await p.locator('.finish .foot .main').click() }
  await p.locator('.stats').getByText('1/2').waitFor()
  console.log('whole lesson ok', f.done[0].sec, f.done[0].v ?? 'on', [...seen].join(' ')); await p.context().close()
}
/** The pattern, mission, story and talking lessons, with Russian letters. Each is a whole lesson, side by side. */
async function kinds() {
  const all = new Set()
  await Promise.all([['Find the pattern', 2], ['Get something done', 3], ['Follow the story', 4], ['Talk without stopping', 5]].map(async ([name, n]) => {
    const p = await page(M); p.setDefaultTimeout(9000); await p.clock.install(); await p.reload(); await enter(p, 'Russian')
    await p.evaluate(n => { const d = JSON.parse(localStorage['fieldwork.v1']); d.by.ru.lesson = n; d.by.ru.unit = 2; if (n === 2) for (let i = 0; i < 12; i++) d.by.ru.cards['1s' + i] = { due: '2030-01-01T00:00:00Z', stability: 9, difficulty: 5, elapsed_days: 0, scheduled_days: 9, learning_steps: 0, reps: 3, lapses: 0, state: 2, last_review: '2026-12-01T00:00:00Z' }; localStorage['fieldwork.v1'] = JSON.stringify(d) }, n); await p.reload(); await begin(p)
    for (let i = 0; i < 400 && !await p.locator('.finish').count(); i++) { const k = await step(p, ms => p.clock.runFor(ms)); if (SHOTS && !all.has(k)) { all.add(k); await p.clock.runFor(700); await p.screenshot({ animations: 'disabled', path: `${SHOTS}/r-${k}.png` }) } all.add(k); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 0, `${k} overflows by ${over}`); await p.clock.runFor(12000) }
    await p.locator('.finish').waitFor(); await p.context().close()
  }))
  for (const k of ['letter', 'drill', 'turn', 'line', 'talk', 'match']) assert(all.has(k), `no ${k} exercise`)
  console.log('kinds ok', [...all].join(' '))
}
/** With clips that never end, the sound must always belong to the question on screen. */
async function sound() {
  const dir = 'public/audio2/es/', one = readFileSync(dir + readdirSync(dir)[0])
  await Promise.all([['Spanish', 2], ['Russian', 1]].map(async ([lang, n]) => {
    const p = await page({ ...M, serviceWorkers: 'block' }); p.setDefaultTimeout(6000); await p.clock.install(); await p.route('**/audio2/**', r => r.fulfill({ contentType: 'audio/mpeg', body: one }))
    await p.addInitScript(() => { window.__now = null; window.__n = 0; HTMLMediaElement.prototype.play = function () { window.__now = this.src; window.__n++; return new Promise(() => {}) }; HTMLMediaElement.prototype.pause = function () { window.__now = null } })
    await p.reload(); await enter(p, lang)
    await p.evaluate(([k, n]) => { const d = JSON.parse(localStorage['fieldwork.v1']); d.by[k].lesson = n; d.by[k].unit = 2; localStorage['fieldwork.v1'] = JSON.stringify(d) }, [lang.slice(0, 2) === 'Sp' ? 'es' : 'ru', n]); await p.reload()
    await begin(p); const name = t => p.evaluate(t => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(t)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h.toString(16).padStart(8, '0') }, t)
    const bare = l => l.evaluate(e => { const c = e.querySelector('[lang]').cloneNode(true); c.querySelectorAll('.st').forEach(x => { x.textContent += '\u0301' }); return c.textContent })
    let meets = 0, answers = 0; const kinds = new Set()
    for (let i = 0; i < 150; i++) {
      await p.clock.runFor(300); const kind = await p.locator('main.ex').getAttribute('data-kind'), now = await p.evaluate(() => window.__now), fb = await p.locator('.feedback .line').count()
      if (!await p.locator('.feedback').count() && ['choose', 'build', 'say', 'match', 'note', 'talk'].includes(kind)) assert.equal(now, null, `${kind} opened with ${now} still playing`)
      kinds.add(kind); if (kind === 'meet') { assert(now.includes(await name(await bare(p.locator('.bubble .t')))), `meet plays ${now}`); meets++ }
      if (fb && ['choose', 'build', 'say', 'hear', 'dictate', 'drill'].includes(kind) && await p.locator('.feedback .line > .t').count()) { assert(now?.includes(await name(await bare(p.locator('.feedback .line > .t')))), `${kind} answer plays ${now}`); answers++ }
      await step(p, ms => p.clock.runFor(ms))
    }
    assert(meets > 3 && answers > 5, `${lang} ${meets} ${answers} ${[...kinds]}`); console.log('sound ok', lang, meets, answers, [...kinds].join(' ')); await p.context().close()
  }))
}
async function quiz() {
  const p = await page(M); p.setDefaultTimeout(6000); await p.locator('.choices button', { hasText: 'Russian' }).click(); await p.locator('.choices button', { hasText: 'Some' }).click()
  if (SHOTS) await p.screenshot({ animations: 'disabled', path: `${SHOTS}/quiz.png` })
  for (let i = 0; i < 20 && !await p.locator('.marks').count(); i++) await btn(p, 'I don’t know').click()
  await p.locator('h1', { hasText: 'Start from the beginning' }).waitFor(); await btn(p, 'Continue').click(); await p.getByRole('slider').waitFor()
  if (SHOTS) await p.screenshot({ animations: 'disabled', path: `${SHOTS}/goal.png` })
  console.log('quiz ok'); await p.context().close()
}
/** The AI picker, against a stand-in for the browser's own model. */
async function ai() {
  const c = await b.newContext({ baseURL: URL_, ...M }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(6000)
  await p.addInitScript(() => { window.LanguageModel = { availability: async o => (o.expectedInputs[0].languages.includes('ru') ? 'unavailable' : 'available'), create: async () => ({ destroy() {}, async *promptStreaming(t) { yield* t === 'stop' ? ['Good work.\nI went home | ', 'Fui a casa'] : ['Hola. ', '¿Qué tal?'] } }) } })
  await p.goto('/'); await enter(p, 'Spanish'); await p.goto('/#/practice'); assert(await p.getByRole('radio', { name: /No AI/ }).isChecked())
  await p.getByRole('radio', { name: /Browser/ }).check(); await btn(p, 'Begin the scene').click(); await p.getByText('Hola. ¿Qué tal?').waitFor()
  await p.getByLabel('Your line in Spanish').fill('bien'); await btn(p, 'Send').click(); await p.locator('.chat .user').waitFor(); await btn(p, 'End and correct me').click()
  await btn(p, 'Add 1 correction to my phrases').click(); await p.getByText('1 added').waitFor(); if (SHOTS) await p.screenshot({ animations: 'disabled', path: `${SHOTS}/ai.png`, fullPage: true })
  await p.getByLabel('Language').selectOption('ru'); assert(await p.getByRole('radio', { name: /Browser/ }).isDisabled())
  console.log('ai ok'); await c.close()
}
/** Outside an installed app there is only the install page, and progress goes along. */
async function gate() {
  const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', host = URL_.replace('127.0.0.1', 'app.localhost')
  const c = await b.newContext({ baseURL: host, userAgent: UA, ...M }); await c.grantPermissions(['clipboard-read', 'clipboard-write'])
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('/')
  await p.getByRole('heading', { name: 'Add Fieldwork to your Home Screen' }).waitFor(); assert.equal(await p.locator('.how li').count(), 4); assert.equal(await p.locator('.choices,.tabs').count(), 0); assert.equal(await p.getByText('Your progress comes along').count(), 0); if (SHOTS) await p.screenshot({ path: `${SHOTS}/gate.png` })
  const seed = { v: 1, set: { lang: 'fr', ready: true, goal: 3 }, by: { fr: { unit: 7 } }, log: [{ at: Date.now(), lang: 'fr', s: 'drill', sec: 600 }] }
  await p.evaluate(s => localStorage.setItem('fieldwork.v1', JSON.stringify(s)), seed); await p.reload(); await p.getByText('Your progress comes along').waitFor(); await p.waitForFunction(() => document.cookie.includes('fw0=')); if (SHOTS) await p.screenshot({ path: `${SHOTS}/gate-mine.png`, fullPage: true })
  await btn(p, 'Copy my progress').click(); await p.getByText('Progress copied.').waitFor()
  const jar = await c.cookies(), text = await p.evaluate(() => navigator.clipboard.readText()); assert.match(text, /^FIELDWORK1\./)
  const app = async (cookies, then) => { const a = await b.newContext({ baseURL: host, userAgent: UA, ...M }); await a.grantPermissions(['clipboard-read', 'clipboard-write']); await a.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true })); await a.addCookies(cookies); const q = await a.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.goto('/'); await then(q); const d = await q.evaluate(() => JSON.parse(localStorage['fieldwork.v1'])); assert.equal(d.by.fr.unit, 7); assert.equal(d.set.lang, 'fr'); assert.equal(d.log.length, 1); assert.equal(await q.evaluate(() => document.cookie.includes('fw0=')), false); await a.close() }
  await app(jar, q => q.getByRole('button', { name: /Next lesson/ }).waitFor())
  await app([], async q => { await q.evaluate(t => navigator.clipboard.writeText(t), text); await btn(q, 'I already started in the browser').click(); await q.getByRole('button', { name: /Next lesson/ }).waitFor() })
  await c.close(); console.log('gate ok')
}
/** Downloads the speech model in the app, then talks to a scenario through a fake microphone that plays a recording. */
async function hear() {
  const course = JSON.parse(readFileSync('src/data/course.json', 'utf8')), hash = t => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(t)) h = Math.imul(h ^ b, 0x01000193) >>> 0; return h.toString(16).padStart(8, '0') }
  for (const [lang, l, want] of [['Spanish', 'es', /alex/i], ['Russian', 'ru', /алекс/i]]) {
    const line = course[0].items[1][l], wav = `/tmp/mic-${l}.wav`
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `public/audio2/${l}/${hash(line)}-1.mp3`, '-af', 'adelay=900,apad=pad_dur=3', '-ar', '48000', '-ac', '1', wav])
    const own = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] })
    const c = await own.newContext({ baseURL: URL_, permissions: ['microphone'], ...M }), p = await c.newPage(); p.setDefaultTimeout(30000); p.on('pageerror', e => errs.push(e.message)); await p.goto('/'); await enter(p, lang)
    await p.goto('/#/you'); await btn(p, 'Download it').click(); await p.getByText(/speech model for .* is on this device/).waitFor()
    await p.goto('/#/practice'); await p.locator('.scenes button').first().click(); if (SHOTS) await p.screenshot({ path: `${SHOTS}/scene-intro-${l}.png` }); await btn(p, 'Start talking').click()
    await p.locator('.hearing[data-state=on]').waitFor(); await p.waitForTimeout(700); if (SHOTS) await p.screenshot({ path: `${SHOTS}/scene-on-${l}.png` })
    await p.locator('.chat .user').first().waitFor(); assert.match(await p.locator('.chat .user').first().innerText(), want); assert.equal(await p.locator('.chat .user').first().getAttribute('data-ok'), 'true')
    await p.locator('main[data-turn="1"]').waitFor() // it understood, and the conversation moved on
    await p.locator('.chat .user[data-ok=false]').first().waitFor(); if (SHOTS) await p.screenshot({ path: `${SHOTS}/scene-lost-${l}.png` }) // the same words again are the wrong answer here
    console.log('hear ok', lang, (await p.locator('.chat .user').first().innerText()).split('\n')[0]); await own.close()
  }
}
/** A whole scenario by typing, which passes the unit. */
async function scene() {
  const S = JSON.parse(readFileSync('src/data/scenes.json', 'utf8'))[0], p = await page(M); p.setDefaultTimeout(9000); await enter(p, 'French')
  await p.evaluate(() => { const k = 'fieldwork.v1', d = JSON.parse(localStorage.getItem(k)); d.set.input = 'type'; localStorage.setItem(k, JSON.stringify(d)) }); await p.reload()
  await btn(p, /^Scenario: .*Pass unit 1/).click(); await btn(p, 'Start talking').click()
  for (let i = 0; i < S.turns.length; i++) { const box = p.locator(`main[data-turn="${i}"]:not([data-busy])`); await box.waitFor({ timeout: 20000 }); if (!i) { await p.locator('.dock input').fill('le chat est noir'); await btn(p, 'Say it').click(); await p.locator('.chat .user[data-ok=false]').waitFor(); await p.locator('.chat .assistant').nth(1).waitFor(); await box.waitFor({ timeout: 20000 }) } await p.locator('.dock input').fill(S.turns[i].a.at(-1).fr.at(-1)); await btn(p, 'Say it').click() }
  await p.getByText('They understood you').waitFor({ timeout: 20000 }); if (SHOTS) await p.screenshot({ path: `${SHOTS}/scene-end.png` })
  await btn(p, /Pass unit 1/).click(); await p.locator('.stretch', { hasText: 'Unit 2' }).locator('[data-now]').waitFor(); if (SHOTS) await p.screenshot({ path: `${SHOTS}/path-2.png` })
  await p.goto('/#/practice'); if (SHOTS) await p.screenshot({ path: `${SHOTS}/practice.png`, fullPage: true }); await btn(p, 'Start the mix').click(); await p.locator('.lesson .ex').waitFor(); console.log('scene ok'); await p.context().close()
}
const all = { gate, hear, scene, whole, kinds, sound, ai, quiz, typed, offline, Spanish: () => walk('Spanish'), French: () => walk('French'), Russian: () => walk('Russian') }, only = process.argv.slice(2)
const r = await Promise.allSettled(Object.entries(all).filter(([k]) => !only.length || only.includes(k)).map(([, f]) => f()))
await b.close()
for (const x of r) if (x.status === 'rejected') errs.push(x.reason.message.slice(0, 600))
if (errs.length) { console.log([...new Set(errs)].join('\n')); process.exit(1) }
console.log('all browser checks passed')
