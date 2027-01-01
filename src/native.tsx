import { useEffect, useRef, useState, type ReactNode } from 'react'
import { get, subscribe } from './store'

/** A sheet from the bottom edge. Drag it down, tap outside, or press Escape to close it. */
export function Sheet({ close, children, label }: { close: () => void; children: ReactNode; label: string }) {
  const ref = useRef<HTMLDialogElement>(null), box = useRef<HTMLDivElement>(null), from = useRef<{ y: number; t: number } | null>(null), [out, setOut] = useState(false)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  const leave = () => { if (out) return; setOut(true); box.current!.style.transform = ''; setTimeout(close, matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 240) }
  const move = (e: React.PointerEvent) => { if (!from.current) return; const y = e.clientY - from.current.y; box.current!.style.transform = `translateY(${y > 0 ? y : y / 6}px)` }
  const up = (e: React.PointerEvent) => { const f = from.current; from.current = null; box.current!.style.transition = ''; if (!f) return; const y = e.clientY - f.y; if (y > 110 || (y > 24 && y / (performance.now() - f.t) > 0.5)) leave(); else box.current!.style.transform = '' }
  return <dialog ref={ref} className="sheet" data-out={out || undefined} aria-label={label} onCancel={e => { e.preventDefault(); leave() }} onClick={e => e.target === ref.current && leave()}>
    <div ref={box} className="card"><div className="grab" onPointerDown={e => { from.current = { y: e.clientY, t: performance.now() }; e.currentTarget.setPointerCapture(e.pointerId); box.current!.style.transition = 'none' }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><i /></div>{children}</div></dialog>
}
export const ICON = {
  learn: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', practice: 'M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4', goals: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', pace: 'M4 20V12M10 20V4M16 20v-9M22 20H2', you: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-9 16-9 16 0', friends: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2 20c0-8 14-8 14 0M16 5a3.5 3.5 0 0 1 0 7M18 14c3 .6 4 3 4 6',
  ear: 'M4 9v6h4l5 4V5L8 9zM16 9c2 2 2 4 0 6M19 6c4 4 4 8 0 12', blocks: 'M4 4h7v7H4zM13 13h7v7h-7zM4 13h7v7H4zM13 4h7v7h-7z', pattern: 'M4 8h13l-4-4M20 16H7l4 4', chat: 'M4 5h16v11h-8l-5 4v-4H4z', book: 'M12 6c-3-2-6-2-8-1v13c2-1 5-1 8 1 3-2 6-2 8-1V5c-2-1-5-1-8 1zM12 6v13', mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11c0 9 14 9 14 0M12 18v3', gap: 'M12 4v4M12 16v4M4 12h4M16 12h4', check: 'm5 12.5 4.5 4.5L19 7.5', chest: 'M4 10c0-6 16-6 16 0v9H4zM4 12h16M12 10v5', star: 'm12 3 2.8 6 6.2.8-4.6 4.4 1.2 6.4L12 17.5l-5.6 3.1 1.2-6.4L3 9.800l6.200-.8z', flame: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3 2-4 1 2 2 2 2 2 1-3 0-6 2-9z', bolt: 'M13 3 5 14h6l-1 7 8-11h-6z', next: 'm9 5 7 7-7 7', back: 'm15 5-7 7 7 7',
} as const
export const Ic = ({ n }: { n: keyof typeof ICON }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden><path d={ICON[n]} /></svg>

/** Applies the look someone picked: light or dark, accent, movement. */
export function dress() {
  const { set, game } = get(), r = document.documentElement, dark = set.theme === 'dark' || (set.theme === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches)
  r.toggleAttribute('data-dark', dark); r.dataset.accent = set.accent; r.dataset.finish = game.finish; r.toggleAttribute('data-still', !set.motion)
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.removeAttribute('media'); m.setAttribute('content', dark ? '#121212' : '#ffffff') })
}
export function dressing() { dress(); subscribe(dress); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', dress) }
