/* Accounts and friends in a real browser, against the stand-in. See test.sh. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { start } from './standin.mjs'
const S = await start(54396, process.env.PG), U = process.env.URL ?? 'http://127.0.0.1:4174', SHOTS = process.env.SHOTS
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = []
const dev = async (path = '/') => { const c = await b.newContext({ baseURL: U, viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true }), p = await c.newPage(); p.setDefaultTimeout(7000); p.on('pageerror', e => errs.push(e.message)); await p.goto(path); return p }
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }).first(), shot = (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true })
const fill = async (p, n, w) => { await p.getByLabel('Username').fill(n); await p.getByLabel('Password', { exact: true }).fill(w) }
const wide = async (p, n) => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' overflows')
try {
  const a = await dev(); for (const t of ['French', 'None']) await a.locator('.choices button', { hasText: t }).click(); await btn(a, 'Continue').click(); await a.locator('.choices button', { hasText: 'Without AI' }).click()
  await a.evaluate(() => { const d = JSON.parse(localStorage['fieldwork.v1']); d.by.fr.lesson = 3; d.by.fr.start = Date.now(); d.by.fr.done = [0, 1, 2].map(n => ({ at: Date.now() - n * 1000, unit: 1, n, sec: 600 })); localStorage['fieldwork.v1'] = JSON.stringify(d) }); await a.reload()
  await a.goto('/#/you'); await shot(a, 'join'); await fill(a, 'Ana_1', 'password1'); await a.locator('form .main').click()
  const code = await a.locator('.code').innerText(); await shot(a, 'code'); await btn(a, 'I’ve saved it').click(); await a.getByText('Saved to your account').waitFor(); await wide(a, 'profile'); await shot(a, 'profile')

  const a2 = await dev(); await btn(a2, 'I have an account').click(); await btn(a2, 'Sign in').click(); await fill(a2, 'ana_1', 'wrongpass'); await a2.locator('form .main').click(); await a2.getByText('don’t match').waitFor()
  await a2.getByLabel('Password', { exact: true }).fill('password1'); await a2.locator('form .main').click(); await a2.getByRole('button', { name: /Get something done. Next lesson/ }).waitFor(); await a2.getByRole('button', { name: 'Language: French' }).waitFor()
  // Work on the second device reaches the first.
  await a2.evaluate(() => { const d = JSON.parse(localStorage['fieldwork.v1']); d.by.fr.done.push({ at: Date.now(), unit: 1, n: 3, sec: 600 }); d.by.fr.lesson = 4; d.by.fr.moved = Date.now(); localStorage['fieldwork.v1'] = JSON.stringify(d) }); await a2.reload(); await a2.waitForTimeout(1500)
  await a.reload(); await a.goto('/#/learn'); await a.getByRole('button', { name: /Follow the story. Next lesson/ }).waitFor()

  const ben = await dev('/?add=ana_1'); await ben.getByLabel('Username').waitFor(); await fill(ben, 'ben', 'password2'); await ben.locator('form .main').click(); await btn(ben, 'I’ve saved it').click(); await ben.locator('.choices button', { hasText: 'Spanish' }).click(); await ben.locator('.choices button', { hasText: 'None' }).click(); await btn(ben, 'Continue').click(); await ben.locator('.choices button', { hasText: 'Without AI' }).click()
  await ben.goto('/#/friends'); assert.equal(await ben.getByPlaceholder('Username').inputValue(), 'ana_1'); await btn(ben, 'Add friend').click(); await ben.getByText('Asked.').waitFor()
  await a.goto('/#/goals'); await a.reload(); await a.getByText('ben wants to be friends').click(); await btn(a, 'Accept').click(); await a.locator('.board').getByText('ben').waitFor(); await btn(a, 'Cheer').click(); await btn(a, 'Cheered').waitFor(); await wide(a, 'friends'); await shot(a, 'friends')
  await ben.reload(); await ben.getByText('ana_1 cheered you on.').waitFor(); assert.match(await ben.locator('.board li').first().innerText(), /ana_1[\s\S]*4/)
  await ben.goto('/#/goals'); await ben.locator('.board').waitFor(); await shot(ben, 'today-friends')

  await a.goto('/#/you'); await btn(a, 'Sign out').click(); await a.getByText('Which language?').waitFor(); assert.equal(await a.evaluate(() => JSON.parse(localStorage['fieldwork.v1']).by.fr.done.length), 0)
  await btn(a, 'I have an account').click(); await btn(a, 'Sign in').click(); await btn(a, 'Forgot your password?').click(); await a.getByLabel('Username').fill('ana_1'); await a.getByLabel('Recovery code').fill(code); await a.getByLabel('New password').fill('password3'); await a.locator('form .main').click(); assert.notEqual(await a.locator('.code').innerText(), code); await btn(a, 'I’ve saved it').click(); await a.getByText('Saved to your account').waitFor(); await a.goto('/#/learn'); await a.getByRole('button', { name: /Follow the story. Next lesson/ }).waitFor()
  // Erasing on one device isn't undone by the saved copy.
  await a.goto('/#/you'); await btn(a, 'Erase progress').click(); await btn(a, 'Erase everything now').click(); await a.getByText('Which language?').waitFor(); await a.waitForTimeout(300); await a.reload(); await a.waitForTimeout(1500); await a.getByText('Which language?').waitFor()
  assert.deepEqual(errs, []); console.log('accounts in the browser: all checks passed')
} catch (e) { console.log(errs, e.message.slice(0, 700)); for (const [i, c] of b.contexts().entries()) await c.pages()[0].screenshot({ path: `/tmp/fail${i}.png` }); process.exitCode = 1 } finally { await b.close(); await S.stop() }
