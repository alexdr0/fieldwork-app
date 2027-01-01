import { useEffect, useRef, useState } from 'react'
import { LANG, solo, type Lang } from './course'
/** FNV-1a over UTF-8. Must match key() in scripts/make_audio.py. */
export function key(t: string) {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(t)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}
/** Raise the number whenever a clip is remade, here, in public/sw.js, vercel.json and scripts/make_audio.py: browsers keep clips for a year. */
export const clip = (text: string, l: Lang, voice: number) => `/audio2/${l}/${key(text)}-${voice}.mp3`
/** A man saying "I'm lost" says it differently from a woman in these languages. The course uses the man's form, so the man reads it. */
const HIS: Record<Lang, RegExp> = {
  es: /estoy .*(perdido|casado|ocupado|cansado|seguro)(?!\p{L})/iu,
  fr: /je (me )?suis .*(perdu|désolé|occupé|fatigué|allé|venu|parti|arrivé|sûr)(?!\p{L})/iu,
  ru: /(?<!\p{L})я .*\p{L}(л|лся|ёл|ден|сен|рен)(?!\p{L})/iu,
}
export const reader = (text: string, l: Lang, voice: number) => solo(l).get(text) ?? (voice === 0 && HIS[l].test(text.replace(/\u0301/g, '')) ? 1 : voice)
let el: HTMLAudioElement | null = null
let stopCurrent: (() => void) | null = null
const subs = new Set<(t: string | null) => void>()
const tell = (t: string | null) => subs.forEach(f => f(t))
const SILENCE = 'data:audio/wav;base64,UklGRiUAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQEAAACA'
/** iOS only lets a page play sound after one play inside a tap. Call this from the tap that starts a session. */
export function unlock() { stop(); el ??= new Audio(); el.src = SILENCE; el.play().catch(() => {}) }
export function stop() { stopCurrent?.(); if ('speechSynthesis' in window) speechSynthesis.cancel() }
function fallback(text: string, l: Lang, rate: number) {
  return new Promise<void>(res => {
    if (!('speechSynthesis' in window)) return res()
    // A voice for another language would read the line wrongly, so silence is better.
    const have = speechSynthesis.getVoices(); if (have.length && !have.some(v => v.lang.toLowerCase().startsWith(l))) return res()
    const u = new SpeechSynthesisUtterance(text.replace(/\u0301/g, ''))
    u.lang = LANG[l].tag; u.rate = rate; u.onend = u.onerror = () => res()
    const t = setTimeout(res, 15000); stopCurrent = () => { clearTimeout(t); res() }
    speechSynthesis.speak(u)
  })
}
let talking: Promise<void> | null = null
/** Resolves when nothing is playing, so the microphone doesn't hear the app. */
export async function idle() { while (talking) { const t = talking; await t; if (talking === t) talking = null } }
/** Plays a line and resolves when it ends. Course lines are recordings; anything else uses the browser's voice. */
export function play(text: string, l: Lang, voice = 0, rate = 1): Promise<void> { stop(); const t = sing(text, l, voice, rate); talking = t; return t }
async function sing(text: string, l: Lang, voice: number, rate: number): Promise<void> {
  el ??= new Audio()
  const a = el
  tell(text)
  await new Promise<void>(res => {
    let done = false
    const end = () => { if (!done) { done = true; a.onended = a.onerror = null; stopCurrent = null; res() } }
    stopCurrent = () => { a.pause(); end() }
    a.onended = end
    const miss = () => { if (!done) fallback(text, l, rate).then(end) }
    a.onerror = miss
    a.src = clip(text, l, reader(text, l, voice))
    a.playbackRate = rate; a.defaultPlaybackRate = rate
    a.play().catch(e => { if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') end() })
  })
  tell(null)
}
export function usePlaying() {
  const [t, set] = useState<string | null>(null)
  useEffect(() => { subs.add(set); return () => { subs.delete(set) } }, [])
  return t
}
export const anyVoice = () => (Math.random() < 0.5 ? 0 : 1)

const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : null
export const canListen = !!SR
/** Live transcription through the browser. In Chrome and Safari the sound may go to the browser maker's servers. */
export function useListen(l: Lang) {
  const [text, setText] = useState(''), [on, setOn] = useState(false), [err, setErr] = useState('')
  const r = useRef<any>(null), want = useRef(false)
  const end = () => { want.current = false; setOn(false); try { r.current?.stop() } catch {} }
  const start = () => {
    if (!SR) return
    stop(); setText(''); setErr(''); want.current = true
    let base = ''
    const make = () => {
      const s = new SR(); r.current = s
      s.lang = LANG[l].tag; s.interimResults = true; s.continuous = true
      s.onresult = (e: any) => { if (r.current !== s) return; let t = ''; for (const x of e.results) t += x[0].transcript + ' '; setText((base + t).trim()) }
      s.onerror = (e: any) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want.current = false; setErr('Speech checking isn’t available here. Say it aloud and mark it yourself, or type instead. On iPhone, check that Siri and microphone access are on.') } else if (e.error === 'network') { want.current = false; setErr('Speech checking needs a connection. Say it aloud and mark it yourself.') } }
      s.onend = () => { if (r.current !== s) return; if (want.current) { setText(t => { base = t ? t + ' ' : ''; return t }); setTimeout(() => want.current && make(), 150) } else setOn(false) }
      try { s.start(); setOn(true) } catch { setOn(false) }
    }
    make()
  }
  useEffect(() => () => { want.current = false; const s = r.current; r.current = null; try { s?.abort() } catch {} }, [])
  return { text, on, err, start, end, clear: () => setText('') }
}
/** Records your voice in memory so you can hear it back. Nothing is uploaded or kept. */
export function useRecorder() {
  const [url, setUrl] = useState(''), [on, setOn] = useState(false), [err, setErr] = useState('')
  const rec = useRef<MediaRecorder | null>(null), alive = useRef(true), u = useRef('')
  const start = async () => {
    setErr('')
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) return s.getTracks().forEach(t => t.stop())
      const m = new MediaRecorder(s), c: Blob[] = []
      m.ondataavailable = e => c.push(e.data)
      m.onstop = () => { s.getTracks().forEach(t => t.stop()); if (!alive.current) return; URL.revokeObjectURL(u.current); u.current = URL.createObjectURL(new Blob(c, { type: m.mimeType })); setUrl(u.current); setOn(false) }
      rec.current = m; m.start(); setOn(true)
    } catch { setErr('No microphone access. You can still shadow without recording.') }
  }
  const end = () => { if (rec.current?.state === 'recording') rec.current.stop() }
  useEffect(() => { alive.current = true; return () => { alive.current = false; end(); URL.revokeObjectURL(u.current) } }, [])
  return { url, on, err, start, end }
}
