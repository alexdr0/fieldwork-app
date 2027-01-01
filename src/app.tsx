import { useEffect, useRef, useState } from 'react'
import { stop, unlock } from './audio'
import { wakeMic } from './ears'
import { EarSetting } from './hearing'
import { ScenePlay, SceneList } from './scene'
import { LANG, LANGS, type Lang } from './course'
import { Friends, Profile, RecoveryCode } from './account'
import { erase, hasCloud, useCloud } from './cloud'
import { Customize } from './customize'
import { Meter, PRIZES, Reels, Standing, resetRun, stationDone, wake } from './game'
import { Offline } from './install'
import { MINUTES, MIX, topUp } from './lessons'
import { Explain, Live } from './live'
import { Method } from './method'
import { Ic, type ICON } from './native'
import { PacePage } from './pace'
import { Goals, Path } from './path'
import { Lesson } from './play'
import { Reminder } from './reminder'
import { PlacementQuiz, Welcome } from './start'
import { Run, type Tally } from './stations'
import { STATION, addCustom, brief, due, get, lettersLeft, parse, parseDebrief, replace, saveFailed, update, useDB, type Leg, type Station } from './store'
import { Sound, T, Toggle } from './ui'

const TABS = { learn: 'Learn', practice: 'Practice', goals: 'Goals', pace: 'Progress', you: 'You' } as const
/** Pages that slide in over You, and go back to it. */
const SUB = { method: 'Method', friends: 'Friends', customize: 'Customize' } as const
type Page = keyof typeof TABS | keyof typeof SUB
const readHash = (): Page => { const h = location.hash.slice(2); return h in TABS || h in SUB ? (h as Page) : 'learn' }

