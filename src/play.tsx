import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { play, stop } from './audio'
import { useHear, warm, way } from './ears'
import { EarOffer, Hearing } from './hearing'
import { ENOUGH, gist } from './scenes'
import { check, marks, toCyrillic, toLatin } from './check'
import { LANG, bare, course, womanSpeaks, type Item, type Lang } from './course'
import { answer, LENGTH, next, open, verdict, type Ex, type Verdict, type Zone } from './engine'
import { answered, buzz, multiplier, Reels, sound, stationDone, Streak, streakNow, useRoll, useRun } from './game'
import { Confetti, Guide, Says, type Mood } from './guide'
import { complete, lesson, pace, paceWords } from './lessons'
import { Explain } from './live'
import { Sheet } from './native'
import { Fluency } from './stations'
import { addMiss, get, grade, logTime, update, updateLang, useDB, type Mark } from './store'
import { Lamp, Sound, Speaker, T, Tx, useKeys } from './ui'

/** What an exercise reports: right or wrong, and the correct answer to show. */
type Result = { ok: boolean; mark?: Mark; checked: boolean; show?: string; en?: string; given?: string; note?: string; close?: boolean }
type Props<K extends Ex['kind'] = Ex['kind']> = { ex: Extract<Ex, { kind: K }>; l: Lang; give: (r: Result) => void; res: Result | null; skip: () => void }

