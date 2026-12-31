import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BadgeCheck, Plus, Sparkles } from 'lucide-react'
import { backend } from '../lib/backend'
import { useStore } from '../lib/store'
import type { PubPlatform, Report, ReportStatus } from '../lib/types'
import { AUTHOR_LABEL, PERIOD_LABEL, PLATFORM_LABEL, REPORT_STATUS, VIEWS_DEFINITION, latestPerPeriod, median, pick, show, viewsOf } from '../lib/analisi'
import { cx, fmt, timeAgo } from '../lib/utils'
import { Empty } from './bits'

const PLATFORMS: PubPlatform[] = ['instagram', 'tiktok', 'youtube']

/** Casella che cresce con il testo: si legge tutto senza scorrere dentro la casella. */
function Grow({ value, onSave, className, placeholder, readOnly, minRows = 1 }: { value: string; onSave(v: string): void; className?: string; placeholder?: string; readOnly?: boolean; minRows?: number }) {
  const [v, setV] = useState(value)
  const ref = useRef<HTMLTextAreaElement>(null)
  const editing = useRef(false)
  useEffect(() => { if (!editing.current) setV(value) }, [value])
  const fit = () => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px' } }
  useLayoutEffect(fit, [v])
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit) }, [])
  return <textarea ref={ref} className={className} rows={minRows} placeholder={placeholder} value={v} readOnly={readOnly}
    onFocus={() => { editing.current = true }}
    onChange={e => setV(e.target.value)}
    onBlur={() => { editing.current = false; if (v !== value) onSave(v) }} />
}

function Text({ value, onSave, rows = 3, placeholder, readOnly }: { value: string; onSave(v: string): void; rows?: number; placeholder?: string; readOnly?: boolean }) {
  if (readOnly) return <div className="report-text">{value || <span className="muted-text">–</span>}</div>
  return <Grow className="doc-field report-field" value={value} onSave={onSave} placeholder={placeholder} minRows={Math.min(rows, 2)} />
}

function ReportDetail({ id, onBack }: { id: string; onBack(): void }) {
  const { reports, reportComments, profiles, user, canApprove, analisiUpdate } = useStore()
  const [text, setText] = useState('')
  const r = reports.find(x => x.id === id)
  if (!r) return <Empty>Report non trovato.</Empty>
  const save = (patch: Partial<Report>) => analisiUpdate<Report>('report_analisi', r.id, patch)
  const locked = r.status === 'approvato' && !canApprove
  const comments = reportComments.filter(c => c.report_id === r.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const send = async () => {
    const t = text.trim(); if (!t) return
    setText('')
    await backend.insert('report_commenti', [{ report_id: r.id, body: t, author: user?.id }])
  }
  const tables = (r.data as any)?.tabelle as { titolo?: string; colonne?: string[]; righe?: (string | number | null)[][] }[] | undefined
  const sections: { key: 'osservazioni' | 'ipotesi' | 'conclusions' | 'recommendations' | 'limits'; label: string; hint?: string }[] = [
    { key: 'osservazioni', label: 'Dato osservato', hint: 'Cosa dicono i numeri, con fonte e periodo' },
    { key: 'ipotesi', label: 'Ipotesi', hint: 'Spiegazioni possibili, non ancora verificate' },
    { key: 'conclusions', label: 'Conclusioni' },
    { key: 'recommendations', label: 'Raccomandazioni e prossime azioni', hint: 'Proposte: non diventano schede da sole' },
    { key: 'limits', label: 'Limiti dei dati e metriche non disponibili' },
  ]
  return (
    <div className="report">
      <button className="link-btn" onClick={onBack}><ArrowLeft size={14} /> Tutti i report</button>
      <Grow className="report-title" value={r.title} readOnly={locked} onSave={v => v.trim() && save({ title: v })} />
      <div className="report-meta">
        <span className={cx('rstatus', 'rs-' + r.status)}>{REPORT_STATUS[r.status]}</span>
        <span className="muted-text small">{r.author === 'muse' || r.author === 'claude' ? <Sparkles size={11} /> : null} {AUTHOR_LABEL[r.author]}</span>
        {r.period_start && r.period_end && <span className="muted-text small">{fmt(r.period_start, 'd MMM')} – {fmt(r.period_end, 'd MMM yyyy')}</span>}
        <span className="muted-text small">{r.platforms.map(p => PLATFORM_LABEL[p] ?? p).join(', ')}</span>
        <span className="muted-text small">Creato {timeAgo(r.created_at)} · aggiornato {timeAgo(r.updated_at)}</span>
      </div>
      <div className="report-actions">
        <select value={r.status} onChange={e => save({ status: e.target.value as ReportStatus })} disabled={locked}>
          {(Object.keys(REPORT_STATUS) as ReportStatus[]).map(s => <option key={s} value={s} disabled={s === 'approvato' && !canApprove}>{REPORT_STATUS[s]}{s === 'approvato' && !canApprove ? ' (solo Daniele)' : ''}</option>)}
        </select>
        {canApprove && r.status !== 'approvato' && <button className="btn btn-primary" onClick={() => save({ status: 'approvato' })}><BadgeCheck size={15} /> Approva</button>}
        {r.status === 'approvato' && r.approved_at && <span className="muted-text small"><BadgeCheck size={13} /> Approvato da {profiles.find(p => p.id === r.approved_by)?.display_name ?? 'Daniele'} {timeAgo(r.approved_at)}</span>}
      </div>
      <section className="sec"><div className="sec-head"><h4>Sintesi</h4></div><Text value={r.summary} onSave={v => save({ summary: v })} readOnly={locked} /></section>
      {tables?.map((t, i) => (
        <section className="sec" key={i}>
          <div className="sec-head"><h4>{t.titolo ?? 'Tabella'}</h4></div>
          <div className="pub-table-wrap"><table className="pub-table">
            {t.colonne && <thead><tr>{t.colonne.map((c, j) => <th key={j}>{c}</th>)}</tr></thead>}
            <tbody>{t.righe?.map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k} className={cell == null ? 'na' : ''}>{cell == null ? 'non disponibile' : String(cell)}</td>)}</tr>)}</tbody>
          </table></div>
        </section>
      ))}
      {sections.map(s => (
        <section className="sec" key={s.key}>
          <div className="sec-head"><h4>{s.label}</h4>{s.hint && <span className="muted-text small">{s.hint}</span>}</div>
          <Text value={r[s.key]} onSave={v => save({ [s.key]: v } as Partial<Report>)} readOnly={locked} />
        </section>
      ))}
      <section className="sec">
        <div className="sec-head"><h4>Commenti</h4>{comments.length > 0 && <span className="count">{comments.length}</span>}</div>
        {comments.map(c => (
          <div key={c.id} className="report-comment">
            <strong>{c.ai ? (c.ai === 'muse' ? 'Muse' : 'Claude') : c.author ? profiles.find(p => p.id === c.author)?.display_name ?? '…' : 'Claude'}</strong>
            <span className="muted-text small"> {timeAgo(c.created_at)}</span>
            <div>{c.body}</div>
          </div>
        ))}
        <div className="pub-add"><input placeholder="Scrivi un commento…" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && send()} /><button className="btn btn-primary" onClick={send}>Invia</button></div>
      </section>
    </div>
  )
}

