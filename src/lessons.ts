import { ALPHABET, contrasts, course, type Item, type Lang } from './course'
import { due, get, lettersLeft, unitProgress, unseen, updateLang, type DB, type Leg, type PerLang, type Station } from './store'
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs'

/** Every lesson is ten minutes. Each unit is six of them, in an order that goes from hearing to using. */
export const MINUTES = 10, PER_UNIT = 6
/** Practice that never runs out: everything met so far, cut fresh each time. It doesn't move the plan. */
export const MIX = 9
export const UNITS = course('es').length
export const SYLLABUS: { name: string; what: string; legs: [Station, number][] }[] = [
  { name: 'Hear it and say it', what: 'First phrases, and the sounds that trip up English speakers.', legs: [['recall', 1], ['learn', 7], ['ear', 2]] },
  { name: 'Build it up', what: 'More phrases, and a first go at changing them.', legs: [['recall', 2], ['learn', 6], ['drill', 2]] },
  { name: 'Find the pattern', what: 'The grammar of the unit, drilled until it comes without thinking.', legs: [['recall', 2], ['learn', 3], ['drill', 5]] },
  { name: 'Get something done', what: 'A conversation with a goal, answered in your own words.', legs: [['recall', 2], ['learn', 3], ['mission', 5]] },
  { name: 'Follow the story', what: 'Listen, read along, then speak with the voice.', legs: [['recall', 2], ['learn', 2], ['story', 4], ['ear', 2]] },
  { name: 'Talk without stopping', what: 'One topic, three times, each time faster.', legs: [['recall', 3], ['drill', 2], ['fluency', 5]] },
  { name: 'Close the gaps', what: 'Whatever is left from this unit, and what you find hardest.', legs: [['recall', 3], ['learn', 4], ['drill', 3]] },
]
const MIXED: (typeof SYLLABUS)[number] = { name: 'Daily mix', what: 'Old phrases, patterns, sounds and a scene from anywhere in your units so far.', legs: [['recall', 4], ['drill', 2], ['ear', 1], ['mission', 2], ['story', 1]] }
const rate = (a: number, b: number) => (b ? a / b : 0)
/** What the app has measured about this learner, from the last few weeks. Undefined until there is enough to go on. */
export function profile(l: Lang, p: PerLang = get().by[l], log: DB['log'] = get().log) {
  const mine = log.filter(x => x.lang === l && x.n).slice(-120)
  const sum = (s: Station, n: number) => { let a = { n: 0, ok: 0, sec: 0 }; for (const x of [...mine].reverse()) if (x.s === s && a.n < n) a = { n: a.n + x.n!, ok: a.ok + (x.ok ?? 0), sec: a.sec + x.sec }; return a }
  const r = sum('recall', 60), n = sum('learn', 30), d = Object.values(p.drills).filter(x => x.ok)
  const ears = contrasts(l).map(c => ({ c, last: p.ear[c.id]?.last ?? [] })).filter(x => x.last.length >= 8).map(x => ({ name: x.c.name, acc: rate(x.last.reduce((a, b) => a + b, 0), x.last.length) })).sort((a, b) => a.acc - b.acc)
  return {
    recall: r.n >= 15 ? r.ok / r.n : undefined,
    newPerMin: n.n >= 8 && n.sec > 60 ? Math.min(3, Math.max(0.8, n.n / (n.sec / 60))) : undefined,
    drillSec: d.length >= 6 ? d.reduce((a, x) => a + x.ms, 0) / d.length / 1000 : undefined,
    ear: ears[0],
    hard: Object.entries(p.cards).filter(([, c]) => c.lapses >= 2).sort((a, b) => b[1].lapses - a[1].lapses).map(([id]) => id),
  }
}
export type Lesson = { unit: number; n: number; name: string; what: string; legs: Leg[]; why: string[] }
/** The same lesson is cut differently for each learner. `why` says what was changed, in words the learner can check. */
export function lesson(l: Lang, unit?: number, n?: number, db: DB = get()): Lesson {
  const p = db.by[l], u = unit ?? p.unit, k = n === MIX ? MIX : Math.min(6, n ?? p.lesson), S = k === MIX ? MIXED : SYLLABUS[k], f = profile(l, p, db.log), why: string[] = []
  const m = new Map<Station, number>(S.legs), add = (s: Station, x: number) => m.set(s, (m.get(s) ?? 0) + x)
  // Mission, story and fluency have a natural length, so time is only moved between the others.
  const take = (s: Station, x: number, keep = 1) => { const y = Math.max(0, Math.min(x, (m.get(s) ?? 0) - keep)); if (y) add(s, -y); return y }
  const give = (not: Station) => (['learn', 'drill', 'ear'] as Station[]).find(s => s !== not && m.has(s)) ?? 'drill'
  const nDue = due(l, Date.now(), p).length, left = unseen(l, 1, p).length
  if (!left && m.has('learn')) { const x = m.get('learn')!; m.delete('learn'); add(nDue > 10 ? 'recall' : 'drill', x) }
  if (l === 'ru' && lettersLeft(p) > 0) {
    const fresh = Object.keys(p.letters).length === 0
    const x = take('learn', fresh ? 4 : 3) + (nDue ? 0 : take('recall', 3, 0))
    if (x) { m.set('letters', x); why.push(fresh ? 'You start with the alphabet.' : `${lettersLeft(p)} letters are still new, so they get ${x} minutes.`) }
  }
  if (!nDue) { const x = take('recall', 9, 0); if (x) add(give('recall'), x) }
  else if (nDue > 20 || (f.recall !== undefined && f.recall < 0.75)) {
    const x = take('learn', nDue > 45 ? 4 : 2)
    if (x) { add('recall', x); why.push(nDue > 20 ? `${nDue} phrases are due, so recall gets ${x} more minutes and new material waits.` : `You are keeping ${Math.round(f.recall! * 100)}% of old phrases, so there is less new material and more recall.`) }
  } else if (f.recall !== undefined && f.recall > 0.93 && left && nDue < 10) { const x = take('recall', 1); if (x) { add(give('recall'), x); why.push(`You are keeping ${Math.round(f.recall * 100)}% of old phrases, so you get new ones faster.`) } }
  if (why.length < 2 && f.ear && f.ear.acc < 0.75 && (m.get('ear') ?? 0) < 2) { const x = take('learn', 1, 2); if (x) { add('ear', x); why.push(`${f.ear.name} is your weakest sound, so it gets a minute.`) } }
  if (why.length < 2 && f.drillSec && f.drillSec > 4.5 && k !== 5) { const x = take('learn', 1, 2); if (x) { add('drill', x); why.push(`Sentence changes take you ${f.drillSec.toFixed(1)} seconds, so drills get a minute more.`) } }
  const order: Station[] = ['letters', 'recall', 'learn', 'ear', 'drill', 'mission', 'fluency', 'story']
  return { unit: u, n: k, name: S.name, what: S.what, why, legs: order.filter(s => (m.get(s) ?? 0) > 0).map(s => ({ s, min: m.get(s)! })) }
}
/** What to do with minutes left over at the end: the weakest thing that isn't what you just did. */
export function topUp(l: Lang, min: number, not?: Station): Leg {
  const f = profile(l), c: [Station, number][] = [['drill', f.drillSec ? f.drillSec / 4 : 1], ['ear', f.ear ? 1.9 - f.ear.acc : 0.9]]
  if (due(l).length >= 4) c.push(['recall', 2])
  return { s: c.filter(x => x[0] !== not).sort((a, b) => b[1] - a[1])[0][0], min }
}
/**
 * Records a finished lesson and moves the plan. `again` keeps you on the same lesson, and the second time in a row steps back one.
 * `skip` jumps over a practice lesson you don't need. Returns whether a new unit opened.
 */
