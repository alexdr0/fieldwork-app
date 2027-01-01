import { useEffect, useRef, useState } from 'react'
import { ask as askAI, isLocal, options, orKey, orReturn, orSignIn, orSignOut, type Msg, type Option, type Status } from './ai'
import { LANG, type Lang } from './course'
import { addCustom, brief, parseDebrief, update, updateLang, useDB } from './store'
import { useListen, canListen } from './audio'

const json = (path: string) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
const back = typeof location !== 'undefined' && location.search.includes('code=') ? orReturn() : Promise.resolve(null)

/** Conversation inside the app, on whichever AI the learner picks. */
export function Live({ l, unit }: { l: Lang; unit: number }) {
  const { set } = useDB(), [st, setSt] = useState<Status | null>(null), [opts, setOpts] = useState<Option[] | null>(null), [msg, setMsg] = useState(''), [, again] = useState(0)
  const status = async () => { const s: Status | null = isLocal ? await fetch('/api/status').then(r => (r.ok && r.headers.get('content-type')!.includes('json') ? r.json() : null)).catch(() => null) : null; setSt(s); setOpts(await options(l, s)) }
  useEffect(() => { status(); back.then(e => { if (e !== null) { setMsg(e); if (!e) update(d => { d.set.ai = 'openrouter' }); again(n => n + 1) } }); if (!isLocal) return; addEventListener('focus', status); return () => removeEventListener('focus', status) }, [])
  if (!opts) return <p className="note">Checking what this device can run.</p>
  const o = opts.find(x => x.id === set.ai && !x.off)
  const open = async (path: string) => { const w = window.open('', '_blank'); const r = await json(path).then(r => r.json()).catch(() => ({ error: 'The local server stopped.' })); if (r.url && w) w.location.href = r.url; else { w?.close(); setMsg(r.error ?? 'Could not open the sign-in page.') } }
  const gate = !o ? null
    : o.id === 'plan' && !st?.in ? <a className="main" href="/auth/start" target="_blank" rel="noreferrer">Continue with ChatGPT</a>
    : o.id === 'codex' && !st?.codex.in ? <button className="main" onClick={() => open('/api/codex/signin')}>Sign in to Codex</button>
    : o.id === 'openrouter' && !orKey() ? <button className="main" onClick={() => orSignIn()}>Sign in with OpenRouter</button> : null
  return <div className="live">
    <div className="pick" role="radiogroup" aria-label="Who you talk to">{opts.map(x => <label key={x.id} data-off={x.off ? true : undefined}><input type="radio" name="ai" checked={o?.id === x.id} disabled={!!x.off} onChange={() => { setMsg(''); update(d => { d.set.ai = x.id }) }} /><span><b>{x.name}</b><small>{x.off ?? x.what}</small></span></label>)}</div>
    {msg && <p className="alert" role="alert">{msg}</p>}
    {o && (gate ?? <Talk key={o.id + l} o={o} l={l} unit={unit} />)}
    {o?.id === 'plan' && st?.in && <p className="note">Signed in{st.name ? ` as ${st.name}` : ''}. <a href="https://chatgpt.com/#settings" target="_blank" rel="noreferrer">Manage usage</a> <button className="quiet" onClick={() => json('/api/signout').then(status)}>Sign out</button></p>}
    {o?.id === 'openrouter' && orKey() && <p className="note">You stay signed in until you close the app. <button className="quiet" onClick={() => { orSignOut(); again(n => n + 1) }}>Sign out</button></p>}
  </div>
}

function Talk({ o, l, unit }: { o: Option; l: Lang; unit: number }) {
  const p = useDB().by[l]
  const [msgs, setMsgs] = useState<Msg[]>([]), [txt, setTxt] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [load, setLoad] = useState(''), [found, setFound] = useState<{ en: string; t: string }[]>([]), [note, setNote] = useState('')
  const sys = useRef(''), mic = useListen(l), ctl = useRef<AbortController | null>(null)
  useEffect(() => () => ctl.current?.abort(), [])
  const keep = (f: { en: string; t: string }[]) => { const n = addCustom(l, f); updateLang(l, q => { q.misses = [...f.map(x => ({ at: Date.now(), cue: x.en, t: x.t })), ...q.misses].slice(0, 40) }); setFound([]); setNote(n ? `${n} added. They come up first under New.` : 'You already have these.') }
  const run = async (h: Msg[]) => {
    setBusy(true); setErr(''); setMsgs([...h, { role: 'assistant', content: '' }])
    const c = ctl.current = new AbortController(); let out = ''
    try {
      out = await askAI(o.id, { system: sys.current, msgs: h, l, signal: c.signal, onLoad: setLoad, onText: t => { out = t; setLoad(''); setMsgs([...h, { role: 'assistant', content: t }]) } })
      const f = h.length > 2 ? parseDebrief(out) : []
      if (f.length) o.careful ? keep(f) : setFound(f)
    } catch (e: any) { if (c.signal.aborted) return; setErr(e.message || 'The reply failed.'); setMsgs(out ? [...h, { role: 'assistant', content: out }] : h) }
    setLoad(''); setBusy(false)
  }
  const begin = () => { sys.current = brief(l, unit, p); setNote(''); setFound([]); run([{ role: 'user', content: 'Begin the scene.' }]) }
  const send = (s: string) => { if (!s.trim() || busy) return; mic.end(); mic.clear(); setTxt(''); run([...msgs, { role: 'user', content: s.trim() }]) }
  return <>
    {!o.careful && <p className="note">Small models keep a conversation going, but they make mistakes{l === 'ru' ? ', most of all in Russian' : ''}. Don’t learn new forms from them.</p>}
    {msgs.length > 1 || busy ? <ol className="chat" aria-live="polite">{msgs.slice(1).map((m, i) => <li key={i} className={m.role} lang={l}>{m.content || load || '…'}</li>)}</ol> : null}
    {err && <p className="alert" role="alert">{err}</p>}{note && <p role="status">{note}</p>}
    {found.length > 0 && <div className="controls"><button className="plain" onClick={() => keep(found)}>Add {found.length} corrections to my phrases</button></div>}
    {msgs.length < 2 ? <button className="main" onClick={begin} disabled={busy}>Begin the scene</button> : <form onSubmit={e => { e.preventDefault(); send(mic.on ? mic.text : txt) }}>
      <input aria-label={`Your line in ${LANG[l].name}`} lang={l} value={mic.on ? mic.text : txt} readOnly={mic.on} onChange={e => setTxt(e.target.value)} placeholder="Your line" />
      {canListen && <button type="button" className="plain" onClick={() => { if (mic.on) { setTxt(mic.text); mic.end() } else mic.start() }}>{mic.on ? 'Stop' : 'Speak'}</button>}
      <button className="main" disabled={busy}>Send</button><button type="button" className="quiet" disabled={busy} onClick={() => send('stop')}>End and correct me</button></form>}
  </>
}
