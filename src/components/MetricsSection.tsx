import { useState } from 'react'
import { BarChart3, Plus, Trash2, Sparkles, RefreshCw } from 'lucide-react'
import { useStore } from '../lib/store'
import type { Content, Metric } from '../lib/types'
import { METRIC_FIELDS, num } from '../lib/metrics'
import { timeAgo } from '../lib/utils'
import { PlatformChip } from './bits'

type Draft = Record<string, string>

export function MetricsSection({ c }: { c: Content }) {
  const { metrics, platforms, addMetric, removeMetric } = useStore()
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>({})
  const [history, setHistory] = useState(false)
  const mine = metrics.filter(m => m.content_id === c.id).sort((a, b) => b.taken_at.localeCompare(a.taken_at))
  if (c.status !== 'pubblicato' && mine.length === 0) return null
  const ps = platforms.filter(p => c.platforms.includes(p.id))

  const start = (pid: string, last?: Metric) => {
    setEditing(pid)
    setDraft(Object.fromEntries(METRIC_FIELDS.map(f => [f.key, last?.[f.key] != null ? String(last[f.key]) : ''])))
  }
  const submit = async () => {
    if (!editing) return
    const row: Partial<Metric> = { content_id: c.id, platform: editing, source: 'manuale', taken_at: new Date().toISOString() }
    let any = false
    for (const f of METRIC_FIELDS) {
      const v = draft[f.key]?.replace(/[.\s]/g, '').replace(',', '.')
      if (v) { const n = Math.round(Number(v)); if (!isNaN(n) && n >= 0) { (row as any)[f.key] = n; any = true } }
    }
    if (any) await addMetric(row)
    setEditing(null)
  }

  return (
    <section className="sec">
      <div className="sec-head"><BarChart3 size={15} className="muted-text" /><h4>Risultati</h4>
        {mine.length > 1 && <button className="link-btn small" onClick={() => setHistory(h => !h)}>{history ? 'Nascondi storico' : `Storico (${mine.length})`}</button>}
      </div>
      {ps.length === 0 && <p className="muted-text small">Scegli almeno una piattaforma per inserire i numeri.</p>}
      <div className="mrows">
        {ps.map(p => {
          const last = mine.find(m => m.platform === p.id)
          return (
            <div key={p.id} className="mrow">
              <div className="mrow-head">
                <PlatformChip p={p} />
                {last ? <span className="muted-text small">{sourceLabel(last)} {timeAgo(last.taken_at)}</span> : <span className="muted-text small">Nessun numero ancora</span>}
                <span className="grow" />
                {editing !== p.id && <button className="btn btn-quiet btn-sm" onClick={() => start(p.id, last)}><Plus size={14} />{last ? 'Aggiorna' : 'Inserisci'}</button>}
              </div>
              {editing === p.id ? (
                <form className="mform" onSubmit={e => { e.preventDefault(); submit() }}>
                  {METRIC_FIELDS.map((f, i) => (
                    <label key={f.key}><span>{f.label}</span>
                      <input inputMode="numeric" autoFocus={i === 0} value={draft[f.key] ?? ''} onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value }))} placeholder="–" />
                    </label>
                  ))}
                  <div className="mform-actions">
                    <button type="submit" className="btn btn-primary btn-sm">Salva</button>
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(null)}>Annulla</button>
                  </div>
                </form>
              ) : last ? (
                <div className="mstats">
                  {METRIC_FIELDS.filter(f => last[f.key] != null).map(f => (
                    <div key={f.key} className="mstat"><b>{num(last[f.key])}</b><span>{f.label}</span></div>
                  ))}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
      {history && (
        <table className="mhist">
          <thead><tr><th>Data</th><th></th>{METRIC_FIELDS.map(f => <th key={f.key}>{f.short}</th>)}<th /></tr></thead>
          <tbody>
            {mine.map(m => (
              <tr key={m.id}>
                <td>{new Date(m.taken_at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</td>
                <td>{platforms.find(p => p.id === m.platform)?.name}</td>
                {METRIC_FIELDS.map(f => <td key={f.key}>{num(m[f.key])}</td>)}
                <td><button className="icon-btn ghost tiny" title="Elimina rilevazione" onClick={() => removeMetric(m.id)}><Trash2 size={13} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function sourceLabel(m: Metric) {
  if (m.source === 'youtube') return <><RefreshCw size={12} style={{ verticalAlign: -2 }} /> da YouTube</>
  if (m.source === 'instagram') return <><RefreshCw size={12} style={{ verticalAlign: -2 }} /> da Instagram</>
  if (m.source === 'claude') return <><Sparkles size={12} style={{ verticalAlign: -2 }} /> da Claude</>
  return 'Inseriti'
}
