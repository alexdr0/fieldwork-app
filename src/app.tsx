import { useEffect, useMemo, useRef, useState } from 'react'
import { canListen, stop, unlock } from './audio'
import { LANG, LANGS, course, type Lang } from './course'
import { Friends, FriendsToday, Profile, RecoveryCode } from './account'
import { erase, useCloud } from './cloud'
import { Finishes, Meter, PRIZES, Reels, Standing, resetRun, stationDone, wake } from './game'
import { InstallHint, Offline } from './install'
import { MINUTES, SYLLABUS, complete, lesson, pace, paceWords, topUp } from './lessons'
import { Explain, Live } from './live'
import { Method } from './method'
import { PacePage } from './pace'
import { Reminder } from './reminder'
import { PlacementQuiz, Welcome } from './start'
import { Run, type Tally } from './stations'
import { STATION, addCustom, brief, due, get, lettersLeft, parse, parseDebrief, replace, saveFailed, update, updateLang, useDB, type Leg, type Station } from './store'
import { Dial, Lamp, Scale, Sound, Speaker, T, Toggle, Tx } from './ui'

const PAGES = { today: 'Today', plan: 'Plan', practice: 'Practice', pace: 'Pace', you: 'You', method: 'Method', friends: 'Friends' } as const
type Page = keyof typeof PAGES
const readHash = (): Page => { const h = location.hash.slice(2) as Page; return h in PAGES ? h : 'today' }
const min1 = (n: number) => (n < 1 ? 'under 1 min' : `${Math.round(n)} min`)

