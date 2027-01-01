import { ALPHABET, bare, contrasts, course, earVoice, type Contrast, type Drill, type Item, type Lang, type Letter, type Line, type Turn } from './course'
import { lesson, MINUTES, MIX } from './lessons'
import { due, get, items, lettersLeft, unseen, type Challenge, type Station } from './store'

/**
 * Chooses every exercise while the lesson is running.
 * Each phrase climbs a ladder: pick it out, build it, then produce it. Each answer moves the phrase
 * up or down its ladder, and all answers together move the whole lesson between three zones:
 * back (easier and older material, nothing new), hold, and ahead (more new material, fewer steps).
 * It aims for about 85 percent right, which is where practice is hard enough to teach and not to discourage.
 */
export type Zone = 'back' | 'hold' | 'ahead'
type Base = { key: number; bucket: Exclude<Station, 'live'>; voice: number; why?: 'again' | 'easier' | 'review' }
export type Ex = Base & (
  | { kind: 'meet'; item: Item }
  | { kind: 'choose' | 'hear'; item: Item; opts: Item[] }
  | { kind: 'build' | 'dictate'; item: Item; tiles: string[]; join: string; want: string[] }
  | { kind: 'say'; item: Item }
  | { kind: 'match'; pairs: Item[] }
  | { kind: 'ear'; c: Contrast; pair: [string, string]; a: number }
  | { kind: 'note'; unit: number }
  | { kind: 'drill'; drill: Drill; opts?: string[] }
  | { kind: 'turn'; turn: Turn; at: number; of: number; opts?: string[] }
  | { kind: 'line'; line: Line; at: number; of: number; opts: string[]; blind: boolean }
  | { kind: 'letter'; letter: Letter; fresh: boolean; opts: Letter[] }
  | { kind: 'talk' })
type Track = { i: Item; rung: number; at: number; from: 'new' | 'review' | 'easy'; why?: Base['why']; meet?: boolean }
export type Flow = {
  l: Lang; unit: number; n: number; level: Challenge; listen: boolean
  count: number; form: number; run: number; bad: number; zone: Zone; shifts: Zone[]
  budget: Partial<Record<Station, number>>; spent: Partial<Record<Station, number>>
  active: Track[]; fresh: Item[]; review: Item[]; easy: Item[]; known: Item[]
  drills: Drill[]; noted: boolean; turns: Turn[]; lines: Line[]; talked: boolean; lastMatch: number; lastEar: number; lastKind: string; lastLetter: string
  first: { n: number; ok: number }; met: Set<string>; rnd: () => number
}
export const LENGTH = MINUTES * 60
const mix = <X,>(a: X[], r: () => number) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }
const LEVEL = { easy: { cap: 3, back: 0.7, ahead: 0.94, run: 8 }, normal: { cap: 5, back: 0.62, ahead: 0.88, run: 6 }, hard: { cap: 7, back: 0.5, ahead: 0.82, run: 4 } } as const

