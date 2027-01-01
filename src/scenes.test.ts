import { beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error the app itself has no Node types
import { existsSync } from 'node:fs'
const mem: Record<string, string> = {}
vi.stubGlobal('localStorage', { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v } })
const S = await import('./store'), C = await import('./course'), L = await import('./lessons'), X = await import('./scenes'), E = await import('./engine'), A = await import('./audio'), G = await import('./ears/core')
beforeEach(() => S.replace(S.empty()))
describe('scenarios', () => {
  it('has one for every unit, with a recording for every line', () => {
    const miss: string[] = []
    for (const l of C.LANGS) {
      expect(X.scenes(l).map(s => s.id)).toEqual(C.course(l).map(u => u.id))
      for (const s of X.scenes(l)) { const them = s.woman ? 0 : 1, want = (t: string, v: number) => { const f = 'public' + A.clip(t, l, A.reader(t, l, v)); if (!existsSync(f)) miss.push(`${l} ${v} ${t}`) }
        for (const t of s.turns) { want(t.t, them); for (const a of t.a) { want(a.say[0], 1 - them); if (a.r) want(a.r.t, them) } } for (const n of [0, 1]) want(X.puzzled(l, s.woman, n).t, them) }
    }
    expect(miss).toEqual([])
  })
  it('takes every listed wording as the reply it belongs to', () => {
    const bad: string[] = []
    for (const l of C.LANGS) for (const s of X.scenes(l)) for (const t of s.turns) t.a.forEach((a, i) => a.say.forEach(w => { const u = X.understand(w, t.a, l); if (u?.i !== i) bad.push(`${l} ${s.id} ${w} -> ${u && t.a[u.i].say[0]}`) }))
    expect(bad).toEqual([])
  })
  it('follows free wording and slips, and not something else', () => {
    const at = (l: any, id: number, n: number, w: string) => { const a = X.scenes(l)[id - 1].turns[n].a, u = X.understand(w, a, l); return u ? a[u.i].intent : null }
    expect(at('es', 2, 1, 'pues yo quiero un agua sin hielo por favor')).toContain('without ice'); expect(at('es', 2, 1, 'quiero una cerveza')).toBe(null)
    expect(at('fr', 5, 2, "la douche elle ne marche pas")).toContain('shower'); expect(at('fr', 5, 2, 'la chambre est belle')).toBe(null)
    expect(at('ru', 4, 1, 'я свободна в среду')).toContain('Wednesday'); expect(at('ru', 4, 0, 'я могу в пятницу')).toBe(null); expect(at('es', 4, 0, 'el viernes puedo')).toBe(null)
    for (const l of C.LANGS) { let n = 0, wrong = 0; for (const s of X.scenes(l)) s.turns.forEach((t, k) => { const o = s.turns[(k + 2) % s.turns.length]; for (const a of o.a) { n++; if (X.understand(a.say[0], t.a, l)) wrong++ } }); expect(wrong / n).toBeLessThan(0.06) }
  })
  it('moves the plan past a unit, keeps what was known, and sends the rest to recall', () => {
    S.grade('es', C.course('es')[0].items[0], 'good'); const was = JSON.stringify(S.get().by.es.cards['1s0']); X.passUnit('es', 2)
    const p = S.get().by.es; expect([p.unit, p.lesson]).toEqual([3, 0]); expect(Object.keys(p.cards)).toHaveLength(64); expect(JSON.stringify(p.cards['1s0'])).toBe(was); expect(S.due('es', Date.now() + 9 * 864e5).length).toBeGreaterThan(60)
    expect(X.passUnit('es', 1)).toBe(false); expect(S.get().by.es.unit).toBe(3)
  })
})
describe('daily mix', () => {
  it('runs ten minutes at any point without moving the plan', () => {
    for (const l of C.LANGS) for (const u of [1, 6]) {
      S.replace(S.empty()); if (u > 1) L.place(l, u); const f = E.open(l, u, L.MIX); let t = 0, n = 0, x
      while ((x = E.next(f, t)) && n < 400) { E.answer(f, x, true, 7); t += 7; n++ }
      expect(t).toBeGreaterThanOrEqual(600); expect(t).toBeLessThan(660); const p = S.get().by[l], was = [p.unit, p.lesson]; L.complete(l, u, L.MIX, t); expect([S.get().by[l].unit, S.get().by[l].lesson]).toEqual(was)
    }
  })
})
describe('hearing when someone is done', () => {
  const tone = (s: number, v: number) => Float32Array.from({ length: s * 16000 }, (_, i) => v * Math.sin(i / 9)), run = (...p: Float32Array[]) => { const g = new G.Gate(); let t = 0; for (const a of p) for (let i = 0; i + 1600 <= a.length; i += 1600) { t += 0.1; const r = g.push(a.subarray(i, i + 1600), 16000); if (r) return [r, Math.round(t * 10) / 10] } return ['', t] }
  it('waits for speech, allows a short pause, and ends after a long one', () => {
    expect(run(tone(1, 0.001), tone(1, 0.1), tone(0.6, 0.001), tone(1, 0.1), tone(3, 0.001))).toEqual(['end', 4.8]); expect(run(tone(12, 0.001))[0]).toBe('none'); expect(run(tone(1, 0.012), tone(1, 0.15), tone(3, 0.012))[0]).toBe('end')
  })
})
