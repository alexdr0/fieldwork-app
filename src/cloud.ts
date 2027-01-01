import { useSyncExternalStore } from 'react'
import { LANGS } from './course'
import { streakNow } from './game'
import { merge } from './merge'
import { empty, get, parse, replace, subscribe, update, type DB } from './store'

/** Public by design: the database gives this key no rights of its own. Empty means the app runs without accounts. */
// Named one by one: using import.meta.env whole would copy every build variable into the public page.
declare global { interface ImportMeta { env: { VITE_CLOUD_URL?: string; VITE_CLOUD_KEY?: string } } }
const URL_ = import.meta.env.VITE_CLOUD_URL ?? '', KEY = import.meta.env.VITE_CLOUD_KEY ?? ''
export const hasCloud = !!URL_
const S = 'fieldwork.session', mail = (n: string) => `${n.trim().toLowerCase()}@users.fieldwork.invalid`
const CODE = 'fieldwork.code'
type Session = { name: string; access: string; refresh: string; exp: number }
type State = { name: string | null; code: { name: string; code: string } | null; sync: 'idle' | 'busy' | 'offline'; at: number }
const read = (): Session | null => { try { return JSON.parse(localStorage.getItem(S) ?? 'null') } catch { return null } }
let me = hasCloud ? read() : null, state: State = { name: me?.name ?? null, code: hasCloud ? JSON.parse(sessionStorage.getItem(CODE) ?? 'null') : null, sync: 'idle', at: 0 }
const subs = new Set<() => void>(), set = (x: Partial<State>) => { state = { ...state, ...x }; subs.forEach(f => f()) }
export const useCloud = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => state)
const keep = (s: Session | null) => { me = s; s ? localStorage.setItem(S, JSON.stringify(s)) : localStorage.removeItem(S); set({ name: s?.name ?? null }) }
/** A new recovery code stays on screen, even through a reload, until the person says they have it. */
export const showCode = (c: State['code']) => { c ? sessionStorage.setItem(CODE, JSON.stringify(c)) : sessionStorage.removeItem(CODE); set({ code: c }) }
export class Problem extends Error {}

