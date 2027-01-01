import type { Lang } from './course'
const MAP: [RegExp, string][] = [[/shch/g, 'щ'], [/sh/g, 'ш'], [/ch/g, 'ч'], [/zh/g, 'ж'], [/kh/g, 'х'], [/ts/g, 'ц'], [/yo/g, 'ё'], [/ya/g, 'я'], [/yu/g, 'ю'], [/ye/g, 'е'], [/eh/g, 'э']]
const ONE: Record<string, string> = { a: 'а', b: 'б', c: 'ц', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'й', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'кс', z: 'з', "'": 'ь', '’': 'ь' }
/** Phonetic Latin typing to Cyrillic: "privet" becomes "привет". */
export function toCyrillic(s: string) {
  let r = s.toLowerCase()
  if (!/[a-z]/.test(r)) return r
  for (const [a, b] of MAP) r = r.replace(a, b)
  r = r.replace(/([аеиоуыэюяaeiou])y/g, '$1й').replace(/y/g, 'ы')
  return r.replace(/[a-z'’]/g, c => ONE[c] ?? c)
}
export function norm(s: string, l: Lang) {
  let r = s.toLowerCase().replace(/\u0301/g, '').replace(/[’]/g, "'")
  if (l === 'ru') r = toCyrillic(r).replace(/ё/g, 'е')
  else r = r.normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe')
  return r.replace(/[^\p{L}\p{N}']+/gu, ' ').trim()
}
function dist(a: string, b: string) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const q = [i]
    for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    p = q
  }
  return p[b.length]
}
const ART = { es: /^(el|la|los|las|un|una) /, fr: /^(le |la |les |l'|un |une )/, ru: /^$/ }
export type Verdict = 'exact' | 'close' | 'wrong'
/** Accents and case never count against you. A small slip is "close". */
export function check(given: string, want: string, l: Lang): Verdict {
  const a = norm(given, l), b = norm(want, l)
  if (!a) return 'wrong'
  if (a === b) return 'exact'
  if (a === b.replace(ART[l], '')) return 'close'
  const d = dist(a, b)
  return d <= Math.max(b.length > 4 ? 1 : 0, Math.floor(b.length * 0.14)) ? 'close' : 'wrong'
}
/** Words of the target, each marked as present in the answer or not. */
export function marks(given: string, want: string, l: Lang) {
  const have = norm(given, l).split(' ')
  return want.split(' ').map(w => {
    const n = norm(w, l)
    const i = n ? have.indexOf(n) : -1
    if (i >= 0) have[i] = '\0'
    return { w, ok: !n || i >= 0 }
  })
}
const LAT: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'ye', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '’', э: 'e', ю: 'yu', я: 'ya' }
/** Cyrillic to Latin, keeping stress marks, for people still learning the alphabet. */
export const toLatin = (s: string) => s.replace(/[а-яё]/gi, c => {
  const r = LAT[c.toLowerCase()] ?? c
  return c === c.toLowerCase() ? r : r.charAt(0).toUpperCase() + r.slice(1)
}).replace(/([a-z])\u0301/gi, '$1\u0301').normalize('NFC')