/** Options that answer on the first tap. */
function Choices<X>({ opts, right, id, face, res, pick, wide }: { opts: X[]; right: string; id: (x: X) => string; face: (x: X) => ReactNode; res: Result | null; pick: (x: X) => void; wide?: boolean }) {
  const [got, setGot] = useState<string | null>(null)
  const go = (x: X) => { if (res || got) return; setGot(id(x)); pick(x) }
  useKeys(res ? {} : Object.fromEntries(opts.map((o, i) => [String(i + 1), () => go(o)])))
  return <div className={wide ? 'choices' : 'choices two'}>{opts.map((o, i) => { const k = id(o); return <button key={k} type="button" className="tile" disabled={!!res} data-state={res ? (k === right ? 'ok' : k === got ? 'bad' : 'rest') : undefined} onClick={() => go(o)}>{face(o)}<kbd>{i + 1}</kbd></button> })}</div>
}
function Meet({ ex, l, give }: Props<'meet'>) {
  useEffect(() => { void play(ex.item.t, l, ex.voice) }, [])
  const go = () => give({ ok: true, checked: false })
  useKeys({ Enter: go, Space: go, r: () => void play(ex.item.t, l, ex.voice) })
  return <><p className="ask">{ex.why === 'again' ? 'Look at this one again' : ex.item.k === 'w' ? 'A new word. Say it aloud' : 'A new phrase. Say it aloud'}</p>
    <Says mood="talk"><T l={l} big>{ex.item.t}</T><p className="meaning">{ex.item.en}</p></Says>
    <div className="center"><Speaker text={ex.item.t} l={l} voice={ex.voice} size="m" /><button type="button" className="quiet" onClick={() => play(ex.item.t, l, ex.voice, 0.72)}>Slower</button></div>
    <Foot><button className="main" onClick={go}>Got it</button></Foot></>
}
function Choose({ ex, l, give, res }: Props<'choose' | 'hear'>) {
  const ear = ex.kind === 'hear'
  useEffect(() => { if (ear) void play(ex.item.t, l, ex.voice) }, [])
  const pick = (o: Item) => give({ ok: o.id === ex.item.id, checked: true, show: ex.item.t, en: ex.item.en })
  return <><p className="ask">{ear ? 'What does it mean?' : `Which one is ${LANG[l].name} for this?`}</p>
    {ear ? <div className="center"><Speaker text={ex.item.t} l={l} voice={ex.voice} size="l" label="Play again" /><button type="button" className="quiet" onClick={() => play(ex.item.t, l, ex.voice, 0.72)}>Slower</button></div> : <Says mood={res ? (res.ok ? 'happy' : 'sad') : 'idle'}><b className="say">{ex.item.en}</b></Says>}
    <Choices opts={ex.opts} right={ex.item.id} id={o => o.id} face={o => (ear ? o.en : <T l={l}>{o.t}</T>)} res={res} pick={pick} wide={ex.opts.some(o => (ear ? o.en : o.t).length > 16)} /></>
}
function Build({ ex, l, give, res, skip }: Props<'build' | 'dictate'>) {
  const [put, setPut] = useState<number[]>([]), ear = ex.kind === 'dictate', word = ex.join === ''
  useEffect(() => { if (ear) void play(ex.item.t, l, ex.voice) }, [])
  const go = () => { if (!put.length) return; const s = put.map(i => ex.tiles[i]).join(ex.join); give({ ok: s.toLowerCase() === ex.want.join(ex.join).toLowerCase(), checked: true, show: ex.item.t, en: ex.item.en }) }
  const add = (i: number) => { if (res || put.includes(i)) return; buzz(); sound.key(); (document.activeElement as HTMLElement | null)?.blur(); setPut([...put, i]) }, cut = (i: number) => { if (!res) { buzz(); setPut(put.filter(k => k !== i)) } }
  useKeys(res ? {} : { Enter: go, Backspace: () => setPut(put.slice(0, -1)) })
  return <><p className="ask">{ear ? 'Build what you hear' : word ? 'Spell it' : `Build it in ${LANG[l].name}`}</p>
    {ear ? <div className="center"><Speaker text={ex.item.t} l={l} voice={ex.voice} size="l" label="Play again" /><button type="button" className="quiet" onClick={() => play(ex.item.t, l, ex.voice, 0.72)}>Slower</button></div> : <Says mood={res ? (res.ok ? 'happy' : 'sad') : 'think'}><b className="say">{ex.item.en}</b></Says>}
    <div className="tray" data-letters={word || undefined} lang={l} aria-label="Your answer" aria-live="polite">{put.map(i => <button key={i} type="button" className="tile" disabled={!!res} onClick={() => cut(i)}>{ex.tiles[i]}</button>)}</div>
    <div className="bank" data-letters={word || undefined} lang={l}>{ex.tiles.map((w, i) => <button key={i} type="button" className="tile" aria-hidden={put.includes(i) || undefined} disabled={put.includes(i) || !!res} data-used={put.includes(i) || undefined} onClick={() => add(i)}>{w}</button>)}</div>
    <Foot><button className="quiet" onClick={skip}>I don’t know</button><button className="main" disabled={!put.length} onClick={go}>Check</button></Foot></>
}
function Say({ want, l, give, res, children, hint, timed, loose, skip }: { want: string; l: Lang; give: (r: Result) => void; res: Result | null; children: ReactNode; hint?: string; timed?: boolean; loose?: boolean; skip: () => void }) {
  const { set } = useDB(), say = set.input === 'say', ear = useHear(l, [want], t => judge(t, true)), useMic = say && set.mic && !!way(l), tries = useRef(0), [again, setAgain] = useState(''), [txt, setTxt] = useState(''), inp = useRef<HTMLInputElement>(null), t0 = useRef(performance.now())
  useEffect(() => { if (useMic && !res) ear.start() }, [useMic])
  useEffect(() => { if (!say) inp.current?.focus({ preventScroll: true }) }, [say])
  const judge = (given: string, spoken: boolean) => {
    if (res) return
    if (!given.trim()) { if (spoken) setAgain('Nothing came through. Try again, a little louder.'); return }
    let v = check(given, want, l); if (v === 'wrong' && loose && gist(given, want, l) >= ENOUGH) v = 'close'
    // One free retry when it was spoken: the first miss is often the microphone, not the learner.
    if (v === 'wrong' && spoken && !tries.current++) { setAgain(`It sounded like “${given}”. Say it once more.`); return ear.start() }
    give({ ok: v !== 'wrong', checked: true, show: want, given, close: v === 'close', mark: v === 'wrong' ? 'miss' : v === 'close' ? 'hard' : 'good', note: timed ? `${((performance.now() - t0.current) / 1000).toFixed(1)} seconds` : undefined })
  }
  const go = () => {
    if (res) return
    if (useMic && (ear.state === 'on' || ear.state === 'think')) return ear.finish()
    if (say) { ear.cancel(); return give({ ok: true, checked: false, show: want }) }
    return txt.trim() ? judge(txt, false) : skip()
  }
  useKeys(res ? {} : say ? { Space: go, Enter: go } : {})
  return <>{children}
    {say ? <div className="center talk">{useMic ? <><Hearing ear={ear} />{again && !res && <p className="note">{again}</p>}{ear.state === 'off' && !res && <button type="button" className="plain" onClick={ear.start}>Listen again</button>}</> : <p className="note">{hint ?? 'Say it aloud, then check yourself.'}</p>}{ear.err && <p className="note">{ear.err}</p>}{set.mic && <EarOffer l={l} need />}</div>
      : <form id="typed" onSubmit={e => { e.preventDefault(); go() }}><input ref={inp} value={txt} disabled={!!res} onChange={e => setTxt(e.target.value)} lang={l} aria-label={`Your answer in ${LANG[l].name}`} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="done" placeholder={l === 'ru' ? 'Type in Cyrillic, or as it sounds: privet' : `Type in ${LANG[l].name}`} />{l === 'ru' && /[a-z]/i.test(txt) && <p className="heard" lang="ru">{toCyrillic(txt)}</p>}</form>}
    <Foot><button className="quiet" onClick={() => update(d => { d.set.input = say ? 'type' : 'say' })}>{say ? 'Type instead' : 'Speak instead'}</button><button className="main" onClick={go}>{say ? (useMic && ear.state === 'on' ? 'Done talking' : useMic ? 'Check it myself' : 'I’ve said it') : txt.trim() ? 'Check' : 'Show me'}</button></Foot></>
}
function Match({ ex, l, give }: Props<'match'>) {
  const [a] = useState(() => [...ex.pairs].sort(() => Math.random() - 0.5)), [pick, setPick] = useState<[0 | 1, string] | null>(null), [done, setDone] = useState<string[]>([]), [bad, setBad] = useState<string[]>([]), slips = useRef(0)
  const tap = (side: 0 | 1, id: string) => {
    buzz(); if (side === 1) void play(ex.pairs.find(x => x.id === id)!.t, l, ex.voice)
    if (!pick || pick[0] === side) return setPick([side, id])
    if (pick[1] === id) { sound.tick(done.length); const d = [...done, id]; setDone(d); setPick(null); if (d.length === ex.pairs.length) setTimeout(() => give({ ok: slips.current < 2, checked: true }), 420) }
    else { slips.current++; sound.soft(); setBad([pick[1] + pick[0], id + side]); setPick(null); setTimeout(() => setBad([]), 420) }
  }
  const key = (x: Item, side: 0 | 1) => <button key={x.id} type="button" className="tile" data-id={x.id} aria-pressed={pick?.[0] === side && pick[1] === x.id} disabled={done.includes(x.id)} data-state={done.includes(x.id) ? 'gone' : bad.includes(x.id + side) ? 'bad' : undefined} onClick={() => tap(side, x.id)}>{side ? <T l={l} latin={false}>{x.t}</T> : x.en}</button>
  return <><p className="ask">Match the pairs</p><div className="match"><div>{ex.pairs.map(x => key(x, 0))}</div><div>{a.map(x => key(x, 1))}</div></div></>
}
function EarEx({ ex, l, give, res }: Props<'ear'>) {
  useEffect(() => { void play(ex.pair[ex.a], l, ex.voice) }, [])
  const pick = (w: string) => { const k = ex.pair.indexOf(w), ok = k === ex.a; updateLang(l, p => { const e = p.ear[ex.c.id] ?? { n: 0, ok: 0, last: [] }; p.ear[ex.c.id] = { n: e.n + 1, ok: e.ok + +ok, last: [...e.last, +ok].slice(-20) } }); if (!ok) void play(ex.pair[ex.a], l, ex.voice); give({ ok, checked: true, note: ok ? undefined : ex.c.tip }) }
  return <><p className="ask">Which one do you hear?</p><div className="center"><Speaker text={ex.pair[ex.a]} l={l} voice={ex.voice} size="l" label="Play again" /></div>
    <Choices opts={ex.pair} right={ex.pair[ex.a]} id={w => w} face={w => <T l={l}>{w}</T>} res={res} pick={pick} /><p className="count">{ex.c.name}</p></>
}
function Note({ ex, l, give }: Props<'note'>) {
  const u = course(l)[ex.unit - 1], go = () => give({ ok: true, checked: false }); useKeys({ Enter: go, Space: go })
  return <><p className="ask">The pattern</p><Says mood="talk"><Tx>{u.note}</Tx></Says><p className="note">Next you hear a sentence and get a cue. Change the sentence to fit it.</p><Foot><button className="main" onClick={go}>Try it</button></Foot></>
}
function DrillEx({ ex, l, give, res, skip }: Props<'drill'>) {
  const d = ex.drill; useEffect(() => { void play(d.base, l, 0) }, [])
  const top = <><p className="ask">Change the sentence</p><p className="base"><Speaker text={d.base} l={l} voice={0} size="s" /><T l={l}>{d.base}</T></p><p className="cue swap"><Tx>{d.cue}</Tx></p></>
  if (ex.opts) return <>{top}<Choices opts={ex.opts} right={d.ans} id={w => w} face={w => <T l={l}>{w}</T>} res={res} pick={w => give({ ok: w === d.ans, checked: true, show: d.ans })} wide /></>
  return <Say want={d.ans} l={l} give={give} res={res} timed hint="Say the whole new sentence." skip={skip}>{top}</Say>
}
function TurnEx({ ex, l, give, res, skip }: Props<'turn'>) {
  const m = ex.turn, v = womanSpeaks(ex.at < 0 ? 1 : Number(m.id.match(/^\d+/)?.[0] ?? 1)) ? 0 : 1, [read, setRead] = useState(false)
  useEffect(() => { void play(m.p, l, v) }, [])
  const top = <><p className="ask">Mission, {ex.at + 1} of {ex.of}</p><Says mood={res ? (res.ok ? 'happy' : 'sad') : 'talk'}><span className="row tight"><Speaker text={m.p} l={l} voice={v} size="s" label="Hear it again" /><button type="button" className="quiet" onClick={() => play(m.p, l, v, 0.72)}>Slower</button>{!read && <button type="button" className="quiet" onClick={() => setRead(true)}>Show the words</button>}</span>{(read || res) && <><T l={l}>{m.p}</T><p className="meaning">{m.en}</p></>}</Says><p className="task">{m.intent}</p></>
  if (ex.opts) return <>{top}<Choices opts={ex.opts} right={m.a} id={w => w} face={w => <T l={l}>{w}</T>} res={res} pick={w => give({ ok: w === m.a, checked: true, show: m.a })} wide /></>
  return <Say want={m.a} l={l} give={r => give({ ...r, note: 'Your own wording counts if it does the job.' })}  res={res} loose hint="Answer in your own words." skip={skip}>{top}</Say>
}
function LineEx({ ex, l, give, res }: Props<'line'>) {
  const [read, setRead] = useState(!ex.blind); useEffect(() => { void play(ex.line.t, l, 0) }, [])
  return <><p className="ask">Story, {ex.at + 1} of {ex.of}. What happens?</p><div className="center"><Speaker text={ex.line.t} l={l} voice={0} size="l" label="Play again" /><span className="row tight"><button type="button" className="quiet" onClick={() => play(ex.line.t, l, 0, 0.72)}>Slower</button>{!read && !res && <button type="button" className="quiet" onClick={() => setRead(true)}>Show the words</button>}</span></div>
    {(read || res) && <p className="lead center"><T l={l}>{ex.line.t}</T></p>}
    <Choices opts={ex.opts} right={ex.line.en} id={w => w} face={w => w} res={res} pick={w => give({ ok: w === ex.line.en, checked: true, show: ex.line.t, en: ex.line.en })} wide /></>
}
function LetterEx({ ex, l, give, res }: Props<'letter'>) {
  const a = ex.letter; useEffect(() => { if (ex.fresh && a.w) void play(a.w, l, 0) }, [])
  const go = () => { updateLang(l, p => { p.letters[a.c] ??= 0 }); give({ ok: true, checked: false }) }; useKeys(ex.fresh ? { Enter: go, Space: go } : {})
  const eg = a.w && <p className="row center"><Speaker text={a.w} l={l} voice={0} size="s" /><span lang="ru"><Tx>{a.w}</Tx></span><span className="latin">{a.wt}</span></p>
  return <><p className="ask">{ex.fresh ? 'A new letter' : 'What sound is this?'}</p><p className="glyph" lang="ru">{a.c}</p>
    {ex.fresh ? <><p className="lead center">{a.s}</p>{eg}<Foot><button className="main" onClick={go}>Got it</button></Foot></>
      : <Choices opts={ex.opts} right={a.s} id={o => o.s} face={o => o.s} res={res} pick={o => { const ok = o.c === a.c; updateLang(l, p => { p.letters[a.c] = ok ? (p.letters[a.c] ?? 0) + 1 : 0 }); if (a.w) void play(a.w, l, 0); give({ ok, checked: true, note: a.w ? `${bare(a.w)}, ${a.wt}` : undefined }) }} />}</>
}
const Foot = ({ children }: { children: ReactNode }) => <div className="foot">{children}</div>