type Active = { l: Lang; unit: number; n: number; key: number } | { l: Lang; unit: number; s: Station; key: number } | { l: Lang; scene: number; key: number }
export function App() {
  const db = useDB(), l = db.set.lang, cloud = useCloud()
  const [page, setPage] = useState<Page>(readHash), [run, setRun] = useState<Active | null>(null), [quiz, setQuiz] = useState(false), [move, setMove] = useState<'push' | 'pop' | ''>(''), spot = useRef<Record<string, number>>({}), was = useRef(page)
  useEffect(() => {
    // When iOS has already slid the page for a back swipe, don't animate it a second time.
    let slid = false
    const pop = (e: PopStateEvent) => { slid = !!(e as any).hasUAVisualTransition }
    const f = () => { const to = readHash(), from = was.current; if (to === from) return setQuiz(false); spot.current[from] = scrollY; was.current = to; setMove(slid ? '' : to in SUB ? 'push' : from in SUB ? 'pop' : ''); slid = false; setPage(to); setRun(null); setQuiz(false); requestAnimationFrame(() => scrollTo(0, from in SUB ? spot.current[to] ?? 0 : 0)) }
    addEventListener('popstate', pop); addEventListener('hashchange', f); return () => { removeEventListener('popstate', pop); removeEventListener('hashchange', f) }
  }, [])
  useEffect(() => { document.title = run ? 'Lesson | Fieldwork' : page === 'learn' ? 'Fieldwork: Spanish, French and Russian' : `${{ ...TABS, ...SUB }[page]} | Fieldwork` }, [page, run])
  const ready = () => { unlock(); wakeMic(); wake(); resetRun(); scrollTo(0, 0) }
  const go = (unit = get().by[l].unit, n = get().by[l].lesson) => { ready(); setRun({ l, unit, n, key: Date.now() }) }
  const scene = (id: number) => { ready(); setRun({ l, scene: id, key: Date.now() }) }
  useEffect(() => { document.body.classList.toggle('in', !!run || quiz || !db.set.ready || !!cloud.code) }, [run, quiz, db.set.ready, cloud.code])
  if (cloud.code) return <RecoveryCode />
  if (!db.set.ready) return <Welcome />
  if (run && 'n' in run) return <Lesson key={run.key} l={run.l} unit={run.unit} n={run.n} quit={() => setRun(null)} again={() => go()} />
  if (run && 'scene' in run) return <ScenePlay key={run.key} l={run.l} id={run.scene} quit={to => { setRun(null); if (to) location.hash = '#/learn' }} />
  if (run) return <Session key={run.key} l={run.l} unit={run.unit} s={run.s} quit={() => setRun(null)} />
  if (quiz) return <main className="welcome"><PlacementQuiz l={l} done={() => { setQuiz(false); location.hash = '#/learn' }} skip={() => setQuiz(false)} /></main>
  const sub = page in SUB, tab = sub ? 'you' : page
  return <>
    <nav aria-label="Main"><a href="#/learn" className="brand">Fieldwork</a>{(Object.keys(TABS) as (keyof typeof TABS)[]).map(p => <a key={p} href={`#/${p}`} aria-current={p === tab ? 'page' : undefined} onClick={() => { if (p === page) scrollTo({ top: 0, behavior: 'smooth' }) }}><Ic n={p as keyof typeof ICON} /><span>{TABS[p]}</span>{p === 'goals' && db.set.rewards && db.game.pulls > 0 && <i className="badge" aria-label={`${db.game.pulls} pulls waiting`}>{db.game.pulls}</i>}</a>)}</nav>
    {sub && <div className="bar"><a href="#/you"><Ic n="back" />You</a><b>{SUB[page as keyof typeof SUB]}</b><span /></div>}
    {saveFailed && <p className="alert" role="alert">This browser isn’t saving your progress. Leave private browsing, or export a copy under You before you close the page.</p>}
    <main key={page} className={`page ${move}`}>
      {page === 'learn' && <Path go={go} scene={scene} />}
      {page === 'practice' && <Practice mix={() => go(get().by[l].unit, MIX)} scene={scene} go={s => { ready(); setRun({ l, unit: get().by[l].unit, s, key: Date.now() }) }} />}
      {page === 'goals' && <Goals><Standing /></Goals>}
      {page === 'pace' && <PacePage languages={<Languages />} />}
      {page === 'method' && <Method />}
      {page === 'friends' && <Friends />}
      {page === 'customize' && <Customize />}
      {page === 'you' && <You quiz={() => { unlock(); setQuiz(true); scrollTo(0, 0) }} />}
    </main>
  </>
}

/** A native picker, so the phone shows its own. */
function Languages() {
  const { set } = useDB()
  return <label className="lang"><span className="sr">Language</span><select value={set.lang} onChange={e => { stop(); const x = e.target.value as Lang; update(d => { d.set.lang = x }) }}>{LANGS.map(x => <option key={x} value={x}>{LANG[x].name}</option>)}</select></label>
}

