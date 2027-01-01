import { useState } from 'react'
import { useDB } from './store'

/** A repeating calendar event with an alert. It needs no account and no server, and works on iPhone and Mac. */
export function ics(time: string, goal: number, url: string, now = new Date()) {
  const [h, m] = time.split(':').map(Number), two = (n: number) => String(n).padStart(2, '0'), d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() * 60 + now.getMinutes() >= h * 60 + m ? 1 : 0), h, m)
  const local = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}T${two(h)}${two(m)}00`, utc = now.toISOString().replace(/[-:]|\.\d+/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fieldwork//EN', 'BEGIN:VEVENT', 'UID:daily@fieldwork', `DTSTAMP:${utc}`, `DTSTART:${local}`, `DURATION:PT${goal * 10}M`, 'RRULE:FREQ=DAILY', `SUMMARY:Fieldwork, ${goal} ${goal === 1 ? 'lesson' : 'lessons'}`, `URL:${url}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Time for a ten-minute lesson', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
export function Reminder() {
  const { set } = useDB(), [t, setT] = useState('08:00')
  const add = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics(t, set.goal, location.origin)], { type: 'text/calendar' })); a.download = 'fieldwork.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
  return <section className="measure"><h2>Daily reminder</h2><p>Your calendar can remind you every day at the same time. To stop it, delete the event there.</p>
    <div className="controls"><label className="at"><span className="sr">Time</span><input type="time" value={t} onChange={e => setT(e.target.value || '08:00')} /></label><button className="plain" onClick={add}>Add to calendar</button></div></section>
}
