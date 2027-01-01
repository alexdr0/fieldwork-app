import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { get, update, useDB, type Game } from './store'

/* Rewards borrow the casino's pacing (surprise, build-up, streaks, unlocks) and leave out its tricks:
   nothing can be lost or bought, the odds are published, and the reels never stage a near miss. */
export const FINISHES = [
  { id: 'graphite', name: 'Graphite' }, { id: 'signal', name: 'Signal' }, { id: 'olive', name: 'Olive' },
  { id: 'cobalt', name: 'Cobalt' }, { id: 'brick', name: 'Brick' }, { id: 'ochre', name: 'Ochre' }, { id: 'plum', name: 'Plum' },
] as const
export type Prize = { id: 'mixed' | 'triple' | 'saver' | 'finish' | 'jackpot'; p: number; what: string }
export const PRIZES: Prize[] = [
  { id: 'mixed', p: 0.5, what: 'Three different shapes: 100 points' },
  { id: 'triple', p: 0.25, what: 'Three circles: 300 points' },
  { id: 'saver', p: 0.12, what: 'Three squares: a streak saver, which covers one missed day' },
  { id: 'finish', p: 0.1, what: 'Three diamonds: a new finish for the dial' },
  { id: 'jackpot', p: 0.03, what: 'Three stars: 2,000 points and a finish' },
]
export const CHARGE = 12, MAX_SAVERS = 2, LUCKY = 1 / 9, DROUGHT = 16
export const multiplier = (combo: number) => 1 + Math.min(4, Math.floor(combo / 5))

/* ---- this session's run of answers ---- */
type Live = { combo: number; last: null | { n: number; pts: number; lucky: boolean; mult: number }; dry: number }
let live: Live = { combo: 0, last: null, dry: 0 }
const subs = new Set<() => void>()
const setLive = (x: Live) => { live = x; subs.forEach(f => f()) }
export const resetRun = () => setLive({ combo: 0, last: null, dry: live.dry })
export const useRun = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => live)

/**
 * Counts one answer. `checked` means the app judged it (ear, typing, letters, microphone).
 * An answer you mark yourself pays the same whatever you mark, so honesty never costs points.
 */
export function answered(ok: boolean, checked: boolean, rnd = Math.random) {
  if (!get().set.rewards) return
  const combo = checked && !ok ? 0 : live.combo + 1, mult = multiplier(combo)
  const good = !checked || ok
  const lucky = good && (live.dry + 1 >= DROUGHT || rnd() < LUCKY)
  const pts = (checked ? (ok ? 20 : 5) : 10) * (good ? mult : 1) * (lucky ? 5 : 1)
  update(d => {
    const g = { ...d.game }; g.points += pts; g.best = Math.max(g.best, combo); g.charge++
    if (g.charge >= CHARGE) { g.charge = 0; g.pulls++ }
    d.game = g
  })
  setLive({ combo, dry: lucky ? 0 : live.dry + 1, last: { n: (live.last?.n ?? 0) + 1, pts, lucky, mult } })
  lucky ? sound.lucky() : good ? sound.tick(combo) : sound.soft()
}
const midnight = (t: number, back = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime() }
/** First finished station of a day: extends the streak and gives a pull. Savers cover missed days, if there are enough. */
export function dayDone(g: Game, now = Date.now()): Game {
  const today = midnight(now)
  if (g.day === today) return g
  let missed = 0
  while (g.day && missed <= MAX_SAVERS && midnight(now, missed + 1) > g.day) missed++
  const kept = g.day > 0 && missed <= g.savers
  return { ...g, day: today, streak: kept ? g.streak + 1 : 1, savers: kept ? g.savers - missed : g.savers, pulls: g.pulls + 1 }
}
/** The streak as it stands now. Zero once the missed days can't be covered. */
export function streakNow(g: Game, now = Date.now()) {
  let missed = 0
  while (g.day && missed <= MAX_SAVERS && midnight(now, missed + 1) > g.day) missed++
  return g.day && missed <= g.savers ? g.streak : 0
}
export const stationDone = () => { if (get().set.rewards) update(d => { d.game = dayDone(d.game) }) }

