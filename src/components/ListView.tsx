import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Sparkles } from 'lucide-react'
import { aiById, STATUSES } from '../lib/constants'
import { useStore } from '../lib/store'
import type { Content, StatusId } from '../lib/types'
import { cx, fmt, timeAgo } from '../lib/utils'
import { Avatar, Empty, PlatformChip, StatusPill } from './bits'

type SortKey = 'publish_date' | 'title' | 'updated_at' | 'status'
const statusOrder = Object.fromEntries(STATUSES.map((s, i) => [s.id, i]))

export function ListView({ items, onOpen }: { items: Content[]; onOpen(id: string): void }) {
  const { platforms, profiles } = useStore()
  const [statuses, setStatuses] = useState<StatusId[]>([])
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'updated_at', dir: -1 })

  const rows = useMemo(() => {
    const list = statuses.length ? items.filter(c => statuses.includes(c.status)) : items
    const val = (c: Content): string | number => {
      if (sort.key === 'status') return statusOrder[c.status]!
      if (sort.key === 'publish_date') return c.publish_date ?? (sort.dir === 1 ? '9999' : '0000')
      return (c[sort.key] ?? '').toString().toLowerCase()
    }
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b)
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
    })
  }, [items, statuses, sort])

  const toggle = (s: StatusId) => setStatuses(l => (l.includes(s) ? l.filter(x => x !== s) : [...l, s]))
  const head = (key: SortKey, label: string) => (
    <button className={cx('th', sort.key === key && 'th-on')}
      onClick={() => setSort(s => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'title' ? 1 : -1 }))}>
      {label}{sort.key === key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
    </button>
  )

  return (
    <div className="list-wrap">
      <div className="status-filter">
        {STATUSES.map(s => (
          <button key={s.id} className={cx('fchip', statuses.includes(s.id) && 'on')} style={{ ['--sc' as any]: s.color }} onClick={() => toggle(s.id)}>
            <i />{s.label}<span className="fcount">{items.filter(c => c.status === s.id).length}</span>
          </button>
        ))}
        {statuses.length > 0 && <button className="link-btn" onClick={() => setStatuses([])}>Azzera</button>}
      </div>

      <div className="table">
        <div className="tr thead">
          {head('title', 'Titolo')}{head('status', 'Stato')}<span className="th">Piattaforme</span>
          {head('publish_date', 'Pubblicazione')}<span className="th">Persona</span>{head('updated_at', 'Modificato')}
        </div>
        {rows.map(c => (
          <div key={c.id} className="tr" onClick={() => onOpen(c.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && onOpen(c.id)}>
            <span className="td td-title">
              {aiById(c.origin) && <Sparkles size={13} className="ai-ic" style={{ color: aiById(c.origin)!.color }} />}
              <span>{c.title || 'Senza titolo'}</span>
              {c.format && <span className="fmt">{c.format}</span>}
            </span>
            <span className="td"><StatusPill status={c.status} /></span>
            <span className="td chips">{platforms.filter(p => c.platforms.includes(p.id)).map(p => <PlatformChip key={p.id} p={p} />)}</span>
            <span className="td muted-text">{c.publish_date ? fmt(c.publish_date, 'EEE d MMM yyyy') : '—'}</span>
            <span className="td"><Avatar profile={profiles.find(p => p.id === c.assignee)} /></span>
            <span className="td muted-text">{timeAgo(c.updated_at)}</span>
          </div>
        ))}
        {rows.length === 0 && <Empty>Nessun contenuto con questi filtri.</Empty>}
      </div>
    </div>
  )
}
