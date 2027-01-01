import { buzz, Finishes, WEAR } from './game'
import { Guide } from './guide'
import { update, useDB, type Challenge, type Settings } from './store'
import { Toggle } from './ui'

export const ACCENTS = [['orange', 'Orange'], ['blue', 'Blue'], ['violet', 'Violet'], ['pink', 'Pink'], ['teal', 'Teal'], ['ink', 'Ink']] as const
const put = (f: (s: Settings) => void) => { buzz(); update(d => f(d.set)) }
function Pick<X extends string>({ of, value, set, label }: { of: readonly (readonly [X, string])[]; value: string; set: (x: X) => void; label: string }) {
  return <div className="switch full" role="group" aria-label={label}>{of.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => set(id)}>{name}</button>)}</div>
}
const HOW: Record<Challenge, string> = { easy: 'Fewer new phrases at once, and it steps back sooner.', normal: 'About 85 percent right, which is where practice teaches most.', hard: 'More new phrases at once, and it moves ahead sooner.' }
export function Customize() {
  const { set, game } = useDB()
  return <><h1>Customize</h1>
    <div className="stageset"><Guide mood="happy" size={150} /><label><span className="sr">Guide’s name</span><input value={set.guide} maxLength={14} onChange={e => update(d => { d.set.guide = e.target.value })} onBlur={() => !set.guide.trim() && update(d => { d.set.guide = 'Otto' })} /></label></div>
    <section className="group"><h2>Body color</h2><Finishes /><p className="note">New colors come from the reels.</p></section>
    <section className="group"><h2>Wearing</h2><div className="wardrobe">{WEAR.map(w => { const own = game.points >= w.at; return <button key={w.id} type="button" className="tile" disabled={!own} aria-pressed={set.wear === w.id} onClick={() => put(s => { s.wear = w.id })}><Guide size={54} wear={w.id} />{own ? w.name : `${w.at.toLocaleString('en-US')} points`}</button> })}</div></section>
    <section className="group"><h2>App color</h2><div className="dots" role="group" aria-label="App color">{ACCENTS.map(([id, name]) => <button key={id} type="button" data-accent={id} aria-label={name} aria-pressed={set.accent === id} onClick={() => put(s => { s.accent = id })} />)}</div></section>
    <section className="group"><h2>Appearance</h2><Pick label="Appearance" of={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} value={set.theme} set={x => put(s => { s.theme = x })} /></section>
    <section className="group"><h2>Challenge</h2><Pick label="Challenge" of={[['easy', 'Gentle'], ['normal', 'Standard'], ['hard', 'Hard']]} value={set.level} set={x => put(s => { s.level = x })} /><p className="note">{HOW[set.level]}</p></section>
    <section className="group"><h2>Lessons a day</h2><Pick label="Lessons a day" of={(['1', '2', '3', '4', '5', '6'] as const).map(x => [x, x] as const)} value={String(set.goal)} set={x => put(s => { s.goal = +x })} /></section>
    <section className="group"><h2>In lessons</h2>
      <Toggle on={set.input === 'say'} set={b => put(s => { s.input = b ? 'say' : 'type' })} note="Off, you type instead.">Speaking exercises</Toggle>
      <Toggle on={set.listen} set={b => put(s => { s.listen = b })} note="Turn this off where you can’t hear. Missions and stories still play sound.">Listening exercises</Toggle>
      <Toggle on={set.sound} set={b => put(s => { s.sound = b })}>Sound effects</Toggle>
      <Toggle on={set.haptics} set={b => put(s => { s.haptics = b })} note="On Android, and on iPhones where iOS allows it.">Haptics</Toggle>
      <Toggle on={set.motion} set={b => put(s => { s.motion = b })}>Animations</Toggle></section></>
}
