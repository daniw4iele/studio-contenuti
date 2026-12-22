import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import { RISERVA_FORMAT, RISERVA_PLATFORM, STATUSES } from '../lib/constants'
import { useStore } from '../lib/store'
import type { Content, StatusId } from '../lib/types'
import { ContentCard } from './bits'
import { DnD, Draggable, Droppable } from './dnd'

function sortCards(a: Content, b: Content) {
  if (a.publish_date && b.publish_date) return a.publish_date.localeCompare(b.publish_date)
  if (a.publish_date) return -1
  if (b.publish_date) return 1
  return b.position - a.position
}

export function Board({ items, onOpen, onNew }: { items: Content[]; onOpen(id: string): void; onNew(init: Partial<Content>): void }) {
  const { setStatus } = useStore()
  const byStatus = useMemo(() => {
    const m = Object.fromEntries(STATUSES.map(s => [s.id, [] as Content[]])) as Record<StatusId, Content[]>
    for (const c of items) m[c.status]?.push(c)
    for (const k in m) {
      m[k as StatusId].sort(sortCards)
      // Pubblicato: most recent first, and only the last 30 to keep the board light.
      if (k === 'pubblicato') m[k].reverse()
    }
    return m
  }, [items])

  return (
    <DnD contents={items} onDrop={(id, target) => {
      const c = items.find(x => x.id === id)
      if (c && c.status !== target) setStatus(id, target as StatusId)
    }}>
      <div className="board">
        {STATUSES.map(s => {
          const list = byStatus[s.id]
          const shown = s.id === 'pubblicato' ? list.slice(0, 30) : list
          return (
            <Droppable key={s.id} id={s.id} className="column">
              <div className="col-head" style={{ ['--sc' as any]: s.color }}>
                <span className="sdot" />
                <span className="col-title">{s.label}</span>
                <span className="count">{list.length}</span>
                <button className="icon-btn ghost" title="Nuovo contenuto" onClick={() => onNew(s.id === 'riserva' ? { status: s.id, format: RISERVA_FORMAT, platforms: [RISERVA_PLATFORM] } : { status: s.id })}><Plus size={16} /></button>
              </div>
              <div className="col-body">
                {shown.map(c => (
                  <Draggable key={c.id} id={c.id}><ContentCard c={c} onOpen={() => onOpen(c.id)} /></Draggable>
                ))}
                {list.length === 0 && <div className="col-empty">{s.hint}</div>}
                {list.length > shown.length && <div className="col-empty">Altri {list.length - shown.length} nell’elenco</div>}
              </div>
            </Droppable>
          )
        })}
      </div>
    </DnD>
  )
}
