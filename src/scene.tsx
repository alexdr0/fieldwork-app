import { useEffect, useMemo, useRef, useState } from 'react'
import { play, stop } from './audio'
import { toCyrillic } from './check'
import { LANG, course, type Lang } from './course'
import { useHear, wakeMic, warm, way } from './ears'
import { answered, buzz, sound, stationDone } from './game'
import { Confetti, Guide } from './guide'
import { EarOffer, Hearing, MicButton } from './hearing'
import { passUnit, passed, puzzled, scenes, understand, type Reply, type Scene } from './scenes'
import { addMiss, get, logTime, update, updateLang, useDB } from './store'
import { Sheet } from './native'
import { Speaker, T } from './ui'

type Say = { me?: boolean; t: string; en?: string; ok?: boolean; better?: string }
/**
 * A conversation with a goal. The other person talks, the app listens, works out which of your choices you meant,
 * and the other person answers that. Nothing here needs an AI account.
 */
export function ScenePlay({ l, id, quit }: { l: Lang; id: number; quit: (to?: 'learn') => void }) {
  const s = scenes(l).find(x => x.id === id)!, me = s.woman ? 1 : 0, them = 1 - me, { set } = useDB()
  const [n, setN] = useState(-1), [log, setLog] = useState<Say[]>([]), [tries, setTries] = useState(0), [hint, setHint] = useState(false), [shown, setShown] = useState<Reply | null>(null), [helped, setHelped] = useState(0), [busy, setBusy] = useState(false), [txt, setTxt] = useState(''), [read, setRead] = useState(false), [leaving, setLeaving] = useState(false)
  const t0 = useRef(Date.now()), life = useRef(0), end = useRef<HTMLDivElement>(null), tally = useRef({ n: 0, ok: 0 }), turn = s.turns[n], speak = set.input === 'say' && !!way(l)
  const wants = useMemo(() => shown ? shown.say : turn?.a.flatMap(a => a.say) ?? [], [turn, shown]), ear = useHear(l, wants, t => void hear(t))
  useEffect(() => { warm(l); return () => { life.current++; stop() } }, [])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }) }, [log.length, hint, shown, n])
  const talk = async (t: string, en: string) => { const k = life.current; setLog(x => [...x, { t, en }]); setBusy(true); await play(t, l, them); if (life.current !== k) return false; setBusy(false); return true }
  const go = async (i: number) => {
    setN(i); setTries(0); setHint(false); setShown(null); setRead(false); setTxt('')
    if (i >= s.turns.length) return over()
    if (await talk(s.turns[i].t, s.turns[i].en) && speak) ear.start()
  }
  const over = () => {
    const ok = passed(help.current), stars = Math.max(ok ? 1 : 0, 3 - help.current)
    updateLang(l, p => { p.scenes = { ...p.scenes, [id]: Math.max(p.scenes?.[id] ?? 0, stars) }; p.missions[id] = (p.missions[id] ?? 0) + 1 })
    logTime(l, 'mission', t0.current, Math.min(900, Math.round((Date.now() - t0.current) / 1000)), tally.current.n, tally.current.ok); stationDone(true); ok ? sound.win(true) : sound.soft(); scrollTo(0, 0)
  }
  const help = useRef(0); help.current = helped
  const hear = async (raw: string) => {
    const given = raw.trim(); if (!given || busy || !turn) return
    const u = understand(given, shown ? [shown] : turn.a, l), k = life.current; setTxt('')
    if (u) {
      const r = shown ?? turn.a[u.i]; tally.current.n++; if (!shown) tally.current.ok++
      answered(!shown, true); buzz(1); setLog(x => [...x, { me: true, t: given, ok: true, better: u.exact ? undefined : r.say[0] }])
      if (r.r && !(await talk(r.r.t, r.r.en))) return
      if (life.current === k) void go(n + 1)
      return
    }
    buzz(2); setLog(x => [...x, { me: true, t: given, ok: false }])
    const c = tries + 1; setTries(c); const q = puzzled(l, s.woman, c - 1)
    if (c >= 2) setHint(true)
    if (c >= 3 && !shown) { reveal(); return }
    if (await talk(q.t, q.en) && speak) ear.start()
  }
  const reveal = async () => {
    ear.cancel(); stop(); const r = shown ?? turn.a[0]; if (!shown) { setShown(r); setHelped(helped + 1); tally.current.n++; answered(false, true); updateLang(l, p => addMiss(p, r.intent, r.say[0])) }
    const k = life.current; setBusy(true); await play(r.say[0], l, me); if (life.current !== k) return; setBusy(false); if (speak) ear.start()
  }
  const pass = passed(helped), p = get().by[l], next = id >= p.unit && id < course(l).length
  if (n < 0) return <main className="stage scene intro"><button className="quiet" onClick={() => quit()}>Back</button><Guide mood="talk" size={120} /><p className="ask">Scenario, unit {id}</p><h1>{s.title}</h1><p className="lead">{s.setting}</p>
    <p>You have a conversation. Say it in your own words: what counts is whether they understand you. {id >= p.unit ? `Get through with at most one line shown to you, and you pass unit ${id}.` : ''}</p>
    <EarOffer l={l} need />{!way(l) && <p className="note">Without it, you can type your side.</p>}
    <button className="main" onClick={() => { wakeMic(); t0.current = Date.now(); void go(0) }}>Start talking</button></main>
  if (n >= s.turns.length) return <main className="stage scene intro">{pass && <Confetti />}<Guide mood={pass ? 'cheer' : 'idle'} size={130} /><h1>{pass ? 'They understood you' : 'Nearly there'}</h1>
    <p className="stars" role="img" aria-label={`${Math.max(pass ? 1 : 0, 3 - helped)} of 3 stars`}>{[0, 1, 2].map(i => <svg key={i} viewBox="0 0 24 24" data-on={i < Math.max(pass ? 1 : 0, 3 - helped) || undefined}><path d="m12 2.6 2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" /></svg>)}</p>
    <p className="lead">{helped === 0 ? 'Every line was yours.' : `${helped} ${helped === 1 ? 'line was' : 'lines were'} shown to you.`}{!pass && ' Try it again with at most one.'}</p>
    {pass && next && <button className="main" onClick={() => { passUnit(l, id); quit('learn') }}>Pass unit {id} and go to unit {id + 1}</button>}
    <button className={pass && next ? 'plain' : 'main'} onClick={() => { setLog([]); setHelped(0); tally.current = { n: 0, ok: 0 }; t0.current = Date.now(); void go(0) }}>Do it again</button><button className="quiet" onClick={() => quit()}>{pass && next ? `Stay in unit ${p.unit}` : 'Done'}</button></main>
  const last = log.findLastIndex(x => !x.me)
  return <div className="lesson scene"><header><button className="x" aria-label="End scenario" onClick={() => { ear.cancel(); setLeaving(true) }}><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></svg></button>
    <div className="fill" role="progressbar" aria-label="Scenario" aria-valuemin={0} aria-valuemax={s.turns.length} aria-valuenow={n}><i style={{ width: `${Math.max(3, n / s.turns.length * 100)}%` }} /></div><span className="num note">{n + 1}/{s.turns.length}</span></header>
    <main className="ex" data-kind="scene" data-turn={n} data-busy={busy || undefined}>
      <ol className="chat" aria-live="polite">{log.map((x, i) => <li key={i} className={x.me ? 'user' : 'assistant'} data-ok={x.ok}>
        {x.me ? <span lang={l} className="mine">{l === 'ru' ? toCyrillic(x.t) : x.t}</span> : <><Speaker text={x.t} l={l} voice={them} size="s" label="Hear it again" />{i < last || read ? <span><T l={l}>{x.t}</T><small>{x.en}</small></span> : <span className="wave" data-on={busy || undefined} aria-label="Spoken line"><i /><i /><i /><i /><i /></span>}</>}
        {x.better && <small className="better"><T l={l} latin={false}>{x.better}</T></small>}</li>)}</ol>
      {!read && !busy && <p className="row center"><button type="button" className="quiet" onClick={() => setRead(true)}>Show the words</button><button type="button" className="quiet" onClick={() => { ear.cancel(); void play(log[last].t, l, them, 0.72).then(() => speak && ear.start()) }}>Slower</button></p>}
      <section className="goal"><p className="ask">{shown ? 'Say it after them' : turn.a.length > 1 ? 'Say one of these, your way' : 'Your turn'}</p>
        {shown ? <p className="line"><T l={l} big>{shown.say[0]}</T><Speaker text={shown.say[0]} l={l} voice={me} size="s" /></p> : <ul>{turn.a.map(a => <li key={a.intent}>{a.intent}{hint && <small lang={l}>{a.say[0].split(' ').slice(0, Math.max(1, Math.floor(a.say[0].split(' ').length / 2))).join(' ')} …</small>}</li>)}</ul>}</section>
      <div ref={end} />
    </main>
    <div className="dock">{speak ? <><Hearing ear={ear} />{ear.err && <p className="note">{ear.err}</p>}<div className="row between"><button type="button" className="quiet" disabled={busy} onClick={() => (shown ? void go(n + 1) : hint ? void reveal() : setHint(true))}>{shown ? 'Go on' : hint ? 'Show me' : 'Hint'}</button><MicButton ear={ear} /><button type="button" className="quiet" onClick={() => { ear.cancel(); update(d => { d.set.input = 'type' }) }}>Type</button></div></>
      : <form onSubmit={e => { e.preventDefault(); void hear(txt) }}><input value={txt} disabled={busy} onChange={e => setTxt(e.target.value)} lang={l} aria-label={`Your line in ${LANG[l].name}`} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="send" placeholder={l === 'ru' ? 'In Cyrillic, or as it sounds' : `Your line in ${LANG[l].name}`} /><div className="row between"><button type="button" className="quiet" disabled={busy} onClick={() => (shown ? void go(n + 1) : hint ? void reveal() : setHint(true))}>{shown ? 'Go on' : hint ? 'Show me' : 'Hint'}</button>{way(l) && <button type="button" className="quiet" onClick={() => update(d => { d.set.input = 'say' })}>Speak</button>}<button className="main" disabled={busy || !txt.trim()}>Say it</button></div></form>}</div>
    {leaving && <Sheet label="End scenario" close={() => setLeaving(false)}><p className="lead">Leave this conversation?</p><button className="main" onClick={() => setLeaving(false)}>Keep talking</button><button className="quiet" onClick={() => quit()}>Leave</button></Sheet>}
  </div>
}
const Stars = ({ n }: { n: number }) => <span className="stars sm" aria-label={`${n} of 3 stars`}>{[0, 1, 2].map(i => <svg key={i} viewBox="0 0 24 24" data-on={i < n || undefined}><path d="m12 2.6 2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" /></svg>)}</span>
export function SceneList({ go }: { go: (id: number) => void }) {
  const { set, by } = useDB(), l = set.lang, p = by[l], [all, setAll] = useState(false), list = scenes(l), near = all ? list : list.filter((s: Scene) => Math.abs(s.id - p.unit) <= 2)
  return <><ul className="stations scenes">{near.map(s => <li key={s.id}><button onClick={() => go(s.id)}><b>{s.title}</b><span>{s.setting}</span><small>{p.scenes?.[s.id] !== undefined ? <Stars n={p.scenes[s.id]} /> : `Unit ${s.id}`}</small></button></li>)}</ul>{!all && near.length < list.length && <button className="plain" onClick={() => setAll(true)}>All {list.length} scenarios</button>}</>
}