/** Ten minutes on one skill. Time left over goes to the weakest other one. */
function Session({ l, unit, s: first, quit }: { l: Lang; unit: number; s: Station; quit: () => void }) {
  const [legs, setLegs] = useState<Leg[]>([{ s: first, min: MINUTES }]), [i, setI] = useState(0), [sec, setSec] = useState(0), [spent, setSpent] = useState(0), [res, setRes] = useState<Record<number, Tally>>({}), [bank, setBank] = useState(false), [over, setOver] = useState(false)
  const t0 = useRef(Date.now()), leg = legs[i]
  const done = (r: typeof res) => { if (Object.values(r).some(x => x.done)) stationDone(); setOver(true) }
  const finish = (t: Tally) => {
    const r = { ...res, [i]: t }, total = spent + sec, left = MINUTES * 60 - total
    setRes(r); setSpent(total); setSec(0)
    // Keep to ten minutes: a slow station shortens the ones after it, and spare time goes to the weakest skill.
    const past = legs.slice(0, i + 1).map((x, k) => (k === i ? { ...x, min: Math.max(1, Math.round(sec / 60)) } : x)), rest = legs.slice(i + 1)
    const scale = left / 60 / rest.reduce((a, x) => a + x.min, 0), ahead = rest.map(x => ({ ...x, min: Math.max(1, Math.round(x.min * Math.min(1.5, scale) * 2) / 2) }))
    const next = t.done && !rest.length && left > 75 && legs.length < 9 ? [topUp(l, Math.min(left > 240 ? 3 : 4, Math.round(left / 30) / 2), leg.s)] : ahead
    setLegs([...past, ...next]); scrollTo(0, 0)
    if (!next.length || left < 20) return done(r)
    if (get().set.rewards && get().game.pulls > 0) setBank(true)
    setI(i + 1)
  }
  const now = useRef(finish); now.current = finish // a station keeps the callback it started with
  const s = spent + sec
  return <div className="session">
    <header><button className="quiet" onClick={quit}>{over ? 'Close' : 'End lesson'}</button><span className="brand num">{over ? LANG[l].name : `${Math.floor(Math.max(0, MINUTES * 60 - s) / 60)}:${String(Math.max(0, MINUTES * 60 - s) % 60).padStart(2, '0')}`}</span>{!over ? <button className="quiet" onClick={() => finish({ done: 0, ok: 0 })}>Skip</button> : <span />}</header>
    <div className="steps wide" role="progressbar" aria-label="Lesson" aria-valuemin={0} aria-valuemax={legs.length} aria-valuenow={over ? legs.length : i}>{legs.map((x, k) => <i key={k} style={{ flexGrow: x.min }}><b style={{ width: `${over || k < i ? 100 : k > i ? 0 : Math.min(100, sec / 60 / x.min * 100)}%` }} /></i>)}</div>
    {!over && <Meter />}
    <main>{bank && !over ? <div className="stage"><h1 className="station">Payout</h1><Reels next={() => setBank(false)} label={`Next: ${STATION[leg.s].name}`} /></div> : over ? <Debrief l={l} legs={legs} res={res} t0={t0.current} quit={quit} />
      : <section aria-label={STATION[leg.s].name}><h1 className="station">{STATION[leg.s].name}</h1><Run key={i} s={leg.s as Exclude<Station, 'live'>} l={l} min={leg.min} unit={unit} finish={t => now.current(t)} tick={setSec} /></section>}</main>
  </div>
}

function Debrief({ l, legs, res, t0, quit }: { l: Lang; legs: Leg[]; res: Record<number, Tally>; t0: number; quit: () => void }) {
  const db = useDB(), p = db.by[l], mins = db.log.filter(x => x.lang === l && x.at >= t0).reduce((a, x) => a + x.sec, 0) / 60
  const miss = p.misses.filter(x => x.at >= t0).slice(0, 12)
  const rows = Object.values(legs.reduce((a, g, i) => { const r = res[i], o = a[g.s] ?? { s: g.s, done: 0, ok: 0 }; a[g.s] = { s: g.s, done: o.done + (r?.done ?? 0), ok: o.ok + (r?.ok ?? 0) }; return a }, {} as Record<string, { s: Station; done: number; ok: number }>))
  return <div className="stage wide">
    <h1>Done</h1>
    <p className="lead">{STATION[legs[0].s].name}, {mins < 1 ? 'under 1 min' : `${Math.round(mins)} min`}.</p>
    <table><tbody>{rows.map(r => <tr key={r.s}><th scope="row">{STATION[r.s].name}</th><td>{r.done ? r.s === 'fluency' || r.s === 'story' ? 'Done' : `${r.ok} of ${r.done} right` : 'Skipped'}</td></tr>)}</tbody></table>
    {get().set.rewards && <Standing />}
    {miss.length > 0 && <><h2>Work on these</h2><ul className="misses">{miss.map(m => <li key={m.t}><span>{m.cue}</span><span><T l={l}>{m.t}</T> <Sound text={m.t} l={l} /></span><Explain l={l} cue={m.cue} t={m.t} /></li>)}</ul></>}
    <div className="marks"><button className="main" onClick={quit}>Finish</button></div>
  </div>
}