function ReportList({ onOpen }: { onOpen(id: string): void }) {
  const { reports, me, analisiInsert } = useStore()
  const [status, setStatus] = useState<ReportStatus | 'tutti'>('tutti')
  const list = [...reports].filter(r => status === 'tutti' || r.status === status).sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const create = async () => {
    const author = me?.display_name?.toLowerCase().startsWith('alina') ? 'alina' : 'daniele'
    const r = await analisiInsert<Report>('report_analisi', { title: 'Nuovo report', author, status: 'bozza', period_type: 'personalizzato', platforms: [], summary: '', data: {}, osservazioni: '', ipotesi: '', conclusions: '', recommendations: '', limits: '' } as any)
    onOpen(r.id)
  }
  return (
    <div>
      <div className="report-actions">
        {(['tutti', 'bozza', 'da_revisionare', 'approvato', 'archiviato'] as const).map(s => (
          <button key={s} className={cx('ptoggle', status === s && 'on')} onClick={() => setStatus(s)}>{s === 'tutti' ? 'Tutti' : REPORT_STATUS[s]}</button>
        ))}
        <button className="btn btn-quiet" onClick={create}><Plus size={14} /> Nuovo report</button>
      </div>
      {list.length === 0 ? <Empty>Nessun report ancora. Muse può proporne uno in bozza dopo il tuo ok.</Empty> : (
        <div className="report-list">
          {list.map(r => (
            <button key={r.id} className="report-row" onClick={() => onOpen(r.id)}>
              <span className="report-row-title">{r.title}</span>
              <span className={cx('rstatus', 'rs-' + r.status)}>{REPORT_STATUS[r.status]}</span>
              <span className="muted-text small">{AUTHOR_LABEL[r.author]} · {PERIOD_LABEL[r.period_type as keyof typeof PERIOD_LABEL] ?? r.period_type} · {r.platforms.map(p => PLATFORM_LABEL[p] ?? p).join(', ') || '–'}</span>
              <span className="muted-text small">{timeAgo(r.updated_at)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Riepilogo per piattaforma: mai un totale unico, perché le «views» hanno definizioni diverse. */
function Panorama() {
  const { pubblicazioni, snapshots, accountSnapshots, contents } = useStore()
  const rows = useMemo(() => pubblicazioni.map(p => {
    const l = latestPerPeriod(snapshots.filter(s => s.pubblicazione_id === p.id))
    return { p, c: contents.find(c => c.id === p.contenuto_id), s: l.ultimi_28_giorni ?? l.lifetime ?? null }
  }), [pubblicazioni, snapshots, contents])
  if (!pubblicazioni.length) return <Empty>Nessuna pubblicazione collegata ancora. Quando Muse abbina le schede ai contenuti usciti, qui trovi il confronto per piattaforma.</Empty>
  return (
    <div>
      <div className="pub-warn">Le views di Instagram, TikTok e YouTube hanno definizioni diverse: qui sono tenute separate e non vengono sommate.</div>
      {PLATFORMS.map(pl => {
        const mine = rows.filter(r => r.p.platform === pl)
        if (!mine.length) return null
        const acc = accountSnapshots.filter(a => a.platform === pl).sort((a, b) => b.collected_at.localeCompare(a.collected_at))[0]
        const byFormat = new Map<string, number[]>()
        for (const r of mine) { const v = r.s ? viewsOf(r.s.metrics) : null; if (v != null) byFormat.set(r.p.format ?? 'Senza formato', [...(byFormat.get(r.p.format ?? 'Senza formato') ?? []), v]) }
        return (
          <section className="sec" key={pl}>
            <div className="sec-head"><h4>{PLATFORM_LABEL[pl]}</h4><span className="muted-text small">{VIEWS_DEFINITION[pl]}</span></div>
            {acc && <div className="muted-text small">Canale ({PERIOD_LABEL[acc.period_type]}, raccolto {timeAgo(acc.collected_at)}): follower/iscritti {show(pick(acc.metrics, ['followers_total']))} · netti {show(pick(acc.metrics, ['followers_net', 'net_followers']))} · views {show(pick(acc.metrics, ['views', 'video_views']))} · visite profilo {show(pick(acc.metrics, ['profile_visits', 'profile_views']))} · click link {show(pick(acc.metrics, ['link_clicks']))}</div>}
            <div className="pub-table-wrap"><table className="pub-table">
              <thead><tr><th>Contenuto</th><th>Formato</th><th>Periodo</th><th>Views</th><th>Salvataggi</th><th>Condivisioni</th><th>Visite profilo</th><th>Click</th></tr></thead>
              <tbody>{mine.map(({ p, c, s }) => (
                <tr key={p.id} className="clickable" onClick={() => c && (location.hash = `/bacheca/${c.id}`)}>
                  <th>{c?.title ?? '…'}{p.match_status === 'da_verificare' && ' ⚠'}</th><td>{p.format ?? '–'}</td>
                  <td>{s ? PERIOD_LABEL[s.period_type] : '–'}</td>
                  <td className={s && viewsOf(s.metrics) == null ? 'na' : ''}>{s ? show(viewsOf(s.metrics)) : '–'}</td>
                  {[['saves', 'favorites'], ['shares'], ['profile_visits', 'profile_views'], ['link_clicks', 'bio_link_taps']].map((k, i) => <td key={i} className={s && pick(s.metrics, k) == null ? 'na' : ''}>{s ? show(pick(s.metrics, k)) : '–'}</td>)}
                </tr>))}</tbody>
            </table></div>
            {byFormat.size > 0 && <div className="muted-text small">Mediana views per formato: {[...byFormat].map(([f, v]) => `${f} ${show(median(v))} (${v.length})`).join(' · ')}</div>}
          </section>
        )
      })}
    </div>
  )
}

export function AnalisiView({ open, onNavigate }: { open: string | null; onNavigate(id: string | null): void }) {
  const [tab, setTab] = useState<'report' | 'panorama'>('report')
  const { reports } = useStore()
  const isReport = open && reports.some(r => r.id === open)
  return (
    <div className="analisi">
      {isReport ? <ReportDetail id={open!} onBack={() => onNavigate(null)} /> : (
        <>
          <div className="report-actions">
            <button className={cx('ptoggle', tab === 'report' && 'on')} onClick={() => setTab('report')}>Report</button>
            <button className={cx('ptoggle', tab === 'panorama' && 'on')} onClick={() => setTab('panorama')}>Contenuti per piattaforma</button>
          </div>
          {tab === 'report' ? <ReportList onOpen={onNavigate} /> : <Panorama />}
        </>
      )}
    </div>
  )
}
