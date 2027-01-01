/* Serves the built app on 127.0.0.1 and lets it talk to OpenAI on your ChatGPT plan.
   Follows https://developers.openai.com/siwc/token-sharing-open-source (preview, for open-source and locally hosted apps).
   Tokens stay in ~/.fieldwork/chatgpt.json, readable only by you. The browser never receives them. */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const ISS = process.env.FIELDWORK_ISSUER ?? 'https://auth.openai.com', API = process.env.FIELDWORK_API ?? 'https://api.openai.com/v1', RES = 'https://api.openai.com/v1'
const DIR = process.env.FIELDWORK_HOME ?? join(homedir(), '.fieldwork'), FILE = join(DIR, 'chatgpt.json')
const PORT = Number(process.env.PORT ?? 1455), ORIGIN = `http://127.0.0.1:${PORT}`, BACK = `${ORIGIN}/auth/callback`
// The second address is the first one the app had. Copies installed from it still run there.
const SITES = process.env.FIELDWORK_SITE ? [process.env.FIELDWORK_SITE] : ['https://fieldwork.alexbobo.com', 'https://fieldwork-pink-alpha.vercel.app']
const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
const NEED = 'chatgpt.tokens.use.direct', SCOPE = `openid profile email offline_access resource.invoke ${NEED}`
const b64 = b => b.toString('base64url')