export function complete(l: Lang, unit: number, n: number, sec: number, at = Date.now(), v: 'again' | 'on' | 'skip' = 'on') {
  let opened = false
  updateLang(l, p => {
    const before = p.done.at(-1), twice = v === 'again' && before?.v === 'again' && before.unit === unit && before.n === n
    p.done = [...p.done, { at, unit, n, sec: Math.round(sec), ...(v !== 'on' && { v }) }]
    p.start ||= at
    if (unit !== p.unit || n !== p.lesson) return
    p.moved = at
    if (v === 'again') { if (!twice) return; if (n > 0) p.lesson = n - 1; else if (unit > 1) { p.unit--; p.lesson = PER_UNIT - 1 } }
    else if (n < PER_UNIT - 1) p.lesson = v === 'skip' && n < 2 ? n + 2 : n + 1
    else if (p.unit < UNITS && unitProgress(l, unit, p) >= 0.85) { p.unit++; p.lesson = 0; opened = true }
    else p.lesson = PER_UNIT
  })
  return opened
}
export const lessonsLeft = (p: PerLang) => Math.max(0, (UNITS - p.unit) * PER_UNIT + Math.max(p.unit === UNITS ? 0 : 1, PER_UNIT - p.lesson))

/* ---- pace ---- */
const mid = (t: number, add = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime() }
export type Pace = { today: number; days: { at: number; n: number }[]; delta: number; perDay: number; left: number; finish?: number; planned?: number; goal: number; began: boolean }
/** Compares the last two weeks (or since the start) with the plan. Today only counts for you, never against you. */
export function pace(p: PerLang, goal: number, now = Date.now(), span = 14): Pace {
  const days = Array.from({ length: span }, (_, i) => ({ at: mid(now, i - span + 1), n: 0 }))
  for (const x of p.done) { const d = days.find(d => d.at === mid(x.at)); if (d) d.n++ }
  const from = Math.max(days[0].at, p.start ? mid(p.start) : mid(now)), live = days.filter(d => d.at >= from)
  const n = live.reduce((a, d) => a + d.n, 0), today = days.at(-1)!.n, past = live.length - 1
  const perDay = n / Math.max(1, past + (today ? 1 : 0)), left = lessonsLeft(p)
  const day = (r: number) => mid(now, Math.ceil(left / r))
  return { today, days, goal, delta: n - goal * past - Math.min(today, goal), perDay, left, began: p.done.length > 0, finish: left && perDay > 0 && p.done.length > 1 ? day(perDay) : undefined, planned: left ? day(goal) : undefined }
}
export const paceWords = (x: Pace) => !x.began ? 'Starts with your first lesson' : x.delta === 0 ? 'On pace' : `${Math.abs(x.delta)} ${Math.abs(x.delta) === 1 ? 'lesson' : 'lessons'} ${x.delta > 0 ? 'ahead' : 'behind'}`

