import { useSyncExternalStore } from 'react'
import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs'
import { ALPHABET, LANG, LANGS, course, type Item, type Lang } from './course'

export type Station = 'letters' | 'recall' | 'learn' | 'ear' | 'drill' | 'mission' | 'fluency' | 'story' | 'live'
export const STATION: Record<Station, { name: string; what: string }> = {
  letters: { name: 'Letters', what: 'Learn the 33 Cyrillic letters by sound.' },
  recall: { name: 'Recall', what: 'Bring back what is about to fade.' },
  learn: { name: 'New', what: 'Meet new phrases and words, then recall them at once.' },
  ear: { name: 'Ear', what: 'Tell apart sounds English doesn’t separate.' },
  drill: { name: 'Drill', what: 'Change a sentence on cue until it takes no thought.' },
  mission: { name: 'Mission', what: 'Hold a conversation with a goal.' },
  fluency: { name: 'Fluency', what: 'Say the same thing three times, in less time each round.' },
  story: { name: 'Story', what: 'Listen, read along, then shadow.' },
  live: { name: 'Live', what: 'Open conversation with an AI partner.' },
}
export type Miss = { at: number; cue: string; t: string }
export type PerLang = {
  unit: number
  cards: Record<string, Card>
  drills: Record<string, { n: number; ok: number; ms: number }>
  ear: Record<string, { n: number; ok: number; last: number[] }>
  missions: Record<number, number>
  stories: Record<number, number>
  letters: Record<string, number>
  misses: Miss[]
  custom: { id: string; en: string; t: string }[]
  fluency: { at: number; unit: number; wpm: number[] }[]
}
export type Settings = { lang: Lang; minutes: number; input: 'say' | 'type'; mic: boolean; latin: boolean; rewards: boolean; sound: boolean; ai: string }
export type Game = { points: number; pulls: number; charge: number; best: number; streak: number; day: number; savers: number; owned: string[]; finish: string }
export type DB = { v: 1; set: Settings; game: Game; by: Record<Lang, PerLang>; log: { at: number; lang: Lang; s: Station; sec: number }[] }

const fresh = (): PerLang => ({ unit: 1, cards: {}, drills: {}, ear: {}, missions: {}, stories: {}, letters: {}, misses: [], custom: [], fluency: [] })
export const empty = (): DB => ({ v: 1, set: { lang: 'es', minutes: 30, input: 'say', mic: false, latin: true, rewards: true, sound: true, ai: '' }, game: { points: 0, pulls: 0, charge: 0, best: 0, streak: 0, day: 0, savers: 0, owned: ['graphite'], finish: 'graphite' }, by: { es: fresh(), fr: fresh(), ru: fresh() }, log: [] })
const K = 'fieldwork.v1'
function cleanGame(g: any, e: Game): Game {
  const n = { ...e }
  for (const k of ['points', 'pulls', 'charge', 'best', 'streak', 'day', 'savers'] as const) if (Number.isFinite(g?.[k]) && g[k] >= 0) n[k] = Math.floor(g[k])
  n.charge = Math.min(11, n.charge); n.savers = Math.min(2, n.savers)
  if (Array.isArray(g?.owned)) n.owned = [...new Set(['graphite', ...g.owned.filter((x: any) => typeof x === 'string')])] as string[]
  if (n.owned.includes(g?.finish)) n.finish = g.finish
  return n
}
/** Accepts a saved or imported file, fills gaps, and restores dates. Throws if it isn't ours. */
export function parse(s: string): DB {
  const j = JSON.parse(s), e = empty()
  if (j?.v !== 1 || !j.by || !Array.isArray(j.log)) throw new Error('not a Fieldwork file')
  const db: DB = { v: 1, set: { ...e.set, ...j.set }, game: cleanGame(j.game, e.game), by: e.by, log: j.log.filter((x: any) => LANGS.includes(x?.lang) && x.s in STATION && Number.isFinite(x.sec) && Number.isFinite(x.at)) }
  if (!LANGS.includes(db.set.lang)) db.set.lang = 'es'
  for (const l of LANGS) {
    const p = { ...fresh(), ...j.by[l] }
    p.unit = Math.min(12, Math.max(1, Math.round(p.unit) || 1))
    for (const [id, c] of Object.entries(p.cards) as [string, any][]) {
      c.due = new Date(c.due); if (c.last_review) c.last_review = new Date(c.last_review)
      if (isNaN(+c.due) || !Number.isFinite(c.stability)) delete p.cards[id]
    }
    db.by[l] = p
  }
  return db
}
let db: DB = (() => { try { const s = localStorage.getItem(K); return s ? parse(s) : empty() } catch { return empty() } })()
const subs = new Set<() => void>()
export let saveFailed = false
export function update(f: (d: DB) => void) {
  db = { ...db, set: { ...db.set }, by: { ...db.by }, log: [...db.log] }
  f(db)
  try { localStorage.setItem(K, JSON.stringify(db)); saveFailed = false } catch { saveFailed = true }
  subs.forEach(x => x())
}
export const updateLang = (l: Lang, f: (p: PerLang) => void) => update(d => { const p = structuredClone(d.by[l]); f(p); d.by[l] = p })
export const get = () => db
export const replace = (n: DB) => update(d => Object.assign(d, n))
export const useDB = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => db)
// A second tab writes too: take its state rather than overwrite it later.
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === K && e.newValue) try { db = parse(e.newValue); subs.forEach(x => x()) } catch {} })

