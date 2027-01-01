import { useEffect, useState } from 'react'
import { LANG, type Lang } from './course'
import { deleteAccount, hasCloud, join, recover, rpc, showCode, signIn, signOut, sync, today, useCloud } from './cloud'
import { useDB } from './store'
import { Lamp } from './ui'

const ADD = 'fieldwork.add'
// An invitation link names a friend. Keep the name until there is an account to add them to.
if (typeof location !== 'undefined') { const a = new URLSearchParams(location.search).get('add'); if (a && /^\w{3,20}$/.test(a)) { sessionStorage.setItem(ADD, a.toLowerCase()); history.replaceState(null, '', '/#/friends') } }

/** Shown over everything until it is dismissed. */
export function RecoveryCode() {
  const { code: c } = useCloud(), [copied, setCopied] = useState(false)
  if (!c) return null
  return <main className="welcome"><h1>Keep this recovery code</h1><p>It is the only way back in if you forget your password. It isn’t shown again.</p><p className="code">{c.code}</p>
    <div className="controls"><button className="plain" onClick={() => navigator.clipboard.writeText(`Fieldwork recovery code for ${c.name}: ${c.code}`).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy'}</button><button className="main" onClick={() => showCode(null)}>I’ve saved it</button></div></main>
}
export function SignIn() {
  const [mode, setMode] = useState<'join' | 'in' | 'recover'>('join'), [name, setName] = useState(''), [pass, setPass] = useState(''), [rec, setRec] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { await (mode === 'in' ? signIn(name, pass) : mode === 'join' ? join(name, pass) : recover(name, rec, pass)) }
    catch (x: any) { setErr(x.message) }
    setBusy(false)
  }
  return <form className="account" onSubmit={go}>
    <div className="switch" role="group" aria-label="Account">{(['join', 'in'] as const).map(m => <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setErr('') }}>{m === 'join' ? 'Create account' : 'Sign in'}</button>)}</div>
    <label>Username<input value={name} onChange={e => setName(e.target.value)} autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" title="Letters, numbers and underscores" /></label>
    {mode === 'recover' && <label>Recovery code<input value={rec} onChange={e => setRec(e.target.value)} autoComplete="off" autoCapitalize="characters" required /></label>}
    <label>{mode === 'recover' ? 'New password' : 'Password'}<input type="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={8} maxLength={72} /></label>
    {err && <p className="alert" role="alert">{err}</p>}
    <button className="main" disabled={busy}>{busy ? 'One moment' : { join: 'Create account', in: 'Sign in', recover: 'Set new password' }[mode]}</button>
    <p className="note">{mode === 'join' ? 'No email needed. Progress on this device moves into your account.' : mode === 'in' ? <button type="button" className="quiet in" onClick={() => setMode('recover')}>Forgot your password?</button> : 'Use the code you saved when you created the account.'}</p>
  </form>
}

export function Profile() {
  const c = useCloud(), db = useDB(), [msg, setMsg] = useState(''), [sure, setSure] = useState(false), [busy, setBusy] = useState(false)
  if (!hasCloud) return null
  if (!c.name) return <section className="measure"><h2>Account</h2><p>Keep your progress on every device, and learn with friends.</p><SignIn /></section>
  const act = (f: () => Promise<unknown>) => async () => { setBusy(true); setMsg(''); try { await f() } catch (e: any) { setMsg(e.message) } setBusy(false) }
  const n = (['es', 'fr', 'ru'] as Lang[]).filter(l => db.by[l].done.length)
  return <section className="profile"><span className="face" aria-hidden>{c.name[0].toUpperCase()}</span><div><h2>{c.name}</h2>
    <p className="note">{n.length ? n.map(l => `${LANG[l].name}, unit ${db.by[l].unit}`).join('. ') : `Learning ${LANG[db.set.lang].name}`}</p>
    <p className="note"><Lamp c={c.sync === 'offline' ? 'bad' : c.sync === 'busy' ? 'on' : 'ok'} />{c.sync === 'offline' ? 'Not saved to your account yet' : c.sync === 'busy' ? 'Saving' : 'Saved to your account'}</p>
    <div className="controls"><a className="plain" href="#/friends">Friends</a><button className="plain" disabled={busy} onClick={act(c.sync === 'offline' ? () => sync(true) : signOut)}>{c.sync === 'offline' ? 'Try saving again' : 'Sign out'}</button></div>
    <details className="aside"><summary>Delete account</summary><p>This removes your account, your saved progress and your friends from the server. Progress stays on this device.</p><div className="controls"><button className="plain" disabled={busy} onClick={sure ? act(deleteAccount) : () => setSure(true)}>{sure ? 'Delete it for good' : 'Delete account'}</button>{sure && <button className="quiet" onClick={() => setSure(false)}>Keep it</button>}</div></details>
    {msg && <p className="alert" role="alert">{msg}</p>}</div></section>
}

