import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { canListen, idle, useListen } from '../audio'
import type { Lang } from '../course'
import { Gate, to16k, type Pack } from './core'
import { STORE, type List } from './files'

/* The recogniser on the device: once downloaded it works offline, and the sound never leaves the phone. */
export const pack = (l: Lang): Pack => (l === 'ru' ? 'ru' : 'euro')
export const PACK_MB: Record<Pack, number> = { euro: 147, ru: 44 }
const K = 'fieldwork.ears', subs = new Set<() => void>()
let have: string = (() => { try { return localStorage.getItem(K) ?? '' } catch { return '' } })(), busy: Partial<Record<Pack, number>> = {}, failed = '', snap = { have, busy, failed }
const tell = () => { snap = { have, busy, failed }; subs.forEach(f => f()) }
const note = (s: string) => { have = s; try { localStorage.setItem(K, s) } catch {} tell() }
export const hasPack = (p: Pack) => have.split(' ').includes(p)
export const useEars = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => snap)
// iOS can clear stored files when space runs out, so check what the flag claims.
if (have && typeof caches !== 'undefined') void (async () => { try { const c = await caches.open(STORE), ok = []; for (const p of have.split(' ') as Pack[]) if (await c.match(`/ears/${p}/tokens.0.bin`)) ok.push(p); if (ok.join(' ') !== have) note(ok.join(' ')) } catch {} })()
export async function download(p: Pack) {
  if (busy[p] !== undefined) return
  failed = ''; busy = { ...busy, [p]: 0 }; tell()
  try {
    const c = await caches.open(STORE); void navigator.storage?.persist?.().catch(() => {})
    const r = await fetch('/ears/list.json'); if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw 0
    await c.put('/ears/list.json', r.clone()); const list: List = await r.json(), total = list[p].reduce((a, f) => a + f.size, 0); let n = 0
    for (const f of list[p].sort((a, b) => +(a.as === 'tokens') - +(b.as === 'tokens'))) for (let i = 0; i < f.parts; i++) {
      const u = `/ears/${p}/${f.as}.${i}.bin`; let x = await c.match(u), size = x ? (await x.clone().arrayBuffer()).byteLength : 0
      if (!x) { const g = await fetch(u); if (!g.ok) throw 0; const b = await g.arrayBuffer(); size = b.byteLength; await c.put(u, new Response(b)) }
      n += size; busy = { ...busy, [p]: Math.round(n / total * 100) }; tell()
    }
    await ask(p === 'ru' ? 'ru' : 'es') // loads it once, so a broken file shows up now and not in a lesson
    note([...new Set([...have.split(' ').filter(Boolean), p])].join(' '))
  } catch { failed = 'The download stopped. Try again on a better connection, and check that the phone has free space.' }
  const { [p]: _, ...rest } = busy; busy = rest; tell()
}
export async function forget(p: Pack) { const c = await caches.open(STORE); for (const k of await c.keys()) if (k.url.includes(`/ears/${p}/`)) await c.delete(k); worker?.terminate(); worker = null; note(have.split(' ').filter(x => x && x !== p).join(' ')) }

let worker: Worker | null = null, seq = 0
const open = new Map<number, { ok: (t: string) => void; no: (e: Error) => void }>()
function ask(l: string, a?: Float32Array, wants?: string[]) {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = e => { const w = open.get(e.data.id); open.delete(e.data.id); if (e.data.err !== undefined) w?.no(new Error(e.data.err)); else w?.ok(e.data.text) }
    worker.onerror = () => { for (const w of open.values()) w.no(new Error('worker')); open.clear(); worker?.terminate(); worker = null }
  }
  const id = ++seq; return new Promise<string>((ok, no) => { open.set(id, { ok, no }); worker!.postMessage({ id, l, a, wants }, a ? [a.buffer] : []) })
}
/** Loads the model before the first answer, so that answer isn't slow. */
export const warm = (l: Lang) => { if (hasPack(pack(l))) void ask(l).catch(() => {}) }

