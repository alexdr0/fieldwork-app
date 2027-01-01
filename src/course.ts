import raw from './data/course.json'
import ears from '../content/ears.json'
import skip from '../content/ears-skip.json'
import freqs from './data/freq.json'

export type Lang = 'es' | 'fr' | 'ru'
export const LANGS: Lang[] = ['es', 'fr', 'ru']
export const LANG: Record<Lang, { name: string; own: string; tag: string; hours: number; weeks: string }> = {
  es: { name: 'Spanish', own: 'Español', tag: 'es-ES', hours: 600, weeks: '24' },
  fr: { name: 'French', own: 'Français', tag: 'fr-FR', hours: 600, weeks: '24' },
  ru: { name: 'Russian', own: 'Русский', tag: 'ru-RU', hours: 1100, weeks: '44' },
}
export type Item = { id: string; k: 's' | 'w' | 'x'; en: string; t: string; unit: number }
export type Drill = { id: string; unit: number; base: string; cue: string; ans: string }
export type Turn = { id: string; en: string; intent: string; p: string; a: string }
export type Line = { id: string; en: string; t: string }
export type Unit = { id: number; title: string; goal: string; note: string; items: Item[]; drills: Drill[]; mission: Turn[]; story: Line[] }

/** "Spanish / French / Russian" in an English cue stands for one word per language. */
export const pick = (en: string, l: Lang) =>
  en.replace(/([\w-]+) \/ ([\w-]+) \/ ([\w-]+)/g, (_, a, b, c) => ({ 'Spanish': { es: a, fr: b, ru: c }, 'Kazan': { ru: a, es: b, fr: c } } as any)[a]?.[l] ?? a)
/** Story characters carry a local name in each language. */
const names = (en: string, l: Lang) => {
  const m = { es: ['Ana', 'Marcos', 'Seville'], fr: ['Anne', 'Marc', 'Nantes'], ru: ['Anna', 'Mark', 'Kazan'] }[l]
  return pick(en, l).replace(/\bAnna\b/g, m[0]).replace(/\bMark\b/g, m[1]).replace(/\bKazan\b/g, m[2])
}
const cache = {} as Record<Lang, Unit[]>
export function course(l: Lang): Unit[] {
  return (cache[l] ??= (raw as any[]).map(u => ({
    id: u.id, title: u.title, goal: u.goal, note: u.notes[l],
    items: u.items.map((x: any) => ({ id: x.id, k: x.k, en: pick(x.en, l), t: x[l], unit: u.id })),
    drills: u.drills[l].map((d: any) => ({ ...d, unit: u.id })),
    mission: u.mission.map((m: any) => ({ id: m.id, en: m.en, intent: m.intent, ...m[l] })),
    story: u.story.map((s: any) => ({ id: s.id, en: names(s.en, l), t: s[l] })),
  })))
}
export type Contrast = { id: string; name: string; tip: string; pairs: [string, string][] }
export const contrasts = (l: Lang) => (ears as any)[l] as Contrast[]
export const earVoices: Record<Lang, number> = { es: 5, fr: 5, ru: 5 }
/** A random ear-training voice, leaving out recordings too close to the other word of the pair. */
export const earVoice = (l: Lang, w: string, r: number) => { const v = Array.from({ length: earVoices[l] }, (_, i) => i).filter(i => !(skip as any)[l]?.[w]?.includes(i)); return v[Math.floor(r * v.length)] }
/** Missions where the other person is a woman. The text agrees with this. */
export const womanSpeaks = (unit: number) => [1, 3, 8, 9, 11, 14, 15, 16, 17].includes(unit)