const SHIFT: Record<Zone, string> = { back: 'Stepping back to easier ones', hold: 'Back to your level', ahead: 'You’re flying. Moving ahead' }
const PRAISE = ['Nice.', 'That’s it.', 'Spot on.', 'Exactly.', 'Well done.']

export function Lesson({ l, unit, n, quit, again }: { l: Lang; unit: number; n: number; quit: () => void; again: () => void }) {
  const [flow] = useState(() => open(l, unit, n)), t0 = useRef(Date.now()), [ex, setEx] = useState<Ex | null>(() => next(flow, 0)), [res, setRes] = useState<Result | null>(null), [sec, setSec] = useState(0)
  const [banner, setBanner] = useState<{ n: number; text: string; zone?: Zone } | null>(null), [end, setEnd] = useState<null | { v: Verdict; opened: boolean; sec: number }>(null), [leaving, setLeaving] = useState(false)
  useEffect(() => warm(l), [l])
  const now = useRef(0), from = useRef(0), touch = useRef(Date.now()), { set } = useDB(), run = useRun(), pts0 = useRef(get().game.points), title = lesson(l, unit, n).name, at = flow.unit
  useEffect(() => {
    const on = () => { touch.current = Date.now() }; addEventListener('pointerdown', on); addEventListener('keydown', on)
    const x = setInterval(() => { if (!document.hidden && Date.now() - touch.current < 130_000) { now.current++; setSec(now.current) } }, 1000)
    return () => { clearInterval(x); removeEventListener('pointerdown', on); removeEventListener('keydown', on); stop() }
  }, [])
  // A back swipe asks first, so a stray one can't end a lesson.
  useEffect(() => { if (end) return; history.pushState({ lesson: 1 }, ''); const back = () => { history.pushState({ lesson: 1 }, ''); setLeaving(true) }; addEventListener('popstate', back); return () => { removeEventListener('popstate', back); if (history.state?.lesson) history.back() } }, [!!end])
  useEffect(() => { if (!banner) return; const x = setTimeout(() => setBanner(null), 2600); return () => clearTimeout(x) }, [banner])
  if (!ex || end) return <Finish l={l} unit={unit} n={n} title={title} flow={flow} t0={t0.current} end={end!} gained={get().game.points - pts0.current} quit={quit} again={again} />
  const over = () => {
    const v = verdict(flow), opened = complete(l, unit, n, now.current, Date.now(), v); updateLang(l, p => { p.form = { at: Date.now(), v: flow.form } })
    stationDone(true); stop(); setEnd({ v, opened, sec: now.current }); sound.win(true); buzz(3); scrollTo(0, 0)
  }
  /** Books the answer, then shows the next exercise. */
  const book = (r: Result) => {
    stop() // the last phrase must not run on into the next question
    const took = now.current - from.current; from.current = now.current
    const mark: Mark = r.mark ?? (r.ok ? 'good' : 'miss'), tested = !['meet', 'note', 'talk', 'match'].includes(ex.kind) && !(ex.kind === 'letter' && ex.fresh)
    const was = 'item' in ex && ex.kind !== 'meet' ? flow.met.has(ex.item.id) : true, card = 'item' in ex ? get().by[l].cards[ex.item.id] : undefined
    const o = answer(flow, ex, r.ok, took)
    if ('item' in ex && ex.kind !== 'meet') {
      // The first answer on a phrase sets its schedule. Recognising it is weaker proof than saying it.
      if (!was) grade(l, ex.item, !r.ok ? 'miss' : card && ex.kind !== 'say' ? 'hard' : mark === 'miss' ? 'miss' : card ? mark : 'good')
      if (!was && !r.ok) { flow.met.add(ex.item.id); if (!flow.known.includes(ex.item)) flow.known.push(ex.item) }
    }
    if (ex.kind === 'drill') updateLang(l, p => { const d = ex.drill, x = p.drills[d.id] ?? { n: 0, ok: 0, ms: 0 }, ms = Math.min(20000, took * 1000); p.drills[d.id] = { n: x.n + 1, ok: x.ok + +r.ok, ms: r.ok && !ex.opts ? Math.round(x.ms ? x.ms * 0.6 + ms * 0.4 : ms) : x.ms || 4500 }; if (!r.ok) addMiss(p, `${bare(d.base)} (${bare(d.cue)})`, d.ans) })
    if (ex.kind === 'turn') updateLang(l, p => { if (!r.ok) addMiss(p, ex.turn.intent, ex.turn.a); if (!flow.turns.length) p.missions[at] = (p.missions[at] ?? 0) + 1 })
    if (ex.kind === 'line' && !flow.lines.length) updateLang(l, p => { p.stories[at] = (p.stories[at] ?? 0) + 1 })
    const count = ex.bucket === 'learn' ? +!!o.firstPass : +tested
    logTime(l, ex.bucket, t0.current, took, count, r.ok ? count : 0)
    // Say so when it steps back, when that is over, and the first time it moves ahead. More than that is noise.
    const came = flow.shifts.at(-2); if (o.shift === 'back' || (o.shift === 'hold' && came === 'back') || (o.shift === 'ahead' && flow.shifts.filter(z => z === 'ahead').length === 1)) setBanner({ n: flow.count, text: SHIFT[o.shift!], zone: o.shift })
    const y = next(flow, now.current); setRes(null); scrollTo(0, 0)
    if (!y) return over()
    setEx(y)
  }
  const give = (r: Result) => {
    if (res) return
    if (['meet', 'note'].includes(ex.kind) || (ex.kind === 'letter' && ex.fresh)) { buzz(); return book(r) }
    if (r.show && ex.kind !== 'hear' && ex.kind !== 'dictate') void play(r.show, l, ex.kind === 'turn' ? (womanSpeaks(at) ? 1 : 0) : ex.voice)
    if (r.checked) { answered(r.ok, true); buzz(r.ok ? 1 : 2) }
    setRes(r)
    const c = run.combo + 1; if (r.checked && r.ok && c % 5 === 0) setBanner({ n: flow.count, text: `${c} in a row` })
  }
  const skip = () => give({ ok: false, checked: true, ...('item' in ex ? { show: ex.item.t, en: ex.item.en } : ex.kind === 'drill' ? { show: ex.drill.ans } : ex.kind === 'turn' ? { show: ex.turn.a } : {}) })
  const P = { l, give, res, skip } as const, left = Math.max(0, LENGTH - sec)
  return <div className="lesson" data-zone={flow.zone}>
    <header><button className="x" aria-label="End lesson" onClick={() => setLeaving(true)}><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19" /></svg></button>
      <div className="fill" role="progressbar" aria-label="Lesson" aria-valuemin={0} aria-valuemax={10} aria-valuenow={Math.floor(sec / 60)} aria-valuetext={`${Math.ceil(left / 60)} minutes left`}><i style={{ width: `${Math.max(3, Math.min(100, sec / LENGTH * 100))}%` }} /></div>
      {set.rewards ? <span className="combo num" key={run.combo} data-hot={multiplier(run.combo) > 1 || undefined} aria-label={`${run.combo} in a row`}>×{multiplier(run.combo)}</span> : <span className="num note">{Math.ceil(left / 60)}</span>}</header>
    {banner && <p className="shift" key={banner.n + banner.text} role="status" data-zone={banner.zone}>{banner.text}</p>}
    <main key={ex.key} className="ex" data-kind={ex.kind}>
      {ex.why && ex.kind !== 'meet' && <p className="why">{{ again: 'One you missed', easier: 'An older one', review: 'From before' }[ex.why]}</p>}
      {ex.kind === 'meet' && <Meet ex={ex} {...P} />}{(ex.kind === 'choose' || ex.kind === 'hear') && <Choose ex={ex as any} {...P} />}{(ex.kind === 'build' || ex.kind === 'dictate') && <Build ex={ex as any} {...P} />}
      {ex.kind === 'say' && <Say want={ex.item.t} {...P} give={r => give({ ...r, en: ex.item.en })}><p className="ask">Say this in {LANG[l].name}</p><Says mood={res ? (res.ok ? 'happy' : 'sad') : 'idle'}><b className="say">{ex.item.en}</b></Says></Say>}
      {ex.kind === 'match' && <Match ex={ex} {...P} />}{ex.kind === 'ear' && <EarEx ex={ex} {...P} />}{ex.kind === 'note' && <Note ex={ex} {...P} />}{ex.kind === 'drill' && <DrillEx ex={ex} {...P} />}
      {ex.kind === 'turn' && <TurnEx ex={ex} {...P} />}{ex.kind === 'line' && <LineEx ex={ex} {...P} />}{ex.kind === 'letter' && <LetterEx ex={ex} {...P} />}
      {ex.kind === 'talk' && <Fluency l={l} unit={at} min={2.25} left={() => 1} finish={() => book({ ok: true, checked: false })} />}
    </main>
    {res && <Feedback res={res} l={l} go={book} />}
    {leaving && <Sheet label="End lesson" close={() => setLeaving(false)}><Says mood="sad"><b className="say">Stop here?</b><p>{left < 60 ? 'Less than a minute to go.' : `${Math.ceil(left / 60)} minutes to go.`} Phrases you’ve met are saved, but the lesson won’t count.</p></Says><button className="main" onClick={() => setLeaving(false)}>Keep going</button><button className="quiet" onClick={quit}>End lesson</button></Sheet>}
  </div>
}
/** Slides up after each answer. What you say without the microphone, you mark yourself. */
function Feedback({ res: r, l, go }: { res: Result; l: Lang; go: (r: Result) => void }) {
  const self = !r.checked, [praise] = useState(() => PRAISE[Math.floor(Math.random() * PRAISE.length)]), main = useRef<HTMLButtonElement>(null)
  const mark = (m: Mark) => { answered(true, false); buzz(); go({ ...r, ok: m !== 'miss', mark: m }) }
  useEffect(() => { main.current?.focus({ preventScroll: true }) }, [])
  useKeys(self ? { '1': () => mark('miss'), '2': () => mark('hard'), '3': () => mark('good'), Enter: () => mark('good'), Space: () => mark('good') } : { Enter: () => go(r), Space: () => go(r) })
  const diff = r.given && (!r.ok || r.close)
  return <div className="feedback" data-ok={self ? 'self' : r.ok || undefined} role="status"><div>
    <h2>{self ? 'Did you get it?' : r.ok ? (r.close ? 'Close enough.' : praise) : r.show ? 'The answer is' : 'Not quite.'}</h2>
    {r.show && <p className="line">{diff ? <span lang={l}>{marks(r.given!, r.show, l).map((m, i) => <span key={i} className={m.ok ? '' : 'miss'}><Tx>{m.w}</Tx> </span>)}{l === 'ru' && get().set.latin && <span className="latin">{toLatin(r.show)}</span>}</span> : <T l={l}>{r.show}</T>}<Sound text={r.show} l={l} /></p>}
    {r.en && <p className="meaning">{r.en}</p>}{diff && <p className="note">{get().set.input === 'say' ? 'Heard' : 'You wrote'}: <span lang={l}>{l === 'ru' ? toCyrillic(r.given!) : r.given}</span></p>}{r.note && <p className="note">{r.note}</p>}
    {self ? <div className="three" role="group" aria-label="How did it go?"><button className="plain" onClick={() => mark('miss')}>Missed</button><button className="plain" onClick={() => mark('hard')}>Almost</button><button ref={main} className="main" onClick={() => mark('good')}>Got it</button></div>
      : <><button ref={main} className="main" onClick={() => go(r)}>Continue</button>{r.given && !r.ok && <button className="quiet" onClick={() => go({ ...r, ok: true, mark: 'hard' })}>My answer was right</button>}</>}</div></div>
}