const standalone = () => typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true)
/** Safari's own recognition is switched off in Home Screen apps, although the page can still see it. */
const browserWorks = () => canListen && !((navigator as any).standalone !== undefined && standalone())
export type Way = 'own' | 'browser' | ''
export const way = (l: Lang): Way => (hasPack(pack(l)) ? 'own' : browserWorks() ? 'browser' : '')

let ctx: AudioContext | null = null
/** iOS starts an audio context only inside a tap. */
export function wakeMic() { try { ctx ??= new AudioContext(); void ctx.resume() } catch {} }
const session = (t: string) => { try { (navigator as any).audioSession.type = t } catch {} }

export type Ear = { on: boolean; state: 'off' | 'wait' | 'on' | 'think'; text: string; level: number; err: string; start: () => void; finish: () => void; cancel: () => void }
/**
 * Listens for one answer. It waits until the app has stopped talking, hears when you have finished, and hands over the words.
 * `wants` are the answers it can expect, which helps it choose between sounds that are nearly the same.
 */
export function useHear(l: Lang, wants: string[], done: (text: string) => void): Ear {
  const br = useListen(l), [state, set] = useState<Ear['state']>('off'), [text, setText] = useState(''), [level, setLevel] = useState(0), [err, setErr] = useState('')
  const run = useRef(0), cut = useRef<(() => void) | null>(null), cb = useRef(done), want = useRef(wants), using = useRef<Way>(''), bt = useRef(''); cb.current = done; want.current = wants; bt.current = br.text
  const off = () => { run.current++; cut.current?.(); cut.current = null; br.end(); setLevel(0); session('playback') }
  const cancel = () => { off(); set('off') }
  const start = async () => {
    off(); const me = run.current; using.current = way(l); setText(''); setErr(''); if (!using.current) return
    set('wait'); await new Promise(r => setTimeout(r, 60)); await idle(); if (run.current !== me) return
    if (using.current === 'browser') { br.clear(); br.start(); set('on'); return }
    try {
      session('play-and-record'); wakeMic()
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      if (run.current !== me) return s.getTracks().forEach(t => t.stop())
      const c = ctx!, src = c.createMediaStreamSource(s), node = c.createScriptProcessor(4096, 1, 1), got: Float32Array[] = [], gate = new Gate()
      const close = () => { node.onaudioprocess = null; src.disconnect(); node.disconnect(); s.getTracks().forEach(t => t.stop()) }
      const end = async (empty: boolean) => {
        close(); cut.current = null; setLevel(0); session('playback')
        if (empty) return set('off')
        set('think'); const all = new Float32Array(got.reduce((a, x) => a + x.length, 0)); let n = 0; for (const x of got) { all.set(x, n); n += x.length }
        try { const t = await ask(l, to16k(all, c.sampleRate), want.current); if (run.current !== me) return; setText(t); set('off'); cb.current(t) }
        catch { if (run.current === me) { set('off'); setErr('The speech model stopped. Close other apps and try again, or type instead.') } }
      }
      node.onaudioprocess = e => { const x = e.inputBuffer.getChannelData(0).slice(); got.push(x); const g = gate.push(x, c.sampleRate); setLevel(gate.level); if (g) void end(g === 'none') }
      cut.current = close; stopper.current = () => void end(gate.heard < 0.12); src.connect(node); node.connect(c.destination); set('on')
    } catch { if (run.current === me) { set('off'); session('playback'); setErr('Fieldwork can’t use the microphone. Allow it in Settings, or type instead.') } }
  }
  const stopper = useRef<(() => void) | null>(null)
  const finish = () => { if (state === 'wait') return cancel(); if (state !== 'on') return; if (using.current === 'own') return stopper.current?.(); const t = bt.current; off(); set('off'); setText(t); cb.current(t) }
  // The browser sends words as they come. When they stop coming, the answer is complete.
  useEffect(() => { if (state !== 'on' || using.current !== 'browser' || !br.text) return; const x = setTimeout(finish, 1500); return () => clearTimeout(x) }, [br.text, state])
  useEffect(() => { if (state === 'on' && using.current === 'browser' && br.err) { setErr(br.err); set('off') } }, [br.err, state])
  useEffect(() => () => off(), [])
  return { on: state === 'on', state, text: using.current === 'browser' && state === 'on' ? br.text : text, level, err, start, finish, cancel }
}
