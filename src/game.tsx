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
  { id: 'finish', p: 0.1, what: 'Three diamonds: a new body color for your guide' },
  { id: 'jackpot', p: 0.03, what: 'Three stars: 2,000 points and a body color' },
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
    d.game = quest(g, d.set.goal, q => { q.run = Math.max(q.run, combo); if (good) q.ok++ })
  })
  setLive({ combo, dry: lucky ? 0 : live.dry + 1, last: { n: (live.last?.n ?? 0) + 1, pts, lucky, mult } })
  lucky ? sound.lucky() : good ? sound.tick(combo) : sound.soft()
}
/* ---- daily goals and chests ---- */
export const quests = (goal: number, day = midnight(Date.now())) => { const k = Math.floor(day / 864e5) % 3; return [
  { what: goal === 1 ? 'Finish your lesson' : `Finish ${goal} lessons`, of: goal, at: 'lessons' as const }, { what: `Get ${[8, 12, 10][k]} in a row`, of: [8, 12, 10][k], at: 'run' as const }, { what: `Answer ${[40, 30, 50][k]} right`, of: [40, 30, 50][k], at: 'ok' as const }] }
export const questDay = (g: Game, now = Date.now()) => (g.q.day === midnight(now) ? g.q : { day: midnight(now), lessons: 0, run: 0, ok: 0, got: [] })
/** Counts towards today's goals. Each one reached gives a pull at once, so nothing has to be claimed in time. */
export function quest(g: Game, goal: number, f: (q: Game['q']) => void): Game {
  const q = { ...questDay(g) }; q.got = [...q.got]; f(q)
  let pulls = g.pulls; quests(goal, q.day).forEach((x, i) => { if (q[x.at] >= x.of && !q.got.includes(i)) { q.got.push(i); pulls++ } })
  return { ...g, q, pulls }
}
/** One chest in the middle of each unit: two pulls, once. */
export const openChest = (id: string) => { if (get().game.chests.includes(id)) return; wake(); update(d => { d.game = { ...d.game, chests: [...d.game.chests, id], pulls: d.game.pulls + 2 } }); sound.win(true); buzz(3) }
/** Clothes open up as points add up. */
export const WEAR = [{ id: 'none', name: 'Nothing', at: 0 }, { id: 'phones', name: 'Headphones', at: 0 }, { id: 'glasses', name: 'Glasses', at: 1000 }, { id: 'beret', name: 'Beret', at: 3000 }, { id: 'hat', name: 'Fur hat', at: 8000 }, { id: 'crown', name: 'Crown', at: 20000 }]

/** A tap you can feel. Android vibrates; iPhone only offers the click of a system switch, where iOS allows it. */
export function buzz(n = 1) {
  if (!get().set.haptics) return
  if (navigator.vibrate) return void navigator.vibrate(n > 1 ? [12, 40, 12, 40, 18] : 10)
  const l = document.createElement('label'), i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); l.style.display = 'none'; l.append(i); document.head.append(l); l.click(); l.remove()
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
export const stationDone = (whole = false) => { if (get().set.rewards) update(d => { d.game = quest(dayDone(d.game), d.set.goal, q => { if (whole) q.lessons++ }) }) }