export function open(l: Lang, unit?: number, n?: number, rnd = Math.random): Flow {
  const db = get(), p = db.by[l], x0 = lesson(l, unit, n), mixed = x0.n === MIX,
    // A mix takes its conversation and story from any unit you have been through.
    x = mixed ? { ...x0, unit: 1 + Math.floor(rnd() * Math.min(p.unit, course(l).length)) } : x0, u = course(l)[x.unit - 1]
  const at = (i: Item) => p.cards[i.id]
  const known = items(l).filter(i => at(i))
  const old = course(l).slice(0, (mixed ? p.unit : x.unit) - 1).flatMap(u => u.drills).filter(d => p.drills[d.id]).sort((a, b) => p.drills[b.id].ms - p.drills[a.id].ms).slice(0, mixed ? 24 : 8)
  const todo = u.drills.filter(d => !p.drills[d.id]?.ok), redo = u.drills.filter(d => p.drills[d.id]?.ok)
  const last = p.form && Date.now() - p.form.at < 3 * 864e5 ? p.form.v : 0.8
  return {
    l, unit: x.unit, n: x.n, level: db.set.level, listen: db.set.listen,
    // Yesterday's form carries over a little, so a lesson doesn't start from zero.
    count: 0, form: Math.min(0.86, Math.max(0.7, last)), run: 0, bad: 0, zone: 'hold', shifts: [],
    budget: Object.fromEntries(x.legs.map(g => [g.s, g.min * 60])), spent: {},
    active: [], fresh: mixed ? [] : x.unit === p.unit ? unseen(l, 40) : u.items.filter(i => !at(i)), review: due(l), known,
    easy: (mixed ? mix(known, rnd) : known.filter(i => i.unit <= x.unit).sort((a, b) => at(b).stability - at(a).stability)).slice(0, mixed ? 60 : 24),
    drills: [...todo, ...mix([...redo, ...old], rnd)], noted: mixed || todo.length < u.drills.length, turns: [...u.mission], lines: [...u.story], talked: false,
    lastMatch: 0, lastEar: 0, lastKind: '', lastLetter: '', first: { n: 0, ok: 0 }, met: new Set(), rnd,
  }
}
/** Wrong options of the same sort: near the phrase in the course, and near it in length. */
function others(f: Flow, i: Item, k: number) {
  const pool = course(f.l).slice(0, Math.max(f.unit, 2)).flatMap(u => u.items).filter(x => x.id !== i.id && x.en !== i.en && bare(x.t) !== bare(i.t) && (i.k === 'x' || x.k === i.k))
  const near = pool.sort((a, b) => Math.abs(a.t.length - i.t.length) - Math.abs(b.t.length - i.t.length)).slice(0, f.zone === 'ahead' ? 8 : 20), out: Item[] = []
  for (const x of mix(near, f.rnd)) if (out.length < k && !out.some(o => o.en === x.en || o.t === x.t)) out.push(x)
  return out
}
const plain = (s: string) => bare(s).replace(/[.,;:!?¿¡«»"…]/g, '').trim()
/** Word tiles for a sentence, letter tiles for a short word. Null when neither works. */
export function tiles(f: Flow, i: Item): { want: string[]; join: string; tiles: string[] } | null {
  const w = plain(i.t).split(/\s+/)
  if (w.length >= 3 && w.length <= 11) {
    const extra = mix([...new Set(others(f, i, 8).flatMap(x => plain(x.t).split(/\s+/)))].filter(x => !w.some(y => y.toLowerCase() === x.toLowerCase())), f.rnd).slice(0, f.zone === 'back' ? 1 : f.zone === 'ahead' ? 4 : 3)
    return { want: w, join: ' ', tiles: mix([...w, ...extra], f.rnd) }
  }
  const c = [...w.at(-1)!]
  if (w.length <= 2 && c.length >= 3 && c.length <= 9 && /^\p{L}+$/u.test(w.at(-1)!)) return { want: c, join: '', tiles: mix(c, f.rnd) }
  return null
}
const learnCap = (f: Flow) => LEVEL[f.level].cap + (f.zone === 'ahead' ? 2 : 0)

/** The next exercise, or null when the ten minutes are up. */
export function next(f: Flow, t: number): Ex | null {
  const talking = f.turns.length > 0 && f.turns.length < 5 && f.budget.mission, telling = f.lines.length > 0 && f.lines.length < 6 && f.budget.story
  if (t >= LENGTH && !((talking || telling) && t < LENGTH + 45)) return null
  const x = t / LENGTH, p = get().by[f.l], room = (s: Station) => (f.spent[s] ?? 0) < (f.budget[s] ?? 0)
  const base = (bucket: Base['bucket'], why?: Base['why']): Base => ({ key: f.count, bucket, voice: f.rnd() < 0.5 ? 0 : 1, why })
  const letter = (): Ex => {
    const src = ALPHABET.filter(a => (p.letters[a.c] ?? 0) < 2).slice(0, f.zone === 'back' ? 4 : 6), c = src.filter(a => a.c !== f.lastLetter), a = (c.length ? c : src)[Math.floor(f.rnd() * (c.length || src.length))]
    f.lastLetter = a.c
    return { ...base('letters'), kind: 'letter', letter: a, fresh: p.letters[a.c] === undefined, opts: mix([a, ...mix(ALPHABET.filter(y => y.s !== a.s), f.rnd).slice(0, 3)], f.rnd) }
  }
  const turn = (): Ex => { const u = course(f.l)[f.unit - 1].mission, m = f.turns[0], at = u.indexOf(m); return { ...base('mission'), kind: 'turn', turn: m, at, of: u.length, ...(f.zone === 'back' || f.level === 'easy' ? { opts: mix([m.a, ...mix(u.filter(y => y !== m), f.rnd).slice(0, 2).map(y => y.a)], f.rnd) } : {}) } }
  const line = (): Ex => { const u = course(f.l)[f.unit - 1].story, m = f.lines[0]; return { ...base('story'), kind: 'line', line: m, at: u.indexOf(m), of: u.length, blind: f.listen && f.zone !== 'back', opts: mix([m.en, ...mix(u.filter(y => y !== m), f.rnd).slice(0, 2).map(y => y.en)], f.rnd) } }
  const drill = (): Ex => {
    if (!f.noted) { f.noted = true; return { ...base('drill'), kind: 'note', unit: f.unit } }
    const d = f.drills[0], sib = mix([...new Set([d.base, ...course(f.l)[d.unit - 1].drills.map(y => y.ans)])].filter(y => y !== d.ans), f.rnd).slice(0, 2)
    return { ...base('drill'), kind: 'drill', drill: d, ...(f.zone === 'back' || !p.drills[d.id] && f.zone !== 'ahead' ? { opts: mix([d.ans, ...sib], f.rnd) } : {}) }
  }
  const ear = (): Ex => {
    const all = contrasts(f.l), w = all.map(c => { const y = p.ear[c.id]?.last ?? []; return y.length < 8 ? 1 : 1.15 - y.reduce((a, b) => a + b, 0) / y.length })
    let r = f.rnd() * w.reduce((a, b) => a + b, 0), k = 0
    while (k < all.length - 1 && (r -= w[k]) > 0) k++
    f.lastEar = f.count
    const pair = all[k].pairs[Math.floor(f.rnd() * all[k].pairs.length)], a = f.rnd() < 0.5 ? 0 : 1
    return { ...base('ear'), voice: earVoice(f.l, pair[a], f.rnd()), kind: 'ear', c: all[k], pair, a }
  }
  const phrase = (k: Track): Ex => {
    const b = base(k.from === 'new' ? 'learn' : 'recall', k.why)
    if (k.meet) return { ...b, kind: 'meet', item: k.i }
    if (k.rung >= 3) return { ...b, kind: 'say', item: k.i }
    const s = k.rung === 2 ? tiles(f, k.i) : null
    if (s) return { ...b, ...s, item: k.i, kind: f.listen && f.rnd() < 0.35 ? 'dictate' : 'build' }
    return { ...b, item: k.i, opts: mix([k.i, ...others(f, k.i, f.zone === 'back' ? 2 : 3)], f.rnd), kind: f.listen && (f.lastKind === 'choose' || f.rnd() < 0.4) ? 'hear' : 'choose' }
  }
  const take = (from: Track['from'], a: Item[], rung: number, why?: Base['why'], meet?: boolean) => { const i = a.shift()!; const k: Track = { i, rung, at: f.count, from, why, meet }; f.active.push(k); return phrase(k) }
  const held = (a: Item[]) => { while (a.length && f.active.some(k => k.i.id === a[0].id)) a.shift(); return a.length > 0 }
  const ex = ((): Ex => {
    if (talking) return turn()
    if (telling) return line()
    if (lettersLeft(p) && room('letters') && f.count % 5 !== 4) return letter()
    const pairs = [...new Map([...[...f.met].map(id => f.known.find(i => i.id === id)).filter(i => !!i), ...f.easy].map(i => [i!.en, i!])).values()].slice(0, 12)
    if (f.count - f.lastMatch >= (f.lastMatch ? 14 : 9) && pairs.length >= 5) { f.lastMatch = f.count; return { ...base('learn'), kind: 'match', pairs: mix(pairs, f.rnd).slice(0, 5) } }
    const ready = f.active.filter(k => k.at <= f.count).sort((a, b) => a.at - b.at)[0]
    if (ready) return phrase(ready)
    if (f.zone === 'back' && held(f.easy) && f.rnd() < 0.7) return take('easy', f.easy, 1, 'easier')
    if (x >= 0.35) {
      if (f.turns.length && room('mission')) return turn()
      if (f.lines.length && room('story')) return line()
      if (!f.talked && room('fluency')) { f.talked = true; return { ...base('fluency'), kind: 'talk' } }
      if (f.drills.length && room('drill') && f.count % 4 !== 3) return drill()
    }
    if (held(f.review) && room('recall')) { const i = f.review[0], s = p.cards[i.id]?.stability ?? 0; return take('review', f.review, (s < 3 || f.level === 'easy' ? 2 : 3) - (f.zone === 'back' ? 1 : 0), 'review') }
    if (f.listen && room('ear') && f.count - f.lastEar >= 4 && f.count > 3) return ear()
    if (held(f.fresh) && f.zone !== 'back' && f.active.length < learnCap(f) && x < 0.88) return take('new', f.fresh, f.zone === 'ahead' ? 2 : 1, undefined, true)
    if (f.active.length) return phrase([...f.active].sort((a, b) => a.at - b.at)[0])
    if (f.drills.length) return drill()
    if (held(f.review)) return take('review', f.review, 2, 'review')
    if (held(f.easy)) return take('easy', f.easy, 3)
    if (held(f.fresh)) return take('new', f.fresh, 1, undefined, true)
    return ear()
  })()
  f.count++; f.lastKind = ex.kind
  return ex
}

/** What one answer changes. Returns the new zone if the lesson just shifted. */
export function answer(f: Flow, ex: Ex, ok: boolean, sec: number): { shift?: Zone; done?: Item; firstPass?: Item } {
  f.spent[ex.bucket] = (f.spent[ex.bucket] ?? 0) + sec
  const out: ReturnType<typeof answer> = {}
  if (ex.kind === 'drill') f.drills.shift()
  if (ex.kind === 'drill' && !ok) f.drills.splice(3, 0, ex.drill)
  if (ex.kind === 'turn') f.turns.shift()
  if (ex.kind === 'line') f.lines.shift()
  const k = 'item' in ex ? f.active.find(k => k.i.id === ex.item.id) : undefined
  if (ex.kind === 'meet') { if (k) { k.meet = false; k.at = f.count + (f.active.length > 1 ? 1 : 0) } return out }
  if (ex.kind === 'note' || ex.kind === 'talk' || (ex.kind === 'letter' && ex.fresh)) return out
  if (k) {
    if (ok) {
      if (!f.met.has(k.i.id)) { f.met.add(k.i.id); out.firstPass = k.i; if (!f.known.includes(k.i)) f.known.push(k.i) }
      const top = f.level === 'easy' && k.from === 'new' ? 2 : 3
      if (k.rung >= top || k.from === 'easy') { f.active = f.active.filter(y => y !== k); out.done = k.i }
      else { k.rung = Math.min(top, k.rung + (f.zone === 'ahead' ? 2 : 1)); k.at = f.count + (k.rung === 2 ? 3 : 5); k.why = undefined }
    } else {
      // Missed at the bottom: show it again. Missed higher up: one step down. Either way it is back soon.
      if (k.rung <= 1) k.meet = true
      k.rung = Math.max(1, k.rung - 1); k.at = f.count + 2; k.why = 'again'; if (k.from === 'easy') k.from = 'review'
    }
  }
  f.first.n++; if (ok) f.first.ok++
  f.form = f.form * 0.84 + (ok ? 0.16 : 0); f.run = ok ? f.run + 1 : 0; f.bad = ok ? 0 : f.bad + 1
  const L = LEVEL[f.level], was = f.zone
  if (f.zone === 'back') { if (f.run >= 3 && f.form > L.back - 0.05) f.zone = 'hold' }
  else if (f.bad >= 2 || f.form < L.back) f.zone = 'back'
  else if (f.zone === 'ahead') { if (!ok) f.zone = 'hold' }
  else if (f.run >= L.run && f.form > L.ahead) f.zone = 'ahead'
  if (f.zone !== was) { f.shifts.push(f.zone); out.shift = f.zone }
  return out
}
export type Verdict = 'again' | 'on' | 'skip'
/** After the lesson: repeat it, move on, or skip the next one. */
export function verdict(f: Flow): Verdict {
  const a = f.first.n ? f.first.ok / f.first.n : 0
  return f.first.n < 10 ? 'on' : a < 0.6 ? 'again' : a > 0.93 && f.zone === 'ahead' ? 'skip' : 'on'
}
