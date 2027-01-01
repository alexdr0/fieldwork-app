import { useEffect, useMemo, useRef, useState } from 'react'
import { FriendsToday } from './account'
import { LANG, LANGS, course, type Lang, type Unit } from './course'
import { buzz, openChest, Quests, streakNow } from './game'
import { Guide } from './guide'
import { InstallHint } from './install'
import { SYLLABUS, lesson, pace } from './lessons'
import { Ic, Sheet, type ICON } from './native'
import { scenes } from './scenes'
import { Speaker, T, Tx } from './ui'
import { update, updateLang, useDB } from './store'

const FACE: (keyof typeof ICON)[] = ['ear', 'blocks', 'pattern', 'chat', 'book', 'mic', 'gap']
const SWAY = [0, 44, 66, 40, -8, -52, -64, -30]
type Open = { kind: 'lesson'; unit: Unit; n: number } | { kind: 'unit'; unit: Unit } | { kind: 'lang' } | null

/** The course as a path of lessons. You can tap ahead, but the plan decides what comes next. */
export function Path({ go, scene }: { go: (unit: number, n: number) => void; scene: (id: number) => void }) {
  const db = useDB(), l = db.set.lang, p = db.by[l], [open, setOpen] = useState<Open>(null), cur = useRef<HTMLLIElement>(null), t = pace(p, db.set.goal)
  useEffect(() => { if (p.unit > 1 || p.lesson > 1) cur.current?.scrollIntoView({ block: 'center' }) }, [l])
  let k = 0
  return <><div className="stats"><button onClick={() => setOpen({ kind: 'lang' })} aria-label={`Language: ${LANG[l].name}`}><b>{LANG[l].name}</b><svg className="ic sm" viewBox="0 0 24 24" aria-hidden><path d="m6 9 6 6 6-6" /></svg></button>
    {db.set.rewards && <a href="#/goals" aria-label={`${streakNow(db.game)}-day streak`} data-lit={t.today > 0 || undefined}><Ic n="flame" /><span className="num">{streakNow(db.game)}</span></a>}
    {db.set.rewards && <a href="#/goals" aria-label={`${db.game.points} points`}><Ic n="bolt" /><span className="num">{db.game.points.toLocaleString('en-US')}</span></a>}
    <a href="#/pace" aria-label={`${t.today} of ${db.set.goal} lessons today`}><Ring v={t.today / db.set.goal} /><span className="num">{t.today}/{db.set.goal}</span></a></div>
    <h1 className="sr">Learn</h1><InstallHint />
    {course(l).map(u => { const now = u.id === p.unit, past = u.id < p.unit, did = new Set(p.done.filter(x => x.unit === u.id && x.v !== 'again').map(x => x.n)), chest = `${l}${u.id}`, got = db.game.chests.includes(chest)
      const nodes = SYLLABUS.slice(0, now && p.lesson === 6 ? 7 : 6).map((s, n) => ({ n, s, ok: past || did.has(n) || (now && n < p.lesson), now: now && n === p.lesson }))
      return <section key={u.id} className="stretch" data-ahead={u.id > p.unit || undefined}><button className="banner" onClick={() => setOpen({ kind: 'unit', unit: u })}><span><small>Unit {u.id}</small><b>{u.title}</b></span><Ic n="book" /></button>
        <ol>{nodes.flatMap(({ n, s, ok, now }) => { const at = SWAY[k++ % 8], node = <li key={n} ref={now ? cur : undefined} style={{ '--at': `${at}px` } as React.CSSProperties} data-now={now || undefined} data-ok={ok || undefined}>
          {now && <span className="bubble start" aria-hidden>{n === 0 && !p.done.length ? 'Start' : 'Next'}</span>}
          <button onClick={() => { buzz(); setOpen({ kind: 'lesson', unit: u, n }) }} aria-label={`${s.name}. ${now ? 'Next lesson' : ok ? 'Done' : `Unit ${u.id}`}`}><Ic n={ok ? 'check' : FACE[n]} /></button>
          {now && <span className="friend" data-side={at > 0 ? 'l' : 'r'}><Guide mood="idle" size={86} /></span>}</li>
          if (n !== 2 || !db.set.rewards) return [node]
          const ready = (past || did.has(2) || (now && p.lesson > 2) || (u.id === p.unit && p.lesson > 2)) && !got, y = SWAY[k++ % 8]
          return [node, <li key="c" className="chest" style={{ '--at': `${y}px` } as React.CSSProperties} data-ready={ready || undefined} data-got={got || undefined}><button disabled={!ready} aria-label={got ? 'Chest opened' : ready ? 'Open the chest' : 'Chest, opens after three lessons'} onClick={() => { openChest(chest); location.hash = '#/goals' }}><Ic n="chest" /></button></li>] })}{scenes(l).some(s => s.id === u.id) && <li className="scenario" style={{ '--at': `${SWAY[k++ % 8]}px` } as React.CSSProperties} data-ok={p.scenes?.[u.id] ? true : undefined}><button onClick={() => scene(u.id)} aria-label={`Scenario: ${scenes(l).find(s => s.id === u.id)!.title}${u.id >= p.unit ? `. Pass unit ${u.id}` : ''}`}><Ic n="chat" /></button><span className="tag">{u.id >= p.unit ? 'Talk your way past' : 'Scenario'}</span></li>}</ol></section> })}
    {open?.kind === 'lesson' && <LessonSheet l={l} u={open.unit} n={open.n} close={() => setOpen(null)} go={go} />}
    {open?.kind === 'unit' && <Sheet label={open.unit.title} close={() => setOpen(null)}><h2>{open.unit.title}</h2><p>{open.unit.goal}</p><p className="note"><Tx>{open.unit.note}</Tx></p><div className="scroll"><table className="vocab"><tbody>{open.unit.items.map(x => <tr key={x.id}><td><Speaker text={x.t} l={l} size="s" label={`Play ${x.en}`} /></td><td><T l={l}>{x.t}</T></td><td>{x.en}</td></tr>)}</tbody></table></div></Sheet>}
    {open?.kind === 'lang' && <Sheet label="Language" close={() => setOpen(null)}><h2>Language</h2><div className="choices">{LANGS.map((x: Lang) => <button key={x} className="tile" aria-pressed={x === l} onClick={() => { buzz(); update(d => { d.set.lang = x }); setOpen(null) }}><b>{LANG[x].name}</b><small>{db.by[x].done.length ? `Unit ${db.by[x].unit}` : LANG[x].own}</small></button>)}</div></Sheet>}
  </>
}
export function Ring({ v, size = 24 }: { v: number; size?: number }) { return <svg className="ring" viewBox="0 0 24 24" width={size} height={size} aria-hidden><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="9" pathLength={100} strokeDasharray={`${Math.min(1, v) * 100} 100`} /></svg> }
function LessonSheet({ l, u, n, close, go }: { l: Lang; u: Unit; n: number; close: () => void; go: (unit: number, n: number) => void }) {
  const db = useDB(), p = db.by[l], x = useMemo(() => lesson(l, u.id, n), [l, u.id, n]), now = u.id === p.unit && n === p.lesson, ahead = u.id > p.unit || (u.id === p.unit && n > p.lesson)
  return <Sheet label={x.name} close={close}><p className="note">Unit {u.id}, {u.title}</p><h2>{x.name}</h2><p>{x.what}</p>{x.why.length > 0 && now && <p className="note">{x.why.join(' ')}</p>}
    <button className="main" onClick={() => go(u.id, n)}>{now ? 'Start, 10 minutes' : ahead ? 'Try it early' : 'Do it again'}</button>
    {ahead && <button className="quiet" onClick={() => { updateLang(l, q => { q.unit = u.id; q.lesson = n; q.moved = Date.now() }); close() }}>Move my plan here</button>}</Sheet>
}
/** Today's goals, and somewhere to spend pulls. */
export function Goals({ children }: { children: React.ReactNode }) {
  const { set } = useDB()
  return <><h1>Goals</h1>{set.rewards ? <><Quests />{children}</> : <p>Rewards are off. Turn them on under You.</p>}<FriendsToday /></>
}
