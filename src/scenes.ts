import raw from './data/scenes.json'
import sorry from '../content/sorry.json'
import freqs from './data/freq.json'
import { check, norm } from './check'
import { course, pick, type Lang } from './course'
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs'
import { PER_UNIT } from './lessons'
import { updateLang } from './store'

export type Reply = { intent: string; say: string[]; r?: { en: string; t: string } }
export type Scene = { id: number; title: string; setting: string; woman: boolean; turns: { en: string; t: string; a: Reply[] }[] }
const made: Partial<Record<Lang, Scene[]>> = {}
export const scenes = (l: Lang): Scene[] => made[l] ??= (raw as any[]).map(s => ({ id: s.id, title: s.title, setting: pick(s.setting, l), woman: s.woman, turns: s.turns.map((t: any) => ({ en: pick(t.en, l), t: t[l], a: t.a.map((a: any) => ({ intent: pick(a.intent, l), say: a[l], ...(a.r && { r: { en: pick(a.r.en, l), t: a.r[l] } }) })) })) }))
/** What the other person says when they didn't follow. Russian says it differently for a man and a woman. */
export const puzzled = (l: Lang, woman: boolean, n: number) => ({ en: sorry.en[n % 2], t: n % 2 ? sorry[l][1] : (woman && sorry[l][2]) || sorry[l][0] })

const NO: Record<Lang, RegExp> = { es: /\b(no|nunca|nadie|nada|sin)\b/, fr: /(\b(pas|ne|jamais|rien|personne|sans)\b|\bn')/, ru: /(^| )(не|нет|ни|без|никто|никого|ничего|никогда|нельзя)( |$)/ }
const words = (s: string, l: Lang) => norm(s, l).replace(/'/g, l === 'fr' ? ' ' : '').split(' ').filter(Boolean)
const plain: Partial<Record<Lang, Map<string, number>>> = {}
/** Rare words carry the meaning of a sentence; "the" and "a" carry almost none. */
function weight(w: string, l: Lang) {
  const m = plain[l] ??= new Map(Object.entries((freqs as any)[l] as Record<string, number>).map(([k, v]) => [norm(k, l), v])), f = m.get(w) ?? 20
  return w.length < 2 ? 0.05 : Math.max(0.12, 1 - Math.log10(Math.max(1, f)) / 3.6)
}
function near(a: string, b: string) {
  if (a === b) return 1
  const n = Math.min(a.length, b.length); let k = 0; while (k < n && a[k] === b[k]) k++
  // The same word with another ending: understood, if not perfect.
  return k >= 3 && k >= Math.max(a.length, b.length) * 0.6 ? 0.85 : 0
}
/** How much of one wording came across, from 0 to 1. A listener gets the point from the words that matter, in any order. */
export function gist(given: string, want: string, l: Lang) {
  if (check(given, want, l) !== 'wrong') return 1
  const g = words(given, l), w = words(want, l); if (!g.length || !w.length) return 0
  let got = 0, all = 0; for (const x of w) { const v = weight(x, l); all += v; got += v * Math.max(0, ...g.map(y => near(x, y))) }
  return NO[l].test(norm(given, l)) !== NO[l].test(norm(want, l)) ? got / all * 0.6 : got / all
}
export const ENOUGH = 0.62
/** Which reply the learner meant, if any. */
export function understand(given: string, a: Reply[], l: Lang): { i: number; v: number; exact: boolean } | null {
  let best = { i: -1, v: 0, exact: false }
  a.forEach((r, i) => r.say.forEach(s => { const v = gist(given, s, l); if (v > best.v) best = { i, v, exact: v === 1 } }))
  return best.v >= ENOUGH ? best : null
}
/** A scene is passed when at most one line had to be shown. */
export const passed = (shown: number) => shown <= 1

/**
 * Getting through a unit's scene proves the unit, so the plan moves past it. What was skipped goes into recall
 * over the next days, which catches anything the scene didn't touch.
 */
export function passUnit(l: Lang, unit: number, now = Date.now()) {
  const F = fsrs({ enable_fuzz: false }), all = course(l); let moved = false
  updateLang(l, p => {
    if (unit < p.unit) return
    const fresh = all.slice(0, unit).flatMap(u => u.items).filter(i => !p.cards[i.id]), span = Math.max(4, Math.ceil(fresh.length / 15))
    fresh.forEach((i, k) => { p.cards[i.id] = { ...F.next(createEmptyCard(new Date(now)), new Date(now), Rating.Good).card, due: new Date(now + 864e5 * (1 + (k * 5) % span)) } })
    if (unit < all.length) { p.unit = unit + 1; p.lesson = 0 } else p.lesson = PER_UNIT
    p.moved = now; p.start ||= now; moved = true
  })
  return moved
}
