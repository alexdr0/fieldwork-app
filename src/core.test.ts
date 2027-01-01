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
      for (const x of t) for (const v of [0, 1]) if (!existsSync(`public/audio2/${l}/${A.key(x)}-${v}.mp3`)) missing.push(`${l} ${x}`)
      for (const c of C.contrasts(l)) for (const w of c.pairs.flat()) for (let v = 0; v < C.earVoices[l]; v++) if (!existsSync(`public/audio2/${l}/${A.key(w)}-${v}.mp3`)) missing.push(`${l} ${w} ${v}`)
    }
    for (const a of C.ALPHABET) if (a.w && !existsSync(`public/audio2/ru/${A.key(a.w)}-0.mp3`)) missing.push('letter ' + a.w)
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
describe('lessons', async () => {
  const L = await import('./lessons'), sum = (x: any) => x.legs.reduce((a: number, g: any) => a + g.min, 0), now = new Date(2027, 2, 20, 12).getTime(), D = 864e5
  const know = (l: any, n: number, dueIn: number) => S.updateLang(l, p => { for (const i of C.course(l).flatMap(u => u.items).slice(0, n)) p.cards[i.id] = { ...(p.cards[i.id] ?? { stability: 5, difficulty: 5, elapsed_days: 0, scheduled_days: 1, learning_steps: 0, reps: 2, lapses: 0, state: 2 }), due: new Date(Date.now() + dueIn) } as any })
  it('makes every lesson ten minutes, whatever the learner is like', () => {
    for (const l of C.LANGS) for (const due of [0, 8, 30, 60, 384]) { S.replace(S.empty()); know(l, due, -1000); for (let u = 1; u <= 12; u++) for (let n = 0; n <= 6; n++) { const x = L.lesson(l, u, n); expect(sum(x)).toBe(10); expect(x.legs.every(g => g.min >= 1)).toBe(true) } }
  })
  it('offers recall only when something is due, and says why it changed the cut', () => {
    expect(L.lesson('es').legs.some(x => x.s === 'recall')).toBe(false); expect(L.lesson('es').why).toEqual([]); expect(L.lesson('ru').legs[0].s).toBe('letters')
    know('es', 30, -1000); const x = L.lesson('es'); expect(x.legs[0]).toEqual({ s: 'recall', min: 3 }); expect(x.why[0]).toContain('30 phrases')
  })
  it('moves on, holds a unit open while it has gaps, then opens the next', () => {
    for (let n = 0; n < 6; n++) L.complete('es', 1, n, 600)
    expect([S.get().by.es.unit, S.get().by.es.lesson]).toEqual([1, 6]); L.complete('es', 3, 2, 600); expect(S.get().by.es.lesson).toBe(6)
    const u = C.course('es')[0]; S.updateLang('es', p => { p.missions[1] = 1; p.stories[1] = 1; u.drills.forEach(d => { p.drills[d.id] = { n: 1, ok: 1, ms: 2000 } }) }); know('es', 32, D)
    expect(L.complete('es', 1, 6, 600)).toBe(true); expect([S.get().by.es.unit, S.get().by.es.lesson]).toEqual([2, 0])
  })
  it('tracks pace without counting an unfinished today against you', () => {
    const p = S.empty().by.es, at = (d: number) => ({ at: now - d * D, unit: 1, n: 0, sec: 600 })
    expect(L.paceWords(L.pace(p, 2, now))).toContain('first lesson')
    p.start = now - 2 * D; p.done = [at(2), at(2), at(1), at(1)]; expect(L.pace(p, 2, now).delta).toBe(0); p.done.push(at(0)); expect(L.pace(p, 2, now).delta).toBe(0)
    p.done.push(at(0), at(0)); expect(L.paceWords(L.pace(p, 2, now))).toBe('1 lesson ahead'); p.done = [at(2)]; expect(L.paceWords(L.pace(p, 2, now))).toBe('3 lessons behind')
  })
  it('places learners near their level, and checks the guess through recall', () => {
    for (const l of C.LANGS) for (let level = 0; level <= 12; level++) {
      let z = L.newQuiz(), n = 0
      while (!L.quizOver(z)) { const q = L.question(l, z); expect(q.opts).toHaveLength(4); expect(new Set(q.opts.map(o => q.ear ? o.en : o.t)).size).toBe(4); expect(q.opts).toContain(q.ask); z = L.answerQuiz(z, q.unit <= level, q.ask.id); n++ }
      expect(L.placed(z)).toBe(Math.min(12, level + 1)); expect(n).toBeLessThanOrEqual(20)
    }
    L.place('ru', 5); const p = S.get().by.ru; expect(p.unit).toBe(5); expect(Object.keys(p.cards)).toHaveLength(128); expect(S.lettersLeft(p)).toBe(0); expect(S.due('ru')).toHaveLength(0); expect(S.due('ru', Date.now() + 8 * D)).toHaveLength(128)
  })
  it('carries over progress saved before lessons existed', () => {
    const o = JSON.parse(JSON.stringify(S.empty())); delete o.set.ready; delete o.set.goal; for (const l of C.LANGS) { delete o.by[l].lesson; delete o.by[l].done; delete o.by[l].start }
    expect(S.parse(JSON.stringify(o)).set.ready).toBe(false); o.by.es.cards['1s0'] = { due: new Date(), stability: 3 }; o.by.es.missions = { 1: 1 }; o.by.es.stories = { 1: 1 }
    const d = S.parse(JSON.stringify(o)); expect([d.set.ready, d.set.goal, d.by.es.lesson]).toEqual([true, 2, 1])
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

describe('rewards', async () => {
  const G = await import('./game')
  const g = () => S.empty().game
  it('pays every pull, and the published odds add up', () => {
    expect(G.PRIZES.reduce((a, p) => a + p.p, 0)).toBeCloseTo(1)
    let n = { ...g(), pulls: 400 }; let before = n
    for (let i = 0; i < 400; i++) { n = G.draw(before).game; expect(n.points + n.savers * 1e9 + n.owned.length * 1e12).toBeGreaterThan(before.points + before.savers * 1e9 + before.owned.length * 1e12); before = n }
    expect(n.pulls).toBe(0); expect(new Set(n.owned).size).toBe(n.owned.length); expect(n.savers).toBeLessThanOrEqual(2)
  })
  it('keeps a streak by day, spends savers, and breaks otherwise', () => {
    const at = (d: number) => new Date(2027, 2, d, 23).getTime()
    let x = G.dayDone(g(), at(1)); expect(x.streak).toBe(1); expect(G.dayDone(x, at(1))).toBe(x)
    x = G.dayDone(x, at(2)); expect(x.streak).toBe(2); expect(G.streakNow(x, at(3))).toBe(2); expect(G.streakNow(x, at(4))).toBe(0)
    expect(G.dayDone(x, at(4)).streak).toBe(1)
    const y = G.dayDone({ ...x, savers: 1 }, at(4)); expect([y.streak, y.savers]).toEqual([3, 0])
  })
  it('pays self-marked answers alike, builds a run, and gives a pull every 12', () => {
    G.resetRun(); for (let i = 0; i < 12; i++) G.answered(true, false, () => 0.99)
    expect(S.get().game.points).toBe(4 * 10 + 5 * 20 + 3 * 30); expect(S.get().game.pulls).toBe(1 + S.get().game.q.got.length); expect(S.get().game.q.got).toContain(1)
    G.answered(false, true, () => 0.99); G.answered(true, true, () => 0.99); expect(S.get().game.points).toBe(230 + 5 + 20)
  })
  it('reads older and damaged files', () => {
    const o = JSON.parse(JSON.stringify(S.empty())); delete o.game; expect(S.parse(JSON.stringify(o)).game.owned).toEqual(['graphite'])
    o.game = { points: 'x', owned: [3], savers: 99, finish: 'plum' }; const p = S.parse(JSON.stringify(o)).game; expect([p.points, p.savers, p.finish]).toEqual([0, 2, 'graphite'])
  })
})

describe('reminder', async () => {
  const { ics } = await import('./reminder')
  it('starts at the next time that hasn’t passed and repeats daily', () => {
    const now = new Date(2027, 0, 31, 9, 0)
    expect(ics('08:00', 2, 'x', now)).toContain('DTSTART:20270201T080000'); expect(ics('21:30', 2, 'x', now)).toContain('DTSTART:20270131T213000'); expect(ics('08:00', 1, 'x', now)).toMatch(/RRULE:FREQ=DAILY\r\nSUMMARY:Fieldwork, 1 lesson\r\n/)
  })
})

describe('two devices', async () => {
  const { merge } = await import('./merge'), L = await import('./lessons'), copy = () => S.parse(JSON.stringify(S.get()))
  it('keeps the work of both, in either order', () => {
    const [i, j] = S.unseen('es', 2); S.grade('es', i, 'good'); const base = copy()
    L.complete('es', 1, 0, 600, 1000); S.grade('es', i, 'miss', new Date(Date.now() + 5000)); S.update(d => { d.game = { ...d.game, points: 500, owned: ['graphite', 'plum'] }; d.log.push({ at: 9, from: 5, lang: 'es', s: 'ear', sec: 60 }) }); const a = copy()
    S.replace(base); S.grade('es', j, 'good'); L.complete('fr', 1, 0, 600, 2000); S.update(d => { d.game = { ...d.game, points: 200, streak: 3, day: 77, owned: ['graphite', 'olive'] }; d.log.push({ at: 7, from: 5, lang: 'es', s: 'ear', sec: 20 }) }); const b = copy()
    for (const m of [merge(a, b), merge(b, a)]) {
      expect(Object.keys(m.by.es.cards).sort()).toEqual([i.id, j.id].sort()); expect(m.by.es.cards[i.id].reps).toBe(2); expect([m.by.es.lesson, m.by.fr.lesson, m.by.es.done.length]).toEqual([1, 1, 1])
      expect([m.game.points, m.game.streak]).toEqual([500, 3]); expect([...m.game.owned].sort()).toEqual(['graphite', 'olive', 'plum']); expect(m.log.map(x => x.sec)).toEqual([60])
      expect(JSON.stringify(merge(m, m))).toBe(JSON.stringify(m)); S.parse(JSON.stringify(m))
    }
  })
  it('lets a later move back, and an erase, win', () => {
    S.updateLang('es', p => { p.unit = 5; p.moved = 10 }); const a = copy(); S.updateLang('es', p => { p.unit = 2; p.moved = 20 }); const b = copy()
    expect(merge(a, b).by.es.unit).toBe(2); expect(merge(b, a).by.es.unit).toBe(2)
    const e = { ...S.empty(), epoch: 99 }; expect(merge(b, S.parse(JSON.stringify(e))).by.es.unit).toBe(1); expect(merge(e, b).by.es.unit).toBe(1)
  })
})
describe('voices', () => {
  it('has the man read lines worded for a man', () => {
    expect(A.reader('Sí, estoy perdido. Busco esta dirección.', 'es', 0)).toBe(1); expect(A.reader('Estoy libre el lunes.', 'es', 0)).toBe(0)
    expect(A.reader('Je suis allé au marché.', 'fr', 0)).toBe(1); expect(A.reader('Je suis libre mardi.', 'fr', 0)).toBe(0)
    expect(A.reader('Я заблуди́лся.', 'ru', 0)).toBe(1); expect(A.reader('Не зна́ю. Я звони́ла ему́ три ра́за.', 'ru', 0)).toBe(0); expect(A.reader('Я не могу́ в пя́тницу.', 'ru', 0)).toBe(0)
    expect(A.reader('Я не уве́рен.', 'ru', 0)).toBe(1); expect(A.reader('Я свобо́ден.', 'ru', 0)).toBe(1)
  })
})