export function draw(g: Game, rnd = Math.random): { game: Game; prize: Prize; text: string; finish?: string } {
  let r = rnd(), prize = PRIZES[0]
  for (const p of PRIZES) { prize = p; if ((r -= p.p) < 0) break }
  const n: Game = { ...g, pulls: g.pulls - 1, owned: [...g.owned] }, left = FINISHES.filter(f => !n.owned.includes(f.id))
  const pay = (x: number) => { n.points += x; return `${x.toLocaleString('en-US')} points` }
  const unlock = () => { const f = left[Math.floor(rnd() * left.length)]; n.owned.push(f.id); n.finish = f.id; return f }
  if (prize.id === 'mixed') return { game: n, prize, text: pay(100) }
  if (prize.id === 'triple') return { game: n, prize, text: pay(300) }
  if (prize.id === 'saver') { if (n.savers >= MAX_SAVERS) return { game: n, prize, text: `${pay(500)}. You already hold ${MAX_SAVERS} streak savers.` }; n.savers++; return { game: n, prize, text: 'A streak saver. It covers one missed day.' } }
  if (!left.length) return { game: n, prize, text: `${pay(prize.id === 'jackpot' ? 5000 : 800)}. You own every color.` }
  const f = unlock()
  return { game: n, prize, finish: f.name, text: prize.id === 'jackpot' ? `Jackpot. ${pay(2000)} and ${f.name.toLowerCase()} for your guide.` : `${f.name} for your guide. It’s on now.` }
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
export const sound = {
  tick: (c: number) => note(hz(PENTA[Math.min(PENTA.length - 1, Math.floor(c / 2))])),
  soft: () => note(262, 0, 0.12, 0.03),
  key: () => note(880, 0, 0.03, 0.015, 'triangle'),
  lucky: () => [0, 4, 7, 12].forEach((k, i) => note(hz(k), i * 0.06, 0.16, 0.06)),
  stop: (i: number) => note(hz([0, 4, 7][i]), 0, 0.14, 0.07, 'triangle'),
  spin: () => note(1400, 0, 0.02, 0.012, 'square'),
  win: (big: boolean) => (big ? [0, 4, 7, 12, 16, 19, 24] : [7, 12]).forEach((k, i) => note(hz(k), i * 0.08, 0.3, 0.07)),
}

/* ---- screens ---- */
export function useRoll(to: number) {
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
/** The last seven days as dots, with the streak. */
export function Streak() {
  const { game: g, by } = useDB(), s = streakNow(g), now = Date.now(), did = new Set(Object.values(by).flatMap(p => p.done.map(x => midnight(x.at))))
  return <div className="week" role="img" aria-label={`${s}-day streak`}>{Array.from({ length: 7 }, (_, i) => { const t = midnight(now, 6 - i); return <span key={t} data-on={did.has(t) || undefined} data-now={i === 6 || undefined}><i>{did.has(t) && <svg viewBox="0 0 20 20"><path d="m5 10.5 3.4 3.4L15 7" /></svg>}</i>{new Date(t).toLocaleDateString('en-US', { weekday: 'narrow' })}</span> })}</div>
}
export function Quests() {
  const { game: g, set } = useDB(), q = questDay(g)
  return <ul className="quests">{quests(set.goal).map((x, i) => { const n = Math.min(x.of, q[x.at]), done = q.got.includes(i); return <li key={x.at} data-done={done || undefined}><b>{x.what}</b><span className="num">{done ? 'Pull won' : `${n} of ${x.of}`}</span><div className="meter"><i style={{ width: `${n / x.of * 100}%` }} /></div></li> })}</ul>
}
/** Streak, points and waiting pulls. */
export function Standing() {
  const { game, set } = useDB(), s = streakNow(game), today = game.day === midnight(Date.now())
  if (!set.rewards) return null
  return <section className="standing"><Streak /><dl><div><dt>Day streak</dt><dd>{s}</dd></div><div><dt>Points</dt><dd>{game.points.toLocaleString('en-US')}</dd></div><div><dt>Best run</dt><dd>{game.best}</dd></div></dl>
    <p className="note">{today ? 'Today counts.' : s ? 'Finish one lesson today to keep the streak.' : 'Finish one lesson to start a streak.'}{game.savers > 0 && ` ${game.savers} streak ${game.savers === 1 ? 'saver' : 'savers'} in hand.`}</p>
    {game.pulls > 0 && <Reels />}</section>
}
export function Finishes() {
  const { game } = useDB()
  return <div className="finishes" role="group" aria-label="Body color">{FINISHES.map(f => { const own = game.owned.includes(f.id); return <button key={f.id} type="button" data-finish={f.id} disabled={!own} aria-pressed={game.finish === f.id} onClick={() => update(d => { d.game = { ...d.game, finish: f.id } })}><i />{own ? f.name : 'Locked'}</button> })}</div>
}
