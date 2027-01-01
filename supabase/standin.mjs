/* A small stand-in for a Supabase project: real Postgres and the real migration, with just enough of the
   auth, rest and functions endpoints to run the app against. For tests only. Needs PG (a connection string to an empty database). */
import { createServer } from 'node:http'
import { randomUUID, scryptSync } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import pg from 'pg'
export async function start(port, conn) {
  const db = new pg.Pool({ connectionString: conn, max: 8 }), O = `http://127.0.0.1:${port}`, SVC = 'service-key', hash = p => scryptSync(p, 'x', 16).toString('hex')
  await db.query(`create schema auth; create table auth.users (id uuid primary key, email text unique, pw text);
    do $$ begin create role anon; exception when duplicate_object then null; end $$; do $$ begin create role authenticated; exception when duplicate_object then null; end $$; do $$ begin create role service_role; exception when duplicate_object then null; end $$;
    create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('request.uid', true), '')::uuid $f$; grant usage on schema auth, public to anon, authenticated, service_role;`)
  await db.query(await readFile(new URL('./migrations/20270101000000_accounts.sql', import.meta.url), 'utf8'))
  globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: O, SUPABASE_SERVICE_ROLE_KEY: SVC })[k] } }
  const { handle } = await import('./functions/account/index.ts')
  const access = new Map(), refresh = new Map(), grant = id => { const a = randomUUID(), r = randomUUID(); access.set(a, id); refresh.set(r, id); return { access_token: a, refresh_token: r, expires_in: 3600 } }
  const srv = createServer(async (q, s) => {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }, out = (c, o) => { s.writeHead(c, H); s.end(c === 204 ? undefined : JSON.stringify(o ?? null)) }
    if (q.method === 'OPTIONS') return out(204)
    let t = ''; for await (const c of q) t += c
    const b = t ? JSON.parse(t) : {}, u = new URL(q.url, O), tok = (q.headers.authorization ?? '').slice(7), svc = tok === SVC, uid = access.get(tok), one = async (x, v) => (await db.query(x, v)).rows[0]
    try {
      if (u.pathname === '/functions/v1/account') { const r = await handle(new Request(O + q.url, { method: 'POST', headers: { authorization: q.headers.authorization ?? '', 'x-forwarded-for': q.headers['x-test-ip'] ?? '1.1.1.1' }, body: t })); return out(r.status, await r.json()) }
      if (u.pathname === '/auth/v1/token') {
        if (u.searchParams.get('grant_type') === 'refresh_token') { const id = refresh.get(b.refresh_token); refresh.delete(b.refresh_token); return id ? out(200, grant(id)) : out(400, { error_code: 'refresh_token_not_found' }) }
        const r = await one('select id from auth.users where email = $1 and pw = $2', [b.email, hash(b.password)]); return r ? out(200, grant(r.id)) : out(400, { error_code: 'invalid_credentials' })
      }
      if (u.pathname === '/auth/v1/logout') { access.delete(tok); return out(204) }
      if (u.pathname === '/auth/v1/user') return uid ? out(200, { id: uid }) : out(401, {})
      if (u.pathname.startsWith('/auth/v1/admin/users')) {
        if (!svc) return out(401, {}); const id = u.pathname.split('/')[5]
        if (q.method === 'POST') { const n = randomUUID(); await db.query('insert into auth.users values ($1, $2, $3)', [n, b.email, hash(b.password)]); return out(200, { id: n }) }
        if (q.method === 'PUT') { await db.query('update auth.users set pw = $2 where id = $1', [id, hash(b.password)]); return out(200, { id }) }
        await db.query('delete from auth.users where id = $1', [id]); return out(200, {})
      }
      if (u.pathname.startsWith('/rest/v1/rpc/')) {
        const f = u.pathname.split('/')[4]; if (!/^\w+$/.test(f)) return out(404, {}); const c = await db.connect()
        try {
          await c.query('begin'); await c.query(`set local role ${svc ? 'service_role' : uid ? 'authenticated' : 'anon'}`); await c.query('select set_config($1, $2, true)', ['request.uid', uid ?? ''])
          const k = Object.keys(b), r = await c.query(`select to_json(public.${f}(${k.map((x, i) => `"${x}" := $${i + 1}`).join(', ')})) as r`, k.map(x => (b[x] !== null && typeof b[x] === 'object' ? JSON.stringify(b[x]) : b[x])))
          await c.query('commit'); return out(200, r.rows[0].r)
        } catch (e) { await c.query('rollback'); return out(e.code === '42501' ? 403 : 400, { code: e.code, message: e.message }) } finally { c.release() }
      }
      out(404, {})
    } catch (e) { out(500, { message: e.message }) }
  })
  await new Promise(r => srv.listen(port, '127.0.0.1', r))
  return { url: O, db, stop: async () => { srv.close(); srv.closeAllConnections(); await db.end() } }
}
if (process.argv[1] === new URL(import.meta.url).pathname) { await start(Number(process.env.PORT ?? 54399), process.env.PG); console.log('ready') }
