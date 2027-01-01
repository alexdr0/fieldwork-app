// @ts-ignore: node types aren't needed anywhere else
import { existsSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const mem: Record<string, string> = {}
vi.stubGlobal('localStorage', { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v } })
const S = await import('./store'), C = await import('./course'), K = await import('./check'), A = await import('./audio')
beforeEach(() => S.replace(S.empty()))

describe('course', () => {
  it('has a recording for every line in both voices, and every ear word in every voice', () => {
    const missing: string[] = []
    for (const l of C.LANGS) {
      const t = C.course(l).flatMap(u => [...u.items.map(x => x.t), ...u.story.map(x => x.t), ...u.drills.flatMap(d => [d.base, d.ans]), ...u.mission.flatMap(m => [m.p, m.a])])
      for (const x of t) for (const v of [0, 1]) if (!existsSync(`public/audio/${l}/${A.key(x)}-${v}.mp3`)) missing.push(`${l} ${x}`)
      for (const c of C.contrasts(l)) for (const w of c.pairs.flat()) for (let v = 0; v < C.earVoices[l]; v++) if (!existsSync(`public/audio/${l}/${A.key(w)}-${v}.mp3`)) missing.push(`${l} ${w} ${v}`)
    }
    for (const a of C.ALPHABET) if (a.w && !existsSync(`public/audio/ru/${A.key(a.w)}-0.mp3`)) missing.push('letter ' + a.w)
    expect(missing).toEqual([])
  })
  it('has all 33 letters, each shown in its example word', () => {
    expect(C.ALPHABET.length).toBe(33)
    for (const a of C.ALPHABET) if (a.w) expect(C.bare(a.w).toLowerCase()).toContain(a.c.at(-1))
  })
  it('localises English cues', () => {
    const all = C.LANGS.map(l => C.course(l))
    expect(all[2][0].items[6].en).toBe('I speak a little Russian.')
    expect(all[0][0].story[0].en).toBe('Ana is from Seville.')
    expect(all[1][11].story[5].en).toContain('Nantes')
    for (const u of all.flat()) for (const x of [...u.items, ...u.story]) expect(x.en).not.toMatch(/ \/ /)
  })
  it('accepts its own answers', () => { for (const l of C.LANGS) for (const i of C.course(l).flatMap(u => u.items)) expect(K.check(i.t, i.t, l)).toBe('exact') })
})
describe('check', () => {
  it('ignores accents, case and punctuation', () => { expect(K.check('como esta', '¿Cómo está?', 'es')).toBe('exact'); expect(K.check('a demain', 'À demain.', 'fr')).toBe('exact') })
  it('allows small slips and a missing article only', () => {
    expect(K.check('agua', 'el agua', 'es')).toBe('close'); expect(K.check('eau', "l'eau", 'fr')).toBe('close')
    expect(K.check('Hablo un poco de espanil', 'Hablo un poco de español.', 'es')).toBe('close')
    expect(K.check('no', 'sí', 'es')).toBe('wrong'); expect(K.check('', 'sí', 'es')).toBe('wrong'); expect(K.check('pan', 'el pez', 'es')).toBe('wrong')
  })
  it('reads Latin typing as Russian', () => {
    expect(K.toCyrillic('privet')).toBe('привет'); expect(K.toCyrillic('khorosho')).toBe('хорошо'); expect(K.toCyrillic('chay')).toBe('чай')
    expect(K.check('spasibo', 'спаси́бо', 'ru')).toBe('exact'); expect(K.check('ya ne ponimayu', 'Я не понима́ю.', 'ru')).toBe('exact')
  })
  it('keeps й distinct and ё equal to е', () => { expect(K.norm('ещё мой', 'ru')).toBe('еще мой') })
})
describe('memory', () => {
  const l = 'es' as const
  it('schedules, returns and saves cards', () => {
    const i = S.unseen(l, 1)[0]; S.grade(l, i, 'good')
    expect(S.unseen(l, 1)[0].id).not.toBe(i.id)
    expect(S.due(l)).toHaveLength(0); expect(S.due(l, Date.now() + 864e5 * 3)[0].id).toBe(i.id)
    const back = S.parse(JSON.stringify(S.get())); expect(back.by.es.cards[i.id].due).toBeInstanceOf(Date)
  })
  it('records misses', () => { S.grade(l, S.unseen(l, 1)[0], 'miss'); expect(S.get().by.es.misses).toHaveLength(1) })
  it('rejects files that are not ours', () => { expect(() => S.parse('{}')).toThrow(); expect(() => S.parse('nope')).toThrow() })
  it('repairs odd values', () => { const d: any = S.empty(); d.by.es.unit = 99; d.by.es.cards.a = { due: 'x' }; const p = S.parse(JSON.stringify(d)); expect(p.by.es.unit).toBe(12); expect(p.by.es.cards).toEqual({}) })
})
describe('plan', () => {
  it('fills exactly the time asked for', () => { for (const l of C.LANGS) for (const m of [10, 15, 20, 30, 45, 60, 90, 120]) expect(S.plan(l, m).reduce((a, x) => a + x.min, 0)).toBe(m) })
  it('starts Russian with letters and never offers recall with nothing due', () => { expect(S.plan('ru', 30)[0].s).toBe('letters'); expect(S.plan('es', 30).some(x => x.s === 'recall')).toBe(false) })
  it('opens the next unit when this one is done', () => {
    const u = C.course('es')[0]; u.items.forEach(i => S.grade('es', i, 'good')); expect(S.advance('es')).toBe(false)
    S.updateLang('es', p => { p.missions[1] = 1; p.stories[1] = 1; u.drills.forEach(d => { p.drills[d.id] = { n: 1, ok: 1, ms: 2000 } }) })
    expect(S.advance('es')).toBe(true); expect(S.get().by.es.unit).toBe(2)
  })
})
describe('ChatGPT hand-off', () => {
  it('reads corrections in common shapes', () => {
    expect(S.parseDebrief('Here you go:\nEnglish meaning | correct Spanish\n---|---\n- I went home | **Fui a casa**\n2. "I am" | "soy"\n| Hello | Hola |')).toEqual([{ en: 'I went home', t: 'Fui a casa' }, { en: 'I am', t: 'soy' }, { en: 'Hello', t: 'Hola' }])
  })
  it('puts corrections first and keeps the link short', () => {
    S.addCustom('ru', [{ en: 'a', t: 'б' }]); expect(S.unseen('ru', 1)[0].t).toBe('б')
    S.updateLang('ru', p => { for (let i = 0; i < 9; i++) S.addMiss(p, 'x'.repeat(200), 'т' + i) })
    for (let u = 1; u <= 12; u++) expect(encodeURIComponent(S.brief('ru', u)).length).toBeLessThan(2600)
  })
})