/* ---- placement ---- */
export type Q = { unit: number; ear: boolean; ask: Item; opts: Item[] }
export type Quiz = { lo: number; hi: number; at: number; ok: number; bad: number; n: number; used: string[] }
export const newQuiz = (): Quiz => ({ lo: 0, hi: UNITS + 1, at: Math.ceil(UNITS / 4), ok: 0, bad: 0, n: 0, used: [] })
const mix = <X,>(a: X[], r: () => number) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
/** Alternates hearing a phrase with having to pick the right one, which shows a little of what you can produce. */
export function question(l: Lang, z: Quiz, r = Math.random): Q {
  const all = course(l)[z.at - 1].items.filter(i => i.k === 's'), pool = all.filter(i => !z.used.includes(i.id)), ask = mix(pool.length ? pool : all, r)[0]
  const near = mix(all.filter(i => i.id !== ask.id && i.en !== ask.en && i.t !== ask.t), r).sort((a, b) => Math.abs(a.t.length - ask.t.length) - Math.abs(b.t.length - ask.t.length)).slice(0, 3)
  return { unit: z.at, ear: z.n % 2 === 0, ask, opts: mix([ask, ...near], r) }
}
/** Three right passes a unit, two wrong fails it, and the next unit asked halves what is left. */
export function answerQuiz(z: Quiz, ok: boolean, id: string): Quiz {
  const q = { ...z, ok: z.ok + +ok, bad: z.bad + +!ok, n: z.n + 1, used: [...z.used, id] }
  if (q.ok < 3 && q.bad < 2) return q
  if (q.ok >= 3) q.lo = q.at; else q.hi = q.at
  q.at = Math.floor((q.lo + q.hi) / 2); q.ok = q.bad = 0
  return q
}
export const quizOver = (z: Quiz) => z.hi - z.lo <= 1
export const placed = (z: Quiz) => Math.min(UNITS, z.lo + 1)
/** Starts the learner at a unit. Everything before it goes into recall over the next days, so the guess gets checked. */
export function place(l: Lang, unit: number, now = Date.now()) {
  const F = fsrs({ enable_fuzz: false }), old = course(l).slice(0, unit - 1).flatMap(u => u.items)
  updateLang(l, p => {
    const fresh = old.filter(i => !p.cards[i.id]), span = Math.max(7, Math.ceil(fresh.length / 20))
    fresh.forEach((i, k) => { const c = F.next(createEmptyCard(new Date(now)), new Date(now), Rating.Easy).card; p.cards[i.id] = { ...c, due: new Date(now + 864e5 * (1 + (k * 7) % span)) } })
    if (p.unit !== unit) { p.unit = unit; p.lesson = 0; p.moved = now }
    p.placed = { at: now, unit }
    if (l === 'ru' && unit >= 3) for (const a of ALPHABET) p.letters[a.c] = 2
  })
}