/* ---- memory ---- */
const F = fsrs({ request_retention: 0.9, enable_fuzz: true, enable_short_term: true })
export const items = (l: Lang, p = db.by[l]): Item[] => [...course(l).flatMap(u => u.items), ...p.custom.map(c => ({ ...c, k: 'x' as const, unit: 0 }))]
export function due(l: Lang, now = Date.now(), p = db.by[l]) {
  const by = new Map(items(l, p).map(i => [i.id, i]))
  return Object.entries(p.cards).filter(([id, c]) => +c.due <= now && by.has(id)).sort((a, b) => +a[1].due - +b[1].due).map(([id]) => by.get(id)!)
}
/** Up to n unseen items: your own corrections first, then the current unit with phrases ahead of words. */
export function unseen(l: Lang, n: number, p = db.by[l]) {
  const all = items(l, p).filter(i => !p.cards[i.id])
  const own = all.filter(i => i.k === 'x')
  const out = [...own]
  for (let u = p.unit; u <= 12 && out.length < n; u++) {
    const s = all.filter(i => i.unit === u && i.k === 's'), w = all.filter(i => i.unit === u && i.k === 'w')
    while (s.length || w.length) { out.push(...s.splice(0, 2), ...w.splice(0, 3)) }
  }
  return out.slice(0, n)
}
export type Mark = 'miss' | 'hard' | 'good'
const G: Record<Mark, Grade> = { miss: Rating.Again, hard: Rating.Hard, good: Rating.Good }
export function grade(l: Lang, i: Item, m: Mark, now = new Date()) {
  updateLang(l, p => {
    p.cards[i.id] = F.next(p.cards[i.id] ?? createEmptyCard(now), now, G[m]).card
    if (m === 'miss') addMiss(p, i.en, i.t, +now)
  })
}
export function addMiss(p: PerLang, cue: string, t: string, at = Date.now()) {
  p.misses = [{ at, cue, t }, ...p.misses.filter(x => x.t !== t)].slice(0, 40)
}
/** Held for more than a week: the point where a phrase has survived real forgetting. */
export const solid = (p: PerLang) => Object.entries(p.cards).filter(([, c]) => c.state === State.Review && c.stability >= 7).map(([id]) => id)

/* ---- course position ---- */
export function unitProgress(l: Lang, id: number, p = db.by[l]) {
  const u = course(l)[id - 1]
  const seen = u.items.filter(i => p.cards[i.id]).length / u.items.length
  const dr = u.drills.filter(d => (p.drills[d.id]?.ok ?? 0) > 0).length / u.drills.length
  return 0.5 * seen + 0.25 * dr + (p.missions[id] ? 0.15 : 0) + (p.stories[id] ? 0.1 : 0)
}
export const lettersLeft = (p: PerLang) => ALPHABET.filter(a => (p.letters[a.c] ?? 0) < 2).length
/** Moves on once most of the unit is met and the mission is done. */
export function advance(l: Lang) {
  const p = db.by[l]
  if (p.unit < 12 && unitProgress(l, p.unit, p) >= 0.9) { updateLang(l, q => { q.unit++ }); return true }
  return false
}

