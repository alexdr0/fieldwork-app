import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { anyVoice, play, stop, usePlaying } from './audio'
import { useHear, way } from './ears'
import { Hearing } from './hearing'
import { check, marks, norm, toCyrillic, toLatin, type Verdict } from './check'
import { LANG, type Lang } from './course'
import { answered } from './game'
import { update, useDB, type Mark } from './store'

/** Draws Russian stress marks with CSS, because many fonts misplace the combining accent. */
export function Tx({ children }: { children: string }) {
  if (!children.includes('\u0301')) return <>{children}</>
  return <>{children.split(/(\s+)/).map((w, k) => !w.includes('\u0301') ? w : <span key={k} className="word">{w.split(/(.\u0301)/u).map((x, i) => (x.endsWith('\u0301') ? <span key={i} className={`st${x[0] === x[0].toLowerCase() ? '' : ' cap'}${/[ыюЫЮ]/.test(x) ? ' wide' : ''}`}>{x[0]}</span> : x))}</span>)}</>
}
/** Target-language text, with the right lang tag, and Latin letters under Russian if asked for. */
export function T({ l, children, big, latin = true }: { l: Lang; children: string; big?: boolean; latin?: boolean }) {
  const { set } = useDB()
  return <span className={big ? 't big' : 't'}><span lang={l}><Tx>{children}</Tx></span>{l === 'ru' && set.latin && latin && <span className="latin">{toLatin(children)}</span>}</span>
}
/** The loudspeaker. Perforations are the play button. */
export function Speaker({ text, l, voice, slow, label = 'Play', size = 'm' }: { text: string; l: Lang; voice?: number; slow?: boolean; label?: string; size?: 's' | 'm' | 'l' }) {
  const on = usePlaying() === text
  return <button type="button" className={`speaker ${size}`} data-on={on || undefined} aria-label={label} title={label} onClick={() => play(text, l, voice ?? anyVoice(), slow ? 0.72 : 1)} />
}
export function Sound({ text, l, voice }: { text: string; l: Lang; voice?: number }) {
  return <span className="sound"><Speaker text={text} l={l} voice={voice} size="s" /><button type="button" className="quiet" onClick={() => play(text, l, voice ?? anyVoice(), 0.72)}>Slower</button></span>
}
export function Lamp({ c }: { c: 'on' | 'ok' | 'bad' | 'off' }) { return <i className={`lamp ${c}`} aria-hidden /> }

const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
/** Single-key shortcuts for the current step. Ignored while typing and with modifier keys. */
export function useKeys(map: Record<string, (() => void) | undefined | false>) {
  const m = useRef(map); m.current = map
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || typing(e)) return
      // Enter and Space belong to a focused control.
      if ((e.key === ' ' || e.key === 'Enter') && e.target instanceof HTMLElement && e.target.closest('button,a,[role=slider],summary')) return
      const h = m.current[e.key === ' ' ? 'Space' : e.key]
      if (h) { e.preventDefault(); h() }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
}

export type Answered = { given: string; verdict: Verdict | null; ms: number }
/**
 * One answer. In Say mode you speak, then reveal; with the microphone on, the browser checks what it heard.
 * In Type mode the text is checked. Either way you have the last word on the mark.
 */
