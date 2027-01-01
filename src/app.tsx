import { useEffect, useMemo, useRef, useState } from 'react'
import { canListen, stop, unlock } from './audio'
import { LANG, LANGS, coverage, course, contrasts, type Lang } from './course'
import { Finishes, Meter, PRIZES, Reels, Standing, resetRun, stationDone, wake } from './game'
import { InstallHint, Offline } from './install'
import { Live } from './live'
import { Method } from './method'
import { Run, type Tally } from './stations'
import { STATION, addCustom, advance, brief, days, due, empty, get, hours, items, lettersLeft, parse, parseDebrief, plan, replace, saveFailed, solid, unitProgress, unseen, update, updateLang, useDB, type Leg, type Station } from './store'
import { Dial, Lamp, Scale, Sound, Speaker, T, Toggle, Tx } from './ui'

const PAGES = { today: 'Today', course: 'Course', practice: 'Practice', progress: 'Progress', method: 'Method', settings: 'Settings' } as const
type Page = keyof typeof PAGES
const readHash = (): Page => { const h = location.hash.slice(2) as Page; return h in PAGES ? h : 'today' }
const min1 = (n: number) => (n < 1 ? 'under 1 min' : `${Math.round(n)} min`)

type Active = { l: Lang; legs: Leg[]; unit: number; full: boolean }
export function App() {
  const db = useDB(), l = db.set.lang
  const [page, setPage] = useState<Page>(readHash), [run, setRun] = useState<Active | null>(null)
  useEffect(() => { const f = () => { setPage(readHash()); setRun(null); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { document.title = run ? 'Session | Fieldwork' : page === 'today' ? 'Fieldwork: Spanish, French and Russian' : `${PAGES[page]} | Fieldwork` }, [page, run])
  const start = (legs: Leg[], full: boolean, unit = get().by[l].unit) => { unlock(); wake(); resetRun(); setRun({ l, legs, unit, full }); scrollTo(0, 0) }
  useEffect(() => { document.documentElement.dataset.finish = db.set.rewards ? db.game.finish : 'graphite' }, [db.game.finish, db.set.rewards])
  useEffect(() => { document.body.classList.toggle('in', !!run) }, [run])
  if (run) return <Session key={run.legs.map(x => x.s).join()} {...run} quit={() => setRun(null)} />
  const one = (s: Station, unit?: number) => start([{ s, min: s === 'mission' || s === 'story' ? 5 : 8 }], false, unit)
  return <>
    <header><a href="#/today" className="brand">Fieldwork</a>
      <nav aria-label="Main">{(Object.keys(PAGES) as Page[]).map(p => <a key={p} href={`#/${p}`} className={p === 'method' ? 'm' : undefined} aria-current={p === page ? 'page' : undefined}>{PAGES[p]}</a>)}</nav></header>
    {saveFailed && <p className="alert" role="alert">This browser isn’t saving your progress. Leave private browsing, or export a copy from Settings before you close the page.</p>}
    <main>
      {page === 'today' && <><InstallHint /><Today start={start} /></>}
      {page === 'course' && <Course go={one} />}
      {page === 'practice' && <Practice go={one} />}
      {page === 'progress' && <Progress />}
      {page === 'method' && <Method />}
      {page === 'settings' && <Settings />}
    </main>
  </>
}

function Languages() {
  const { set } = useDB()
  return <div className="switch langs" role="group" aria-label="Language">{LANGS.map(x => <button key={x} aria-pressed={set.lang === x} onClick={() => { stop(); update(d => { d.set.lang = x }) }}>{LANG[x].name}</button>)}</div>
}

function Today({ start }: { start: (legs: Leg[], full: boolean) => void }) {
  const db = useDB(), l = db.set.lang, p = db.by[l]
  const legs = useMemo(() => plan(l, db.set.minutes, p, db.log), [l, db.set.minutes, p, db.log])
  const today = days(db.log, l, 1)[0].min, u = course(l)[p.unit - 1], n = due(l).length
  const phrase = unseen(l, 1)[0] ?? items(l)[new Date().getDate()]
  const first = Object.keys(p.cards).length === 0
  return <>
    <section className="device" aria-label="Today’s session">
      <div className="left">
        <Languages />
        <Speaker text={phrase.t} l={l} size="l" label={`Play: ${phrase.en}`} />
        <div className="phrase"><T l={l} big>{phrase.t}</T><span className="meaning">{phrase.en}</span></div>
      </div>
      <div className="right">
        <Dial value={db.set.minutes} set={m => update(d => { d.set.minutes = m })} />
        <button className="main start" onClick={() => start(legs, true)}>{today >= 1 ? 'Start another session' : 'Start session'}</button>
      </div>
      <Scale legs={legs} name={s => STATION[s as Station].name} />
    </section>
    <section className="brief">
      <h1>Unit {u.id}: {u.title}</h1>
      <p className="lead">{u.goal}</p>
      <p>{first ? `You will speak in the first minute. Say everything aloud, even when you have to guess.` : `${n ? `${n} ${n === 1 ? 'phrase is' : 'phrases are'} ready to recall. ` : ''}${today >= 1 ? `You have trained for ${min1(today)} today.` : 'You haven’t trained yet today.'}`}</p>
    </section>
    <Standing />
  </>
}

function Session({ l, legs, unit, full, quit }: Active & { quit: () => void }) {
  const [i, setI] = useState(0), [sec, setSec] = useState(0), [res, setRes] = useState<Record<number, Tally>>({}), [moved, setMoved] = useState(false), [bank, setBank] = useState(false)
  const before = legs.slice(0, i).reduce((a, x) => a + x.min, 0), over = i >= legs.length, leg = legs[i]
  const t0 = useRef(Date.now())
  const finish = (t: Tally) => {
    setRes({ ...res, [i]: t }); setSec(0)
    if (t.done) stationDone()
    if (i + 1 < legs.length && get().set.rewards && get().game.pulls > 0) setBank(true)
    if (i + 1 >= legs.length && unit === get().by[l].unit) setMoved(advance(l))
    setI(i + 1); scrollTo(0, 0)
  }
  return <div className="session">
    <header><button className="quiet" onClick={quit}>{over ? 'Close' : 'End session'}</button><span className="brand">{LANG[l].name}</span>{!over ? <button className="quiet" onClick={() => finish({ done: 0, ok: 0 })}>Skip</button> : <span />}</header>
    <Scale legs={legs} at={over ? before : before + Math.min(leg.min, sec / 60)} name={s => STATION[s as Station].name} />
    {!over && <Meter />}
    <main>{bank && !over ? <div className="stage"><h1 className="station">Payout</h1><Reels next={() => setBank(false)} label={`Next: ${STATION[leg.s].name}`} /></div> : over ? <Debrief l={l} legs={legs} res={res} t0={t0.current} unit={unit} moved={moved} full={full} quit={quit} />
      : <section aria-label={STATION[leg.s].name}><h1 className="station">{STATION[leg.s].name}</h1><Run key={i} s={leg.s as Exclude<Station, 'live'>} l={l} min={leg.min} unit={unit} finish={finish} tick={setSec} /></section>}</main>
  </div>
}

function Debrief({ l, legs, res, t0, unit, moved, full, quit }: { l: Lang; legs: Leg[]; res: Record<number, Tally>; t0: number; unit: number; moved: boolean; full: boolean; quit: () => void }) {
  const p = useDB().by[l], log = useDB().log
  const mins = log.filter(x => x.lang === l && x.at >= t0).reduce((a, x) => a + x.sec, 0) / 60
  const miss = p.misses.filter(x => x.at >= t0).slice(0, 12)
  const next = Object.values(p.cards).map(c => +c.due).sort((a, b) => a - b), dayEnd = new Date(); dayEnd.setDate(dayEnd.getDate() + 1); dayEnd.setHours(23, 59, 59)
  const soon = next.filter(x => x <= +dayEnd).length
  return <div className="stage wide">
    <h1>{full ? 'Debrief' : 'Done'}</h1>
    <p className="lead">{min1(mins)} of {LANG[l].name}.{moved && ` Unit ${p.unit}, ${course(l)[p.unit - 1].title}, is open.`}</p>
    <table><tbody>{legs.map((x, i) => <tr key={i}><th scope="row">{STATION[x.s].name}</th><td>{res[i]?.done ? x.s === 'fluency' || x.s === 'story' ? 'Done' : `${res[i].ok} of ${res[i].done} right` : 'Skipped'}</td></tr>)}</tbody></table>
    {get().set.rewards && <Standing />}
    {miss.length > 0 && <><h2>Work on these</h2><ul className="misses">{miss.map(m => <li key={m.t}><span>{m.cue}</span><span><T l={l}>{m.t}</T> <Sound text={m.t} l={l} /></span></li>)}</ul></>}
    {soon > 0 && <p>{soon} {soon === 1 ? 'phrase comes' : 'phrases come'} back by tomorrow night.</p>}
    <div className="marks"><button className="main" onClick={quit}>Finish</button></div>
    <h2>Use it on someone</h2><HandOff l={l} unit={unit} />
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

function Course({ go }: { go: (s: Station, unit?: number) => void }) {
  const db = useDB(), l = db.set.lang, p = db.by[l], [open, setOpen] = useState(p.unit)
  useEffect(() => setOpen(get().by[l].unit), [l])
  return <><div className="title"><h1>Course</h1><Languages /></div>
    <ol className="units">{course(l).map(u => { const k = unitProgress(l, u.id, p), on = open === u.id; return <li key={u.id} data-open={on || undefined}>
      <button className="unit" aria-expanded={on} onClick={() => setOpen(on ? 0 : u.id)}><span className="n">{u.id}</span><span><b>{u.title}</b><small>{u.goal}</small></span><span className="pct"><Lamp c={k >= 0.9 ? 'ok' : u.id === p.unit ? 'on' : 'off'} />{u.id === p.unit ? 'Current' : k ? `${Math.round(k * 100)}%` : ''}</span></button>
      {on && <div className="detail">
        <p><Tx>{u.note}</Tx></p>
        <div className="controls">{u.id !== p.unit && <button className="main" onClick={() => updateLang(l, q => { q.unit = u.id })}>Make this my unit</button>}
          {(['drill', 'mission', 'story', 'fluency'] as Station[]).map(s => <button key={s} className="plain" onClick={() => go(s, u.id)}>{STATION[s].name}</button>)}</div>
        <table className="vocab"><tbody>{u.items.map(x => <tr key={x.id}><td><Speaker text={x.t} l={l} size="s" label={`Play ${x.en}`} /></td><td><T l={l}>{x.t}</T></td><td>{x.en}</td></tr>)}</tbody></table>
      </div>}</li> })}</ol></>
}

function Practice({ go }: { go: (s: Station) => void }) {
  const { set, by } = useDB(), l = set.lang, p = by[l]
  const state: Partial<Record<Station, string>> = { recall: `${due(l).length} due`, letters: lettersLeft(p) ? `${lettersLeft(p)} letters left` : 'All letters known' }
  const list = (['recall', 'learn', 'ear', 'drill', 'mission', 'fluency', 'story', ...(l === 'ru' ? ['letters'] : [])] as Station[])
  return <><div className="title"><h1>Practice</h1><Languages /></div><p className="lead">One station at a time, from unit {p.unit}.</p>
    <ul className="stations">{list.map(s => <li key={s}><button onClick={() => go(s)}><b>{STATION[s].name}</b><span>{STATION[s].what}</span><small>{state[s]}</small></button></li>)}</ul>
    <h2>Live conversation</h2><LiveOrHandOff l={l} unit={p.unit} /></>
}
function LiveOrHandOff({ l, unit }: { l: Lang; unit: number }) {
  return <><p>Talk with an AI that knows your unit and your recent mistakes. Choose where it runs.</p><Live key={l} l={l} unit={unit} /><h2>Or use the ChatGPT app</h2><HandOff l={l} unit={unit} /></>
}

function Progress() {
  const db = useDB(), l = db.set.lang, p = db.by[l], h = hours(db.log, l), d = days(db.log, l, 28), top = Math.max(30, ...d.map(x => x.min))
  const all = items(l, p), held = new Set(solid(p)), met = all.filter(i => p.cards[i.id])
  const cov = coverage(l, met.map(i => i.t)), week = d.slice(-7).reduce((a, x) => a + x.min, 0) / 7
  const dr = Object.values(p.drills).filter(x => x.ok), avg = dr.length ? dr.reduce((a, x) => a + x.ms, 0) / dr.length / 1000 : 0
  const left = Math.max(0, LANG[l].hours - h), yrs = week >= 1 ? left * 60 / week / 365 : 0
  return <><div className="title"><h1>Progress</h1><Languages /></div>
    <section className="measure"><h2>Time</h2><p className="lead">{h < 1 ? `${Math.round(h * 60)} minutes` : `${h.toFixed(1)} hours`} of active training.</p>
      <div className="bars" role="img" aria-label={`Minutes a day over four weeks. ${Math.round(week)} a day on average this week.`}>{d.map(x => <i key={x.at} style={{ height: `${Math.max(x.min ? 4 : 0, x.min / top * 100)}%` }} title={`${new Date(x.at).toLocaleDateString()}: ${Math.round(x.min)} min`} />)}</div>
      <p className="axis"><span>Four weeks ago</span><span>Today</span></p>
      <p>The US Foreign Service Institute has planned about {LANG[l].hours.toLocaleString('en-US')} class hours to reach professional working {LANG[l].name}, with homework on top. {yrs ? `At this week’s pace of ${Math.round(week)} minutes a day, that many hours takes about ${yrs < 1 ? `${Math.max(1, Math.round(yrs * 12))} months` : `${yrs.toFixed(1)} years`}.` : 'Train on a few days and your own pace will show here.'} This course is the first stretch of that road, not all of it.</p></section>
    <section className="measure"><h2>Memory</h2><dl><div><dt>Met</dt><dd>{met.length} of {all.length}</dd></div><div><dt>Held for over a week</dt><dd>{held.size}</dd></div><div><dt>Everyday speech</dt><dd>{Math.round(cov * 100)}%</dd></div></dl>
      <p className="note">Everyday speech is the share of all words spoken in film and TV subtitles that you have met here. Comfortable listening takes about 95%.</p></section>
    <section className="measure"><h2>Speed</h2><p className="lead">{avg ? `${avg.toFixed(1)} seconds to change a sentence, on average.` : 'No drills yet.'}</p>{avg > 0 && <p className="note">Under three seconds is the target. Below that, the pattern has become a habit.</p>}</section>
    <section className="measure"><h2>Ear</h2><table><tbody>{contrasts(l).map(c => { const e = p.ear[c.id], k = e?.last.length ? e.last.reduce((a, b) => a + b, 0) / e.last.length : 0; return <tr key={c.id}><th scope="row">{c.name}</th><td><div className="meter"><i style={{ width: `${k * 100}%` }} /></div></td><td className="num">{e?.last.length ? `${Math.round(k * 100)}%` : 'Not tried'}</td></tr> })}</tbody></table><p className="note">Your last 20 answers for each pair. Guessing gives 50%.</p></section>
  </>
}

function Settings() {
  const { set } = useDB(), [msg, setMsg] = useState(''), file = useRef<HTMLInputElement>(null), [sure, setSure] = useState(false)
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(get())], { type: 'application/json' })); a.download = `fieldwork-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
  return <><h1>Settings</h1>
    <section className="measure"><h2>Answering</h2>
      <Toggle on={set.mic && canListen} set={b => canListen && update(d => { d.set.mic = b })} note={canListen ? 'Your browser transcribes what you say and marks it. Chrome and Safari may send the sound to Google or Apple to do this.' : 'This browser can’t transcribe speech. Chrome, Edge and Safari can.'}>Check my speech with the microphone</Toggle>
      <Toggle on={set.latin} set={b => update(d => { d.set.latin = b })} note="Turn this off as soon as you can read the alphabet. It slows you down after that.">Show Latin letters under Russian</Toggle></section>
    <section className="measure"><h2>Rewards</h2>
      <Toggle on={set.rewards} set={b => update(d => { d.set.rewards = b })} note="Points, runs, reels and streaks. Turn them off and the lessons stay the same.">Play for points</Toggle>
      <Toggle on={set.sound} set={b => update(d => { d.set.sound = b })} note="The voices aren’t affected.">Reward sounds</Toggle>
      {set.rewards && <><Finishes /><details className="aside"><summary>How the reels pay</summary><table><tbody>{PRIZES.map(p => <tr key={p.id}><th scope="row">{p.what}</th><td className="num">{Math.round(p.p * 100)}%</td></tr>)}</tbody></table><p className="note">You earn a pull for every 12 answers and for the first station you finish each day. Every pull pays, and nothing can be lost or bought. About one answer in nine pays five times as much. Answers you mark yourself pay the same whatever you mark, so mark them honestly.</p></details></>}</section>
    <section className="measure"><h2>Your data</h2><p>Progress is stored in this browser only. Export it to keep a copy or move to another device.</p>
      <div className="controls"><button className="plain" onClick={save}>Export progress</button><button className="plain" onClick={() => file.current?.click()}>Import progress</button><button className="plain" onClick={() => (sure ? (replace(empty()), setSure(false), setMsg('Progress erased.')) : setSure(true))}>{sure ? 'Erase everything now' : 'Erase progress'}</button>{sure && <button className="quiet" onClick={() => setSure(false)}>Keep it</button>}</div>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { replace(parse(await f.text())); setMsg('Progress imported.') } catch { setMsg('That file isn’t a Fieldwork export.') } }} />
      {msg && <p role="status">{msg}</p>}</section>
    <section className="measure"><h2>Offline</h2><Offline key={set.lang} l={set.lang} /></section>
    <section className="measure"><h2>Method</h2><p>Where each part of a session comes from, with the studies. <a href="#/method">Read the method</a></p></section>
    <section className="measure"><h2>Credits</h2><p>Voices are synthetic, made with Piper from openly published recordings: Sharvard, DaveFX, Ald and OpenSLR 61 for Spanish, SIWIS and UPMC for French, and Irina, Dmitri and Denis for Russian. Word frequencies come from the OpenSubtitles lists by Hermit Dave (CC BY-SA 4.0). Fieldwork is independent and has no connection to the CIA, the State Department or any other agency.</p></section></>
}