/** Opens the learner's own ChatGPT with a briefing, and takes the corrections back. */
export function HandOff({ l, unit }: { l: Lang; unit: number }) {
  const p = useDB().by[l], text = brief(l, unit, p), [copied, setCopied] = useState(''), [paste, setPaste] = useState(''), [msg, setMsg] = useState('')
  const found = parseDebrief(paste)
  return <div className="handoff">
    <p>Open a live role-play in your own ChatGPT account. It gets your unit and your recent mistakes, plays a character, and finishes with a list of corrections.</p>
    <div className="controls"><a className="plain" href={`https://chatgpt.com/?q=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Open in ChatGPT</a>
      <button className="plain" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied('Copied'), () => setCopied('Copy failed. Select the text below.'))}>{copied === 'Copied' ? 'Copied' : 'Copy the briefing'}</button></div>
    {copied.startsWith('Copy failed') && <><p className="note">{copied}</p><textarea readOnly value={text} rows={8} aria-label="Briefing" /></>}
    <p className="note">For speaking practice, switch to voice once the chat has started.</p>
    <label>Paste the corrections here<textarea rows={4} value={paste} onChange={e => { setPaste(e.target.value); setMsg('') }} placeholder={{ es: 'I went to the market | Fui al mercado', fr: 'I went to the market | Je suis allé au marché', ru: 'I went to the market | Я ходил на рынок' }[l]} /></label>
    <div className="controls"><button className="plain" disabled={!found.length} onClick={() => { const n = addCustom(l, found); setMsg(n ? `${n} added. They come up first under New.` : 'You already have these.'); setPaste('') }}>{found.length ? `Add ${found.length} to my phrases` : 'Add to my phrases'}</button></div>
    {(msg || (paste.trim() && !found.length)) && <p className="note" role="status">{msg || 'No lines in the form “English | translation” yet.'}</p>}
  </div>
}

function Practice({ go, mix, scene }: { go: (s: Station) => void; mix: () => void; scene: (id: number) => void }) {
  const { set, by } = useDB(), l = set.lang, p = by[l]
  const state: Partial<Record<Station, string>> = { recall: `${due(l).length} due`, letters: lettersLeft(p) ? `${lettersLeft(p)} letters left` : 'All letters known' }
  const list = (['recall', 'learn', 'ear', 'drill', 'mission', 'fluency', 'story', ...(l === 'ru' ? ['letters'] : [])] as Station[])
  return <><div className="title"><h1>Practice</h1><Languages /></div><section className="mixcard"><div><h2>Daily mix</h2><p>Ten minutes from everything you’ve met so far, different every time. Do it as often as you like.</p></div><button className="main" onClick={mix}>Start the mix</button></section>
    <h2>Scenarios</h2><p>Talk your way through a situation. The app listens and answers what you said. Get through a unit’s scenario and you can move past the unit.</p><SceneList go={scene} />
    <h2>One skill</h2><p>Ten minutes on one thing, from unit {p.unit}. This doesn’t move your plan.</p>
    <ul className="stations">{list.map(s => <li key={s}><button onClick={() => go(s)}><b>{STATION[s].name}</b><span>{STATION[s].what}</span><small>{state[s]}</small></button></li>)}</ul>
    <h2>Live conversation</h2><LiveOrHandOff l={l} unit={p.unit} /></>
}
function LiveOrHandOff({ l, unit }: { l: Lang; unit: number }) {
  return <><p>Talk with an AI that knows your unit and your recent mistakes. Choose where it runs.</p><Live key={l} l={l} unit={unit} /><h2>Or use the ChatGPT app</h2><HandOff l={l} unit={unit} /></>
}

const Row = ({ href, children, note }: { href: string; children: React.ReactNode; note?: string }) => <a className="rowlink" href={href}><span>{children}</span>{note && <small>{note}</small>}<Ic n="next" /></a>
function You({ quiz }: { quiz: () => void }) {
  const { set, by } = useDB(), p = by[set.lang], [msg, setMsg] = useState(''), file = useRef<HTMLInputElement>(null), [sure, setSure] = useState(false)
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(get())], { type: 'application/json' })); a.download = `fieldwork-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
  return <><h1>You</h1>
    <Profile />
    <section className="group list"><Row href="#/customize" note={`${set.guide}, colors, challenge`}>Customize</Row>{hasCloud && <Row href="#/friends">Friends</Row>}<Row href="#/method" note="Where it all comes from">Method</Row></section>
    <Reminder />
    <section className="measure"><h2>Your level</h2><p>{p.placed ? `The quiz put you at unit ${p.placed.unit} in ${LANG[set.lang].name} on ${new Date(p.placed.at).toLocaleDateString()}.` : `A two-minute quiz finds the right unit in ${LANG[set.lang].name}.`}</p><div className="controls"><button className="plain" onClick={quiz}>{p.placed ? 'Take the quiz again' : 'Take the quiz'}</button></div></section>
    <section className="measure"><h2>Answering</h2>
      <Toggle on={set.mic} set={b => update(d => { d.set.mic = b })} note="Fieldwork listens, marks what you said and moves on when you stop talking.">Listen to my answers</Toggle>
      <EarSetting l={set.lang} /><p className="note">Without the download, Chrome and Safari do the listening and may send the sound to Google or Apple. That doesn’t work in a Home Screen app on iPhone.</p>
      <Toggle on={set.latin} set={b => update(d => { d.set.latin = b })} note="Turn this off as soon as you can read the alphabet. It slows you down after that.">Show Latin letters under Russian</Toggle></section>
    <section className="measure"><h2>Rewards</h2>
      <Toggle on={set.rewards} set={b => update(d => { d.set.rewards = b })} note="Points, runs, reels and streaks. Turn them off and the lessons stay the same.">Play for points</Toggle>
      {set.rewards && <><details className="aside"><summary>How the reels pay</summary><table><tbody>{PRIZES.map(p => <tr key={p.id}><th scope="row">{p.what}</th><td className="num">{Math.round(p.p * 100)}%</td></tr>)}</tbody></table><p className="note">You earn a pull for every 12 answers, for each daily goal, and for the first lesson you finish each day. A chest holds two. Every pull pays, and nothing can be lost or bought. About one answer in nine pays five times as much. Answers you mark yourself pay the same whatever you mark, so mark them honestly.</p></details></>}</section>
    <section className="measure"><h2>Your data</h2><p>{useCloud().name ? 'Your progress is on this device and in your account. You can also keep a copy as a file.' : 'Progress is stored on this device only. Export it to keep a copy.'}</p>
      <div className="controls"><button className="plain" onClick={save}>Export progress</button><button className="plain" onClick={() => file.current?.click()}>Import progress</button><button className="plain" onClick={() => (sure ? (erase(), scrollTo(0, 0)) : setSure(true))}>{sure ? 'Erase everything now' : 'Erase progress'}</button>{sure && <button className="quiet" onClick={() => setSure(false)}>Keep it</button>}</div>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { replace(parse(await f.text())); setMsg('Progress imported.') } catch { setMsg('That file isn’t a Fieldwork export.') } }} />
      {msg && <p role="status">{msg}</p>}</section>
    <section className="measure"><h2>Offline</h2><Offline key={set.lang} l={set.lang} /></section>
    <section className="measure"><h2>Credits</h2><p>Voices are synthetic, made with Supertonic 3. Word frequencies come from the OpenSubtitles lists by Hermit Dave (CC BY-SA 4.0). Listening uses NVIDIA’s FastConformer for Spanish and French and the Vosk small model for Russian (Apache 2.0). Fieldwork is independent and has no connection to the CIA, the State Department or any other agency.</p></section></>
}
