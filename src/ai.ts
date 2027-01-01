import type { Lang } from './course'

export type Msg = { role: 'user' | 'assistant'; content: string }
export type Ask = { system: string; msgs: Msg[]; l: Lang; signal: AbortSignal; onText: (soFar: string) => void; onLoad: (note: string) => void }
export type Status = { in?: boolean; name?: string; codex: { found: boolean; in: boolean; name?: string }; apple: boolean; ollama: string[]; lmstudio: string[] }
/** careful: corrections from this model are good enough to become cards without a look. */
export type Option = { id: string; name: string; what: string; careful: boolean; off?: string }

const win = () => globalThis as any
export const isLocal = typeof location !== 'undefined' && location.port === '1455' && location.hostname === '127.0.0.1'
/** The hosted site can reach the helper on this computer, but only in browsers that allow it, and only once asked to. */
const HELP = 'fieldwork.helper', HOST = isLocal ? '' : 'http://127.0.0.1:1455'
export const canHelp = () => !isLocal && !phone() && !!(navigator as any).userAgentData
export const helping = () => isLocal || (canHelp() && !!localStorage.getItem(HELP))
export const setHelping = (on: boolean) => { on ? localStorage.setItem(HELP, '1') : localStorage.removeItem(HELP) }
export const helper = (path: string, init?: RequestInit) => fetch(HOST + path, { ...init, ...(!isLocal && { targetAddressSpace: 'loopback' }) } as RequestInit)
export const status = (): Promise<Status | null> => helping() ? helper('/api/status').then(r => (r.ok && r.headers.get('content-type')!.includes('json') ? r.json() : null)).catch(() => null) : Promise.resolve(null)
const phone = () => /iPhone|iPad|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))

/* ---- the browser's own model (Chrome and Edge on computers) ---- */
const io = (l: Lang) => ({ expectedInputs: [{ type: 'text', languages: ['en', l] }], expectedOutputs: [{ type: 'text', languages: ['en', l] }] })
export async function builtIn(l: Lang): Promise<boolean> {
  try { return !!win().LanguageModel && (await win().LanguageModel.availability(io(l))) !== 'unavailable' } catch { return false }
}
async function askBuiltIn(a: Ask) {
  const s = await win().LanguageModel.create({ ...io(a.l), signal: a.signal, initialPrompts: [{ role: 'system', content: a.system }, ...a.msgs.slice(0, -1)], monitor: (m: any) => m.addEventListener('downloadprogress', (e: any) => e.loaded < 1 && a.onLoad(`Downloading the browser’s model, ${Math.round(e.loaded * 100)}%.`)) })
  try { let out = ''; for await (const t of s.promptStreaming(a.msgs.at(-1)!.content, { signal: a.signal })) { out += t; a.onText(out) } return out } finally { s.destroy() }
}

/* ---- an open model in this page, on the graphics chip ---- */
export const MODELS = { small: { id: 'gemma3-1b-it-q4f16_1-MLC', name: 'Gemma 3 1B', size: 'about 0.7 GB' }, large: { id: 'gemma-4-E2B-it-q4f16_1-MLC', name: 'Gemma 4 E2B', size: 'about 3 GB' } }
export const pageModel = () => (phone() ? MODELS.small : MODELS.large)
export async function canRunHere(): Promise<boolean> {
  try { const g = await (navigator as any).gpu?.requestAdapter(); return !!g?.features.has('shader-f16') } catch { return false }
}
let engine: Promise<any> | null = null
async function askPage(a: Ask) {
  if (!engine) {
    // If loading crashed the page last time, say so instead of crashing again.
    const m = pageModel(), K = 'fieldwork.loading'
    if (localStorage.getItem(K)) { localStorage.removeItem(K); throw new Error('This model closed the app last time, probably because the device ran out of memory. Press again to retry, or choose another option.') }
    localStorage.setItem(K, '1')
    engine = import('@mlc-ai/web-llm').then(w => w.CreateMLCEngine(m.id, { initProgressCallback: p => a.onLoad(p.progress < 1 ? `Getting ${m.name} ready, ${Math.round(p.progress * 100)}%. Keep this page open.` : '') }))
    try { await engine } catch { engine = null; throw new Error(`${m.name} could not load. It needs ${m.size} of free space and a connection the first time.`) } finally { localStorage.removeItem(K) }
  }
  const e = await engine; a.onLoad('')
  if (a.signal.aborted) throw new DOMException('', 'AbortError')
  const stop = () => e.interruptGenerate(); a.signal.addEventListener('abort', stop)
  // Gemma has no system role in some builds, so the briefing rides on the first turn.
  const [f, ...rest] = a.msgs, messages = [{ role: 'user', content: `${a.system}\n\n${f.content}` }, ...rest]
  let out = ''
  try { for await (const c of await e.chat.completions.create({ messages, stream: true, max_tokens: 300, temperature: 0.7 })) { out += c.choices[0]?.delta?.content ?? ''; a.onText(out) } } finally { a.signal.removeEventListener('abort', stop) }
  return out
}