/** n is the lesson's place in its unit. Practice has none, and doesn't move the plan. */
type Active = { l: Lang; legs: Leg[]; unit: number; n?: number; title: string }
export function App() {
  const db = useDB(), l = db.set.lang, cloud = useCloud()
  const [page, setPage] = useState<Page>(readHash), [run, setRun] = useState<Active | null>(null), [quiz, setQuiz] = useState(false)
  useEffect(() => { const f = () => { setPage(readHash()); setRun(null); setQuiz(false); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { document.title = run ? 'Lesson | Fieldwork' : page === 'today' ? 'Fieldwork: Spanish, French and Russian' : `${PAGES[page]} | Fieldwork` }, [page, run])
  const start = (x: Omit<Active, 'l'>) => { unlock(); wake(); resetRun(); setRun({ l, ...x }); scrollTo(0, 0) }
  const go = (unit?: number, n?: number) => { const x = lesson(l, unit, n); start({ legs: x.legs, unit: x.unit, n: x.n, title: x.name }) }
  const one = (s: Station, unit = get().by[l].unit) => start({ legs: [{ s, min: MINUTES }], unit, title: STATION[s].name })
  useEffect(() => { document.documentElement.dataset.finish = db.set.rewards ? db.game.finish : 'graphite' }, [db.game.finish, db.set.rewards])
  useEffect(() => { document.body.classList.toggle('in', !!run || quiz || !db.set.ready || !!cloud.code) }, [run, quiz, db.set.ready, cloud.code])
  if (cloud.code) return <RecoveryCode />
  if (!db.set.ready) return <Welcome />
  if (run) return <Session key={`${run.unit}.${run.n}.${run.title}`} {...run} quit={() => setRun(null)} />
  if (quiz) return <main className="welcome"><PlacementQuiz l={l} done={() => { setQuiz(false); location.hash = '#/plan' }} skip={() => setQuiz(false)} /></main>
  return <>
    <header><a href="#/today" className="brand">Fieldwork</a>
      <nav aria-label="Main">{(Object.keys(PAGES) as Page[]).filter(p => p !== 'method' && p !== 'friends').map(p => <a key={p} href={`#/${p}`} aria-current={p === page || (p === 'you' && (page === 'method' || page === 'friends')) ? 'page' : undefined}>{PAGES[p]}</a>)}</nav></header>
    {saveFailed && <p className="alert" role="alert">This browser isn’t saving your progress. Leave private browsing, or export a copy under You before you close the page.</p>}
    <main>
      {page === 'today' && <><InstallHint /><Today go={go} /></>}
      {page === 'plan' && <Plan go={go} quiz={() => { unlock(); setQuiz(true); scrollTo(0, 0) }} />}
      {page === 'practice' && <Practice go={one} />}
      {page === 'pace' && <PacePage languages={<Languages />} />}
      {page === 'method' && <Method />}
      {page === 'friends' && <Friends />}
      {page === 'you' && <You />}
    </main>
  </>
}

/** A native picker, so the phone shows its own. */
function Languages() {
  const { set } = useDB()
  return <label className="lang"><span className="sr">Language</span><select value={set.lang} onChange={e => { stop(); const x = e.target.value as Lang; update(d => { d.set.lang = x }) }}>{LANGS.map(x => <option key={x} value={x}>{LANG[x].name}</option>)}</select></label>
}

function Today({ go }: { go: (unit?: number, n?: number) => void }) {
  const db = useDB(), l = db.set.lang, p = db.by[l], x = useMemo(() => lesson(l, undefined, undefined, db), [db, l]), u = course(l)[p.unit - 1]
  const t = pace(p, db.set.goal), met = t.today >= db.set.goal
  return <>
    <div className="title"><h1>Today</h1><Languages /></div>
    <section className="device" aria-label="Next lesson">
      <div className="left">
        <p className="ask">Unit {u.id}, {u.title}</p>
        <h2>{x.name}</h2>
        <p>{x.what}</p>
        {x.why.length > 0 && <p className="note">{x.why.join(' ')}</p>}
        <button className="main start" onClick={() => go()}>{met ? 'Start an extra lesson' : 'Start lesson'}</button>
      </div>
      <div className="right"><Dial value={db.set.goal} done={t.today} set={m => update(d => { d.set.goal = m })} />
        <p className="note">{t.today} of {db.set.goal} done today</p></div>
      <Scale legs={x.legs} name={s => STATION[s as Station].name} />
    </section>
    <p className="paceline"><a href="#/pace"><Lamp c={!t.began ? 'off' : t.delta < 0 ? 'on' : 'ok'} />{paceWords(t)}</a></p>
    <Standing />
    <FriendsToday />
  </>
}

function Session({ l, legs: first, unit, n, title, quit }: Active & { quit: () => void }) {
  const [legs, setLegs] = useState(first), [i, setI] = useState(0), [sec, setSec] = useState(0), [spent, setSpent] = useState(0), [res, setRes] = useState<Record<number, Tally>>({}), [opened, setOpened] = useState(false), [bank, setBank] = useState(false), [over, setOver] = useState(false)
  const t0 = useRef(Date.now()), leg = legs[i]
  const done = (r: typeof res, total: number, xs: Leg[]) => {
    const tried = xs.filter((_, k) => r[k]?.done).length
    if (n !== undefined && tried * 2 >= xs.length) { setOpened(complete(l, unit, n, total)); stationDone() }
    else if (tried) stationDone()
    setOver(true)
  }
  const finish = (t: Tally) => {
    const r = { ...res, [i]: t }, total = spent + sec, left = MINUTES * 60 - total
    setRes(r); setSpent(total); setSec(0)
    // Keep to ten minutes: a slow station shortens the ones after it, and spare time goes to the weakest skill.
    const past = legs.slice(0, i + 1).map((x, k) => (k === i ? { ...x, min: Math.max(1, Math.round(sec / 60)) } : x)), rest = legs.slice(i + 1)
    const scale = left / 60 / rest.reduce((a, x) => a + x.min, 0), ahead = rest.map(x => ({ ...x, min: Math.max(1, Math.round(x.min * Math.min(1.5, scale) * 2) / 2) }))
    const next = t.done && !rest.length && left > 75 && legs.length < 9 ? [topUp(l, Math.min(left > 240 ? 3 : 4, Math.round(left / 30) / 2), leg.s)] : ahead
    setLegs([...past, ...next]); scrollTo(0, 0)
    if (!next.length || left < 20) return done(r, total, past)
    if (get().set.rewards && get().game.pulls > 0) setBank(true)
    setI(i + 1)
  }
  const now = useRef(finish); now.current = finish // a station keeps the callback it started with
  const s = spent + sec
  return <div className="session">
    <header><button className="quiet" onClick={quit}>{over ? 'Close' : 'End lesson'}</button><span className="brand num">{over ? LANG[l].name : `${Math.floor(Math.max(0, MINUTES * 60 - s) / 60)}:${String(Math.max(0, MINUTES * 60 - s) % 60).padStart(2, '0')}`}</span>{!over ? <button className="quiet" onClick={() => finish({ done: 0, ok: 0 })}>Skip</button> : <span />}</header>
    <div className="steps wide" role="progressbar" aria-label="Lesson" aria-valuemin={0} aria-valuemax={legs.length} aria-valuenow={over ? legs.length : i}>{legs.map((x, k) => <i key={k} style={{ flexGrow: x.min }}><b style={{ width: `${over || k < i ? 100 : k > i ? 0 : Math.min(100, sec / 60 / x.min * 100)}%` }} /></i>)}</div>
    {!over && <Meter />}
    <main>{bank && !over ? <div className="stage"><h1 className="station">Payout</h1><Reels next={() => setBank(false)} label={`Next: ${STATION[leg.s].name}`} /></div> : over ? <Debrief l={l} legs={legs} res={res} t0={t0.current} n={n} title={title} opened={opened} quit={quit} />
      : <section aria-label={STATION[leg.s].name}><h1 className="station">{STATION[leg.s].name}</h1><Run key={i} s={leg.s as Exclude<Station, 'live'>} l={l} min={leg.min} unit={unit} finish={t => now.current(t)} tick={setSec} /></section>}</main>
  </div>
}

function Debrief({ l, legs, res, t0, n, title, opened, quit }: { l: Lang; legs: Leg[]; res: Record<number, Tally>; t0: number; n?: number; title: string; opened: boolean; quit: () => void }) {
  const db = useDB(), p = db.by[l], t = pace(p, db.set.goal), x = lesson(l)
  const mins = db.log.filter(x => x.lang === l && x.at >= t0).reduce((a, x) => a + x.sec, 0) / 60
  const miss = p.misses.filter(x => x.at >= t0).slice(0, 12)
  const rows = Object.values(legs.reduce((a, g, i) => { const r = res[i], o = a[g.s] ?? { s: g.s, done: 0, ok: 0 }; a[g.s] = { s: g.s, done: o.done + (r?.done ?? 0), ok: o.ok + (r?.ok ?? 0) }; return a }, {} as Record<string, { s: Station; done: number; ok: number }>))
  return <div className="stage wide">
    <h1>{n === undefined ? 'Done' : 'Lesson done'}</h1>
    <p className="lead">{title}, {min1(mins)}.{opened && ` Unit ${p.unit}, ${course(l)[p.unit - 1].title}, is open.`}</p>
    {n !== undefined && <p><Lamp c={t.delta < 0 ? 'on' : 'ok'} />{t.today >= db.set.goal ? `That’s your ${db.set.goal === 1 ? 'lesson' : `${db.set.goal} lessons`} for today.` : `${t.today} of ${db.set.goal} today.`} {paceWords(t)}.</p>}
    <table><tbody>{rows.map(r => <tr key={r.s}><th scope="row">{STATION[r.s].name}</th><td>{r.done ? r.s === 'fluency' || r.s === 'story' ? 'Done' : `${r.ok} of ${r.done} right` : 'Skipped'}</td></tr>)}</tbody></table>
    {get().set.rewards && <Standing />}
    {miss.length > 0 && <><h2>Work on these</h2><ul className="misses">{miss.map(m => <li key={m.t}><span>{m.cue}</span><span><T l={l}>{m.t}</T> <Sound text={m.t} l={l} /></span><Explain l={l} cue={m.cue} t={m.t} /></li>)}</ul></>}
    {n !== undefined && <p>Next: {x.name}. {x.what}</p>}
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

function Plan({ go, quiz }: { go: (unit: number, n: number) => void; quiz: () => void }) {
  const db = useDB(), l = db.set.lang, p = db.by[l], [open, setOpen] = useState(p.unit), t = pace(p, db.set.goal)
  useEffect(() => setOpen(get().by[l].unit), [l])
  return <><div className="title"><h1>Plan</h1><Languages /></div>
    <p className="lead">{t.left ? `${t.left} ten-minute lessons to go.` : 'You have finished every unit.'}</p>
    <ol className="units">{course(l).map(u => { const on = open === u.id, cur = u.id === p.unit, past = u.id < p.unit, did = new Set(p.done.filter(x => x.unit === u.id).map(x => x.n)); return <li key={u.id} data-open={on || undefined}>
      <button className="unit" aria-expanded={on} onClick={() => setOpen(on ? 0 : u.id)}><span className="n">{u.id}</span><span><b>{u.title}</b><small>{u.goal}</small></span><span className="pct"><Lamp c={cur ? 'on' : past ? 'ok' : 'off'} />{cur ? 'Now' : past ? 'Done' : ''}</span></button>
      {on && <div className="detail">
        <ol className="lessons">{SYLLABUS.slice(0, cur && p.lesson === 6 ? 7 : 6).map((x, n) => { const now = cur && n === p.lesson, ok = past || did.has(n) || (cur && n < p.lesson); return <li key={n}><button onClick={() => go(u.id, n)} aria-current={now || undefined}><Lamp c={now ? 'on' : ok ? 'ok' : 'off'} /><span><b>{x.name}</b><small>{x.what}</small></span><small>{now ? 'Next' : ok ? 'Again' : '10 min'}</small></button></li> })}</ol>
        {!cur && <div className="controls"><button className="plain" onClick={() => updateLang(l, q => { q.unit = u.id; q.lesson = 0; q.moved = Date.now() })}>Make this my unit</button></div>}
        <details className="aside"><summary>The pattern</summary><p><Tx>{u.note}</Tx></p></details>
        <details className="aside"><summary>All {u.items.length} phrases and words</summary><table className="vocab"><tbody>{u.items.map(x => <tr key={x.id}><td><Speaker text={x.t} l={l} size="s" label={`Play ${x.en}`} /></td><td><T l={l}>{x.t}</T></td><td>{x.en}</td></tr>)}</tbody></table></details>
      </div>}</li> })}</ol>
    <section className="measure"><h2>Wrong level?</h2><p>{p.placed ? `The quiz put you at unit ${p.placed.unit} on ${new Date(p.placed.at).toLocaleDateString()}.` : 'A two-minute quiz finds the unit to start from.'}</p><div className="controls"><button className="plain" onClick={quiz}>{p.placed ? 'Take the quiz again' : 'Take the quiz'}</button></div></section></>
}

function Practice({ go }: { go: (s: Station) => void }) {
  const { set, by } = useDB(), l = set.lang, p = by[l]
  const state: Partial<Record<Station, string>> = { recall: `${due(l).length} due`, letters: lettersLeft(p) ? `${lettersLeft(p)} letters left` : 'All letters known' }
  const list = (['recall', 'learn', 'ear', 'drill', 'mission', 'fluency', 'story', ...(l === 'ru' ? ['letters'] : [])] as Station[])
  return <><div className="title"><h1>Practice</h1><Languages /></div><p className="lead">Ten minutes on one thing, from unit {p.unit}. This doesn’t move your plan.</p>
    <ul className="stations">{list.map(s => <li key={s}><button onClick={() => go(s)}><b>{STATION[s].name}</b><span>{STATION[s].what}</span><small>{state[s]}</small></button></li>)}</ul>
    <h2>Live conversation</h2><LiveOrHandOff l={l} unit={p.unit} /></>
}
function LiveOrHandOff({ l, unit }: { l: Lang; unit: number }) {
  return <><p>Talk with an AI that knows your unit and your recent mistakes. Choose where it runs.</p><Live key={l} l={l} unit={unit} /><h2>Or use the ChatGPT app</h2><HandOff l={l} unit={unit} /></>
}

function You() {
  const { set } = useDB(), [msg, setMsg] = useState(''), file = useRef<HTMLInputElement>(null), [sure, setSure] = useState(false)
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(get())], { type: 'application/json' })); a.download = `fieldwork-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
  return <><h1>You</h1>
    <Profile />
    <section className="measure"><h2>Answering</h2>
      <Toggle on={set.mic && canListen} set={b => canListen && update(d => { d.set.mic = b })} note={canListen ? 'Your browser transcribes what you say and marks it. Chrome and Safari may send the sound to Google or Apple to do this.' : 'This browser can’t transcribe speech. Chrome, Edge and Safari can.'}>Check my speech with the microphone</Toggle>
      <Toggle on={set.latin} set={b => update(d => { d.set.latin = b })} note="Turn this off as soon as you can read the alphabet. It slows you down after that.">Show Latin letters under Russian</Toggle></section>
    <section className="measure"><h2>Rewards</h2>
      <Toggle on={set.rewards} set={b => update(d => { d.set.rewards = b })} note="Points, runs, reels and streaks. Turn them off and the lessons stay the same.">Play for points</Toggle>
      <Toggle on={set.sound} set={b => update(d => { d.set.sound = b })} note="The voices aren’t affected.">Reward sounds</Toggle>
      {set.rewards && <><Finishes /><details className="aside"><summary>How the reels pay</summary><table><tbody>{PRIZES.map(p => <tr key={p.id}><th scope="row">{p.what}</th><td className="num">{Math.round(p.p * 100)}%</td></tr>)}</tbody></table><p className="note">You earn a pull for every 12 answers and for the first station you finish each day. Every pull pays, and nothing can be lost or bought. About one answer in nine pays five times as much. Answers you mark yourself pay the same whatever you mark, so mark them honestly.</p></details></>}</section>
    <Reminder />
    <section className="measure"><h2>Your data</h2><p>{useCloud().name ? 'Your progress is on this device and in your account. You can also keep a copy as a file.' : 'Progress is stored on this device only. Export it to keep a copy.'}</p>
      <div className="controls"><button className="plain" onClick={save}>Export progress</button><button className="plain" onClick={() => file.current?.click()}>Import progress</button><button className="plain" onClick={() => (sure ? (erase(), scrollTo(0, 0)) : setSure(true))}>{sure ? 'Erase everything now' : 'Erase progress'}</button>{sure && <button className="quiet" onClick={() => setSure(false)}>Keep it</button>}</div>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { replace(parse(await f.text())); setMsg('Progress imported.') } catch { setMsg('That file isn’t a Fieldwork export.') } }} />
      {msg && <p role="status">{msg}</p>}</section>
    <section className="measure"><h2>Offline</h2><Offline key={set.lang} l={set.lang} /></section>
    <section className="measure"><h2>Method</h2><p>Where each part of a session comes from, with the studies. <a href="#/method">Read the method</a></p></section>
    <section className="measure"><h2>Credits</h2><p>Voices are synthetic, made with Piper from openly published recordings: Sharvard, DaveFX, Ald and OpenSLR 61 for Spanish, SIWIS and UPMC for French, and Irina, Dmitri and Denis for Russian. Word frequencies come from the OpenSubtitles lists by Hermit Dave (CC BY-SA 4.0). Fieldwork is independent and has no connection to the CIA, the State Department or any other agency.</p></section></>
}