export function Answer({ l, want, onShow, onMark, timed, hint }: { l: Lang; want: string; onShow?: (a: Answered) => void; onMark: (m: Mark, a: Answered) => void; timed?: boolean; hint?: string }) {
  const { set } = useDB()
  const say = set.input === 'say'
  const [txt, setTxt] = useState(''), [res, setRes] = useState<Answered | null>(null)
  const t0 = useRef(performance.now()), inp = useRef<HTMLInputElement>(null), id = useId()
  const ear = useHear(l, [want], t => reveal(t))
  const useMic = say && set.mic && !!way(l)
  useEffect(() => { if (!say) inp.current?.focus({ preventScroll: true }) }, [say])
  useEffect(() => { if (useMic) ear.start() }, [useMic])
  const press = () => (useMic && ear.state === 'on' ? ear.finish() : reveal())
  const reveal = (heard = '') => {
    if (res) return
    const given = say ? heard : txt
    ear.cancel()
    const a = { given, verdict: given.trim() ? check(given, want, l) : say ? null : 'wrong' as Verdict, ms: performance.now() - t0.current }
    setRes(a); onShow?.(a); play(want, l, anyVoice())
  }
  const mark = (m: Mark) => { if (!res) return; stop(); if (res.verdict) answered(res.verdict !== 'wrong', true); else answered(true, false); onMark(m, res) }
  const best: Mark = res?.verdict === 'wrong' ? 'miss' : res?.verdict === 'close' ? 'hard' : 'good'
  useKeys(res ? { '1': () => mark('miss'), '2': () => mark('hard'), '3': () => mark('good'), Enter: () => mark(best), Space: () => mark(best), r: () => void play(want, l, anyVoice()) } : say ? { Space: press, Enter: press } : {})
  const next = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (res) next.current?.focus({ preventScroll: true }) }, [res])
  if (!res) return <div className="answer">
    {say ? <>
      {useMic && <Hearing ear={ear} />}
      {ear.err && <p className="note">{ear.err}</p>}
      <button type="button" className="main" onClick={press}>{useMic && ear.state === 'on' ? 'Done talking' : 'I’ve said it'}</button>
      <p className="note">{hint ?? 'Say it aloud first. If nothing comes, guess, then check.'}</p>
    </> : <form onSubmit={e => { e.preventDefault(); reveal() }}>
      <label htmlFor={id} className="sr">Your answer in {LANG[l].name}</label>
      <input id={id} ref={inp} value={txt} onChange={e => setTxt(e.target.value)} lang={l} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder={l === 'ru' ? 'Type in Cyrillic, or as it sounds: privet' : `Type in ${LANG[l].name}`} />
      {l === 'ru' && /[a-z]/i.test(txt) && <p className="heard" lang="ru">{toCyrillic(txt)}</p>}
      <button className="main">{txt.trim() ? 'Check' : 'Show me'}</button>
    </form>}
  </div>
  const bad = res.given && res.verdict !== 'exact'
  return <div className="answer shown">
    <p className="line"><Lamp c={res.verdict === 'wrong' ? 'bad' : res.verdict ? 'ok' : 'on'} />
      {bad ? <span className="t big"><span lang={l}>{marks(res.given, want, l).map((m, i) => <span key={i} className={m.ok ? '' : 'miss'}><Tx>{m.w}</Tx> </span>)}</span>{l === 'ru' && set.latin && <span className="latin">{toLatin(want)}</span>}</span> : <T l={l} big>{want}</T>}
      <Sound text={want} l={l} /></p>
    {bad && <p className="given">{say ? 'Heard' : 'You wrote'}: <span lang={l}>{l === 'ru' ? toCyrillic(res.given) : res.given}</span>{res.verdict === 'close' && norm(res.given, l) !== '' && '. Close.'}</p>}
    {timed && <p className="given">{(res.ms / 1000).toFixed(1)} s</p>}
    <div className="marks" role="group" aria-label="How did it go?">
      {(['miss', 'hard', 'good'] as Mark[]).map((m, i) => <button type="button" key={m} ref={m === best ? next : undefined} className={m === best ? 'main' : 'plain'} onClick={() => mark(m)}>{['Missed', 'Almost', 'Got it'][i]}<kbd>{i + 1}</kbd></button>)}
    </div>
  </div>
}
export function InputSwitch() {
  const { set } = useDB()
  return <div className="switch" role="group" aria-label="How you answer">
    {(['say', 'type'] as const).map(m => <button type="button" key={m} aria-pressed={set.input === m} onClick={() => update(d => { d.set.input = m })}>{m === 'say' ? 'Say it' : 'Type it'}</button>)}
  </div>
}
export function Toggle({ on, set, children, note }: { on: boolean; set: (b: boolean) => void; children: ReactNode; note?: ReactNode }) {
  return <label className="toggle"><input type="checkbox" role="switch" checked={on} onChange={e => set(e.target.checked)} /><span className="track" aria-hidden /><span><b>{children}</b>{note && <small>{note}</small>}</span></label>
}

