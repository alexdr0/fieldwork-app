/**
 * Speech recognition that runs on the device. Two open models share this file:
 * NeMo FastConformer CTC (Spanish, French, German) and a small streaming Zipformer transducer (Russian).
 * Both want log-mel features, cut in slightly different ways. Sound goes in as 16 kHz mono floats, text comes out.
 */
export type Pack = 'euro' | 'ru'
type T = { data: any; dims: readonly number[] }
export type Net = { run(feeds: Record<string, T>): Promise<Record<string, T>>; inputNames: readonly string[] }
export type MakeT = (type: 'float32' | 'int64', data: Float32Array | BigInt64Array, dims: number[]) => T

const N = 512, cos = new Float64Array(N / 2), sin = new Float64Array(N / 2)
for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = Math.sin(2 * Math.PI * i / N) }
/** In-place radix-2 FFT of 512 points. */
function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
  for (let s = 2; s <= N; s <<= 1) for (let i = 0, h = s >> 1, q = N / s; i < N; i += s) for (let k = 0; k < h; k++) {
    const a = i + k, b = a + h, c = cos[k * q], d = -sin[k * q], x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y
  }
}
type Bank = { at: number; w: Float64Array }[]
/** Triangles from lo to hi Hz. Kaldi spaces and slopes them in mel; Slaney's scale is linear below 1 kHz and has equal areas. */
function bank(lo: number, hi: number, kaldi: boolean): Bank {
  const mel = kaldi ? (f: number) => 1127 * Math.log(1 + f / 700) : (f: number) => f < 1000 ? f * 3 / 200 : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27)
  const hz = (m: number) => m < 15 ? m * 200 / 3 : 1000 * Math.exp((m - 15) * Math.log(6.4) / 27), a = mel(lo), d = (mel(hi) - a) / 81
  return Array.from({ length: 80 }, (_, i) => {
    const L = a + i * d, C = L + d, R = C + d, w: number[] = []; let at = -1
    for (let k = 0; k < (kaldi ? N / 2 : N / 2 + 1); k++) {
      const f = k * 16000 / N, x = kaldi ? mel(f) : f, [l, c, r] = kaldi ? [L, C, R] : [hz(L), hz(C), hz(R)], v = Math.min((x - l) / (c - l), (r - x) / (r - c)) * (kaldi ? 1 : 2 / (r - l))
      if (v > 0) { if (at < 0) at = k; w.push(v) } else if (at >= 0) break
    }
    return { at: Math.max(0, at), w: Float64Array.from(w) }
  })
}
const B = { euro: bank(0, 8000, false), ru: bank(20, 7600, true) }
const WIN = { euro: Float64Array.from({ length: 400 }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / 400)), ru: Float64Array.from({ length: 400 }, (_, i) => (0.5 - 0.5 * Math.cos(2 * Math.PI * i / 399)) ** 0.85) }
/** Frames by 80 log-mel values. */
export function features(a: Float32Array, kind: Pack): { n: number; f: Float32Array } {
  const ru = kind === 'ru', n = ru ? Math.floor((a.length + 80) / 160) : 1 + Math.floor(a.length / 160), out = new Float32Array(n * 80), re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2 + 1), w = WIN[kind], b = B[kind]
  const at = ru ? (i: number) => a[i < 0 ? -i - 1 : i >= a.length ? 2 * a.length - 1 - i : i] ?? 0 : (i: number) => (i < 0 || i >= a.length ? 0 : i ? a[i] - 0.97 * a[i - 1] : a[0])
  for (let t = 0; t < n; t++) {
    re.fill(0); im.fill(0)
    if (ru) {
      const s = t * 160 + 80 - 200; let m = 0
      for (let i = 0; i < 400; i++) m += re[i] = at(s + i)
      m /= 400; for (let i = 0; i < 400; i++) re[i] -= m
      for (let i = 399; i > 0; i--) re[i] -= 0.97 * re[i - 1]; re[0] -= 0.97 * re[0]
      for (let i = 0; i < 400; i++) re[i] *= w[i]
    } else for (let i = 0; i < 400; i++) re[56 + i] = at(t * 160 - 200 + i) * w[i]
    fft(re, im)
    for (let k = 0; k <= N / 2; k++) P[k] = re[k] * re[k] + im[k] * im[k]
    for (let m = 0; m < 80; m++) { let e = 0; const { at: o, w: v } = b[m]; for (let k = 0; k < v.length; k++) e += v[k] * P[o + k]; out[t * 80 + m] = Math.log(ru ? Math.max(e, 1.1920929e-7) : e + 2 ** -24) }
  }
  return { n, f: out }
}
/** How much less likely it is that exactly `s` was said than the best guess. 0 is a perfect match. Letters, accents and spaces must all fit. */
function fit(L: Float32Array, n: number, V: number, block: number, tok: string[], s: string) {
  const A: [number, number, number][] = [], end = s.length
  for (let k = block + 1; k < block + 256; k++) for (let j = s.indexOf(tok[k]); j >= 0; j = s.indexOf(tok[k], j + 1)) A.push([j, j + tok[k].length, k])
  const inn: number[][] = Array.from({ length: end + 1 }, () => []); A.forEach((a, i) => inn[a[1]].push(i))
  let on = new Float64Array(A.length).fill(-1e9), off = new Float64Array(end + 1).fill(-1e9), best = 0; off[0] = 0
  for (let t = 0; t < n; t++) {
    const o = t * V, B = L[o + V - 1]; let top = B; for (let k = block; k < block + 256; k++) if (L[o + k] > top) top = L[o + k]
    best += top
    const a = new Float64Array(A.length), b = new Float64Array(end + 1)
    for (let i = 0; i < A.length; i++) { const [s0, , k] = A[i]; let v = Math.max(on[i], off[s0]); for (const j of inn[s0]) if (A[j][2] !== k && on[j] > v) v = on[j]; a[i] = v + L[o + k] }
    for (let i = 0; i <= end; i++) { let v = off[i]; for (const j of inn[i]) if (on[j] > v) v = on[j]; b[i] = v + B }
    on = a; off = b
  }
  let v = off[end]; for (const j of inn[end]) if (on[j] > v) v = on[j]
  return v - best
}
/** The same words with and without final punctuation and a capital, since the recogniser writes both. */
function ways(w: string) {
  const t = w.replace(/\u0301/g, '').replace(/’/g, "'").replace(/[¿¡«»":;…—–]/g, '').replace(/\s+([?!.,])/g, '$1').replace(/\s+/g, ' ').trim(), b = t.replace(/[.,?!]/g, ''), o = new Set<string>()
  for (const x of [t, b, b + '.']) for (const h of [x, x.replace(/-/g, ' ')]) { o.add('▁' + h.replace(/ /g, '▁')); o.add('▁' + h[0]?.toLowerCase() + h.slice(1).replace(/ /g, '▁')) }
  return { o: [...o], n: Math.sqrt(Math.max(1, b.length)) }
}
/** Above this, what was expected explains the sound about as well as the recogniser's own guess. */
export const NEAR = -1.2
const words = (t: string[]) => t.join('').replace(/▁/g, ' ').trim()

/** Spanish, French and German live in separate blocks of 256 tokens, so the recogniser can be held to one language. */
export async function euro(net: Net, tok: string[], a: Float32Array, block: number, T: MakeT, wants: string[] = [], seen?: (x: number) => void) {
  const pad = new Float32Array(a.length + 9600); pad.set(a, 4800); for (let i = 0; i < pad.length; i++) pad[i] += (Math.random() - 0.5) * 3e-5
  const { n, f } = features(pad, 'euro'), x = new Float32Array(n * 80)
  for (let m = 0; m < 80; m++) { let u = 0, s = 0; for (let t = 0; t < n; t++) u += f[t * 80 + m]; u /= n; for (let t = 0; t < n; t++) s += (f[t * 80 + m] - u) ** 2; s = Math.sqrt(s / (n - 1)) + 1e-5; for (let t = 0; t < n; t++) x[m * n + t] = (f[t * 80 + m] - u) / s }
  const o = (await net.run({ audio_signal: T('float32', x, [1, 80, n]), length: T('int64', BigInt64Array.of(BigInt(n)), [1]) })).logprobs, V = o.dims[2], blank = V - 1, r: string[] = []
  for (let t = 0, p = -1; t < o.dims[1]; t++) { let k = blank; for (let i = block; i < block + 256; i++) if (o.data[t * V + i] > o.data[t * V + k]) k = i; if (k !== p && k !== blank) r.push(tok[k]); p = k }
  let hit = '', top = NEAR
  for (const w of wants) { const { o: q, n: len } = ways(w); let v = -1e9; for (const x of q) v = Math.max(v, fit(o.data, o.dims[1], V, block, tok, x) / len); seen?.(v); if (v > top) { top = v; hit = w } }
  return hit || words(r)
}
const SIZE = 77, STEP = 64
/** The Russian encoder reads 77 frames at a time and hands its memory to the next step. */
export async function ru(enc: Net, dec: Net, join: Net, tok: string[], a: Float32Array, T: MakeT, blank: Record<string, number[]>) {
  const pad = new Float32Array(a.length + 4800 + 14400); pad.set(a, 4800)
  const { n, f } = features(pad, 'ru'), r: string[] = []; let hyp = [-1, 0], st: Record<string, T> = {}
  for (const [k, d] of Object.entries(blank)) st[k] = k === 'processed_lens' ? T('int64', new BigInt64Array(1), [1]) : T('float32', new Float32Array(d.reduce((x, y) => x * y, 1)), d)
  const ask = async () => (await dec.run({ y: T('int64', BigInt64Array.from(hyp.slice(-2), x => BigInt(Math.max(0, x))), [1, 2]) })).decoder_out
  let d = await ask()
  for (let s = 0; s + SIZE <= n; s += STEP) {
    const o = await enc.run({ x: T('float32', f.slice(s * 80, (s + SIZE) * 80), [1, SIZE, 80]), ...st }), e = o.encoder_out, D = e.dims[2]
    st = Object.fromEntries(Object.keys(st).map(k => [k, o['new_' + k]]))
    for (let t = 0; t < e.dims[1]; t++) {
      const g = (await join.run({ encoder_out: T('float32', e.data.slice(t * D, (t + 1) * D), [1, D]), decoder_out: d })).logit.data; let k = 0
      for (let i = 1; i < g.length; i++) if (g[i] > g[k]) k = i
      if (k && k !== 2) { r.push(tok[k]); hyp.push(k); d = await ask() }
    }
  }
  return words(r)
}
export const tokens = (s: string) => s.split('\n').filter(Boolean).map(x => x.slice(0, x.lastIndexOf(' ')))

/** Energy gate: decides when someone has started talking and when they have finished. */
export class Gate {
  floor = 0.004; heard = 0; quiet = 0; t = 0; level = 0
  constructor(private hush = 1.1, private wait = 9, private max = 18) {}
  /** Returns 'end' after a pause, 'none' if nobody spoke. */
  push(x: Float32Array, rate: number): 'end' | 'none' | '' {
    let e = 0; for (const v of x) e += v * v
    const rms = Math.sqrt(e / x.length), dt = x.length / rate; this.t += dt
    // The floor falls quickly and climbs slowly, so a steady fan counts as silence and speech does not.
    this.floor = rms < this.floor ? this.floor * 0.7 + rms * 0.3 : Math.min(0.03, this.floor * (1 + 0.25 * dt) + 1e-6)
    const on = rms > Math.max(0.008, this.floor * 3); this.level = Math.min(1, rms * 9)
    if (on) { this.heard += dt; this.quiet = 0 } else this.quiet += dt
    if (this.heard > 0.18 && this.quiet > this.hush) return 'end'
    if (this.t > this.max) return this.heard > 0.18 ? 'end' : 'none'
    return this.heard <= 0.18 && this.t > this.wait ? 'none' : ''
  }
}
/** To 16 kHz, averaging over each step so high sounds don't fold back. */
export function to16k(a: Float32Array, rate: number) {
  if (rate === 16000) return a
  const r = rate / 16000, out = new Float32Array(Math.floor(a.length / r))
  for (let i = 0; i < out.length; i++) { const s = i * r, e = Math.min(a.length, (i + 1) * r); if (r < 1) { const k = Math.floor(s), q = s - k; out[i] = a[k] * (1 - q) + (a[k + 1] ?? a[k]) * q; continue } let v = 0, n = 0; for (let k = Math.floor(s); k < e; k++) { v += a[k]; n++ } out[i] = v / (n || 1) }
  return out
}