type Row = { username: string; you: boolean; lang: Lang; unit: number; streak: number; lessons: number; today: boolean; cheered: boolean }
type Circle = { board: Row[]; asks: string[]; sent: string[]; cheers: string[] }
function useCircle() {
  const c = useCloud(), [x, setX] = useState<Circle | null>(null), [err, setErr] = useState(''), [thanks, setThanks] = useState<string[]>([])
  const load = () => rpc<Circle>('circle', { today: today() }).then(r => { setX(r); setErr(''); if (r.cheers.length) setThanks(r.cheers) }, e => setErr(e.message))
  useEffect(() => { if (c.name) void load(); else setX(null) }, [c.name, c.at])
  return { x, err, load, thanks, name: c.name }
}
const names = (a: string[]) => (a.length < 2 ? a[0] : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
function Board({ x, cheer }: { x: Circle; cheer: (n: string) => void }) {
  return <ol className="board">{x.board.map((r, i) => <li key={r.username} data-you={r.you || undefined}><span className="n num">{i + 1}</span><span><b>{r.you ? 'You' : r.username}</b><small>{LANG[r.lang].name}, unit {r.unit}{r.streak > 1 && `, ${r.streak}-day streak`}</small></span>
    <span className="num">{r.lessons}<small>{r.lessons === 1 ? 'lesson' : 'lessons'}</small></span>{r.you ? <span /> : <button className="plain" disabled={r.cheered} onClick={() => cheer(r.username)}>{r.cheered ? 'Cheered' : 'Cheer'}</button>}</li>)}</ol>
}
/** On Today, only once there is someone to see. */
export function FriendsToday() {
  const { x, load, thanks } = useCircle()
  if (!x || (x.board.length < 2 && !x.asks.length)) return null
  return <section className="measure"><h2>This week</h2>{thanks.length > 0 && <p>{names(thanks)} cheered you on.</p>}{x.asks.length > 0 && <p><a href="#/friends">{names(x.asks)} {x.asks.length === 1 ? 'wants' : 'want'} to be friends</a></p>}
    {x.board.length > 1 && <Board x={{ ...x, board: x.board.slice(0, 5) }} cheer={n => rpc('cheer', { name: n }).then(load, () => {})} />}</section>
}
export function Friends() {
  const { x, err, load, thanks, name } = useCircle(), [add, setAdd] = useState(() => sessionStorage.getItem(ADD) ?? ''), [msg, setMsg] = useState(''), [edit, setEdit] = useState(false), [link, setLink] = useState('Invite with a link')
  const say: Record<string, string> = { unknown: 'Nobody has that username.', self: 'That’s you.', already: 'You have already asked, or you’re friends.', asked: 'Asked. They’ll show up here once they accept.', friends: 'You’re friends now.', full: 'You have reached 200 friends.' }
  const ask = async (n: string) => { try { setMsg(say[await rpc<string>('befriend', { name: n })]); setAdd(''); sessionStorage.removeItem(ADD); await load() } catch (e: any) { setMsg(e.message) } }
  const drop = (n: string) => rpc('unfriend', { name: n }).then(load, e => setMsg(e.message))
  const url = `${location.origin}/?add=${name}`, share = async () => { if (navigator.share) return void navigator.share({ title: 'Fieldwork', text: 'Learn a language with me, ten minutes at a time.', url }).catch(() => {}); await navigator.clipboard.writeText(url).then(() => setLink('Link copied'), () => setLink(url)) }
  if (!hasCloud) return <><h1>Friends</h1><p>Accounts aren’t available here.</p></>
  if (!name) return <><h1>Friends</h1><p className="lead">{add ? `${add} invited you. ` : ''}Create an account to learn with friends. They see your username, language, unit, streak and lessons this week, and nothing else.</p><SignIn /></>
  return <><h1>Friends</h1>{thanks.length > 0 && <p className="lead">{names(thanks)} cheered you on.</p>}{err && <p className="alert" role="alert">{err}</p>}
    {x && x.asks.length > 0 && <section className="asks">{x.asks.map(n => <div key={n}><b>{n}</b><span className="controls"><button className="main" onClick={() => ask(n)}>Accept</button><button className="plain" onClick={() => drop(n)}>Decline</button></span></div>)}</section>}
    {x && <><Board x={x} cheer={n => rpc('cheer', { name: n }).then(load, e => setMsg(e.message))} /><p className="note">{x.board.length > 1 ? 'Lessons finished since Monday.' : 'Add a friend and you’ll see each other’s lessons each week.'}</p></>}
    <form className="add" onSubmit={e => { e.preventDefault(); void ask(add) }}><label><span className="sr">Friend’s username</span><input value={add} onChange={e => { setAdd(e.target.value); setMsg('') }} placeholder="Username" autoCapitalize="off" autoCorrect="off" spellCheck={false} required /></label><button className="main">Add friend</button></form>
    {msg && <p role="status">{msg}</p>}<div className="controls"><button className="plain" onClick={share}>{link}</button></div>
    {x && (x.board.length > 1 || x.sent.length > 0) && <details className="aside" open={edit} onToggle={e => setEdit(e.currentTarget.open)}><summary>Manage friends</summary><ul className="misses">{[...x.sent.map(n => [n, 'Cancel request']), ...x.board.filter(r => !r.you).map(r => [r.username, 'Remove'])].map(([n, w]) => <li key={n}><span>{n}</span><span><button className="quiet" onClick={() => drop(n)}>{w}</button></span></li>)}</ul></details>}</>
}
