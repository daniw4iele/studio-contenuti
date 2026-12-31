import { useMemo, useState } from 'react'
import { BarChart3, ExternalLink, Plus, Sparkles, TriangleAlert } from 'lucide-react'
import { useStore } from '../lib/store'
import type { Content, MetricheSnapshot, PeriodType, Pubblicazione, PubPlatform } from '../lib/types'
import { CARD_METRICS, PERIOD_LABEL, PLATFORM_LABEL, latestPerPeriod, pick, show } from '../lib/analisi'
import { fmt, timeAgo } from '../lib/utils'

const PERIODS: PeriodType[] = ['ultimi_7_giorni', 'ultimi_28_giorni', 'lifetime']

function PubCard({ p, snaps }: { p: Pubblicazione; snaps: MetricheSnapshot[] }) {
  const { analisiUpdate } = useStore()
  const latest = useMemo(() => latestPerPeriod(snaps), [snaps])
  const any = PERIODS.some(k => latest[k])
  const note = PERIODS.map(k => latest[k]).filter(Boolean).sort((a, b) => b!.collected_at.localeCompare(a!.collected_at))[0]
  return (
    <div className="pub">
      <div className="pub-head">
        <strong>{PLATFORM_LABEL[p.platform]}</strong>
        {p.format && <span className="count">{p.format}</span>}
        {p.published_at && <span className="muted-text small">{fmt(p.published_at, 'd MMM yyyy, HH:mm')}</span>}
        {p.url && <a className="link-btn small" href={p.url} target="_blank" rel="noreferrer"><ExternalLink size={12} /> Apri</a>}
        {p.ai && <span className="muted-text small"><Sparkles size={11} /> abbinata da {p.ai === 'muse' ? 'Muse' : 'Claude'}</span>}
      </div>
      {p.match_status === 'da_verificare' && (
        <div className="pub-warn"><TriangleAlert size={13} /> Abbinamento da verificare: non è sicuro che questo sia il contenuto giusto.
          <button className="link-btn" onClick={() => analisiUpdate('pubblicazioni', p.id, { match_status: 'confermato' })}>Confermo</button></div>
      )}
      {!any ? <div className="muted-text small">Nessun dato raccolto per ora.</div> : (
        <div className="pub-table-wrap"><table className="pub-table">
          <thead><tr><th></th>{PERIODS.map(k => <th key={k}>{PERIOD_LABEL[k]}</th>)}</tr></thead>
          <tbody>
            {CARD_METRICS.map(mt => (
              <tr key={mt.label}>
                <th>{mt.label}</th>
                {PERIODS.map(k => {
                  const v = latest[k] ? pick(latest[k]!.metrics, mt.keys) : null
                  return <td key={k} className={v == null ? 'na' : ''}>{latest[k] ? show(v) : '–'}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {any && <div className="muted-text small">
        {PERIODS.map(k => latest[k]).filter(Boolean).map(s => `${PERIOD_LABEL[s!.period_type]}: raccolto ${timeAgo(s!.collected_at)} da ${s!.source.replace('_', ' ')}, ${s!.timezone}`).join(' · ')}
      </div>}
      {note?.notes && <div className="muse-note"><strong>Nota {note.ai === 'claude' ? 'di Claude' : 'di Muse'}:</strong> {note.notes}</div>}
    </div>
  )
}

export function PubblicazioniSection({ c }: { c: Content }) {
  const { pubblicazioni, snapshots, analisiInsert, user } = useStore()
  const mine = pubblicazioni.filter(p => p.contenuto_id === c.id)
  const [adding, setAdding] = useState(false)
  const [platform, setPlatform] = useState<PubPlatform>((c.platforms[0] as PubPlatform) ?? 'instagram')
  const [url, setUrl] = useState('')
  if (c.status !== 'pubblicato' && mine.length === 0) return null
  const add = async () => {
    const u = url.trim()
    if (u && !/^https?:\/\//i.test(u)) return
    await analisiInsert<Pubblicazione>('pubblicazioni', { contenuto_id: c.id, platform, url: u || null, format: c.format, created_by: user?.id, match_status: 'confermato', notes: '' } as any)
    setAdding(false); setUrl('')
  }
  return (
    <section className="sec">
      <div className="sec-head"><BarChart3 size={15} className="muted-text" /><h4>Dopo la pubblicazione</h4>
        {mine.length > 0 && <span className="count">{mine.length}</span>}
        <button className="link-btn small" onClick={() => setAdding(a => !a)}><Plus size={12} /> Pubblicazione</button>
      </div>
      {adding && (
        <div className="pub-add">
          <select value={platform} onChange={e => setPlatform(e.target.value as PubPlatform)}>
            {(['instagram', 'tiktok', 'youtube', 'linkedin'] as PubPlatform[]).map(p => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
          </select>
          <input placeholder="Link pubblico (https://…)" value={url} onChange={e => setUrl(e.target.value)} />
          <button className="btn btn-primary" onClick={add}>Aggiungi</button>
        </div>
      )}
      {mine.length === 0 && !adding && <div className="muted-text small">Nessuna pubblicazione collegata. Muse può abbinare qui i contenuti usciti su Instagram, TikTok e YouTube.</div>}
      {mine.map(p => <PubCard key={p.id} p={p} snaps={snapshots.filter(s => s.pubblicazione_id === p.id)} />)}
    </section>
  )
}
