import { LANGS } from './course'
import type { DB, Game, PerLang } from './store'

const byAt = <X extends { at: number }>(a: X[], b: X[], key: (x: X) => string) => [...new Map([...a, ...b].map(x => [key(x), x])).values()].sort((x, y) => x.at - y.at)
const newer = (a: any, b: any) => (!a ? b : !b ? a : +(b.last_review ?? 0) > +(a.last_review ?? 0) || (+(b.last_review ?? 0) === +(a.last_review ?? 0) && b.reps > a.reps) ? b : a)
const maps = <X>(a: Record<string, X>, b: Record<string, X>, f: (a: X, b: X) => X) => { const o: Record<string, X> = { ...a }; for (const k in b) o[k] = k in a ? f(a[k], b[k]) : b[k]; return o }
const most = (a: number, b: number) => Math.max(a, b)
function lang(a: PerLang, b: PerLang): PerLang {
  const pos = (b.moved ?? 0) > (a.moved ?? 0) || ((b.moved ?? 0) === (a.moved ?? 0) && b.unit * 10 + b.lesson > a.unit * 10 + a.lesson) ? b : a
  const starts = [a.start, b.start].filter(Boolean)
  return {
    unit: pos.unit, lesson: pos.lesson, moved: pos.moved, start: starts.length ? Math.min(...starts) : 0,
    placed: (b.placed?.at ?? 0) > (a.placed?.at ?? 0) ? b.placed : a.placed,
    cards: maps(a.cards, b.cards, newer), drills: maps(a.drills, b.drills, (x, y) => (y.n > x.n ? y : x)), ear: maps(a.ear, b.ear, (x, y) => (y.n > x.n ? y : x)),
    scenes: maps((a.scenes ?? {}) as any, (b.scenes ?? {}) as any, most), missions: maps(a.missions as any, b.missions as any, most), stories: maps(a.stories as any, b.stories as any, most), letters: maps(a.letters, b.letters, most),
    misses: byAt(a.misses, b.misses, x => x.t).reverse().slice(0, 40), custom: [...a.custom, ...b.custom.filter(x => !a.custom.some(y => y.t === x.t))],
    form: (b.form?.at ?? 0) > (a.form?.at ?? 0) ? b.form : a.form,
    fluency: byAt(a.fluency, b.fluency, x => String(x.at)).slice(-60), done: byAt(a.done, b.done, x => String(x.at)),
  }
}
function game(a: Game, b: Game): Game {
  const lead = b.points > a.points ? b : a, late = b.day > a.day || (b.day === a.day && b.streak > a.streak) ? b : a
  return { ...lead, best: Math.max(a.best, b.best), streak: late.streak, day: late.day, savers: late.savers, owned: [...new Set([...a.owned, ...b.owned])], chests: [...new Set([...a.chests, ...b.chests])], q: b.q.day > a.q.day || (b.q.day === a.q.day && b.q.ok > a.q.ok) ? b.q : a.q }
}
/** Joins two copies of someone's progress without losing work from either. Settings stay as they are on this device. */
export function merge(here: DB, there: DB): DB {
  if ((here.epoch ?? 0) !== (there.epoch ?? 0)) return (here.epoch ?? 0) > (there.epoch ?? 0) ? here : { ...there, set: here.set }
  // A log entry grows while you work, so the same one can have two lengths: keep the longer.
  const log = new Map<string, DB['log'][number]>(); for (const x of [...here.log, ...there.log]) { const k = `${x.from ?? x.at}.${x.s}.${x.lang}`, o = log.get(k); if (!o || x.sec > o.sec) log.set(k, x) }
  return { ...here, game: game(here.game, there.game), by: Object.fromEntries(LANGS.map(l => [l, lang(here.by[l], there.by[l])])) as DB['by'], log: [...log.values()].sort((a, b) => a.at - b.at) }
}
