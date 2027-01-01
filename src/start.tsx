import { useEffect, useState } from 'react'
import { SignIn } from './account'
import { play, stop } from './audio'
import { hasCloud, useCloud } from './cloud'
import { LANG, LANGS, course, type Lang } from './course'
import { Guide } from './guide'
import { answerQuiz, lessonsLeft, newQuiz, UNITS, place, placed, question, quizOver } from './lessons'
import { unpack } from './carry'
import { get, replace, update, useDB } from './store'
import { Dial, Speaker, T, useKeys } from './ui'

/** Finds the unit to start from: about a dozen questions, never more than 20. */
export function PlacementQuiz({ l, done, skip }: { l: Lang; done: (unit: number) => void; skip: () => void }) {
  const [z, setZ] = useState(newQuiz), [q, setQ] = useState(() => question(l, newQuiz())), [end, setEnd] = useState(0)
  useEffect(() => { if (q.ear && !end) play(q.ask.t, l, z.n % 4 ? 1 : 0) }, [q, end])
  const pick = (id: string | null) => {
    stop(); const n = answerQuiz(z, id === q.ask.id, q.ask.id)
    if (quizOver(n)) return setEnd(placed(n))
    setZ(n); setQ(question(l, n))
  }
  useKeys(end ? {} : Object.fromEntries(q.opts.map((o, i) => [String(i + 1), () => pick(o.id)])))
  if (end) { const u = course(l)[end - 1]; return <div className="stage wide"><h1>{end === 1 ? 'Start from the beginning' : `Start at unit ${end}`}</h1>
    <p className="lead">{u.title}. {u.goal}</p>
    <p>{end === 1 ? 'The first lessons will go quickly if you know some of this already.' : `Units 1 to ${end - 1} go into recall over the next few days. If you have lost some of it, you will find out there.`}{end === UNITS && ' That is the last unit, so you may be past most of this course.'}</p>
    <div className="marks"><button className="main" onClick={() => { place(l, end); done(end) }}>{end === 1 ? 'Continue' : `Start at unit ${end}`}</button>{end > 1 && <button className="plain" onClick={() => { place(l, 1); done(1) }}>Start from unit 1</button>}</div></div> }
  return <div className="stage wide" key={z.n}>
    <p className="ask">{q.ear ? 'What did you hear?' : `How do you say this in ${LANG[l].name}?`}</p>
    {q.ear ? <Speaker text={q.ask.t} l={l} size="l" label="Play again" /> : <p className="cue">{q.ask.en}</p>}
    <div className="choices">{q.opts.map(o => <button key={o.id} className="plain" onClick={() => pick(o.id)}>{q.ear ? o.en : <T l={l}>{o.t}</T>}</button>)}</div>
    <button className="quiet" onClick={() => pick(null)}>I don’t know</button>
    <p className="count">Question {z.n + 1}. Don’t guess: a wrong start costs more time than an easy one. <button className="quiet in" onClick={skip}>Stop the quiz</button></p>
  </div>
}

/** Pastes in progress copied from the browser page. */
function Bring() {
  const [on, set] = useState(false), [msg, setMsg] = useState('')
  const take = async (t: string) => { try { replace(await unpack(t)); update(d => { d.set.ready = true }) } catch { setMsg(t.trim() ? 'That isn’t a Fieldwork copy. Open Fieldwork in the browser and press Copy my progress.' : '') } }
  const paste = async () => { set(true); try { await take(await navigator.clipboard.readText()) } catch {} }
  return !on ? <button className="quiet" onClick={paste}>I already started in the browser</button>
    : <label>Paste your progress here<textarea rows={3} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={e => void take(e.target.value)} />{msg && <span role="status">{msg}</span>}</label>
}
/** First run: language, level, pace, AI or not. */
export function Welcome() {
  const { set, by } = useDB(), l = set.lang, [step, setStep] = useState(0), [quiz, setQuiz] = useState(false), [have, setHave] = useState(() => hasCloud && location.hash === '#/friends'), { name } = useCloud(), asking = have && !name && step === 0
  useEffect(() => { scrollTo(0, 0) }, [step, quiz])
  const finish = (ai: boolean) => { update(d => { d.set.ready = true }); location.hash = ai ? '#/practice' : '#/learn' }
  if (quiz) return <main className="welcome"><PlacementQuiz l={l} done={() => { setQuiz(false); setStep(2) }} skip={() => setQuiz(false)} /></main>
  const days = Math.ceil(lessonsLeft(by[l]) / set.goal)
  return <main className="welcome">
    <p className="steps" role="img" aria-label={`Step ${step + 1} of 4`}>{[0, 1, 2, 3].map(i => <i key={i} data-on={i <= step || undefined} />)}</p>
    {asking && <SignIn />}
    {step === 0 && !asking && <><Guide mood="happy" size={130} /><h1>Which language?</h1><p className="lead">You can add another later. Each keeps its own plan.</p>
      <div className="choices big">{LANGS.map(x => <button key={x} className="plain" onClick={() => { update(d => { d.set.lang = x }); setStep(1) }}><b>{LANG[x].name}</b><span lang={x}>{LANG[x].own}</span></button>)}</div>{hasCloud && !name && <button className="quiet" onClick={() => setHave(true)}>I have an account</button>}<Bring /></>}
    {step === 1 && <><h1>How much {LANG[l].name} do you know?</h1><p className="lead">The quiz takes about two minutes and finds the right unit.</p>
      <div className="choices big"><button className="plain" onClick={() => setStep(2)}><b>None</b><span>Start at unit 1</span></button><button className="plain" onClick={() => setQuiz(true)}><b>Some</b><span>Take the quiz</span></button></div></>}
    {step === 2 && <><h1>How many lessons a day?</h1><p className="lead">Every lesson is ten minutes. Turn the dial.</p>
      <Dial value={set.goal} set={n => update(d => { d.set.goal = n })} />
      <p role="status">At {set.goal * 10} minutes a day you finish this course around {new Date(Date.now() + days * 864e5).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.</p>
      <button className="main" onClick={() => setStep(3)}>Continue</button></>}
    {step === 3 && <><h1>Do you want an AI partner?</h1><p className="lead">Lessons are complete without one. An AI adds open conversation and explains your mistakes.</p>
      <div className="choices big"><button className="plain" onClick={() => finish(false)}><b>Without AI</b><span>You can add one later</span></button><button className="plain" onClick={() => finish(true)}><b>With AI</b><span>Codex, ChatGPT, or a model on this device</span></button></div></>}
    {(step > 0 || asking) && <button className="quiet" onClick={() => (asking ? setHave(false) : setStep(step - 1))}>Back</button>}
  </main>
}
export const needsWelcome = () => !get().set.ready