export function draw(g: Game, rnd = Math.random): { game: Game; prize: Prize; text: string; finish?: string } {
  let r = rnd(), prize = PRIZES[0]
  for (const p of PRIZES) { prize = p; if ((r -= p.p) < 0) break }
  const n: Game = { ...g, pulls: g.pulls - 1, owned: [...g.owned] }, left = FINISHES.filter(f => !n.owned.includes(f.id))
  const pay = (x: number) => { n.points += x; return `${x.toLocaleString('en-US')} points` }
  const unlock = () => { const f = left[Math.floor(rnd() * left.length)]; n.owned.push(f.id); n.finish = f.id; return f }
  if (prize.id === 'mixed') return { game: n, prize, text: pay(100) }
  if (prize.id === 'triple') return { game: n, prize, text: pay(300) }
  if (prize.id === 'saver') { if (n.savers >= MAX_SAVERS) return { game: n, prize, text: `${pay(500)}. You already hold ${MAX_SAVERS} streak savers.` }; n.savers++; return { game: n, prize, text: 'A streak saver. It covers one missed day.' } }
  if (!left.length) return { game: n, prize, text: `${pay(prize.id === 'jackpot' ? 5000 : 800)}. You own every finish.` }
  const f = unlock()
  return { game: n, prize, finish: f.name, text: prize.id === 'jackpot' ? `Jackpot. ${pay(2000)} and the ${f.name} finish.` : `The ${f.name} finish. It’s on your dial now.` }
}

/* ---- sound, made on the spot ---- */
let ac: AudioContext | null = null
/** Call from a tap, or iOS keeps the sound off. */
export function wake() { if (!get().set.rewards || !get().set.sound) return; try { ac ??= new AudioContext(); if (ac.state !== 'running') ac.resume().catch(() => {}) } catch {} }
function note(hz: number, at = 0, len = 0.09, vol = 0.05, type: OscillatorType = 'sine') {
  if (!ac || ac.state !== 'running' || !get().set.sound) return
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at
  o.type = type; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.02)
}
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], hz = (k: number) => 523.25 * 2 ** (k / 12)
const sound = {
  tick: (c: number) => note(hz(PENTA[Math.min(PENTA.length - 1, Math.floor(c / 2))])),
  soft: () => note(262, 0, 0.12, 0.03),
  lucky: () => [0, 4, 7, 12].forEach((k, i) => note(hz(k), i * 0.06, 0.16, 0.06)),
  stop: (i: number) => note(hz([0, 4, 7][i]), 0, 0.14, 0.07, 'triangle'),
  spin: () => note(1400, 0, 0.02, 0.012, 'square'),
  win: (big: boolean) => (big ? [0, 4, 7, 12, 16, 19, 24] : [7, 12]).forEach((k, i) => note(hz(k), i * 0.08, 0.3, 0.07)),
}