async function http(path: string, body: unknown, auth?: string) {
  let r: Response
  try { r = await fetch(URL_ + path, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json', ...(auth && { authorization: `Bearer ${auth}` }) }, body: JSON.stringify(body) }) } catch { throw new Problem('No connection. Try again when you’re online.') }
  const j = await r.json().catch(() => null)
  return { ok: r.ok, status: r.status, j }
}
let refreshing: Promise<string> | null = null
async function token(): Promise<string> {
  // Another tab may have renewed the sign-in already, and a renewal works only once.
  const other = read(); if (me && other && other.name === me.name && other.exp > me.exp) me = other
  if (!me) throw new Problem('Sign in first.')
  if (me.exp - Date.now() > 60_000) return me.access
  return (refreshing ??= (async () => {
    const was = me!, r = await http('/auth/v1/token?grant_type=refresh_token', { refresh_token: was.refresh })
    if (!r.ok) { const now = read(); if (now && now.refresh !== was.refresh) { me = now; return now.access } if (r.status === 400 || r.status === 401 || r.status === 403) { keep(null); throw new Problem('Your sign-in has ended. Sign in again; your progress is still on this device.') } throw new Problem('The server didn’t answer. Try again.') }
    keep({ name: was.name, access: r.j.access_token, refresh: r.j.refresh_token, exp: Date.now() + r.j.expires_in * 1000 }); return r.j.access_token
  })().finally(() => { refreshing = null }))
}
export async function rpc<X>(f: string, a: unknown = {}): Promise<X> {
  const r = await http(`/rest/v1/rpc/${f}`, a, await token())
  if (!r.ok) throw new Problem('The server didn’t answer. Try again.')
  return r.j
}
const account = async (b: Record<string, string>, auth?: string) => { const r = await http('/functions/v1/account', b, auth); if (!r.ok) throw Object.assign(new Problem(r.j?.error ?? 'The server didn’t answer. Try again.'), { code: r.j?.code }); return r.j as { code: string } }

export async function signIn(name: string, password: string) {
  const r = await http('/auth/v1/token?grant_type=password', { email: mail(name), password })
  if (!r.ok) throw new Problem(r.status === 400 ? 'That username and password don’t match.' : r.status === 429 ? 'Too many tries. Wait a few minutes.' : 'The server didn’t answer. Try again.')
  keep({ name: name.trim().toLowerCase(), access: r.j.access_token, refresh: r.j.refresh_token, exp: Date.now() + r.j.expires_in * 1000 }); rev = -1
  await sync(true)
}
/** Progress on this device moves into the account. */
export async function join(name: string, password: string) { const { code } = await account({ do: 'join', username: name, password }); showCode({ name, code }); await signIn(name, password).catch(() => {}) }
export async function recover(name: string, code: string, password: string) { const r = await account({ do: 'recover', username: name, code, password }).catch(e => { if (e.code) showCode({ name, code: e.code }); throw e }); showCode({ name, code: r.code }); await signIn(name, password).catch(() => {}) }
/** Saves first, then clears this device, so the next person doesn't inherit your progress. */
export async function signOut() { await sync(true); await pushOff().catch(() => {}); await http('/auth/v1/logout?scope=local', {}, me?.access).catch(() => {}); keep(null); wipe() }
export async function deleteAccount() { await account({ do: 'delete' }, await token()); keep(null) }
const wipe = () => { const s = get().set, e = empty(); replace({ ...e, set: { ...e.set, sound: s.sound, rewards: s.rewards, latin: s.latin, input: s.input } }) }
/** Erasing has to win over the saved copy, or the next sync would bring everything back. */
export const erase = () => { const s = get().set; replace({ ...empty(), set: { ...s, ready: false }, epoch: Date.now() }) }

/* ---- sync ---- */
const iso = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const today = () => iso(Date.now())
function summary(d: DB) {
  const n = new Map<string, number>(); for (let k = 0; k < 14; k++) n.set(iso(Date.now() - k * 864e5), 0)
  for (const l of LANGS) for (const x of d.by[l].done) { const k = iso(x.at); if (n.has(k)) n.set(k, Math.min(60, n.get(k)! + 1)) }
  return { lang: d.set.lang, unit: d.by[d.set.lang].unit, goal: d.set.goal, streak: streakNow(d.game), streak_day: d.game.day ? iso(d.game.day) : null, days: [...n].map(([day, lessons]) => ({ day, lessons })) }
}
let rev = -1, sent = '', running: Promise<void> | null = null
/** Brings in what other devices saved, then saves. Quiet about being offline, because the app works without it. */
export function sync(loud = false): Promise<void> {
  if (!me) return Promise.resolve()
  const go = async () => {
    set({ sync: 'busy' })
    try {
      for (let i = 0; i < 4; i++) {
        if (i || rev < 0 || Date.now() - state.at > 60_000) {
          const r = await rpc<{ data: unknown; rev: number }>('load'); rev = r.rev
          if (r.data) { const there = parse(JSON.stringify(r.data)), fresh = !get().set.ready, m = merge(get(), there); if (fresh && there.set.ready && (there.epoch ?? 0) >= (get().epoch ?? 0)) m.set = { ...m.set, lang: there.set.lang, goal: there.set.goal, ready: true }; if (JSON.stringify(m) !== JSON.stringify(get())) replace(m) }
        }
        const text = JSON.stringify(get())
        if (text === sent) break
        const n = await rpc<number | null>('save', { data: JSON.parse(text), rev, ...summary(get()) })
        if (n) { rev = n; sent = text; break }
        rev = -1
      }
      set({ sync: 'idle', at: Date.now() })
    } catch (e) { set({ sync: 'offline' }); if (loud) throw e }
  }
  return (running = (running ?? Promise.resolve()).catch(() => {}).then(go))
}
if (hasCloud && typeof window !== 'undefined') {
  let t = 0
  subscribe(() => { if (me && JSON.stringify(get()) !== sent) { clearTimeout(t); t = window.setTimeout(() => void sync(), 15_000) } })
  const wakeUp = () => { if (me) void sync() }
  document.addEventListener('visibilitychange', wakeUp); addEventListener('online', wakeUp); addEventListener('storage', e => { if (e.key === S) { me = read(); set({ name: me?.name ?? null }) } })
  setTimeout(wakeUp, 500)
}

/* ---- push ---- */
export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const sub = async () => (canPush() ? (await navigator.serviceWorker.ready).pushManager.getSubscription() : null)
export const pushing = async () => !!(await sub().catch(() => null)) && Notification.permission === 'granted' && !!get().set.push
export async function pushOn(at: string, social = true) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Problem('Notifications are off for Fieldwork. Turn them on in your device’s settings, then try again.')
  const k = await rpc<string | null>('push_key'); if (!k) throw new Problem('Notifications aren’t set up on the server yet.')
  const s = (await sub()) ?? (await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k })), j = s.toJSON()
  await rpc('push_on', { endpoint: s.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, at, social })
  update(d => { d.set.push = at })
}
export async function pushOff() { const s = await sub(); if (s) { if (me) await rpc('push_off', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe() } update(d => { d.set.push = '' }) }