/* ---- the dial ---- */
const STOPS = [1, 2, 3, 4, 5, 6]
const A0 = -135, A1 = 135
const ang = (i: number) => A0 + (A1 - A0) * i / (STOPS.length - 1)
const pol = (r: number, a: number) => [150 + r * Math.sin(a * Math.PI / 180), 150 - r * Math.cos(a * Math.PI / 180)]
/** Sets lessons a day. The marks light up as you finish them. */
export function Dial({ value, set, done = 0 }: { value: number; set: (n: number) => void; done?: number }) {
  const i = Math.max(0, STOPS.indexOf(value)), ref = useRef<SVGSVGElement>(null), drag = useRef(false)
  const at = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect()
    const a = Math.atan2(e.clientX - b.left - b.width / 2, -(e.clientY - b.top - b.height / 2)) * 180 / Math.PI
    const k = Math.round((Math.min(A1, Math.max(A0, a)) - A0) / (A1 - A0) * (STOPS.length - 1))
    if (STOPS[k] !== value) set(STOPS[k])
  }
  const go = (n: number) => set(STOPS[Math.min(STOPS.length - 1, Math.max(0, n))])
  return <svg ref={ref} className="dial" viewBox="0 0 300 300" role="slider" tabIndex={0} aria-label="Lessons a day" aria-valuemin={STOPS[0]} aria-valuemax={STOPS.at(-1)} aria-valuenow={value} aria-valuetext={`${value} ${value === 1 ? 'lesson' : 'lessons'} a day, ${done} done today`}
    onPointerDown={e => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e) }} onPointerMove={e => drag.current && at(e)} onPointerUp={() => { drag.current = false }} onPointerCancel={() => { drag.current = false }}
    onKeyDown={e => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(i + d) } if (e.key === 'Home') { e.preventDefault(); go(0) } if (e.key === 'End') { e.preventDefault(); go(99) } }}>
    {STOPS.map((s, k) => { const [x1, y1] = pol(112, ang(k)), [x2, y2] = pol(120, ang(k)), [x, y] = pol(136, ang(k)); return <g key={s}><line x1={x1} y1={y1} x2={x2} y2={y2} className={k < done ? 'tick lit' : 'tick'} /><text x={x} y={y} className={s === value ? 'num sel' : 'num'}>{s}</text></g> })}
    <circle cx="150" cy="150" r="102" className="well" /><circle cx="150" cy="150" r="96" className="knob" />
    <g className="hand" style={{ transform: `rotate(${ang(i)}deg)` }}><rect x="147" y="60" width="6" height="34" rx="3" /></g>
    <text x="150" y="156" className="val">{value}</text><text x="150" y="182" className="unit">{value === 1 ? 'lesson a day' : 'lessons a day'}</text>
  </svg>
}
/** The tuning scale: stations laid out by length, with a needle for where you are. */
export function Scale({ legs, at, name }: { legs: { s: string; min: number }[]; at?: number; name: (s: string) => string }) {
  const sum = legs.reduce((a, x) => a + x.min, 0)
  return <div className="scale" role="img" aria-label={legs.map(x => `${name(x.s)} ${x.min} minutes`).join(', ')}>
    <div className="bands">{legs.map((x, i) => <div key={i} style={{ flexGrow: x.min }}><span>{name(x.s)}</span><small>{x.min}</small></div>)}</div>
    <div className="ticks" />
    {at !== undefined && <div className="needle" style={{ left: `${Math.min(100, at / sum * 100)}%` }} />}
  </div>
}
