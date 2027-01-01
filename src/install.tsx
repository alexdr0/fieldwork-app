import { useState } from 'react'
import { LANG, course, contrasts, earVoices, type Lang } from './course'
import { clip, reader } from './audio'
import { puzzled, scenes } from './scenes'
import { hours, useDB } from './store'

const ua = navigator.userAgent
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
const K = 'fieldwork.hideInstall'
/** iOS has no install button, so say where it is. */
export function InstallHint() {
  const [off, set] = useState(() => { try { return !!localStorage.getItem(K) } catch { return false } })
  const db = useDB(), used = (['es', 'fr', 'ru'] as Lang[]).some(l => hours(db.log, l) > 0)
  if (!isIOS || installed() || off) return null
  return <aside className="install"><p><b>Add Fieldwork to your Home Screen.</b> In Safari, tap Share, then Add to Home Screen. {used ? 'The app keeps its own progress, so export yours under You first and import it there.' : 'Do it before you start, because the app keeps its own progress.'}</p>
    <button className="quiet" onClick={() => { try { localStorage.setItem(K, '1') } catch {} set(true) }}>Hide</button></aside>
}
/** Saves every recording for one language so sessions work without a connection. */
export function Offline({ l }: { l: Lang }) {
  const [n, setN] = useState(-1), [msg, setMsg] = useState('')
  const go = async () => {
    const t = new Set<string>()
    for (const u of course(l)) { u.items.forEach(x => t.add(x.t)); u.story.forEach(x => t.add(x.t)); u.drills.forEach(d => { t.add(d.base); t.add(d.ans) }); u.mission.forEach(m => { t.add(m.p); t.add(m.a) }) }
    const urls = [...t].flatMap(x => [0, 1].map(v => clip(x, l, reader(x, l, v)))), say = (x: string, v: number) => urls.push(clip(x, l, reader(x, l, v)))
    for (const s of scenes(l)) { const them = s.woman ? 0 : 1; for (const n of [0, 1]) say(puzzled(l, s.woman, n).t, them); for (const x of s.turns) { say(x.t, them); for (const a of x.a) { say(a.say[0], 1 - them); if (a.r) say(a.r.t, them) } } }
    for (const c of contrasts(l)) for (const w of c.pairs.flat()) for (let v = 0; v < earVoices[l]; v++) urls.push(clip(w, l, v))
    setMsg(''); setN(0); let done = 0, bad = 0
    try {
      const c = await caches.open('audio-v2'), q = [...new Set(urls)], total = q.length
      await Promise.all(Array.from({ length: 6 }, async () => { for (let u; (u = q.pop());) { try { if (!(await c.match(u))) { const r = await fetch(u); if (r.status !== 200) throw 0; await c.put(u, r) } } catch { bad++ } setN(Math.round(++done / total * 100)) } }))
      setMsg(bad ? `${bad} recordings didn’t download. Try again on a better connection.` : `${LANG[l].name} is ready to use offline.`)
    } catch { setMsg('This browser has no space to store the recordings.') }
    setN(-1)
  }
  return <><p>Recordings you have heard are kept for offline use. To have all of {LANG[l].name} ready, download it now, about 25 MB.</p>
    <div className="controls"><button className="plain" disabled={n >= 0} onClick={go}>{n >= 0 ? `Downloading, ${n}%` : `Download ${LANG[l].name}`}</button></div>{msg && <p role="status">{msg}</p>}</>
}
