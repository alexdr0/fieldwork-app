import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { anyVoice, canListen, play, stop, useListen, useRecorder } from './audio'

import { ALPHABET, LANG, TOPICS, contrasts, course, earVoice, womanSpeaks, type Drill, type Item, type Lang, type Letter } from './course'
import { addMiss, due, get, grade, unseen, update, updateLang, useDB, type Mark, type Station } from './store'
import { answered } from './game'
import { profile } from './lessons'
import { Answer, InputSwitch, Sound, Speaker, T, Tx, useKeys } from './ui'

export type Tally = { done: number; ok: number }
export type P = { l: Lang; min: number; unit: number; left: () => number; finish: (t: Tally) => void }
const shuffle = <X,>(a: X[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
const Empty = ({ children, go }: { children: ReactNode; go: () => void }) => { useKeys({ Enter: go, Space: go }); return <div className="stage"><p className="lead">{children}</p><button className="main" onClick={go}>Continue</button></div> }
const useTally = () => useRef<Tally>({ done: 0, ok: 0 })

/* Recall: due cards, mostly English to target, every third review by ear. */
export function Recall({ l, left, finish }: P) {
  const [q, setQ] = useState(() => due(l)), [n, setN] = useState(0), t = useTally()
  const [late, setLate] = useState(0)
  const i = q[0]
  const reps = i ? get().by[l].cards[i.id]?.reps ?? 0 : 0
  const byEar = !!i && i.k !== 'x' && reps > 1 && reps % 3 === 2
  useEffect(() => { if (byEar) play(i.t, l, anyVoice()) }, [n, byEar])
  if (!i) return <Empty go={() => finish(t.current)}>{t.current.done ? `That’s everything due. ${t.current.ok} of ${t.current.done} came back.` : 'Nothing is due yet. New phrases come back here just before you would forget them.'}</Empty>
  const mark = (m: Mark) => {
    grade(l, i, m); t.current.done++; if (m !== 'miss') t.current.ok++
    const again = m === 'miss' && late < 12
    if (again) setLate(late + 1)
    if (left() <= 0) return finish(t.current)
    const r = q.slice(1)
    if (again) r.splice(Math.min(4, r.length), 0, i)
    setQ(r); setN(n + 1)
  }
  return <div className="stage" key={n}>
    {byEar ? <><p className="ask">Repeat what you hear</p><p className="cue"><Sound text={i.t} l={l} /></p></> : <><p className="ask">Say this in {LANG[l].name}</p><p className="cue">{i.en}</p></>}
    <Answer l={l} want={i.t} onMark={mark} />
    {byEar && <ShowEnglish en={i.en} />}
    <p className="count">{q.length} to go</p>
  </div>
}
const ShowEnglish = ({ en }: { en: string }) => <details className="aside"><summary>Meaning</summary><p>{en}</p></details>

/* New: meet three, recall them, repeat. */
export function Learn({ l, min, left, finish }: P) {
  const [pool] = useState(() => unseen(l, Math.min(30, Math.max(3, Math.round(min * (profile(l).newPerMin ?? 1.6) * 1.4)))))
  const [at, setAt] = useState(0), [phase, setPhase] = useState<'meet' | 'test'>('meet'), [k, setK] = useState(0), [retry, setRetry] = useState<Item[]>([])
  const t = useTally()
  const group = pool.slice(at, at + 3)
  const i = phase === 'meet' ? group[k] : retry[0]
  useEffect(() => { if (i && phase === 'meet') play(i.t, l, anyVoice()) }, [i, phase])
  const next = () => { stop(); if (k + 1 < group.length) setK(k + 1); else { setRetry(shuffle(group)); setPhase('test') } }
  useKeys(phase === 'meet' && i ? { Enter: next, Space: next, r: () => void play(i.t, l, anyVoice()) } : {})
  if (!i) return <Empty go={() => finish(t.current)}>{t.current.done ? `You met ${t.current.done} new phrases and words.` : 'You have met everything in the course. Bring new material in from a live conversation.'}</Empty>
  if (phase === 'meet') return <div className="stage">
    <p className="ask">Listen, then say it aloud</p>
    <p className="cue"><T l={l} big>{i.t}</T></p>
    <Sound text={i.t} l={l} />
    <p className="meaning">{i.en}</p>
    <button className="main" onClick={next}>{k + 1 < group.length ? 'Next' : 'Now recall them'}</button>
  </div>
  const mark = (m: Mark) => {
    const r = retry.slice(1)
    if (m === 'miss') r.push(i)
    else { if (!get().by[l].cards[i.id]) { grade(l, i, m); t.current.done++; t.current.ok++ } }
    if (r.length) return setRetry(r)
    if (left() <= 0 || at + 3 >= pool.length) return finish(t.current)
    setAt(at + 3); setK(0); setPhase('meet'); setRetry([])
  }
  return <div className="stage" key={i.id + retry.length}>
    <p className="ask">Say this in {LANG[l].name}</p><p className="cue">{i.en}</p>
    <Answer l={l} want={i.t} onMark={mark} />
  </div>
}

/* Ear: which of the two did you hear? Many voices, answer shown at once. */
export function Ear({ l, min, left, finish }: P) {
  const all = contrasts(l), t = useTally()
  const draw = () => {
    const e = get().by[l].ear
    const w = all.map(c => { const x = e[c.id]?.last ?? []; return x.length < 8 ? 1 : 1.15 - x.reduce((a, b) => a + b, 0) / x.length })
    let r = Math.random() * w.reduce((a, b) => a + b, 0), k = 0
    while (k < all.length - 1 && (r -= w[k]) > 0) k++
    const c = all[k], pair = c.pairs[Math.floor(Math.random() * c.pairs.length)]
    const a = Math.random() < 0.5 ? 0 : 1
    return { c, pair, a, v: earVoice(l, pair[a], Math.random()) }
  }
  const [q, setQ] = useState(draw), [got, setGot] = useState<number | null>(null), [n, setN] = useState(0)
  useEffect(() => { play(q.pair[q.a], l, q.v) }, [q])
  const pick = (k: number) => {
    if (got !== null) return
    setGot(k); const ok = k === q.a; answered(ok, true); t.current.done++; if (ok) t.current.ok++
    updateLang(l, p => { const e = p.ear[q.c.id] ?? { n: 0, ok: 0, last: [] }; p.ear[q.c.id] = { n: e.n + 1, ok: e.ok + +ok, last: [...e.last, +ok].slice(-20) } })
    if (!ok) play(q.pair[q.a], l, q.v)
  }
  const next = () => { stop(); if (left() <= 0 || n + 1 >= Math.max(10, min * 14)) return finish(t.current); setGot(null); setQ(draw()); setN(n + 1) }
  useEffect(() => { if (got !== null && got === q.a) { const x = setTimeout(next, 650); return () => clearTimeout(x) } }, [got])
  useKeys({ '1': () => pick(0), '2': () => pick(1), r: () => void play(q.pair[q.a], l, q.v), ...(got !== null && got !== q.a ? { Enter: next, Space: next } : {}) })
  const last = useDB().by[l].ear[q.c.id]?.last ?? []
  return <div className="stage">
    <p className="ask">Which one do you hear?</p>
    <Speaker text={q.pair[q.a]} l={l} voice={q.v} size="l" label="Play again" />
    <div className="pair">{q.pair.map((w, k) => <button key={w} disabled={got !== null} className="plain" data-state={got === null ? undefined : k === q.a ? 'ok' : k === got ? 'bad' : undefined} onClick={() => pick(k)}><T l={l}>{w}</T><kbd>{k + 1}</kbd></button>)}</div>
    {got !== null && got !== q.a && <div className="fix" aria-live="polite"><p>That was <b lang={l}>{q.pair[q.a]}</b>. {q.c.tip}</p>
      <p className="row">{q.pair.map(w => <span key={w}><Speaker text={w} l={l} voice={q.v} size="s" /> <span lang={l}>{w}</span></span>)}</p>
      <button className="main" onClick={next}>Next</button></div>}
    <p className="count">{q.c.name}{last.length >= 5 && `: ${Math.round(100 * last.reduce((a, b) => a + b, 0) / last.length)}% of the last ${last.length}`}</p>
  </div>
}

/* Drill: the current unit in order, then earlier units mixed in, slowest first. */
const CUE: Record<string, RegExp> = { es: /^[a-záéíóúñ ]+$/i, fr: /./, ru: /[а-яё]/i }
export function DrillStation({ l, min, unit, left, finish }: P) {
  const [q] = useState<Drill[]>(() => {
    const p = get().by[l], us = course(l)
    const now = us[unit - 1].drills
    const seen = us.slice(0, unit - 1).flatMap(u => u.drills).filter(d => p.drills[d.id])
      .sort((a, b) => cost(p.drills[b.id]) - cost(p.drills[a.id])).slice(0, 16)
    const want = Math.max(8, Math.round(min * 3.5)), fresh = now.some(d => !p.drills[d.id])
    const first = fresh ? now : []
    const mix = shuffle([...seen, ...now])
    const out = [...first]
    while (out.length < want && mix.length) out.push(...mix.slice(0, want - out.length))
    return out.slice(0, want)
  })
  const [n, setN] = useState(0), t = useTally(), d = q[n], ms = useRef<number[]>([])
  const u = course(l)[d ? d.unit - 1 : unit - 1]
  const [intro, setIntro] = useState(() => q.length > 0 && !get().by[l].drills[q[0].id])
  useEffect(() => { if (d && !intro) play(d.base, l, 0) }, [n, intro])
  useKeys(intro ? { Enter: () => setIntro(false), Space: () => setIntro(false) } : {})
  if (intro) return <div className="stage"><p className="ask">The pattern in “{u.title}”</p><p className="lead"><Tx>{u.note}</Tx></p><p className="note">You hear a sentence and get a cue. Say the changed sentence. Aim for under three seconds.</p><button className="main" onClick={() => setIntro(false)}>Start the drill</button></div>
  const avg = ms.current.length ? ms.current.reduce((a, b) => a + b, 0) / ms.current.length / 1000 : 0
  if (!d) return <Empty go={() => finish(t.current)}>{`${t.current.ok} of ${t.current.done} right${avg ? `, ${avg.toFixed(1)} seconds on average` : ''}.`}</Empty>
  const inEnglish = l === 'ru' ? !CUE.ru.test(d.cue) : /\b(make|say|put|with|replace|question|half|one|I would|than|she|opposite|instead)\b/.test(d.cue)
  return <div className="stage" key={n}>
    <p className="ask">Change the sentence</p>
    <p className="base"><T l={l}>{d.base}</T> <Speaker text={d.base} l={l} voice={0} size="s" /></p>
    <p className="cue swap" lang={inEnglish ? 'en' : l}><Tx>{d.cue}</Tx></p>
    <Answer l={l} want={d.ans} timed hint="Say the whole new sentence, then press Space." onMark={(m, a) => {
      t.current.done++; if (m !== 'miss') { t.current.ok++; ms.current.push(a.ms) }
      updateLang(l, p => {
        const x = p.drills[d.id] ?? { n: 0, ok: 0, ms: 0 }, ok = m !== 'miss'
        p.drills[d.id] = { n: x.n + 1, ok: x.ok + +ok, ms: ok ? Math.round(x.ms ? x.ms * 0.6 + Math.min(a.ms, 20000) * 0.4 : Math.min(a.ms, 20000)) : x.ms }
        if (!ok) addMiss(p, `${d.base.replace(/\u0301/g, '')} (${d.cue.replace(/\u0301/g, '')})`, d.ans)
      })
      if (left() <= 0) setN(q.length); else setN(n + 1)
    }} />
    <p className="count">{n + 1} of {q.length}</p>
  </div>
}
const cost = (x: { n: number; ok: number; ms: number }) => x.ms / 1000 + 8 * (1 - x.ok / x.n)

/* Mission: hear the other person, get a goal, answer. */
export function Mission({ l, unit, finish }: P) {
  const u = course(l)[unit - 1], v = womanSpeaks(unit) ? 0 : 1
  const [n, setN] = useState(-1), [read, setRead] = useState(false), t = useTally(), [done, setDone] = useState(false), [run, setRun] = useState(0)
  const m = u.mission[n]
  useEffect(() => { setRead(false); if (m) play(m.p, l, v) }, [n, run])
  useKeys(n < 0 ? { Enter: () => setN(0), Space: () => setN(0) } : done ? { Enter: () => finish(t.current), Space: () => finish(t.current) } : {})
  if (n < 0) return <div className="stage"><p className="ask">{u.title}</p><p className="lead">{u.goal}</p><p className="note">You will hear the other person first. Try to follow without reading. Any answer that reaches the goal counts.</p><button className="main" onClick={() => setN(0)}>Begin</button></div>
  if (done) return <div className="stage"><p className="lead">{t.current.ok === t.current.done ? 'Mission complete.' : `Mission complete, with ${t.current.done - t.current.ok} to work on.`}</p>
    <ol className="script">{u.mission.map(x => <li key={x.id}><p><Speaker text={x.p} l={l} voice={v} size="s" /> <T l={l} latin={false}>{x.p}</T></p><p className="you"><Speaker text={x.a} l={l} voice={1 - v} size="s" /> <T l={l} latin={false}>{x.a}</T></p></li>)}</ol>
    <div className="marks"><button className="main" onClick={() => finish(t.current)}>Continue</button><button className="plain" onClick={() => { setDone(false); setRun(run + 1); setN(0) }}>Run it again</button></div></div>
  return <div className="stage" key={`${run}.${n}`}>
    <div className="partner"><Speaker text={m.p} l={l} voice={v} size="l" label="Hear it again" />
      <div>{read ? <><T l={l}>{m.p}</T><p className="meaning">{m.en}</p></> : <button type="button" className="quiet" onClick={() => setRead(true)}>Show the words</button>}<button type="button" className="quiet" onClick={() => play(m.p, l, v, 0.72)}>Slower</button></div></div>
    <p className="cue task">{m.intent}</p>
    <Answer l={l} want={m.a} hint="Your own wording is fine if it does the job." onMark={k => {
      t.current.done++; if (k !== 'miss') t.current.ok++; else updateLang(l, p => addMiss(p, m.intent, m.a))
      if (n + 1 < u.mission.length) setN(n + 1)
      else { updateLang(l, p => { p.missions[unit] = (p.missions[unit] ?? 0) + 1 }); setDone(true) }
    }} />
    <p className="count">{n + 1} of {u.mission.length}</p>
  </div>
}

/* Fluency: one topic, three rounds, each shorter. */
export function Fluency({ l, unit, min, finish }: P) {
  const rounds = min >= 4.5 ? [120, 90, 60] : [60, 45, 30]
  const [r, setR] = useState(0), [go, setGo] = useState(false), [s, setS] = useState(rounds[0]), t = useTally()
  const mic = useListen(l), { set } = useDB(), useMic = set.mic && canListen
  const wpm = useRef<number[]>([]), txt = useRef(''); txt.current = mic.text
  const end = () => {
    setGo(false); mic.end()
    if (useMic && txt.current) wpm.current.push(Math.round(txt.current.split(/\s+/).length / ((rounds[r] - sRef.current) / 60 || 1)))
    setR(r + 1); setS(rounds[r + 1] ?? 0); t.current.done++; t.current.ok++
  }
  const sRef = useRef(s); sRef.current = s
  const endRef = useRef(end); endRef.current = end
  useEffect(() => {
    if (!go) return
    const t0 = performance.now(), full = rounds[r]
    const x = setInterval(() => { const k = Math.ceil(full - (performance.now() - t0) / 1000); if (k <= 0) { clearInterval(x); sRef.current = 0; endRef.current() } else setS(k) }, 200)
    return () => clearInterval(x)
  }, [go])
  const start = () => { setGo(true); if (useMic) mic.start() }
  const over = r >= rounds.length
  const save = () => { updateLang(l, p => { p.fluency = [...p.fluency, { at: Date.now(), unit, wpm: wpm.current }].slice(-60) }); finish(t.current) }
  useKeys(over ? { Enter: save, Space: save } : go ? { Space: end, Enter: end } : { Space: start, Enter: start })
  if (over) return <div className="stage"><p className="lead">Three rounds done.</p>{wpm.current.length > 0 && <p className="meaning">{wpm.current.join(', then ')} words a minute.</p>}<p className="note">Notice what you couldn’t say. That is what to ask for in a live conversation.</p><button className="main" onClick={save}>Continue</button></div>
  return <div className="stage">
    <p className="ask">Round {r + 1} of 3</p>
    <p className="cue task">{TOPICS[unit - 1]}</p>
    <p className="clock" role="timer" aria-label={`${s} seconds`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</p>
    {go && useMic && <p className="heard" lang={l}>{mic.text.split(' ').slice(-14).join(' ') || 'Listening'}</p>}
    <button className="main" onClick={go ? end : start}>{go ? 'I’m done' : r ? 'Say it again, faster' : 'Start talking'}</button>
    <p className="note">{r ? 'Same content, less time. Don’t add anything new.' : 'Keep talking until the clock stops. Go around words you don’t know.'}</p>
  </div>
}

/* Story: listen, read, shadow. */
export function Story({ l, unit, finish }: P) {
  const u = course(l)[unit - 1], [pass, setPass] = useState(0), [cur, setCur] = useState(-1), [open, setOpen] = useState<Record<string, boolean>>({})
  const run = useRef(0), rec = useRecorder(), t = useTally(), voice = useMemo(anyVoice, [])
  const tell = async (rate = 1) => {
    const me = ++run.current
    for (let i = 0; i < u.story.length; i++) { if (run.current !== me) return; setCur(i); await play(u.story[i].t, l, voice, rate); if (run.current !== me) return; await new Promise(r => setTimeout(r, 450)) }
    if (run.current === me) { setCur(-1); rec.end() }
  }
  const halt = () => { run.current++; setCur(-1); stop(); rec.end() }
  useEffect(() => () => { run.current++; stop() }, [])
  const next = () => {
    halt(); t.current.done++; t.current.ok++
    if (pass < 2) return setPass(pass + 1)
    updateLang(l, p => { p.stories[unit] = (p.stories[unit] ?? 0) + 1 }); finish(t.current)
  }
  useKeys({ Enter: next, Space: () => (cur >= 0 ? halt() : void tell()) })
  const shadow = async () => { await rec.start(); tell() }
  return <div className="stage">
    <p className="ask">{['First, only listen', 'Now read along', 'Shadow it: speak at the same time as the voice'][pass]}</p>
    <div className="controls"><button className="main" onClick={() => (cur >= 0 ? halt() : pass === 2 ? shadow() : tell())}>{cur >= 0 ? 'Stop' : pass === 2 ? 'Record and shadow' : 'Play the story'}</button>
      <button className="plain" onClick={() => tell(0.75)}>Slower</button>{pass === 2 && <button className="plain" onClick={() => tell()}>Without recording</button>}</div>
    {pass === 0 ? <p className="lead dim">{cur >= 0 ? `Line ${cur + 1} of ${u.story.length}` : 'Who is in it? What changes? Play it twice if you need to.'}</p>
      : <ol className="story">{u.story.map((x, i) => <li key={x.id} data-on={cur === i || undefined}><Speaker text={x.t} l={l} voice={voice} size="s" /><button type="button" aria-expanded={!!open[x.id]} onClick={() => setOpen({ ...open, [x.id]: !open[x.id] })}><T l={l}>{x.t}</T>{open[x.id] && <span className="meaning">{x.en}</span>}</button></li>)}</ol>}
    {pass === 1 && <p className="note">Tap a line for its meaning.</p>}
    {pass === 2 && <>{rec.err && <p className="note">{rec.err}</p>}{rec.url && <p className="playback"><span>Your voice</span><audio controls src={rec.url} /></p>}<p className="note">Stay half a beat behind the voice and copy its rhythm. The recording stays on this device.</p></>}
    <button className={cur < 0 ? 'plain' : 'quiet'} onClick={next}>{pass < 2 ? 'Next pass' : 'Finish'}</button>
  </div>
}

/* Alphabet: see a letter, choose its sound. Two right answers retire it. */
export function Letters({ l, left, min, finish }: P) {
  const t = useTally(), lastC = useRef('')
  const draw = () => {
    const p = get().by[l].letters, open = ALPHABET.filter(a => (p[a.c] ?? 0) < 2)
    const src = (open.length ? open : ALPHABET).slice(0, 6), c = src.length > 1 ? src.filter(a => a.c !== lastC.current) : src
    const a = c[Math.floor(Math.random() * c.length)]; lastC.current = a.c
    return { a, isNew: p[a.c] === undefined, opts: shuffle([a, ...shuffle(ALPHABET.filter(x => x.s !== a.s)).slice(0, 3)]) }
  }
  const [q, setQ] = useState(draw), [got, setGot] = useState<Letter | null>(null), [n, setN] = useState(0)
  const all = useDB().by[l].letters, known = ALPHABET.filter(a => (all[a.c] ?? 0) >= 2).length
  useEffect(() => { if (q.isNew && q.a.w) play(q.a.w, l, 0) }, [q])
  const next = () => { stop(); if (left() <= 0 || n + 1 > min * 12 || known >= ALPHABET.length) return finish(t.current); setGot(null); setQ(draw()); setN(n + 1) }
  const meet = () => { updateLang(l, p => { p.letters[q.a.c] = 0 }); next() }
  const pick = (x: Letter) => {
    if (got) return; const ok = x === q.a; setGot(x); answered(ok, true); t.current.done++; if (ok) t.current.ok++
    updateLang(l, p => { p.letters[q.a.c] = ok ? (p.letters[q.a.c] ?? 0) + 1 : 0 }); if (q.a.w) play(q.a.w, l, 0)
  }
  useKeys(q.isNew ? { Enter: meet, Space: meet } : got ? { Enter: next, Space: next } : Object.fromEntries(q.opts.map((o, i) => [String(i + 1), () => pick(o)])))
  const ex = q.a.w && <p className="row center"><Speaker text={q.a.w} l={l} voice={0} size="s" /> <span lang="ru"><Tx>{q.a.w}</Tx></span> <span className="latin">{q.a.wt}</span></p>
  return <div className="stage" key={n}>
    <p className="ask">{q.isNew ? 'A new letter' : 'What sound is this?'}</p>
    <p className="glyph" lang="ru">{q.a.c}</p>
    {q.isNew ? <><p className="meaning">{q.a.s}</p>{ex}<button className="main" onClick={meet}>Next</button></> : <>
      <div className="opts">{q.opts.map((o, i) => <button key={o.c} className="plain" disabled={!!got} data-state={got ? (o === q.a ? 'ok' : o === got ? 'bad' : undefined) : undefined} onClick={() => pick(o)}>{o.s}<kbd>{i + 1}</kbd></button>)}</div>
      {got && <>{ex}<button className="main" onClick={next}>Next</button></>}</>}
    <p className="count">{known} of {ALPHABET.length} letters known</p>
  </div>
}

export const SCREEN: Record<Exclude<Station, 'live'>, (p: P) => ReactNode> = { letters: p => <Letters {...p} />, recall: p => <Recall {...p} />, learn: p => <Learn {...p} />, ear: p => <Ear {...p} />, drill: p => <DrillStation {...p} />, mission: p => <Mission {...p} />, fluency: p => <Fluency {...p} />, story: p => <Story {...p} /> }

/** Runs one station, keeps its time, and logs only minutes when the page was visible and in use. */
export function Run({ s, l, min, unit, finish, tick }: { s: Exclude<Station, 'live'>; l: Lang; min: number; unit: number; finish: (t: Tally) => void; tick?: (sec: number) => void }) {
  const sec = useRef(0), logged = useRef(0), touch = useRef(Date.now()), [, r] = useState(0)
  const flush = () => { const d = sec.current - logged.current; if (d >= 1) { logged.current = sec.current; const at = Date.now(); update(x => { const p = x.log.at(-1); if (p && p.lang === l && p.s === s && at - p.at < 90_000) x.log[x.log.length - 1] = { ...p, at, sec: p.sec + d }; else x.log.push({ at, from: at, lang: l, s, sec: d }) }) } }
  useEffect(() => {
    const on = () => { touch.current = Date.now() }
    addEventListener('pointerdown', on); addEventListener('keydown', on)
    const x = setInterval(() => { if (!document.hidden && Date.now() - touch.current < 130_000) { sec.current++; tick?.(sec.current); r(n => n + 1); if (sec.current - logged.current >= 20) flush() } }, 1000)
    const hide = () => document.hidden && flush()
    document.addEventListener('visibilitychange', hide); addEventListener('pagehide', flush)
    return () => { clearInterval(x); removeEventListener('pointerdown', on); removeEventListener('keydown', on); document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', flush); flush(); stop() }
  }, [])
  const [props] = useState<P>(() => ({ l, min, unit, left: () => min * 60 - sec.current, finish: t => { stop(); flush(); if (t.done) update(x => { const p = x.log.at(-1); if (p && p.lang === l && p.s === s) x.log[x.log.length - 1] = { ...p, n: (p.n ?? 0) + t.done, ok: (p.ok ?? 0) + t.ok } }); finish(t) } }))
  const Screen = SCREEN[s]
  const answers = s === 'recall' || s === 'learn' || s === 'drill' || s === 'mission'
  return <><Body>{Screen(props)}</Body><div className="foot">{answers && <InputSwitch />}</div></>
}
const Body = ({ children }: { children: ReactNode }) => <div className="body">{children}</div>


