/* Accounts, sync rules and friends, against real Postgres. */
import assert from 'node:assert/strict'
import { start } from './standin.mjs'
const P = 54398, S = await start(P, process.env.PG), O = S.url
const call = async (path, b, t, ip) => { const r = await fetch(O + path, { method: 'POST', headers: { authorization: `Bearer ${t ?? 'anon'}`, ...(ip && { 'x-test-ip': ip }) }, body: JSON.stringify(b) }); return [r.status, await r.json().catch(() => null)] }
const acct = (b, ip, t) => call('/functions/v1/account', b, t, ip), rpc = async (f, b, t) => { const [s, j] = await call(`/rest/v1/rpc/${f}`, b, t); assert.equal(s, 200, `${f}: ${JSON.stringify(j)}`); return j }
const login = async (n, p) => (await call('/auth/v1/token?grant_type=password', { email: `${n}@users.fieldwork.invalid`, password: p }))[1].access_token
const day = k => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10)
try {
  const [s, j] = await acct({ do: 'join', username: 'Ana_1', password: 'password1' }, 'a'); assert.equal(s, 200); assert.match(j.code, /^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/)
  assert.equal((await acct({ do: 'join', username: 'ana_1', password: 'password1' }, 'b'))[0], 409)
  for (const [u, p] of [['a', 'password1'], ['bad name', 'password1'], ['okname', 'short']]) assert.equal((await acct({ do: 'join', username: u, password: p }, 'c'))[0], 400)
  for (const n of ['ben', 'cleo', 'dan', 'eve1', 'fay']) assert.equal((await acct({ do: 'join', username: n, password: 'password1' }, 'd'))[0], 200)
  assert.equal((await acct({ do: 'join', username: 'gus', password: 'password1' }, 'd'))[0], 429)
  const ana = await login('ana_1', 'password1'), ben = await login('ben', 'password1'), cleo = await login('cleo', 'password1')

  // Nobody reaches a table or a server function directly, and signed-out calls fail.
  for (const t of [undefined, ana]) for (const f of ['srv_recover', 'srv_due', 'srv_config']) assert.notEqual((await call(`/rest/v1/rpc/${f}`, { srv_recover: { name: 'ben', old: '', new: '' }, srv_due: {}, srv_config: { key: 'cron' } }[f], t))[0], 200)
  assert.notEqual((await call('/rest/v1/rpc/load', {}))[0], 200)
  await assert.rejects(S.db.query('begin; set local role authenticated; select * from private.saves').finally(() => S.db.query('rollback')))

  const meta = { lang: 'fr', unit: 3, goal: 2, streak: 4, streak_day: day(0) }
  assert.deepEqual(await rpc('load', {}, ana), { username: 'ana_1', data: null, rev: 0 })
  assert.equal(await rpc('save', { data: { v: 1 }, rev: 0, ...meta, days: [{ day: day(0), lessons: 2 }, { day: '2020-01-01', lessons: 9 }] }, ana), 1)
  assert.equal(await rpc('save', { data: { v: 2 }, rev: 0, ...meta, days: [] }, ana), null); assert.equal(await rpc('save', { data: { v: 3 }, rev: 1, ...meta, days: [] }, ana), 2)
  assert.equal(await rpc('save', { data: { v: 4 }, rev: 1, ...meta, days: [] }, ana), null); assert.deepEqual((await rpc('load', {}, ana)).data, { v: 3 }); assert.equal((await rpc('load', {}, ben)).data, null)

  assert.equal(await rpc('befriend', { name: 'nobody' }, ana), 'unknown'); assert.equal(await rpc('befriend', { name: 'ana_1' }, ana), 'self')
  await rpc('push_on', { endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a', tz: 'Nowhere/Bad', at: '00:00', social: true }, ben)
  assert.equal(await rpc('befriend', { name: '@Ben' }, ana), 'asked'); assert.equal(await rpc('befriend', { name: 'ben' }, ana), 'already')
  let c = await rpc('circle', { today: day(0) }, ben); assert.deepEqual(c.asks, ['ana_1']); assert.equal(c.board.length, 1); assert.equal(await rpc('cheer', { name: 'ana_1' }, ben), false)
  assert.equal(await rpc('befriend', { name: 'ana_1' }, ben), 'friends'); assert.equal(await rpc('cheer', { name: 'ana_1' }, ben), true); assert.equal(await rpc('cheer', { name: 'ana_1' }, ben), false)
  c = await rpc('circle', { today: day(0) }, ana); assert.deepEqual(c.cheers, ['ben']); assert.deepEqual(c.board.map(x => [x.username, x.lessons, x.you, x.streak]), [['ana_1', 2, true, 4], ['ben', 0, false, 0]]); assert.deepEqual((await rpc('circle', { today: day(0) }, ana)).cheers, [])
  assert.deepEqual((await rpc('circle', { today: day(0) }, cleo)).board.map(x => x.username), ['cleo'])
  const due = (await S.db.query('select public.srv_due() as r')).rows[0].r; assert(due.some(x => x.body === 'ana_1 wants to be friends.'))
  await S.db.query("update private.push set at = (now() at time zone 'UTC')::time - interval '1 minute', last_day = null where now() at time zone 'UTC' > date_trunc('day', now() at time zone 'UTC') + interval '2 minutes'")
  const d2 = (await S.db.query('select public.srv_due() as r')).rows[0].r; assert.deepEqual(d2.map(x => x.tag), ['daily']); assert.equal((await S.db.query('select public.srv_due() as r')).rows[0].r.length, 0)
  await rpc('unfriend', { name: 'ben' }, ana); assert.equal((await rpc('circle', { today: day(0) }, ben)).board.length, 1)

  assert.equal((await acct({ do: 'recover', username: 'ana_1', code: 'AAAAA', password: 'newpassword' }, 'e'))[0], 403)
  const [rs, rj] = await acct({ do: 'recover', username: 'ana_1', code: j.code.toLowerCase(), password: 'newpassword' }, 'e'); assert.equal(rs, 200); assert.notEqual(rj.code, j.code); assert.equal(await login('ana_1', 'password1'), undefined); assert(await login('ana_1', 'newpassword'))
  assert.equal((await acct({ do: 'recover', username: 'ana_1', code: j.code, password: 'newpassword' }, 'e'))[0], 403)
  assert.equal((await acct({ do: 'delete' }, 'f'))[0], 401); assert.equal((await acct({ do: 'delete' }, 'f', ana))[0], 200); assert.equal((await S.db.query("select count(*)::int as n from private.saves")).rows[0].n, 0)
  console.log('accounts: all checks passed')
} finally { await S.stop() }
