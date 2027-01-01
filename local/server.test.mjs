/* End-to-end check of the local server against a stand-in for OpenAI. Run: node local/server.test.mjs */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SignJWT, exportJWK, generateKeyPair } from 'jose'
const P = 18455, M = 18456, ISS = `http://127.0.0.1:${M}`, O = `http://127.0.0.1:${P}`, home = await mkdtemp(join(tmpdir(), 'fw-'))
const { publicKey, privateKey } = await generateKeyPair('RS256'), jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256' }
let challenge, nonce, badNonce = false, limit = false, refreshes = 0, ttl = 3600, sent, revoked
const mock = createServer(async (q, s) => {
  let b = ''; for await (const c of q) b += c
  const j = (o, c = 200) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)) }
  if (q.url.includes('openid-conf')) return j({ jwks_uri: ISS + '/jwks', revocation_endpoint: ISS + '/revoke' })
  if (q.url === '/jwks') return j({ keys: [jwk] })
  if (q.url === '/revoke') { revoked = new URLSearchParams(b).get('token'); return j({}) }
  if (q.url.endsWith('/oauth/token')) {
    const f = new URLSearchParams(b); assert.equal(f.get('resource'), 'https://api.openai.com/v1'); assert.equal(f.get('client_id'), 'issued')
    if (f.get('grant_type') === 'refresh_token') { refreshes++; await new Promise(r => setTimeout(r, 50)); return j({ access_token: 'a2', refresh_token: 'r2', expires_in: 3600 }) }
    assert.equal(createHash('sha256').update(f.get('code_verifier')).digest('base64url'), challenge)
    return j({ access_token: 'a1', refresh_token: 'r1', expires_in: ttl, scope: 'openid chatgpt.tokens.use.direct', id_token: await new SignJWT({ nonce: badNonce ? 'x' : nonce, name: 'Test' }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(ISS).setAudience('issued').setSubject('u').setExpirationTime('5m').sign(privateKey) })
  }
  if (q.url === '/v1/models') return j({ models: [{ slug: 'hidden', visibility: 'hide' }, { slug: 'm1', visibility: 'list' }] })
  sent = { ...JSON.parse(b), auth: q.headers.authorization }; s.writeHead(200, { 'content-type': 'text/event-stream' })
  const e = o => s.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`)
  if (limit) e({ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } } })
  else { e({ type: 'response.output_text.delta', delta: '¡Ho' }); e({ type: 'response.output_text.delta', delta: 'la!' }); e({ type: 'response.completed' }) }
  s.end()
}).listen(M, '127.0.0.1')
// Stand-ins for a local model server and for Codex.
const C = 18457, comp = createServer(async (q, s) => { let b = ''; for await (const c of q) b += c; if (q.url === '/v1/models') { s.writeHead(200); return s.end('{"data":[{"id":"nomic-embed"},{"id":"gemma"}]}') } sent = JSON.parse(b); s.writeHead(200, { 'content-type': 'text/event-stream' }); s.end('data: {"choices":[{"delta":{"content":"Bon"}}]}\n\ndata: {"choices":[{"delta":{"content":"jour"}}]}\n\ndata: [DONE]\n\n') }).listen(C, '127.0.0.1')
const fake = join(home, 'codex'); await writeFile(fake, `#!${process.execPath}
let n='',acc=null;const o=x=>process.stdout.write(JSON.stringify(x)+'\\n')
process.stdin.on('data',d=>{n+=d;const l=n.split('\\n');n=l.pop();for(const x of l){const m=JSON.parse(x)
if(m.method==='account/read')o({id:m.id,result:{account:acc}})
else if(m.method==='account/login/start'){acc={type:'chatgpt',email:'t@example.com'};o({id:m.id,result:{type:'chatgpt',loginId:'1',authUrl:'https://auth.openai.com/x'}})}
else if(m.method==='thread/start'){if(m.params.sandbox!=='read-only'||m.params.approvalPolicy!=='never')process.exit(1);o({id:m.id,result:{thread:{id:'T'}}})}
else if(m.method==='turn/start'){o({id:m.id,result:{turn:{id:'U'}}});o({id:99,method:'execCommandApproval',params:{}})}
else if(m.id===99){o({method:'item/agentMessage/delta',params:{threadId:'X',delta:'no'}});o({method:'item/agentMessage/delta',params:{threadId:'T',delta:m.error?'Salut':'APPROVED'}});o({method:'turn/completed',params:{threadId:'T',turn:{status:'completed'}}})}
else if(m.method==='initialize')o({id:m.id,result:{}})}})`, { mode: 0o755 })
const srv = spawn(process.execPath, [new URL('./server.mjs', import.meta.url).pathname], { env: { ...process.env, PORT: P, FIELDWORK_ISSUER: ISS, FIELDWORK_API: ISS + '/v1', FIELDWORK_HOME: home, FIELDWORK_CODEX: fake, FIELDWORK_OLLAMA: `http://127.0.0.1:${C}/v1`, FIELDWORK_LMSTUDIO: 'http://127.0.0.1:9/v1', FIELDWORK_APPLE: `http://127.0.0.1:${C}/v1` }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise(r => srv.stdout.once('data', r))
const post = (p, b, h = {}) => fetch(O + p, { method: 'POST', headers: { origin: O, 'content-type': 'application/json', ...h }, body: JSON.stringify(b) })
const start = async () => { const r = await fetch(O + '/auth/start', { redirect: 'manual' }); const u = new URL(r.headers.get('location')); challenge = u.searchParams.get('code_challenge'); nonce = u.searchParams.get('nonce'); return u.searchParams }
const back = s => fetch(`${O}/auth/callback?code=c&state=${s}&client_id=issued`)
const msg = { instructions: 'x', input: [{ role: 'user', content: 'hi' }] }
try {
  let q = await start(); assert.equal(q.get('client_id'), 'dynamic_agent_client'); assert.equal(q.get('agent_name_hint'), 'Fieldwork'); assert.match(q.get('ext_agent_host_id'), /^urn:uuid:/); assert.equal(q.get('redirect_uri'), O + '/auth/callback')
  assert.equal((await back('wrong')).status, 400)
  badNonce = true; q = await start(); assert.equal((await back(q.get('state'))).status, 400); badNonce = false
  assert.equal((await (await fetch(O + '/api/status')).json()).in, false)
  assert.equal((await post('/api/chat', msg)).status, 502)
  ttl = 30; q = await start(); assert.equal((await back(q.get('state'))).status, 200); assert.equal((await back(q.get('state'))).status, 400)
  const st = await (await fetch(O + '/api/status')).text(); assert.match(st, /"in":true/); assert.doesNotMatch(st, /a1|r1/)
  assert.equal((await stat(join(home, 'chatgpt.json'))).mode & 0o777, 0o600)
  const two = await Promise.all([post('/api/chat', msg), post('/api/chat', msg)]); assert.equal(await two[0].text(), '{"t":"¡Ho"}\n{"t":"la!"}\n'); await two[1].text()
  assert.equal(refreshes, 1); assert.equal(sent.auth, 'Bearer a2'); assert.equal(sent.model, 'm1'); assert.equal(sent.store, false); assert.equal(sent.stream, true)
  limit = true; assert.match(await (await post('/api/chat', msg)).text(), /usage limit/); limit = false
  assert.equal((await post('/api/chat', msg, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await post('/api/chat', { input: [{ role: 'system', content: 'x' }], instructions: '' })).status, 400)
  assert.equal((await fetch(O + '/..%2f..%2fpackage.json')).status, 404)
  q = await start(); assert.equal(q.get('client_id'), 'issued'); assert.equal(q.get('agent_name_hint'), null)
  await post('/api/signout', {}); assert.equal(revoked, 'r2'); assert.doesNotMatch(await readFile(join(home, 'chatgpt.json'), 'utf8'), /r2/)
  let t = await (await fetch(O + '/api/status')).json(); assert.deepEqual([t.ollama, t.lmstudio, t.apple, t.codex], [['gemma'], [], true, { found: true, in: false }])
  assert.equal(await (await post('/api/chat', { ...msg, via: 'ollama' })).text(), '{"t":"Bon"}\n{"t":"jour"}\n'); assert.equal(sent.model, 'gemma'); assert.equal(sent.messages[0].role, 'system')
  await (await post('/api/chat', { ...msg, via: 'apple' })).text(); assert.equal(sent.model, 'system')
  assert.equal((await post('/api/chat', { ...msg, via: 'codex' })).status, 502)
  assert.equal((await (await post('/api/codex/signin', {})).json()).url, 'https://auth.openai.com/x')
  assert.equal(await (await post('/api/chat', { ...msg, via: 'codex' })).text(), '{"t":"Salut"}\n')
  const site = { origin: 'https://fieldwork.alexbobo.com', 'content-type': 'application/json' }, as = (p, b, h = site) => fetch(O + p, { method: 'POST', headers: h, body: JSON.stringify(b) })
  let w = await fetch(O + '/api/status', { headers: site }); assert.equal(w.headers.get('access-control-allow-origin'), site.origin); assert(!('in' in await w.json()))
  assert.equal(await (await as('/api/chat', { ...msg, via: 'codex' })).text(), '{"t":"Salut"}\n')
  assert.equal((await as('/api/chat', msg)).status, 403); assert.equal((await as('/api/signout', {})).status, 403)
  w = await fetch(O + '/api/status', { headers: { origin: 'https://fieldwork-pink-alpha.vercel.app' } }); assert.equal(w.headers.get('access-control-allow-origin'), 'https://fieldwork-pink-alpha.vercel.app')
  w = await fetch(O + '/api/status', { headers: { origin: 'https://evil.example' } }); assert.equal(w.headers.get('access-control-allow-origin'), null); assert.equal((await as('/api/chat', { ...msg, via: 'codex' }, { ...site, origin: 'https://evil.example' })).status, 403)
  console.log('local server: all checks passed')
} finally { srv.kill(); mock.close(); comp.close() }