/* ---- the daily plan ---- */
export type Leg = { s: Station; min: number }
export function plan(l: Lang, minutes: number, p = db.by[l], log = db.log): Leg[] {
  const dueN = due(l, Date.now(), p).length
  const known = Object.keys(p.cards).length
  const last = log.findLast(x => x.lang === l && (x.s === 'mission' || x.s === 'fluency'))?.s
  const w: [Station, number][] = []
  if (l === 'ru' && lettersLeft(p) > 0) w.push(['letters', known ? 3 : 5])
  if (dueN) w.push(['recall', Math.min(6, 1.5 + dueN / 6)])
  w.push(['learn', dueN > 60 ? 1 : dueN > 30 ? 2.5 : 4])
  if (minutes >= 20) w.push(['ear', 1.6])
  w.push(['drill', 4])
  if (minutes >= 45) w.push(['mission', 4], ['fluency', 2.4])
  else w.push([p.missions[p.unit] && last === 'mission' && known > 20 ? 'fluency' : 'mission', 3.6])
  if (minutes >= 20) w.push(['story', 2.4])
  const sum = w.reduce((a, x) => a + x[1], 0)
  const legs = w.map(([s, x]) => ({ s, min: Math.max(1, Math.round(x / sum * minutes)) }))
  const big = legs.reduce((a, b) => (b.min > a.min ? b : a))
  big.min = Math.max(1, big.min + minutes - legs.reduce((a, x) => a + x.min, 0))
  return legs
}

/* ---- time ---- */
const day = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() }
export function days(log: DB['log'], l: Lang, n: number, now = Date.now()) {
  const out: { at: number; min: number }[] = []
  const d = new Date(day(now))
  for (let i = n - 1; i >= 0; i--) out.push({ at: new Date(d.getFullYear(), d.getMonth(), d.getDate() - i).getTime(), min: 0 })
  for (const x of log) if (x.lang === l) { const o = out.find(o => o.at === day(x.at)); if (o) o.min += x.sec / 60 }
  return out
}
export const hours = (log: DB['log'], l: Lang) => log.filter(x => x.lang === l).reduce((a, x) => a + x.sec, 0) / 3600

/* ---- hand-off to a live AI partner ---- */
export function brief(l: Lang, unit: number, p = db.by[l]) {
  const u = course(l)[unit - 1], n = LANG[l].name
  const miss = p.misses.slice(0, 5).map(m => `"${m.cue.slice(0, 60)}"`).join('; ')
  return `You are my ${n} conversation partner. I have finished ${Math.max(0, unit - 1)} of 12 beginner units and I am on "${u.title}": ${u.goal}

Play this scene with me in ${n}: you start, and your character wants something from me. Use short sentences and common words. One or two sentences per turn, then wait for me. If I make a mistake that matters, don't give me the answer. Ask me to try again with a hint, once, then move on. Use English only if I say "help".
${miss ? `Steer the scene so I have to say these, which I got wrong recently: ${miss}.\n` : ''}After about 12 turns, or when I say "stop", end with a list of my mistakes, one per line, in exactly this form:
English meaning | correct ${n}`
}
/** Reads "English | target" lines back in as new cards. */
export function parseDebrief(s: string) {
  return s.split('\n').map(x => x.replace(/^[\s\-*•\d.)|]+/, '').replace(/\|\s*$/, '').split('|').map(y => y.trim().replace(/^["“`*]+|["”`*]+$/g, '')))
    .filter(x => x.length === 2 && x[0] && x[1] && x[0].length < 200 && x[1].length < 200 && !/^-+$/.test(x[0]) && !/^english( meaning)?$/i.test(x[0])).slice(0, 50).map(([en, t]) => ({ en, t }))
}
export function addCustom(l: Lang, xs: { en: string; t: string }[]) {
  let n = 0
  updateLang(l, p => { for (const x of xs) if (!p.custom.some(c => c.t === x.t)) { p.custom.push({ id: `x${Date.now().toString(36)}${n}`, ...x }); n++ } })
  return n
}