/* ---- OpenRouter: sign in from the page, no server needed ---- */
const KEY = 'fieldwork.openrouter', VER = 'fieldwork.pkce'
export const orKey = () => sessionStorage.getItem(KEY)
export const orSignOut = () => sessionStorage.removeItem(KEY)
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export async function orSignIn() {
  const v = b64(crypto.getRandomValues(new Uint8Array(48))), state = b64(crypto.getRandomValues(new Uint8Array(18)))
  const ch = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))))
  sessionStorage.setItem(VER, JSON.stringify({ v, state }))
  location.href = `https://openrouter.ai/auth?${new URLSearchParams({ callback_url: `${location.origin}/`, code_challenge: ch, code_challenge_method: 'S256', state, key_label: 'Fieldwork', limit: '1' })}`
}
/** Finishes the sign-in if this page load is the way back from OpenRouter. */
export async function orReturn(): Promise<string | null> {
  const q = new URLSearchParams(location.search), code = q.get('code'), saved = sessionStorage.getItem(VER)
  if (!code || !saved) return null
  sessionStorage.removeItem(VER); history.replaceState(null, '', '/#/practice')
  const { v, state } = JSON.parse(saved)
  if (q.get('state') !== state) return 'That sign-in did not match this request. Try again.'
  try {
    const r = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: v, code_challenge_method: 'S256' }) }), j = await r.json()
    if (!r.ok || !j.key) throw 0
    sessionStorage.setItem(KEY, j.key); return ''
  } catch { return 'OpenRouter did not accept the sign-in. Try again.' }
}
async function askOpenRouter(a: Ask) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', signal: a.signal, headers: { authorization: `Bearer ${orKey()}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'openrouter/free', stream: true, messages: [{ role: 'system', content: a.system }, ...a.msgs] }) })
  if (r.status === 401) { orSignOut(); throw new Error('Your OpenRouter sign-in has ended. Sign in again.') }
  if (!r.ok || !r.body) throw new Error(r.status === 429 ? 'The free models are busy, or you reached today’s limit. Try again later.' : `OpenRouter could not reply (${r.status}).`)
  let out = ''
  await lines(r.body, x => { if (!x.startsWith('data:')) return; const d = x.slice(5).trim(); if (!d || d === '[DONE]') return; const j = JSON.parse(d); if (j.error) throw new Error('The model stopped early. Try again.'); out += j.choices?.[0]?.delta?.content ?? ''; a.onText(out) })
  return out
}
export async function lines(body: ReadableStream<Uint8Array>, f: (line: string) => void) {
  const d = body.pipeThrough(new TextDecoderStream() as any).getReader() as ReadableStreamDefaultReader<string>; let buf = ''
  for (;;) { const { done, value } = await d.read(); if (done) break; buf += value; const ls = buf.split(/\r?\n/); buf = ls.pop()!; ls.forEach(f) }
  if (buf) f(buf)
}

/* ---- through local/server.mjs ---- */
async function askServer(via: string, a: Ask) {
  const r = await helper('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ via, instructions: a.system, input: a.msgs }), signal: a.signal })
  if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.error ?? 'The reply failed.')
  let out = ''
  await lines(r.body, x => { if (!x) return; const e = JSON.parse(x); if (e.error) throw new Error(e.error); if (e.t) { out += e.t; a.onText(out) } })
  return out
}

export const ask = (id: string, a: Ask) => id === 'browser' ? askBuiltIn(a) : id === 'page' ? askPage(a) : id === 'openrouter' ? askOpenRouter(a) : askServer(id, a)
/** What can be used on this device, best first. */
export async function options(l: Lang, st: Status | null): Promise<Option[]> {
  const o: Option[] = [{ id: '', name: 'No AI', careful: true, what: 'Lessons are the same. You can still hand a role-play to the ChatGPT app below.' }], [b, p] = await Promise.all([builtIn(l), canRunHere()]), m = pageModel()
  if (st) {
    if (isLocal) o.push({ id: 'plan', name: 'ChatGPT plan', careful: true, what: 'Uses your ChatGPT subscription.' })
    o.push({ id: 'codex', name: 'Codex', careful: true, what: 'Uses the Codex sign-in on this Mac.', off: st.codex.found ? undefined : 'Install Codex to use this.' })
    o.push({ id: 'apple', name: 'Apple’s model', careful: false, what: 'Apple’s on-device model. Nothing leaves this Mac.', off: l === 'ru' ? 'Apple’s model doesn’t support Russian.' : st.apple ? undefined : 'Needs macOS 27. Run “fm serve” in Terminal, then reload.' })
    o.push({ id: 'ollama', name: 'Ollama', careful: false, what: `Runs ${st.ollama[0] ?? 'a model'} on this Mac.`, off: st.ollama.length ? undefined : 'Start Ollama with a model installed, then reload.' })
    o.push({ id: 'lmstudio', name: 'LM Studio', careful: false, what: `Runs ${st.lmstudio[0] ?? 'a model'} on this Mac.`, off: st.lmstudio.length ? undefined : 'Start the server in LM Studio, then reload.' })
  }
  o.push({ id: 'page', name: 'On this device', careful: false, what: `${m.name}, an open model that runs in this page. It downloads once (${m.size}) and then works offline.`, off: p ? undefined : 'This browser can’t run it. It needs iOS 26 or later, or a recent Chrome, Edge or Safari.' })
  if (win().LanguageModel) o.push({ id: 'browser', name: 'Browser’s model', careful: false, what: 'The model built into this browser. Nothing leaves this device.', off: b ? undefined : l === 'ru' ? 'The browser’s model doesn’t support Russian.' : 'This computer doesn’t meet its requirements.' })
  o.push({ id: 'openrouter', name: 'OpenRouter', careful: true, what: 'Free online models through your own OpenRouter account. Free models may keep what you write, so leave out private details.' })
  return o
}
