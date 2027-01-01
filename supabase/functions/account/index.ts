// Sign-up, recovery and deletion. Accounts are a username and a password: no email is asked for or stored,
// so a one-time recovery code takes the place of a reset link.
declare const Deno: any
const env = (k: string) => Deno.env.get(k) ?? ''
const URL_ = env('SUPABASE_URL'), KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const svc = { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'POST' }
const out = (status: number, o: unknown) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } })
const rpc = async (f: string, a: unknown) => { const r = await fetch(`${URL_}/rest/v1/rpc/${f}`, { method: 'POST', headers: svc, body: JSON.stringify(a) }); if (!r.ok) throw new Error(`${f} ${r.status}`); const t = await r.text(); return t ? JSON.parse(t) : null }
const admin = (path: string, method: string, body?: unknown) => fetch(`${URL_}/auth/v1/admin/users${path}`, { method, headers: svc, body: body ? JSON.stringify(body) : undefined })
export const mail = (name: string) => `${name}@users.fieldwork.invalid`
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('')
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () => [...crypto.getRandomValues(new Uint8Array(20))].map((x, i) => (i && i % 5 === 0 ? '-' : '') + ABC[x % 32]).join('')
const plain = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return out(405, { error: 'POST only.' })
  try {
    const b = await req.json().catch(() => ({})), ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'none'
    const name = String(b.username ?? '').trim().toLowerCase(), pass = String(b.password ?? '')
    if (b.do === 'delete') {
      const who = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY, authorization: req.headers.get('authorization') ?? '' } })
      if (!who.ok) return out(401, { error: 'Sign in again first.' })
      const r = await admin(`/${(await who.json()).id}`, 'DELETE')
      return r.ok ? out(200, {}) : out(502, { error: 'The account could not be deleted. Try again.' })
    }
    if (!/^[a-z0-9_]{3,20}$/.test(name)) return out(400, { error: 'Usernames are 3 to 20 letters, numbers or underscores.' })
    if (pass.length < 8 || pass.length > 72) return out(400, { error: 'Use a password of 8 to 72 characters.' })
    const key = await sha(`ip:${ip}`)
    if (b.do === 'join') {
      if (await rpc('srv_taken', { name })) return out(409, { error: 'That username is taken.' })
      if (!await rpc('srv_try', { who: `join:${key}`, most: 5, mins: 60 })) return out(429, { error: 'Too many new accounts from this connection. Try again in an hour.' })
      const r = await admin('', 'POST', { email: mail(name), password: pass, email_confirm: true })
      if (!r.ok) { const j = await r.json().catch(() => ({})); return r.status === 422 && /exist|regist/i.test(JSON.stringify(j)) ? out(409, { error: 'That username is taken.' }) : out(400, { error: /password/i.test(JSON.stringify(j)) ? 'Choose a stronger password.' : 'The account could not be created. Try again.' }) }
      const id = (await r.json()).id, c = code()
      try { await rpc('srv_join', { u: id, name, hash: await sha(plain(c)) }) } catch (e) { await admin(`/${id}`, 'DELETE'); throw e }
      return out(200, { code: c })
    }
    if (b.do === 'recover') {
      if (!await rpc('srv_try', { who: `rec:${key}`, most: 10, mins: 60 }) || !await rpc('srv_try', { who: `rec:${name}`, most: 20, mins: 60 })) return out(429, { error: 'Too many tries. Wait an hour.' })
      const c = code(), id = await rpc('srv_recover', { name, old: await sha(plain(String(b.code ?? ''))), new: await sha(plain(c)) })
      if (!id) return out(403, { error: 'That username and code don’t match.' })
      const r = await admin(`/${id}`, 'PUT', { password: pass })
      if (!r.ok) return out(400, { error: 'The password could not be changed. Your new recovery code is below; try again with it.', code: c })
      return out(200, { code: c })
    }
    return out(400, { error: 'Unknown request.' })
  } catch (e) { console.error(e); return out(500, { error: 'Something went wrong on our side. Try again.' }) }
}
if (typeof Deno !== 'undefined' && Deno.serve) Deno.serve(handle)