let saved = {}
try { saved = JSON.parse(await readFile(FILE, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') console.warn('Could not read', FILE, '- starting signed out.') }
async function save(next) {
  saved = next
  await mkdir(DIR, { recursive: true, mode: 0o700 })
  await writeFile(FILE + '.tmp', JSON.stringify(saved), { mode: 0o600 }); await chmod(FILE + '.tmp', 0o600); await rename(FILE + '.tmp', FILE)
}
if (!saved.host) await save({ ...saved, host: `urn:uuid:${randomUUID()}` })

let meta
const discover = async () => (meta ??= await fetch(`${ISS}/.well-known/openid-configuration`).then(r => { if (!r.ok) throw new Error('OpenAI sign-in is unavailable.'); return r.json() }))
let keys
async function verify(idToken, clientId, nonce) {
  keys ??= createRemoteJWKSet(new URL((await discover()).jwks_uri))
  const { payload } = await jwtVerify(idToken, keys, { issuer: ISS, audience: clientId })
  if (payload.nonce !== nonce) throw new Error('Sign-in did not match this request.')
  return payload
}
async function token(params) {
  const r = await fetch(`${ISS}/api/accounts/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...params, resource: RES }) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error('OpenAI did not accept the sign-in.'), { code: j.error })
  return j
}
const pending = new Map()
function authUrl() {
  const state = b64(randomBytes(24)), nonce = b64(randomBytes(24)), verifier = b64(randomBytes(48)), known = saved.clientId
  pending.clear(); pending.set(state, { nonce, verifier, known, at: Date.now() })
  const q = { response_type: 'code', client_id: known ?? 'dynamic_agent_client', redirect_uri: BACK, scope: SCOPE, resource: RES, state, nonce, code_challenge: b64(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', ext_agent_host_id: saved.host }
  if (!known) q.agent_name_hint = 'Fieldwork'
  return `${ISS}/api/accounts/authorize?${new URLSearchParams(q)}`
}
async function callback(q) {
  const p = pending.get(q.get('state')); pending.delete(q.get('state'))
  if (!p || Date.now() - p.at > 600_000) throw new Error('This sign-in link has expired. Start again from the app.')
  if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'You declined, so nothing was connected.' : 'OpenAI reported a problem with the sign-in.')
  const clientId = p.known ?? q.get('client_id')
  if (!clientId || clientId === 'dynamic_agent_client' || (p.known && q.get('client_id') && q.get('client_id') !== p.known)) throw new Error('OpenAI returned an unexpected app ID.')
  const t = await token({ grant_type: 'authorization_code', client_id: clientId, code: q.get('code') ?? '', code_verifier: p.verifier, redirect_uri: BACK })
  const who = await verify(t.id_token, clientId, p.nonce)
  if (!String(t.scope ?? '').split(' ').includes(NEED)) { await save({ ...saved, clientId }); throw new Error('You signed in, but didn’t allow use of your ChatGPT plan. Start again and allow it.') }
  await save({ host: saved.host, clientId, sub: who.sub, name: who.name ?? who.email, access: t.access_token, refresh: t.refresh_token, exp: Date.now() + t.expires_in * 1000 })
}
let refreshing
/** One refresh at a time, because each one replaces the refresh token. */
async function access() {
  if (!saved.access) throw new Error('Sign in with ChatGPT first.')
  if (Date.now() < saved.exp - 60_000) return saved.access
  refreshing ??= (async () => {
    try { const t = await token({ grant_type: 'refresh_token', client_id: saved.clientId, refresh_token: saved.refresh ?? '' }); await save({ ...saved, access: t.access_token, refresh: t.refresh_token ?? saved.refresh, exp: Date.now() + t.expires_in * 1000 }) }
    catch (e) { if (e.code === 'invalid_grant') { await save({ host: saved.host, clientId: saved.clientId }); throw new Error('Your ChatGPT sign-in has expired. Sign in again.') } throw e }
  })().finally(() => { refreshing = null })
  await refreshing; return saved.access
}
let model
async function pickModel(tok) {
  if (process.env.FIELDWORK_MODEL) return process.env.FIELDWORK_MODEL
  if (model) return model
  const r = await fetch(`${API}/models`, { headers: { authorization: `Bearer ${tok}` } })
  if (!r.ok) throw new Error('Could not list the models on your plan.')
  const j = await r.json(), m = (j.models ?? j.data ?? []).filter(x => x.visibility === 'list' || x.visibility === undefined)
  model = m[0]?.slug ?? m[0]?.id
  if (!model) throw new Error('Your ChatGPT plan offers no models to this app.')
  return model
}
const LIMIT = { subscription_sharing_usage_limit_exceeded: 'You have reached your ChatGPT plan’s usage limit. Manage usage in ChatGPT settings.', subscription_sharing_usage_unavailable: 'Your ChatGPT plan can’t be used here right now.' }
async function chat(body, res, signal) {
  const ok = Array.isArray(body?.input) && body.input.length <= 200 && body.input.every(m => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string' && m.content.length < 8000) && typeof body.instructions === 'string' && body.instructions.length < 8000
  if (!ok) return json(res, 400, { error: 'That message could not be sent.' })
  if (body.via === 'codex') return codexChat(body, res, signal)
  if (Object.hasOwn(AT, body.via ?? '')) return compat(body.via, body, res, signal)
  const tok = await access()
  const r = await fetch(`${API}/responses`, { method: 'POST', signal, headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: await pickModel(tok), instructions: body.instructions, input: body.input.map(({ role, content }) => ({ role, content })), store: false, stream: true }) })
  if (!r.ok) { const e = await r.json().catch(() => null); throw new Error(LIMIT[e?.error?.code] ?? `OpenAI could not reply (${r.status}).`) }
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' })
  const put = o => res.write(JSON.stringify(o) + '\n'), dec = new TextDecoder(); let buf = '', done = false
  for await (const c of r.body) {
    buf += dec.decode(c, { stream: true }); const ev = buf.split(/\r?\n\r?\n/); buf = ev.pop()
    for (const x of ev) {
      const d = x.split(/\r?\n/).filter(y => y.startsWith('data:')).map(y => y.slice(5).trim()).join('\n'); if (!d || d === '[DONE]') continue
      const e = JSON.parse(d)
      if (e.type === 'response.output_text.delta') put({ t: e.delta })
      else if (e.type === 'response.completed') done = true
      else if (['response.failed', 'response.incomplete', 'error'].includes(e.type)) { put({ error: LIMIT[e.response?.error?.code ?? e.code] ?? 'The reply stopped early. Try again.' }); done = true }
    }
  }
  if (!done) put({ error: 'The connection dropped. Try again.' })
  res.end()
}

/* ---- other models on this computer ---- */
const AT = { apple: process.env.FIELDWORK_APPLE ?? 'http://127.0.0.1:1976/v1', ollama: process.env.FIELDWORK_OLLAMA ?? 'http://127.0.0.1:11434/v1', lmstudio: process.env.FIELDWORK_LMSTUDIO ?? 'http://127.0.0.1:1234/v1' }
const list = async at => { try { const r = await fetch(`${at}/models`, { signal: AbortSignal.timeout(900) }); return r.ok ? ((await r.json()).data ?? []).map(m => String(m.id)).filter(x => !/embed/i.test(x)) : [] } catch { return [] } }
/** fm serve may not list its models, so any answer on its port counts. */
const up = async at => { try { await fetch(`${at}/models`, { signal: AbortSignal.timeout(900) }); return true } catch { return false } }
async function compat(via, body, res, signal) {
  const m = via === 'apple' ? 'system' : (await list(AT[via]))[0]
  if (!m) throw new Error('That model isn’t running.')
  const r = await fetch(`${AT[via]}/chat/completions`, { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: m, stream: true, messages: [{ role: 'system', content: body.instructions }, ...body.input.map(({ role, content }) => ({ role, content }))] }) })
  if (!r.ok) throw new Error(`The model could not reply (${r.status}).`)
  res.writeHead(200, NDJSON); const dec = new TextDecoder(); let buf = ''
  const take = x => { if (!x.startsWith('data:')) return; const d = x.slice(5).trim(); if (!d || d === '[DONE]') return; const j = JSON.parse(d), t = j.choices?.[0]?.delta?.content; if (j.error) res.write(JSON.stringify({ error: 'The model stopped early. Try again.' }) + '\n'); else if (t) res.write(JSON.stringify({ t }) + '\n') }
  for await (const c of r.body) { buf += dec.decode(c, { stream: true }); const ls = buf.split(/\r?\n/); buf = ls.pop(); ls.forEach(take) }
  take(buf); res.end()
}

/* ---- Codex, through its app server. It holds its own sign-in; this never reads it. ---- */
const CODEX = process.env.FIELDWORK_CODEX ?? [...(process.env.PATH ?? '').split(':').map(d => join(d, 'codex')), '/opt/homebrew/bin/codex', '/usr/local/bin/codex', '/Applications/Codex.app/Contents/Resources/codex', '/Applications/ChatGPT.app/Contents/Resources/codex'].find(f => existsSync(f))
let cx
function codex() {
  if (!CODEX) throw new Error('Codex isn’t installed on this computer.')
  if (cx) return cx
  const p = spawn(CODEX, ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'] }), wait = new Map(), on = new Set(); let id = 0, buf = ''
  const gone = () => { if (cx?.p === p) cx = undefined; for (const w of wait.values()) w.no(new Error('Codex stopped. Try again.')); wait.clear(); for (const f of on) f({ method: 'gone' }) }
  p.on('error', gone); p.on('exit', gone); p.stdin.on('error', () => {})
  const put = o => p.stdin.write(JSON.stringify(o) + '\n')
  p.stdout.setEncoding('utf8'); p.stdout.on('data', d => {
    buf += d; const ls = buf.split('\n'); buf = ls.pop()
    for (const x of ls) { let m; try { m = JSON.parse(x) } catch { continue }
      if (m.method && m.id !== undefined) put({ id: m.id, error: { code: -32601, message: 'Fieldwork only allows conversation.' } }) // never approve a command
      else if (m.method) for (const f of on) f(m)
      else { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w.no(new Error(m.error.message)) : w.ok(m.result) } }
  })
  const call = (method, params) => new Promise((ok, no) => { const i = ++id; wait.set(i, { ok, no }); put({ id: i, method, params }) })
  const ready = call('initialize', { clientInfo: { name: 'fieldwork', title: 'Fieldwork', version: '1.0.0' } }).then(() => put({ method: 'initialized', params: {} }))
  ready.catch(() => {})
  return (cx = { p, on, call: async (m, q) => { await ready; return call(m, q) } })
}
async function codexStatus() {
  if (!CODEX) return { found: false, in: false }
  try { const r = await Promise.race([codex().call('account/read', {}), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]); return { found: true, in: !!r.account, name: r.account?.email ?? undefined } } catch { return { found: true, in: false } }
}
async function codexChat(body, res, signal) {
  const c = codex(), cwd = join(tmpdir(), 'fieldwork-codex'); await mkdir(cwd, { recursive: true })
  if (!(await c.call('account/read', {})).account) throw new Error('Sign in to Codex first.')
  const { thread } = await c.call('thread/start', { cwd, sandbox: 'read-only', approvalPolicy: 'never', ephemeral: true, baseInstructions: `${body.instructions}\n\nThis is only a conversation. Do not run commands or use tools. Reply with your next line and nothing else.` })
  const text = body.input.length === 1 ? body.input[0].content : `The conversation so far:\n\n${body.input.map(m => `${m.role === 'user' ? 'Me' : 'You'}: ${m.content}`).join('\n\n')}\n\nReply to my last line.`
  res.writeHead(200, NDJSON); const put = o => res.write(JSON.stringify(o) + '\n'); let turn
  await new Promise(done => {
    const end = () => { c.on.delete(hear); signal.removeEventListener('abort', stop); done() }
    const stop = () => { if (turn) c.call('turn/interrupt', { threadId: thread.id, turnId: turn }).catch(() => {}); end() }
    const hear = m => {
      if (m.method === 'gone') { put({ error: 'Codex stopped. Try again.' }); return end() }
      if (m.params?.threadId !== thread.id) return
      if (m.method === 'item/agentMessage/delta') put({ t: m.params.delta })
      if (m.method === 'turn/completed') { if (m.params.turn.status !== 'completed') put({ error: m.params.turn.error?.message ?? 'Codex stopped early. Try again.' }); end() }
    }
    c.on.add(hear); signal.addEventListener('abort', stop)
    c.call('turn/start', { threadId: thread.id, input: [{ type: 'text', text }] }).then(r => { turn = r.turn?.id }, e => { put({ error: e.message }); end() })
  })
  res.end()
}
const NDJSON = { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }
async function signout() {
  const { refresh, clientId } = saved
  await save({ host: saved.host, clientId }); model = undefined
  try { const u = (await discover()).revocation_endpoint; if (u && refresh) await fetch(u, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh, token_type_hint: 'refresh_token', client_id: clientId }) }) } catch { console.warn('Signed out here, but OpenAI did not confirm. You can also disconnect Fieldwork in ChatGPT settings.') }
}
const json = (res, s, o) => { res.writeHead(s, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)) }
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const page = (res, s, h, p) => { res.writeHead(s, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); res.end(`<!doctype html><meta name=viewport content="width=device-width"><title>Fieldwork</title><body style="font:18px/1.5 Helvetica Neue,Arial;margin:15vh auto;max-width:30em;padding:0 24px"><h1>${h}</h1><p>${esc(p)}</p>`) }
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json' }
async function body(req) { let s = ''; for await (const c of req) { s += c; if (s.length > 1e6) throw new Error('Too long.') } return JSON.parse(s || '{}') }

createServer(async (req, res) => {
  const ac = new AbortController(); res.on('close', () => ac.abort())
  try {
    // Only this page may use the API: reject other hosts (DNS rebinding) and other origins (CSRF).
    if (req.headers.host !== `127.0.0.1:${PORT}`) return json(res, 403, { error: `Open ${ORIGIN}` })
    const u = new URL(req.url, ORIGIN)
    // The hosted app may use the models on this computer (Codex, Apple, Ollama, LM Studio), and nothing else here.
    const from = req.headers.origin, site = SITES.includes(from) && ['/api/status', '/api/chat', '/api/codex/signin'].includes(u.pathname)
    if (site) { res.setHeader('access-control-allow-origin', from); res.setHeader('vary', 'origin') }
    if (req.method === 'OPTIONS') { if (!site) return json(res, 403, {}); res.writeHead(204, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-allow-private-network': 'true', 'access-control-max-age': '600' }); return res.end() }
    if (req.method === 'POST') {
      if ((from !== ORIGIN && !site) || !String(req.headers['content-type']).startsWith('application/json')) return json(res, 403, { error: 'Not allowed.' })
      if (u.pathname === '/api/chat') { const b = await body(req); if (site && b.via !== 'codex' && !Object.hasOwn(AT, b.via ?? '')) return json(res, 403, { error: 'Not allowed.' }); return await chat(b, res, ac.signal) }
      if (u.pathname === '/api/signout') { await signout(); return json(res, 200, {}) }
      if (u.pathname === '/api/codex/signin') return json(res, 200, { url: (await codex().call('account/login/start', { type: 'chatgpt' })).authUrl })
      return json(res, 404, {})
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, {})
    if (u.pathname === '/api/status') { const [codex, apple, ollama, lmstudio] = await Promise.all([codexStatus(), up(AT.apple), list(AT.ollama), list(AT.lmstudio)]); return json(res, 200, { ...(!site && { in: !!saved.access, name: saved.name }), codex, apple, ollama, lmstudio }) }
    if (u.pathname === '/auth/start') { if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return json(res, 403, {}); res.writeHead(302, { location: authUrl(), 'cache-control': 'no-store' }); return res.end() }
    if (u.pathname === '/auth/callback') { try { await callback(u.searchParams); return page(res, 200, 'You’re connected', 'Close this tab and go back to Fieldwork. Live conversations now use your ChatGPT plan.') } catch (e) { return page(res, 400, 'Not connected', e.message) } }
    const f = normalize(join(DIST, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)))
    if (!f.startsWith(DIST)) return json(res, 404, {})
    const d = await readFile(f).catch(() => null)
    if (!d) return json(res, 404, {})
    res.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream', 'content-length': d.length }); res.end(req.method === 'HEAD' ? undefined : d)
  } catch (e) { if (ac.signal.aborted) return; if (res.headersSent) { res.write(JSON.stringify({ error: 'The connection dropped. Try again.' }) + '\n'); res.end() } else json(res, 502, { error: e.message }) }
}).listen(PORT, '127.0.0.1', () => console.log(`Fieldwork is running at ${ORIGIN}`))

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { cx?.p.kill(); process.exit() })
