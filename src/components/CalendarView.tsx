import { useMemo, useState } from 'react'
import { addDays, addMonths, addWeeks, endOfMonth, endOfWeek, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns'
import { ChevronLeft, ChevronRight, Plus, Inbox } from 'lucide-react'
import { useStore } from '../lib/store'
import type { Content } from '../lib/types'
import { cx, fmt, isoDay } from '../lib/utils'
import { ContentCard } from './bits'
import { DnD, Draggable, Droppable } from './dnd'

type Mode = 'mese' | 'settimana'
const MAX_IN_CELL = 4

export function CalendarView({ items, onOpen, onNew }: { items: Content[]; onOpen(id: string): void; onNew(init: Partial<Content>): void }) {
  const { updateContent } = useStore()
  const [mode, setMode] = useState<Mode>(() => (window.innerWidth < 760 ? 'settimana' : 'mese'))
  const [cursor, setCursor] = useState(new Date())
  const [expanded, setExpanded] = useState<string | null>(null)

  const days = useMemo(() => {
    const start = mode === 'mese' ? startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }) : startOfWeek(cursor, { weekStartsOn: 1 })
    const end = mode === 'mese' ? endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }) : endOfWeek(cursor, { weekStartsOn: 1 })
    const out: Date[] = []
    for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
    return out
  }, [mode, cursor])

  const byDay = useMemo(() => {
    const m = new Map<string, Content[]>()
    for (const c of items) {
      if (!c.publish_date) continue
      const l = m.get(c.publish_date) ?? []
      l.push(c)
      m.set(c.publish_date, l)
    }
    for (const l of m.values()) l.sort((a, b) => (a.publish_time ?? '99').localeCompare(b.publish_time ?? '99'))
    return m
  }, [items])

  const undated = useMemo(
    () => items.filter(c => !c.publish_date && c.status !== 'pubblicato').sort((a, b) => b.position - a.position),
    [items],
  )

  const move = (n: number) => setCursor(c => (mode === 'mese' ? addMonths(c, n) : addWeeks(c, n)))
  const label = mode === 'mese'
    ? fmt(cursor, 'MMMM yyyy')
    : `${fmt(days[0]!, 'd MMM')} – ${fmt(days[days.length - 1]!, 'd MMM yyyy')}`

  return (
    <DnD contents={items} compactOverlay={mode === 'mese'} onDrop={(id, target) => {
      const c = items.find(x => x.id === id)
      if (!c) return
      if (target === 'nodate') { if (c.publish_date) updateContent(id, { publish_date: null }) }
      else if (target.startsWith('day:')) {
        const d = target.slice(4)
        if (c.status === 'riserva') updateContent(id, { status: 'programmato', publish_date: d }) // trascinata sul giorno = programmata
        else if (d !== c.publish_date) updateContent(id, { publish_date: d })
      }
    }}>
      <div className="cal-wrap">
        <div className="cal-main">
          <div className="cal-toolbar">
            <div className="cal-nav">
              <button className="icon-btn" onClick={() => move(-1)} aria-label="Precedente"><ChevronLeft size={18} /></button>
              <button className="btn btn-quiet" onClick={() => setCursor(new Date())}>Oggi</button>
              <button className="icon-btn" onClick={() => move(1)} aria-label="Successivo"><ChevronRight size={18} /></button>
            </div>
            <h2 className="cal-label">{label}</h2>
            <div className="seg">
              <button className={cx(mode === 'mese' && 'on')} onClick={() => setMode('mese')}>Mese</button>
              <button className={cx(mode === 'settimana' && 'on')} onClick={() => setMode('settimana')}>Settimana</button>
            </div>
          </div>

          <div className={cx('cal-grid', mode === 'settimana' && 'cal-week')}>
            {mode === 'mese' && ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map(d => <div key={d} className="cal-dow">{d}</div>)}
            {days.map(d => {
              const key = isoDay(d)
              const list = byDay.get(key) ?? []
              const isOpen = expanded === key
              const shown = mode === 'mese' && !isOpen ? list.slice(0, MAX_IN_CELL) : list
              return (
                <Droppable key={key} id={`day:${key}`}
                  className={cx('cal-cell', mode === 'mese' && !isSameMonth(d, cursor) && 'muted', isToday(d) && 'today')}>
                  <div className="cal-date">
                    <span className="cal-num">{mode === 'settimana' ? fmt(d, 'EEE d') : fmt(d, 'd')}</span>
                    <button className="icon-btn ghost tiny add-day" title="Nuovo contenuto in questo giorno"
                      onClick={() => onNew({ publish_date: key, status: 'idea' })}><Plus size={14} /></button>
                  </div>
                  <div className="cal-items">
                    {shown.map(c => (
                      <Draggable key={c.id} id={c.id}>
                        <ContentCard c={c} compact={mode === 'mese'} onOpen={() => onOpen(c.id)} />
                      </Draggable>
                    ))}
                    {mode === 'mese' && list.length > MAX_IN_CELL && (
                      <button className="more" onClick={() => setExpanded(isOpen ? null : key)}>
                        {isOpen ? 'Mostra meno' : `+${list.length - MAX_IN_CELL} altri`}
                      </button>
                    )}
                  </div>
                </Droppable>
              )
            })}
          </div>
        </div>

        <Droppable id="nodate" className="tray">
          <div className="tray-head"><Inbox size={16} /><span>Senza data</span><span className="count">{undated.length}</span></div>
          <p className="tray-hint">Trascina sul calendario per programmare. Rilascia qui per togliere la data.</p>
          <div className="tray-body">
            {undated.map(c => <Draggable key={c.id} id={c.id}><ContentCard c={c} onOpen={() => onOpen(c.id)} /></Draggable>)}
          </div>
        </Droppable>
      </div>
    </DnD>
  )
}