const SAID: Record<Verdict, [string, string]> = { on: ['Right at your level', 'The next lesson builds on this one.'], again: ['This one comes back', 'It was a stretch, so you get it once more with what you missed up front.'], skip: ['You’re past this', 'You had nearly everything, so the plan moves you further on.'] }
function Finish({ l, unit, n, title, flow, t0, end, gained, quit, again }: { l: Lang; unit: number; n: number; title: string; flow: ReturnType<typeof open>; t0: number; end: { v: Verdict; opened: boolean; sec: number }; gained: number; quit: () => void; again: () => void }) {
  const db = useDB(), p = db.by[l], t = pace(p, db.set.goal), x = lesson(l), acc = flow.first.n ? Math.round(flow.first.ok / flow.first.n * 100) : 100, [roll, setRoll] = useState(0), pts = useRoll(roll), had = useRef(db.game.pulls > 0 && db.set.rewards)
  const firstToday = t.today === 1 && db.set.rewards, steps = useMemo(() => ['score', ...(firstToday ? ['streak'] : []), ...(had.current ? ['reels'] : []), 'next'], []), [k, setK] = useState(0), s = steps[k]
  useEffect(() => { const x = setTimeout(() => setRoll(gained), 350); return () => clearTimeout(x) }, [])
  const on = () => { buzz(); if (k + 1 < steps.length) setK(k + 1); else quit() }, miss = p.misses.filter(x => x.at >= t0).slice(0, 8), mins = `${Math.floor(end.sec / 60)}:${String(end.sec % 60).padStart(2, '0')}`
  useKeys({ Enter: on, Space: on })
  const mood: Mood = end.v === 'again' ? 'happy' : 'cheer'
  return <div className="lesson finish">{k === 0 && <Confetti />}<main key={s} className="ex">
    {s === 'score' && <><Guide mood={mood} size={170} /><h1>Lesson done</h1><p className="lead">{title}</p><dl className="trio"><div><dt>{db.set.rewards ? 'Points' : 'Phrases'}</dt><dd className="num">{db.set.rewards ? pts.toLocaleString('en-US') : flow.met.size}</dd></div><div><dt>Right</dt><dd className="num">{acc}%</dd></div><div><dt>Time</dt><dd className="num">{mins}</dd></div></dl></>}
    {s === 'streak' && <><Guide mood="cheer" size={130} /><p className="huge num">{streakNow(db.game)}</p><h1>{streakNow(db.game) === 1 ? 'Your streak starts today' : 'days in a row'}</h1><Streak /><p className="note">Come back tomorrow to keep it going.</p></>}
    {s === 'reels' && <><Guide mood="think" size={110} /><h1>Your winnings</h1><Reels /></>}
    {s === 'next' && <><Guide mood="happy" size={110} /><h1>{end.opened ? `Unit ${p.unit} is open` : SAID[end.v][0]}</h1><p className="lead">{end.opened ? course(l)[p.unit - 1].goal : SAID[end.v][1]}</p>
      <p><Lamp c={t.delta < 0 ? 'on' : 'ok'} />{t.today} of {db.set.goal} today. {paceWords(t)}.</p><p>Next: <b>{x.name}</b></p>
      {miss.length > 0 && <section className="sum"><h2>Worth another look</h2><ul className="misses">{miss.map(m => <li key={m.t}><span>{m.cue}</span><span><T l={l}>{m.t}</T><Sound text={m.t} l={l} /></span><Explain l={l} cue={m.cue} t={m.t} /></li>)}</ul></section>}</>}
    <Foot>{s === 'next' && <button className="plain" onClick={again}>Next lesson</button>}<button className="main" onClick={on}>{s === 'next' ? 'Finish' : 'Continue'}</button></Foot></main></div>
}
