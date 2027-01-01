import { useEffect, useState } from 'react'
import { useDB } from './store'

export type Mood = 'idle' | 'happy' | 'sad' | 'think' | 'cheer' | 'talk'
const EYES: Record<Mood, React.ReactNode> = {
  idle: <g className="eyes"><circle cx="45" cy="54" r="10" /><circle cx="75" cy="54" r="10" /><g className="pupil"><circle cx="46" cy="55" r="5" /><circle cx="74" cy="55" r="5" /></g></g>,
  talk: <g className="eyes"><circle cx="45" cy="54" r="10" /><circle cx="75" cy="54" r="10" /><g className="pupil"><circle cx="47" cy="54" r="5" /><circle cx="77" cy="54" r="5" /></g></g>,
  think: <g className="eyes"><circle cx="45" cy="54" r="10" /><circle cx="75" cy="54" r="10" /><g className="pupil"><circle cx="48" cy="49" r="5" /><circle cx="78" cy="49" r="5" /></g></g>,
  happy: <path className="smile" d="M36 57q9-13 18 0M66 57q9-13 18 0" />, cheer: <path className="smile" d="M36 57q9-13 18 0M66 57q9-13 18 0" />,
  sad: <g className="eyes"><path d="M35 53h20a10 10 0 0 1-20 0zM65 53h20a10 10 0 0 1-20 0z" /><g className="pupil"><circle cx="45" cy="57" r="4.5" /><circle cx="75" cy="57" r="4.5" /></g></g>,
}
const WORN: Record<string, React.ReactNode> = {
  phones: <g><path d="M22 58C22 8 98 8 98 58" fill="none" stroke="var(--go)" strokeWidth="6" /><rect x="13" y="48" width="14" height="28" rx="7" fill="var(--go)" /><rect x="93" y="48" width="14" height="28" rx="7" fill="var(--go)" /></g>,
  glasses: <g fill="none" stroke="var(--go)" strokeWidth="4"><circle cx="45" cy="54" r="14" /><circle cx="75" cy="54" r="14" /><path d="M59 52q1-2 2 0" /></g>,
  beret: <g fill="var(--go)"><path d="M26 32C22 10 92 2 98 24c3 11-20 10-36 10s-34 6-36-2z" /><rect x="58" y="4" width="5" height="9" rx="2.5" /></g>,
  hat: <g><path d="M28 32C26 2 94 2 92 32z" fill="var(--go)" /><rect x="20" y="24" width="80" height="15" rx="7.5" fill="var(--hat)" /><rect x="15" y="28" width="15" height="36" rx="7.5" fill="var(--hat)" /><rect x="90" y="28" width="15" height="36" rx="7.5" fill="var(--hat)" /></g>,
  crown: <path d="M34 32 30 8l16 11L60 3l14 16L90 8l-4 24z" fill="#e0a82e" />,
}
/** The guide: a small radio with a face. Drawn here, so it takes any color and moves with what happens. */
export function Guide({ mood = 'idle', size = 96, wear }: { mood?: Mood; size?: number; wear?: string }) {
  const { set } = useDB(), on = wear ?? set.wear
  return <svg className={`guide ${mood}`} viewBox="0 0 120 128" width={size} height={size * 128 / 120} aria-hidden>
    <ellipse className="shade" cx="60" cy="122" rx="30" ry="4" />
    <g className="whole">
      <rect className="leg" x="38" y="108" width="14" height="12" rx="6" /><rect className="leg" x="68" y="108" width="14" height="12" rx="6" />
      <g className="arm l"><rect x="8" y="70" width="18" height="10" rx="5" /></g><g className="arm r"><rect x="94" y="70" width="18" height="10" rx="5" /></g>
      {!['beret', 'hat', 'crown'].includes(on) && <g className="mast"><rect x="58.5" y="10" width="3" height="22" /><circle cx="60" cy="9" r="6" /></g>}
      <rect className="case" x="20" y="26" width="80" height="88" rx="28" />
      {EYES[mood]}
      <g className="mouth">{[0, 1, 2, 3, 4].map(i => <g key={i}><circle cx={44 + i * 8} cy="80" r="2.4" /><circle cx={44 + i * 8} cy="88" r="2.4" />{i > 0 && i < 4 && <circle cx={44 + i * 8} cy="96" r="2.4" />}</g>)}</g>
      {WORN[on]}
    </g>
  </svg>
}
/** A speech bubble beside the guide. */
export function Says({ mood, children, size = 84 }: { mood?: Mood; children: React.ReactNode; size?: number }) {
  return <div className="says"><Guide mood={mood} size={size} /><div className="bubble">{children}</div></div>
}
export function Confetti() {
  const [xs] = useState(() => Array.from({ length: 42 }, (_, i) => ({ left: `${Math.random() * 100}%`, '--d': `${1.6 + Math.random() * 1.6}s`, '--w': `${Math.random() * 0.5}s`, '--x': `${(Math.random() - 0.5) * 160}px`, '--r': `${Math.random() * 900 - 450}deg`, background: ['var(--go)', 'var(--ink)', 'var(--ok)', 'var(--lamp-off)'][i % 4], borderRadius: i % 3 ? 2 : 9 }) as React.CSSProperties)), [on, set] = useState(true)
  useEffect(() => { const t = setTimeout(() => set(false), 3800); return () => clearTimeout(t) }, [])
  return on ? <div className="confetti" aria-hidden>{xs.map((s, i) => <i key={i} style={s} />)}</div> : null
}
