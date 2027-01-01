import { get, parse, replace, type DB } from './store'

/**
 * Takes progress from the browser into the installed app. iPhone keeps the two apart, but since iOS 17.2 it
 * copies cookies when an app is added to the Home Screen. Cookies go out with every request, so they stay
 * small and short-lived. Anything bigger travels by copy and paste.
 */
const HEAD = 'FIELDWORK1.', ROOM = 11_000, PART = 3600
const pipe = async (b: Uint8Array, s: any) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(s)).arrayBuffer())
export async function pack(d: DB) {
  const z = await pipe(new TextEncoder().encode(JSON.stringify(d)), new CompressionStream('gzip'))
  let s = ''; for (const c of z) s += String.fromCharCode(c)
  return HEAD + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export async function unpack(t: string): Promise<DB> {
  const m = t.replace(/\s+/g, '').match(/FIELDWORK1\.([\w-]+)/); if (!m) return parse(t)
  const s = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))
  return parse(new TextDecoder().decode(await pipe(Uint8Array.from(s, c => c.charCodeAt(0)), new DecompressionStream('gzip'))))
}
export const started = (d = get()) => d.set.ready || d.log.length > 0
const put = (k: string, v: string, age: number) => { document.cookie = `${k}=${v}; path=/; max-age=${age}; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}` }
const parts = () => document.cookie.split('; ').map(c => c.split('=')).filter(([k]) => /^fw\d+$/.test(k)).sort((a, b) => +a[0].slice(2) - +b[0].slice(2))
const clear = () => parts().forEach(([k]) => put(k, '', 0))
/** Leaves progress where the Home Screen app will find it. Old session times are dropped first if it's too long. */
export async function leave() {
  clear(); if (!started()) return true
  let d = get(), s = await pack(d)
  while (s.length > ROOM && d.log.length) { d = { ...d, log: d.log.slice(Math.ceil(d.log.length / 2)) }; s = await pack(d) }
  if (s.length > ROOM) return false
  for (let i = 0; i * PART < s.length; i++) put(`fw${i}`, s.slice(i * PART, (i + 1) * PART), 86400)
  return true
}
/** In the app: picks up what the browser left, unless there is progress here already. */
export async function collect() {
  const p = parts(); if (!p.length) return
  try { if (!started()) replace(await unpack(p.map(x => x[1]).join(''))) } catch { /* cut short: the app starts fresh, and pasting still works */ }
  clear()
}
