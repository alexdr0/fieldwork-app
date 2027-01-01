import { useEffect, useState, type ReactNode } from 'react'
import { leave, pack, started } from './carry'
import { Guide } from './guide'
import { installed, isIOS } from './install'
import { get } from './store'

/** Fieldwork opens only as an installed app. A copy someone runs on their own computer is the exception. */
export const open = () => installed() || ['localhost', '127.0.0.1'].includes(location.hostname)

type Ask = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> }
let offer: Ask | null = null; const told = new Set<() => void>()
if (typeof addEventListener !== 'undefined') addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as Ask; told.forEach(f => f()) })

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, version = +(ua.match(/Version\/(\d+)/)?.[1] ?? 0)
export type Kind = 'ios' | 'ios-new' | 'ios-other' | 'ios-inside' | 'android' | 'mac' | 'desktop' | 'none'
export function kind(u = ua, ios = isIOS, v = version): Kind {
  if (ios) return /CriOS|FxiOS|EdgiOS|OPT\/|DuckDuckGo/.test(u) ? 'ios-other' : !/Safari\//.test(u) || /FBAN|FBAV|Instagram|Line\/|GSA\//.test(u) ? 'ios-inside' : v >= 26 && /iPhone/.test(u) ? 'ios-new' : 'ios'
  if (/Android/.test(u)) return 'android'
  if (/Macintosh/.test(u) && /Version\/\d+.*Safari/.test(u) && !/Chrom/.test(u)) return v >= 17 ? 'mac' : 'none'
  return /Chrom(e|ium)\//.test(u) ? 'desktop' : 'none'
}
const I = ({ d }: { d: string }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden><path d={d} /></svg>
const SHARE = <I d="M12 15V3M8 6.5 12 3l4 3.5M7 10H5v11h14V10h-2" />, PLUS = <I d="M4 4h16v16H4zM12 8v8M8 12h8" />, MORE = <svg className="ic" viewBox="0 0 24 24" style={{ strokeWidth: 4 }} aria-hidden><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>, OPEN = <I d="M4 4h16v16H4zM8 12.5l3 3 5-6.5" />
const add: [ReactNode, ReactNode][] = [[PLUS, <>Scroll down and tap <b>Add to Home Screen</b>.</>], [OPEN, <>Leave <b>Open as Web App</b> on if you see it, and tap <b>Add</b>.</>]]
const HOW: Record<Kind, [ReactNode, ReactNode][]> = {
  'ios-new': [[MORE, <>Tap the <b>three dots</b> next to the address. If you see a Share button instead, skip this step.</>], [SHARE, <>Tap <b>Share</b>.</>], ...add],
  ios: [[SHARE, <>Tap <b>Share</b> in Safari’s bar.</>], ...add],
  'ios-other': [[SHARE, <>Tap <b>Share</b> in this browser’s bar or menu.</>], ...add, [MORE, <>Can’t find it? Open this page in <b>Safari</b> and do the same there.</>]],
  'ios-inside': [[MORE, <>This page is open inside another app. Copy the link below.</>], [OPEN, <>Open <b>Safari</b>, paste the link and go.</>], [PLUS, <>Safari will show you the next step.</>]],
  android: [[MORE, <>Open the browser <b>menu</b>.</>], [PLUS, <>Tap <b>Add to Home screen</b> or <b>Install app</b>, then confirm.</>]],
  mac: [[MORE, <>In the menu bar, choose <b>File</b>, then <b>Add to Dock</b>.</>], [PLUS, <>Click <b>Add</b>.</>]],
  desktop: [[PLUS, <>Click the <b>install icon</b> at the right of the address bar, or find Install in the browser menu.</>], [OPEN, <>Click <b>Install</b>.</>]],
  none: [[MORE, <>This browser can’t install apps.</>], [OPEN, <>Open this page in <b>Safari</b> on your iPhone, or in Chrome, Edge or Safari on a computer.</>]],
}
/** The whole site, for anyone who hasn't installed it. */
export function Gate() {
  const k = kind(), phone = k.startsWith('ios') || k === 'android', [, again] = useState(0), [done, setDone] = useState(false), [msg, setMsg] = useState(''), [fits, setFits] = useState(true), mine = started()
  useEffect(() => {
    const f = () => again(n => n + 1), got = () => setDone(true), q = matchMedia('(display-mode: standalone)'), turn = () => { if (q.matches) location.reload() }
    told.add(f); addEventListener('appinstalled', got); q.addEventListener('change', turn); leave().then(setFits, () => setFits(false))
    return () => { told.delete(f); removeEventListener('appinstalled', got); q.removeEventListener('change', turn) }
  }, [])
  const copy = async (t: string | Promise<string>, ok: string) => { try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': Promise.resolve(t).then(x => new Blob([x], { type: 'text/plain' })) })]); setMsg(ok) } catch { setMsg('Copying didn’t work here. Try again.') } }
  const install = async () => { const o = offer; if (!o) return; await o.prompt(); if ((await o.userChoice).outcome === 'accepted') setDone(true); offer = null; again(n => n + 1) }
  const place = phone ? 'Home Screen' : k === 'mac' ? 'Dock' : 'computer'
  if (done) return <main className="welcome gate"><Guide mood="cheer" size={130} /><h1>Fieldwork is installed</h1><p className="lead">Close this page and open Fieldwork from your {phone ? 'Home Screen' : 'apps'}.</p></main>
  return <main className="welcome gate"><Guide mood="happy" size={120} />
    <h1>{k === 'none' ? 'Fieldwork is an app' : `Add Fieldwork to your ${place}`}</h1>
    <p className="lead">It’s free and takes a few seconds. Lessons open only in the app, where they work offline and fill the screen.</p>
    {offer ? <button className="main" onClick={install}>Install Fieldwork</button>
      : <ol className="how">{HOW[k].map(([i, t], n) => <li key={n}>{i}<span>{t}</span></li>)}</ol>}
    {k === 'ios-inside' || k === 'none' ? <button className="main" onClick={() => copy(location.origin, 'Link copied.')}>Copy the link</button> : !offer && <p>Then open Fieldwork from your {place}.</p>}
    {mine && <section className="carry"><h2>Your progress comes along</h2><p>{fits ? 'The app should open where you left off. To be safe, copy your progress first.' : 'Copy your progress before you add the app.'} If the app starts empty, tap “I already started in the browser” and paste it.</p>
      <button className="plain" onClick={() => copy(pack(get()), 'Progress copied.')}>Copy my progress</button></section>}
    {msg && <p role="status">{msg}</p>}
    {!phone && <p className="note">On iPhone, open {location.host} in Safari.</p>}
  </main>
}
