import { useEffect, useState } from 'react'
import { canPush, hasCloud, pushing, pushOff, pushOn, useCloud } from './cloud'
import { installed, isIOS } from './install'
import { useDB } from './store'
import { Toggle } from './ui'

/** A repeating calendar event with an alert. It needs no account and no server, and works on iPhone and Mac. */
export function ics(time: string, goal: number, url: string, now = new Date()) {
  const [h, m] = time.split(':').map(Number), two = (n: number) => String(n).padStart(2, '0'), d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() * 60 + now.getMinutes() >= h * 60 + m ? 1 : 0), h, m)
  const local = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}T${two(h)}${two(m)}00`, utc = now.toISOString().replace(/[-:]|\.\d+/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fieldwork//EN', 'BEGIN:VEVENT', 'UID:daily@fieldwork', `DTSTAMP:${utc}`, `DTSTART:${local}`, `DURATION:PT${goal * 10}M`, 'RRULE:FREQ=DAILY', `SUMMARY:Fieldwork, ${goal} ${goal === 1 ? 'lesson' : 'lessons'}`, `URL:${url}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Time for a ten-minute lesson', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
export function Reminder() {
  const { set } = useDB(), c = useCloud(), [t, setT] = useState(set.push || '08:00'), [on, setOn] = useState(!!set.push), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { void pushing().then(setOn) }, [c.name])
  const add = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics(t, set.goal, location.origin)], { type: 'text/calendar' })); a.download = 'fieldwork.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
  const push = async (f: () => Promise<void>) => { setBusy(true); setMsg(''); try { await f() } catch (e: any) { setMsg(e.message) } setOn(await pushing()); setBusy(false) }
  const at = <label className="at"><span className="sr">Time</span><input type="time" value={t} onChange={e => { const v = e.target.value || '08:00'; setT(v); if (on) void push(() => pushOn(v)) }} /></label>
  return <section className="measure"><h2>Reminders</h2>
    {hasCloud && <><Toggle on={on} set={b => { if (!busy && c.name && canPush()) void push(b ? () => pushOn(t) : pushOff) }} note={!c.name ? 'Create an account first.' : !canPush() ? (isIOS && !installed() ? 'On iPhone, add Fieldwork to your Home Screen first, then turn this on there.' : 'This browser can’t receive notifications.') : 'One a day, only if you haven’t met your goal, and news from friends.'}>Notifications</Toggle>{msg && <p className="alert" role="alert">{msg}</p>}</>}
    <div className="controls">{at}<button className="plain" onClick={add}>Add to calendar</button></div><p className="note">{hasCloud && 'A calendar event works without an account. '}To stop a calendar reminder, delete the event.</p></section>
}
