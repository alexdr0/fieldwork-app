import type { Ear } from './ears'
import { PACK_MB, download, forget, hasPack, pack, useEars, way } from './ears'
import { LANG, type Lang } from './course'

/** A row of bars that moves with your voice, so you can see that it hears you. */
export function Hearing({ ear }: { ear: Ear }) {
  return <p className="hearing" data-state={ear.state} role="status">
    <span className="vu" aria-hidden>{[0.5, 0.85, 1, 0.7, 0.45].map((k, i) => <i key={i} style={{ transform: `scaleY(${Math.max(0.16, Math.min(1, ear.level * k * 1.6))})` }} />)}</span>
    <span>{ear.text || { off: 'Tap the microphone and talk', wait: 'Listen first', on: 'Listening', think: 'One moment' }[ear.state]}</span></p>
}
export const MicIcon = () => <svg className="ic" viewBox="0 0 24 24" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>
export function MicButton({ ear }: { ear: Ear }) {
  const on = ear.state === 'on'
  return <button type="button" className="mic" data-state={ear.state} aria-label={on ? 'I’m done talking' : 'Talk'} disabled={ear.state === 'think'} onClick={() => (on || ear.state === 'wait' ? ear.finish() : ear.start())} style={{ '--level': ear.level } as React.CSSProperties}><MicIcon /></button>
}
/** Offers the recogniser that runs on the device. Shows nothing once it is there, or when `need` is set and the browser can listen by itself. */
export function EarOffer({ l, need }: { l: Lang; need?: boolean }) {
  const e = useEars(), p = pack(l), pc = e.busy[p]
  if (hasPack(p) || (need && way(l) === 'browser' && pc === undefined)) return null
  return <aside className="ear-offer"><p><b>Let Fieldwork listen.</b> It downloads a speech model for {p === 'ru' ? 'Russian' : 'Spanish and French'} once, about {PACK_MB[p]} MB. After that it understands you on this device, offline, and your voice never leaves it.</p>
    {pc === undefined ? <button type="button" className="main" onClick={() => void download(p)}>Download it</button> : <div className="fill" role="progressbar" aria-label="Downloading" aria-valuenow={pc} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(3, pc)}%` }} /></div>}
    {pc !== undefined && <p className="note num">{pc < 100 ? `${pc}%. Keep the app open.` : 'Almost ready'}</p>}{e.failed && <p className="alert" role="alert">{e.failed}</p>}</aside>
}
export function EarSetting({ l }: { l: Lang }) {
  useEars(); const p = pack(l)
  return hasPack(p) ? <p className="note">The speech model for {p === 'ru' ? 'Russian' : 'Spanish and French'} is on this device and is used for {LANG[l].name}. <button className="quiet" onClick={() => void forget(p)}>Remove it</button></p> : <EarOffer l={l} />
}
