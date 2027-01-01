declare const process: any
import { beforeEach, describe, expect, it, vi } from 'vitest'
const mem: Record<string, string> = {}
vi.stubGlobal('localStorage', { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v } })
const S = await import('./store'), C = await import('./course'), E = await import('./engine'), L = await import('./lessons')
beforeEach(() => S.replace(S.empty()))
const seeded = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 }
/** A learner who gets each kind of exercise right with a fixed chance. */
function sit(l: any, unit: number, n: number, skill: number, rnd = seeded(7)) {
  const f = E.open(l, unit, n, rnd), kinds: Record<string, number> = {}, ids: string[] = []; let t = 0, ex: any
  while ((ex = E.next(f, t))) {
    kinds[ex.kind] = (kinds[ex.kind] ?? 0) + 1
    if ('opts' in ex && ex.opts) { const a = ex.opts.map((o: any) => typeof o === 'string' ? o : o.id ?? o.s); expect(new Set(a).size).toBe(a.length); expect(a.length).toBeGreaterThanOrEqual(3); if ('item' in ex) { expect(ex.opts).toContain(ex.item); expect(new Set(ex.opts.map((o: any) => o.en)).size).toBe(ex.opts.length) } }
    if (ex.kind === 'build' || ex.kind === 'dictate') for (const w of new Set(ex.want)) expect(ex.tiles.filter((x: string) => x === w).length).toBeGreaterThanOrEqual(ex.want.filter((x: string) => x === w).length)
    const sec = { meet: 7, match: 20, talk: 145, note: 15, say: 11, drill: 10, turn: 20, line: 14, build: 14, dictate: 14 }[ex.kind as string] ?? 7, ok = rnd() < skill
    const r = E.answer(f, ex, ok, sec); t += sec; ids.push(ex.kind + ('item' in ex ? ex.item.id : ''))
    if (r.firstPass) S.grade(l, r.firstPass, 'good')
    if (ex.kind === 'letter') S.updateLang(l, p => { p.letters[ex.letter.c] = ex.fresh ? 0 : ok ? (p.letters[ex.letter.c] ?? 0) + 1 : 0 })
    if (ex.kind === 'drill' && ok) S.updateLang(l, p => { p.drills[ex.drill.id] = { n: 1, ok: 1, ms: 3000 } })
    expect(ids.length).toBeLessThan(200)
  }
  return { f, t, kinds, ids }
}
describe('adaptive lesson', () => {
  it('lasts ten minutes with no broken exercise, for every lesson, language and learner', () => {
    const over: number[] = []
    for (const l of C.LANGS) for (let u = 1; u <= 12; u++) for (let n = 0; n <= 6; n++) for (const s of [0.3, 0.97]) { S.replace(S.empty()); S.updateLang(l, p => { p.unit = u }); const r = sit(l, u, n, s, seeded(u * 31 + n)); over.push(r.t); expect(r.t).toBeGreaterThanOrEqual(600) }
    expect(Math.max(...over)).toBeLessThan(700); expect(over.filter(t => t > 660).length / over.length).toBeLessThan(0.12)
  })
  it('steps back for a learner who struggles, and ahead for one who doesn’t', () => {
    const low = sit('es', 1, 0, 0.4), nLow = Object.keys(S.get().by.es.cards).length; S.replace(S.empty())
    const high = sit('es', 1, 0, 1), nHigh = Object.keys(S.get().by.es.cards).length
    expect(low.f.shifts).toContain('back'); expect(high.f.shifts).toEqual(['ahead']); expect(nHigh).toBeGreaterThan(nLow * 1.5); expect(low.kinds.meet).toBeGreaterThan(nLow)
    expect([E.verdict(low.f), E.verdict(high.f)]).toEqual(['again', 'skip'])
  })
  it('mixes the kinds of exercise for an ordinary learner', () => {
    for (const l of ['es', 'fr'] as const) for (let n = 0; n < 6; n++) { S.replace(S.empty()); L.place(l, 3); const r = sit(l, 3, n, 0.87, seeded(n + 5)), k = r.kinds, by = Object.values(k).reduce((a, b) => a + b, 0)
      if (process.env.SHOW) console.log(l, n, JSON.stringify(k), r.f.shifts.join('>'), r.f.first)
      expect(k.match).toBeGreaterThan(0); expect(Object.keys(k).length).toBeGreaterThanOrEqual(6); expect(Math.max(...Object.values(k)) / by).toBeLessThan(0.45) }
  })
  it('goes back to older units when it steps back', () => {
    L.place('es', 4); const f = E.open('es', 4, 0, seeded(3)); f.zone = 'back'; f.form = 0.4
    const got = new Set<number>(); for (let i = 0; i < 12; i++) { const ex = E.next(f, 100)!; if ('item' in ex) got.add(ex.item.unit); E.answer(f, ex, false, 5) }
    expect([...got].every(u => u < 4)).toBe(true); expect(got.size).toBeGreaterThan(0)
  })
  it('brings a miss back soon, one step easier, and moves up after a right answer', () => {
    const f = E.open('es', 1, 0, seeded(1)), m = E.next(f, 0)!; expect(m.kind).toBe('meet'); E.answer(f, m, true, 3)
    let ex = E.next(f, 5)!; for (; ex.kind === 'meet'; ex = E.next(f, 9)!) E.answer(f, ex, true, 3)
    const id = (ex as any).item.id, k = () => f.active.find(x => x.i.id === id)!
    E.answer(f, ex, true, 3); expect(k().rung).toBe(2); k().at = 0; f.active.forEach(x => { if (x.i.id !== id) x.at = 99 }); const b = E.next(f, 20)!; E.answer(f, b, false, 3); expect(k().rung).toBe(1); expect(k().at - f.count).toBe(2)
  })
  it('repeats, steps back a lesson, or skips one', () => {
    const at = () => [S.get().by.es.unit, S.get().by.es.lesson]
    S.updateLang('es', p => { p.unit = 2; p.lesson = 0 }); L.complete('es', 2, 0, 600, 1, 'again'); expect(at()).toEqual([2, 0]); L.complete('es', 2, 0, 600, 2, 'again'); expect(at()).toEqual([1, 5])
    S.updateLang('es', p => { p.unit = 2; p.lesson = 0 }); L.complete('es', 2, 0, 600, 3, 'skip'); expect(at()).toEqual([2, 2]); L.complete('es', 2, 2, 600, 4, 'skip'); expect(at()).toEqual([2, 3])
  })
})
