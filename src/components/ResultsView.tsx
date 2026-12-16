import { useMemo, useState } from 'react'
import { format, parseISO, startOfMonth, subDays, subMonths } from 'date-fns'
import { it } from 'date-fns/locale'
import { useStore } from '../lib/store'
import type { Content } from '../lib/types'
import { compact, interactions, latestByKey, num, pct, totalsFor, type ContentTotals } from '../lib/metrics'
import { cx } from '../lib/utils'
import { PlatformChip, Empty } from './bits'

type Period = '30' | '90' | '365' | 'all'
const PERIODS: { id: Period; label: string }[] = [
  { id: '30', label: '30 giorni' }, { id: '90', label: '90 giorni' }, { id: '365', label: '12 mesi' }, { id: 'all', label: 'Tutto' },
]

export function ResultsView({ items, onOpen, platformFilter }: { items: Content[]; onOpen(id: string): void; platformFilter: string[] }) {
  const { metrics, platforms } = useStore()
  const [period, setPeriod] = useState<Period>(() => (localStorage.getItem('studio-period') as Period) || '90')
  const choose = (p: Period) => { setPeriod(p); localStorage.setItem('studio-period', p) }
  const latest = useMemo(() => latestByKey(metrics), [metrics])

  const rows = useMemo(() => {
    const today = new Date()
    const from = period === 'all' ? null : format(subDays(today, Number(period)), 'yyyy-MM-dd')
    return items
      .filter(c => c.status === 'pubblicato' && c.publish_date && (!from || c.publish_date >= from))
      .map(c => ({ c, t: totalsFor(c, latest, platformFilter) }))
      .sort((a, b) => (b.c.publish_date ?? '').localeCompare(a.c.publish_date ?? ''))
  }, [items, latest, period, platformFilter])

  const withNums = rows.filter(r => r.t.has)
  const missing = rows.filter(r => !r.t.has)
  const views = withNums.reduce((s, r) => s + r.t.views, 0)
  const inter = withNums.reduce((s, r) => s + interactions(r.t), 0)
  const viewsWithInter = withNums.filter(r => r.t.views > 0).reduce((s, r) => s + r.t.views, 0)

  // Visualizzazioni per mese di pubblicazione
  const months = useMemo(() => {
    const n = period === '30' ? 2 : period === '90' ? 4 : period === '365' ? 12 : Math.min(24, monthsSpan(withNums.map(r => r.c.publish_date!)))
    const end = startOfMonth(new Date())
    const list = Array.from({ length: n }, (_, i) => subMonths(end, n - 1 - i)).map(d => ({ key: format(d, 'yyyy-MM'), label: format(d, n > 12 ? 'MMM yy' : 'MMM', { locale: it }), long: format(d, 'MMMM yyyy', { locale: it }), views: 0, count: 0 }))
    for (const r of withNums) {
      const m = list.find(x => x.key === r.c.publish_date!.slice(0, 7))
      if (m) { m.views += r.t.views; m.count++ }
    }
    return list
  }, [withNums, period])

  // Media per formato
  const formats = useMemo(() => {
    const g = new Map<string, { views: number; n: number }>()
    for (const r of withNums) {
      const k = r.c.format || 'Senza formato'
      const x = g.get(k) ?? { views: 0, n: 0 }
      x.views += r.t.views; x.n++
      g.set(k, x)
    }
    return [...g.entries()].map(([k, v]) => ({ k, avg: Math.round(v.views / v.n), n: v.n })).sort((a, b) => b.avg - a.avg)
  }, [withNums])

  const top = [...withNums].sort((a, b) => b.t.views - a.t.views).slice(0, 10)

  return (
    <div className="results">
      <div className="results-bar">
        <div className="seg small">
          {PERIODS.map(p => <button key={p.id} className={cx(period === p.id && 'on')} onClick={() => choose(p.id)}>{p.label}</button>)}
        </div>
        <span className="muted-text small">Contenuti pubblicati nel periodo, con l’ultima rilevazione di ciascuno.</span>
      </div>

      {rows.length === 0 ? <Empty>Nessun contenuto pubblicato nel periodo. Prova un periodo più lungo o togli i filtri.</Empty> : <>
        <div className="kpis">
          <Kpi label="Pubblicati" value={num(rows.length)} sub={`${withNums.length} con i numeri`} />
          <Kpi label="Visualizzazioni" value={compact(views)} sub="somma dell’ultima rilevazione" />
          <Kpi label="Media per contenuto" value={withNums.length ? compact(Math.round(views / withNums.length)) : '–'} sub="visualizzazioni" />
          <Kpi label="Interazioni" value={viewsWithInter ? pct(inter / viewsWithInter) : '–'} sub="mi piace, commenti, condivisioni, salvataggi su visualizzazioni" />
        </div>

        <div className="rgrid">
          <div className="rcard">
            <h3>Visualizzazioni per mese di pubblicazione</h3>
            <MonthBars data={months} />
          </div>
          <div className="rcard">
            <h3>Media visualizzazioni per formato</h3>
            {formats.length ? (
              <div className="hbars">
                {formats.map(f => (
                  <div key={f.k} className="hbar" title={`${f.k}: ${num(f.avg)} di media su ${f.n} contenuti`}>
                    <span className="hbar-l">{f.k}</span>
                    <span className="hbar-track"><i style={{ width: `${Math.max(2, (f.avg / formats[0].avg) * 100)}%` }} /></span>
                    <span className="hbar-v">{compact(f.avg)}<small> · {f.n}</small></span>
                  </div>
                ))}
              </div>
            ) : <p className="muted-text small">Ancora nessun numero inserito.</p>}
          </div>
        </div>

        {top.length > 0 && (
          <div className="rcard">
            <h3>I più visti</h3>
            <table className="rtable">
              <thead><tr><th>Contenuto</th><th className="hide-sm">Pubblicato</th><th className="num">Visual.</th><th className="num hide-sm">Mi piace</th><th className="num hide-sm">Commenti</th><th className="num">Interaz.</th></tr></thead>
              <tbody>
                {top.map(({ c, t }) => (
                  <tr key={c.id} onClick={() => onOpen(c.id)}>
                    <td><div className="rt-title">{c.title}</div><div className="chips">{platforms.filter(p => t.latest.some(m => m.platform === p.id)).map(p => <PlatformChip key={p.id} p={p} small />)}{c.format && <span className="fmt">{c.format}</span>}</div></td>
                    <td className="hide-sm muted-text">{format(parseISO(c.publish_date!), 'd MMM yyyy', { locale: it })}</td>
                    <td className="num"><b>{num(t.views)}</b></td>
                    <td className="num hide-sm">{num(t.likes)}</td>
                    <td className="num hide-sm">{num(t.comments)}</td>
                    <td className="num">{rate(t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {missing.length > 0 && (
          <div className="rcard">
            <h3>Senza numeri <span className="count">{missing.length}</span></h3>
            <p className="muted-text small" style={{ marginTop: -4 }}>Aprite un contenuto e toccate «Inserisci» nella sezione Risultati.</p>
            <div className="missing">
              {missing.slice(0, 30).map(({ c }) => (
                <button key={c.id} className="missing-item" onClick={() => onOpen(c.id)}>
                  <span className="chips">{platforms.filter(p => c.platforms.includes(p.id)).map(p => <PlatformChip key={p.id} p={p} small />)}</span>
                  <span className="rt-title">{c.title}</span>
                  <span className="muted-text small">{format(parseISO(c.publish_date!), 'd MMM', { locale: it })}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </>}
    </div>
  )
}

function rate(t: ContentTotals) { return t.views ? pct(interactions(t) / t.views) : '–' }

function monthsSpan(dates: string[]) {
  if (!dates.length) return 6
  const min = dates.reduce((a, b) => (a < b ? a : b))
  const d = parseISO(min), now = new Date()
  return (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth() + 1
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return <div className="kpi"><span className="kpi-l">{label}</span><b className="kpi-v">{value}</b><span className="kpi-s">{sub}</span></div>
}

function MonthBars({ data }: { data: { key: string; label: string; long: string; views: number; count: number }[] }) {
  const [hover, setHover] = useState<string | null>(null)
  const max = Math.max(1, ...data.map(d => d.views))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1]
  const h = hover ? data.find(d => d.key === hover) : null
  return (
    <div className="mbars">
      <div className="mbars-plot">
        <div className="mbars-grid">{[...ticks].reverse().map(t => <div key={t}><span>{compact(t)}</span></div>)}</div>
        <div className="mbars-cols">
          {data.map(d => (
            <div key={d.key} className={cx('mbar', hover === d.key && 'on')} onMouseEnter={() => setHover(d.key)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === d.key ? null : d.key)}>
              <div className="mbar-fill" style={{ height: `${(d.views / top) * 100}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div className="mbars-x">{data.map(d => <span key={d.key}>{d.label}</span>)}</div>
      <div className="mbars-tip">{h ? <><b>{h.long}</b>: {num(h.views)} visualizzazioni da {h.count} {h.count === 1 ? 'contenuto' : 'contenuti'}</> : <span className="muted-text">Passa sopra o tocca una barra per i dettagli</span>}</div>
    </div>
  )
}

function niceTicks(max: number) {
  const step0 = max / 4
  const mag = Math.pow(10, Math.floor(Math.log10(step0)))
  const step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= step0)!
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}