/* ---- screens ---- */
function useRoll(to: number) {
  const [v, set] = useState(to), cur = useRef(to)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) { cur.current = to; return set(to) }
    const from = cur.current, t0 = performance.now(); let id = 0
    const f = (t: number) => { const k = Math.min(1, (t - t0) / 500); cur.current = Math.round(from + (to - from) * (1 - (1 - k) ** 3)); set(cur.current); if (k < 1) id = requestAnimationFrame(f) }
    id = requestAnimationFrame(f); return () => cancelAnimationFrame(id)
  }, [to])
  return v
}
/** Under the tuning scale during a session: points, multiplier, and twelve lamps that fill towards a pull. */
export function Meter() {
  const { game, set } = useDB(), r = useRun(), pts = useRoll(game.points)
  if (!set.rewards) return null
  return <div className="meterbar"><span className="num pts">{pts.toLocaleString('en-US')}</span>
    {r.last && <span key={r.last.n} className="num gain" data-lucky={r.last.lucky || undefined}>{r.last.lucky ? 'Lucky ×5 ' : ''}+{r.last.pts}</span>}
    <span className="charge" role="img" aria-label={`${game.charge} of ${CHARGE} answers towards the next pull${game.pulls ? `, ${game.pulls} waiting` : ''}`}>{Array.from({ length: CHARGE }, (_, i) => <i key={i} data-on={i < game.charge || undefined} />)}</span>
    <span className="num mult" data-hot={multiplier(r.combo) > 1 || undefined}>×{multiplier(r.combo)}</span></div>
}
const SHAPE = ['circle', 'square', 'diamond', 'star', 'bar'] as const
type Shape = (typeof SHAPE)[number]
const Icon = ({ s }: { s: Shape }) => <svg viewBox="0 0 40 40" aria-hidden>{{ circle: <circle cx="20" cy="20" r="13" />, square: <rect x="8" y="8" width="24" height="24" rx="2" />, diamond: <path d="M20 4 36 20 20 36 4 20z" />, star: <path d="m20 3 5 11.6 12.6 1.1-9.5 8.3 2.8 12.3L20 29.8 9.1 36.3l2.8-12.3-9.5-8.3L15 14.6z" />, bar: <rect x="6" y="16" width="28" height="8" rx="2" /> }[s]}</svg>
const TRIPLE: Record<string, Shape> = { triple: 'circle', saver: 'square', finish: 'diamond', jackpot: 'star' }
const face = (id: Prize['id']): Shape[] => TRIPLE[id] ? [TRIPLE[id], TRIPLE[id], TRIPLE[id]] : [...SHAPE].sort(() => Math.random() - 0.5).slice(0, 3)
export function Reels({ next, label }: { next?: () => void; label?: string }) {
  const { game } = useDB(), [show, setShow] = useState<Shape[]>(['circle', 'bar', 'square']), [stopped, setStopped] = useState(3), [res, setRes] = useState<ReturnType<typeof draw> | null>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const busy = stopped < 3
  useEffect(() => { if (!busy) return; const x = setInterval(() => { sound.spin(); setShow(s => s.map((v, i) => (i < stopped ? v : SHAPE[Math.floor(Math.random() * 5)]))) }, 70); return () => clearInterval(x) }, [busy, stopped])
  const pull = () => {
    wake(); if (busy || get().game.pulls < 1) return
    const d = draw(get().game); update(x => { x.game = d.game }) // settled before the reels turn, so closing the page loses nothing
    const end = face(d.prize.id), quick = matchMedia('(prefers-reduced-motion:reduce)').matches
    setRes(null)
    if (quick) { setShow(end); return setRes(d) }
    setStopped(0)
    const at = d.prize.id === 'mixed' ? [500, 850, 1200] : [500, 1000, 1900]
    timers.current = at.map((ms, i) => window.setTimeout(() => { setShow(s => s.map((v, k) => (k <= i ? end[k] : v))); setStopped(i + 1); sound.stop(i); if (i === 2) { setRes(d); sound.win(d.prize.id !== 'mixed') } }, ms))
  }
  const won = res && res.prize.id !== 'mixed'
  return <div className="reels"><div className="windows" data-won={won || undefined} role="img" aria-label="Three reels">{show.map((s, i) => <span key={i} data-spin={i >= stopped || undefined}><Icon s={s} /></span>)}</div>
    <p className="lead" role="status">{busy ? '\u00a0' : res ? res.text : `${game.pulls} ${game.pulls === 1 ? 'pull' : 'pulls'} waiting.`}</p>
    <div className="controls">{game.pulls > 0 && <button className="main" disabled={busy} onClick={pull}>{res ? `Pull again, ${game.pulls} left` : 'Pull'}</button>}
      {next && <button className={game.pulls > 0 ? 'plain' : 'main'} disabled={busy} onClick={next}>{label}</button>}</div></div>
}
/** Streak, points and waiting pulls on the Today page. */
export function Standing() {
  const { game, set } = useDB(), s = streakNow(game), today = game.day === midnight(Date.now())
  if (!set.rewards) return null
  return <section className="standing"><dl><div><dt>Day streak</dt><dd>{s}</dd></div><div><dt>Points</dt><dd>{game.points.toLocaleString('en-US')}</dd></div><div><dt>Best run</dt><dd>{game.best}</dd></div></dl>
    <p className="note">{today ? 'Today counts.' : s ? 'Finish one station today to keep the streak.' : 'Finish one station to start a streak.'}{game.savers > 0 && ` ${game.savers} streak ${game.savers === 1 ? 'saver' : 'savers'} in hand.`}</p>
    {game.pulls > 0 && <Reels />}</section>
}
export function Finishes() {
  const { game } = useDB()
  return <div className="finishes" role="group" aria-label="Dial finish">{FINISHES.map(f => { const own = game.owned.includes(f.id); return <button key={f.id} type="button" data-finish={f.id} disabled={!own} aria-pressed={game.finish === f.id} onClick={() => update(d => { d.game = { ...d.game, finish: f.id } })}><i />{own ? f.name : 'Locked'}</button> })}</div>
}
