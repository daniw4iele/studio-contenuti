import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'

/** Si apre quando una scheda passa da «riserva» a «programmato»: la data è obbligatoria. */
export function ScheduleDialog() {
  const { schedulePrompt: c, confirmSchedule, cancelSchedule } = useStore()
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  useEffect(() => { setDate(''); setTime('') }, [c?.id])
  useEffect(() => {
    if (!c) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cancelSchedule() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [c, cancelSchedule])
  if (!c) return null
  return (
    <>
      <div className="scrim" style={{ zIndex: 60 }} onClick={cancelSchedule} />
      <div className="schedule-dialog" role="dialog" aria-label="Programma il video">
        <h3>Quando lo programmi?</h3>
        <p className="muted-text small">«{c.title || 'Senza titolo'}» esce dalla riserva: serve la data di pubblicazione.</p>
        <div className="schedule-row">
          <input type="date" className="field boxed" value={date} autoFocus onChange={e => setDate(e.target.value)} />
          <input type="time" className="field boxed" value={time} onChange={e => setTime(e.target.value)} />
        </div>
        <div className="schedule-foot">
          <button className="btn btn-quiet" onClick={cancelSchedule}>Annulla</button>
          <button className="btn btn-primary" disabled={!date} onClick={() => confirmSchedule(date, time || null)}>Programma</button>
        </div>
      </div>
    </>
  )
}
