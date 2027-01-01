import { useEffect, useRef, useState } from 'react'
import { LANG, type Lang } from './course'
import { addCustom, brief, parseDebrief, updateLang, useDB } from './store'
import { useListen, canListen } from './audio'
import { Lamp } from './ui'

const isLocal = typeof location !== 'undefined' && location.hostname === '127.0.0.1'
let probe: Promise<boolean> | null = null
/** True only when the page is served by local/server.mjs on this computer. */
export function useLocalAI() {
  const [on, set] = useState(false)
  useEffect(() => { if (isLocal) (probe ??= fetch('/api/status').then(r => r.ok && r.headers.get('content-type')!.includes('json')).catch(() => false)).then(set) }, [])
  return on
}
type Msg = { role: 'user' | 'assistant'; content: string }
/** In-app conversation on the learner's ChatGPT plan, through the local server. */
export function Live({ l, unit }: { l: Lang; unit: number }) {
  const p = useDB().by[l]
  const [who, setWho] = useState<{ in: boolean; name?: string } | null>(null), [msgs, setMsgs] = useState<Msg[]>([]), [txt, setTxt] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [note, setNote] = useState('')
  const sys = useRef(''), mic = useListen(l), ctl = useRef<AbortController | null>(null)
  const status = () => fetch('/api/status').then(r => r.json()).then(setWho).catch(() => setErr('The local server stopped. Start it again with npm run local.'))
  useEffect(() => { status(); addEventListener('focus', status); return () => { removeEventListener('focus', status); ctl.current?.abort() } }, [])
  const ask = async (h: Msg[]) => {
    setBusy(true); setErr(''); setMsgs([...h, { role: 'assistant', content: '' }])
    const c = ctl.current = new AbortController(); let out = ''
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ instructions: sys.current, input: h }), signal: c.signal })
      if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.error ?? 'The reply failed.')
      const d = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = ''
      for (;;) { const { done, value } = await d.read(); if (done) break; buf += value; const ls = buf.split('\n'); buf = ls.pop()!; for (const x of ls) if (x) { const e = JSON.parse(x); if (e.error) throw new Error(e.error); if (e.t) { out += e.t; setMsgs([...h, { role: 'assistant', content: out }]) } } }
      const found = h.length > 2 ? parseDebrief(out) : []
      if (found.length) { const n = addCustom(l, found); updateLang(l, q => { q.misses = [...found.map(f => ({ at: Date.now(), cue: f.en, t: f.t })), ...q.misses].slice(0, 40) }); setNote(`${n} corrections added to your phrases.`) }
    } catch (e: any) { if (e.name === 'AbortError') return; setErr(e.message); setMsgs(out ? [...h, { role: 'assistant', content: out }] : h) }
    setBusy(false)
  }
  const begin = () => { sys.current = brief(l, unit, p); setNote(''); ask([{ role: 'user', content: 'Begin the scene.' }]) }
  const send = (s: string) => { if (!s.trim() || busy) return; mic.end(); mic.clear(); setTxt(''); ask([...msgs, { role: 'user', content: s.trim() }]) }
  if (!who) return <p className="note">{err || 'Connecting to the local server.'}</p>
  if (!who.in) return <div className="handoff"><p>Talk here in the app on your ChatGPT plan. Messages count toward your plan’s usage limits, and Fieldwork never sees your password.</p><a className="main" href="/auth/start" target="_blank" rel="noreferrer">Continue with ChatGPT</a></div>
  return <div className="live"><p className="note"><Lamp c="ok" />Using ChatGPT plan{who.name ? ` as ${who.name}` : ''}. <a href="https://chatgpt.com/#settings" target="_blank" rel="noreferrer">Manage usage</a> <button className="quiet" onClick={() => fetch('/api/signout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(status)}>Sign out</button></p>
    {msgs.length > 1 || busy ? <ol className="chat" aria-live="polite">{msgs.slice(1).map((m, i) => <li key={i} className={m.role} lang={l}>{m.content || '…'}</li>)}</ol> : null}
    {err && <p className="alert" role="alert">{err}</p>}{note && <p role="status">{note}</p>}
    {!msgs.length || (err && msgs.length < 2) ? <button className="main" onClick={begin} disabled={busy}>Begin the scene</button> : <form onSubmit={e => { e.preventDefault(); send(mic.on ? mic.text : txt) }}>
      <input aria-label={`Your line in ${LANG[l].name}`} lang={l} value={mic.on ? mic.text : txt} readOnly={mic.on} onChange={e => setTxt(e.target.value)} placeholder="Your line" />
      {canListen && <button type="button" className="plain" onClick={() => { if (mic.on) { setTxt(mic.text); mic.end() } else mic.start() }}>{mic.on ? 'Stop' : 'Speak'}</button>}
      <button className="main" disabled={busy}>Send</button><button type="button" className="quiet" disabled={busy} onClick={() => send('stop')}>End and correct me</button></form>}
  </div>
}