export const bare = (s: string) => s.replace(/\u0301/g, '')
const freq = freqs as Record<Lang, Record<string, number>>
/** Share of running words in film and TV subtitles covered by these texts, 0 to 1. */
export function coverage(l: Lang, texts: string[]) {
  const seen = new Set<string>()
  for (const t of texts) for (const w of bare(t).toLowerCase().replace(/ё/g, 'е').match(/\p{L}+['’]?/gu) ?? []) seen.add(w)
  let n = 0
  for (const w of seen) n += freq[l][w] ?? 0
  return n / 1e5
}

export const TOPICS: string[] = [
  'Introduce yourself: your name, where you are from, and what you speak.',
  'Say what you like to eat and drink, and what you don’t.',
  'Describe how to get from your home to the nearest shop.',
  'Walk through your week, day by day, with times.',
  'Describe your home or the last place you stayed.',
  'Describe two people you know well.',
  'Describe a normal working day from morning to night.',
  'Tell what you did yesterday, in order.',
  'Say what you are going to do next weekend, and why.',
  'Describe a time something went wrong, and how it ended.',
  'Give an opinion you hold, and two reasons for it.',
  'Report a conversation you had this week: who said what.',
]

export type Letter = { c: string; s: string; w: string; wt: string }
export const ALPHABET: Letter[] = ([
  ['А а', 'a as in father', 'да', 'da'], ['К к', 'k as in kit', 'река́', 'reka'], ['М м', 'm as in map', 'мир', 'mir'], ['О о', 'o as in more, when stressed', 'мост', 'most'], ['Т т', 't as in top', 'там', 'tam'],
  ['В в', 'v as in vote', 'вода́', 'voda'], ['Н н', 'n as in net', 'нет', 'nyet'], ['Р р', 'rolled r', 'ры́нок', 'rynok'], ['С с', 's as in sun', 'сестра́', 'sestra'], ['У у', 'oo as in moon', 'у́тро', 'utro'], ['Е е', 'ye as in yes', 'хлеб', 'khlyeb'], ['Х х', 'ch as in loch', 'хорошо́', 'khorosho'],
  ['Б б', 'b as in bed', 'брат', 'brat'], ['Г г', 'g as in go', 'год', 'god'], ['Д д', 'd as in dog', 'дом', 'dom'], ['З з', 'z as in zoo', 'за́втра', 'zavtra'], ['И и', 'ee as in see', 'иде́я', 'idyeya'], ['Л л', 'l as in full', 'хлеб', 'khlyeb'], ['П п', 'p as in pet', 'пять', 'pyat’'], ['Ф ф', 'f as in fun', 'лифт', 'lift'], ['Э э', 'e as in met', 'эта́ж', 'etazh'],
  ['Й й', 'y as in boy', 'чай', 'chay'], ['Я я', 'ya as in yard', 'язы́к', 'yazyk'], ['Ю ю', 'yu as in use', 'ключ', 'klyuch'], ['Ё ё', 'yo as in yonder', 'ещё', 'yeshchyo'], ['Ы ы', 'i as in bill, pulled back', 'ры́ба', 'ryba'],
  ['Ж ж', 's as in pleasure', 'жена́', 'zhena'], ['Ц ц', 'ts as in cats', 'оте́ц', 'otyets'], ['Ч ч', 'ch as in chat', 'чай', 'chay'], ['Ш ш', 'sh as in shop, darker', 'хорошо́', 'khorosho'], ['Щ щ', 'long soft sh, as in fresh sheets', 'пло́щадь', 'ploshchad’'],
  ['Ь ь', 'no sound: softens the letter before', 'ночь', 'noch’'], ['Ъ ъ', 'no sound: a tiny pause', '', ''],
] as string[][]).map(([c, s, w, wt]) => ({ c, s, w, wt }))

const alone: Partial<Record<Lang, Map<string, number>>> = {}
/** From unit 13 on, only phrases are recorded by both voices. Everything else has one reader, listed here. Must match solo() in scripts/make_audio.py. */
export function solo(l: Lang) {
  let m = alone[l]; if (m) return m
  m = alone[l] = new Map(); const both = new Set<string>()
  for (const u of course(l)) {
    if (u.id < 13) { for (const t of [...u.items, ...u.story].map(x => x.t).concat(u.drills.flatMap(d => [d.base, d.ans]), u.mission.flatMap(x => [x.p, x.a]))) both.add(t); continue }
    const v = womanSpeaks(u.id) ? 0 : 1, one = (t: string, n: number) => { if (!both.has(t) && !m.has(t)) m.set(t, n) }
    for (const x of u.items) if (x.k === 's') { both.add(x.t); m.delete(x.t) }
    u.items.forEach((x, i) => x.k === 'w' && one(x.t, i % 2)); for (const d of u.drills) { one(d.base, 0); one(d.ans, 1) }
    for (const x of u.mission) { one(x.p, v); one(x.a, 1 - v) } for (const x of u.story) one(x.t, 0)
  }
  return m
}
