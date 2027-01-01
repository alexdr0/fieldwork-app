import { useState } from 'react'
import { LANG, contrasts, coverage, type Lang } from './course'
import { pace, paceWords, profile } from './lessons'
import { hours, items, solid, update, useDB } from './store'
import { Sound, T } from './ui'

const date = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'long', day: 'numeric', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
const les = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`

/** Lessons a day against the plan. Tap or focus a day for its number. */
function Days({ l }: { l: Lang }) {
  const { by, set } = useDB(), x = pace(by[l], set.goal), [at, setAt] = useState(x.days.length - 1), top = Math.max(set.goal, ...x.days.map(d => d.n)) + 0.4, d = x.days[at]
  const name = (i: number) => (i === x.days.length - 1 ? 'Today' : new Date(x.days[i].at).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))
  return <figure className="days"><figcaption className="note" aria-live="polite">{name(at)}: {les(d.n)}</figcaption>
    <div className="plot"><p className="plan" style={{ bottom: `${set.goal / top * 100}%` }}><span>Plan: {set.goal} a day</span></p>
      {x.days.map((y, i) => <button key={y.at} type="button" aria-label={`${name(i)}: ${les(y.n)}`} aria-pressed={i === at} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)}><i style={{ height: `${y.n / top * 100}%` }} /></button>)}</div>
    <p className="axis"><span>Two weeks ago</span><span>Today</span></p></figure>
}
export function PacePage({ languages }: { languages: React.ReactNode }) {
  const db = useDB(), l = db.set.lang, p = db.by[l], x = pace(p, db.set.goal), h = hours(db.log, l), f = profile(l, p, db.log)
  const all = items(l, p), met = all.filter(i => p.cards[i.id]), cov = coverage(l, met.map(i => i.t))
  const behind = x.delta < 0, hard = f.hard.slice(0, 8).map(id => all.find(i => i.id === id)).filter(i => !!i)
  const fast = Math.min(6, Math.max(1, Math.round(x.perDay)))
  return <><div className="title"><h1>Pace</h1>{languages}</div>
    <section className="measure"><p className="figure">{paceWords(x)}</p>
      {x.began ? <p>{x.left === 0 ? 'You have finished the course. Recall keeps it alive, and live conversation takes it further.' : x.finish ? <>At the rate you are going, you finish around <b>{date(x.finish)}</b>.{behind && x.planned && ` Your plan would get you there by ${date(x.planned)}.`}</> : x.planned && <>On this plan you finish around <b>{date(x.planned)}</b>.</>}</p> : <p>Your plan is {les(db.set.goal)} a day. Finish one and this page starts to track it.</p>}
      {x.began && <Days l={l} />}
      {behind && x.left > 0 && fast < db.set.goal && <div className="controls"><button className="plain" onClick={() => update(d => { d.set.goal = fast })}>Plan {les(fast)} a day instead</button></div>}</section>
    <section className="measure"><h2>What you hold</h2><dl><div><dt>Met</dt><dd>{met.length} of {all.length}</dd></div><div><dt>Held a week or more</dt><dd>{solid(p).length}</dd></div><div><dt>Everyday speech</dt><dd>{Math.round(cov * 100)}%</dd></div></dl>
      <p className="note">Everyday speech is the share of all words spoken in film and TV subtitles that you have met here. Comfortable listening takes about 95%.</p></section>
    <section className="measure"><h2>What your lessons adapt to</h2>
      <table><tbody>
        <tr><th scope="row">Old phrases you still know</th><td className="num">{f.recall === undefined ? 'Measuring' : `${Math.round(f.recall * 100)}%`}</td></tr>
        <tr><th scope="row">New phrases a minute</th><td className="num">{f.newPerMin?.toFixed(1) ?? 'Measuring'}</td></tr>
        <tr><th scope="row">Time to change a sentence</th><td className="num">{f.drillSec ? `${f.drillSec.toFixed(1)} s` : 'Measuring'}</td></tr>
        <tr><th scope="row">Hardest sound</th><td className="num">{f.ear ? `${f.ear.name}, ${Math.round(f.ear.acc * 100)}%` : 'Measuring'}</td></tr></tbody></table>
      <p className="note">Each lesson is cut from these: more recall when phrases slip, more new ones when they don’t, and extra minutes for slow patterns and weak sounds. Under three seconds a sentence means the pattern has become a habit.</p></section>
    {hard.length > 0 && <section className="measure"><h2>Hardest for you</h2><ul className="misses">{hard.map(i => <li key={i!.id}><span>{i!.en}</span><span><T l={l}>{i!.t}</T> <Sound text={i!.t} l={l} /></span></li>)}</ul></section>}
    <section className="measure"><h2>Sounds</h2><table><tbody>{contrasts(l).map(c => { const e = p.ear[c.id]?.last ?? [], k = e.length ? e.reduce((a, b) => a + b, 0) / e.length : 0; return <tr key={c.id}><th scope="row">{c.name}</th><td><div className="meter"><i style={{ width: `${k * 100}%` }} /></div></td><td className="num">{e.length ? `${Math.round(k * 100)}%` : 'Not tried'}</td></tr> })}</tbody></table><p className="note">Your last 20 answers for each pair. Guessing gives 50%.</p></section>
    <section className="measure"><h2>The long road</h2><p>You have trained for {h < 1 ? `${Math.round(h * 60)} minutes` : `${h.toFixed(1)} hours`}. The US Foreign Service Institute has planned about {LANG[l].hours.toLocaleString('en-US')} class hours to reach professional working {LANG[l].name}, with homework on top. This course is the first stretch of that.</p></section>
  </>
}
