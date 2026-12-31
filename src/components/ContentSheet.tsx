import { useEffect, useRef, useState } from 'react'
import { X, Trash2, Copy, Check, Send, Sparkles, Users, BadgeCheck, ArrowRight, Link2, TriangleAlert, ExternalLink } from 'lucide-react'
import { backend } from '../lib/backend'
import { AIS, aiById, COMPLIANCE, FORMATS, STATUSES, normFormat, statusById } from '../lib/constants'
import { useStore } from '../lib/store'
import type { Comment, Content } from '../lib/types'
import { cx, fmt, timeAgo, markSeen } from '../lib/utils'
import { Avatar, AiAvatar } from './bits'
import { ComplianceCheck } from './ComplianceCheck'
import { MetricsSection } from './MetricsSection'
import { PubblicazioniSection } from './PubblicazioniSection'

/** Text field that keeps a local draft, saves while typing (debounced) and on blur,
 *  and accepts remote changes only while not being edited. */
function Field({ value, onSave, multiline, className, placeholder, rows, autoFocus }: {
  value: string; onSave(v: string): void; multiline?: boolean; className?: string; placeholder?: string; rows?: number; autoFocus?: boolean
}) {
  const [v, setV] = useState(value)
  const focused = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null)
  useEffect(() => { if (!focused.current) setV(value) }, [value])
  const grow = () => {
    const el = ref.current
    if (el && multiline) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px' }
  }
  useEffect(grow, [v, multiline])
  const change = (nv: string) => {
    setV(nv)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { if (nv !== value) onSave(nv) }, 800)
  }
  const blur = () => {
    focused.current = false
    window.clearTimeout(timer.current)
    if (v !== value) onSave(v)
  }
  const props = {
    ref, value: v, placeholder, className: cx('field', className), autoFocus,
    onFocus: () => { focused.current = true }, onBlur: blur,
    onChange: (e: any) => change(e.target.value),
  }
  return multiline ? <textarea {...props} rows={rows ?? 3} /> : <input {...props} />
}

function Comments({ contentId }: { contentId: string }) {
  const { subscribe, profiles, user } = useStore()
  const [items, setItems] = useState<Comment[]>([])
  const [text, setText] = useState('')
  useEffect(() => {
    backend.select<Comment>('comments', { content_id: contentId }).then(setItems)
    return subscribe(e => {
      if (e.table !== 'comments') return
      if (e.type === 'DELETE') setItems(l => l.filter(x => x.id !== e.oldId))
      else if (e.row.content_id === contentId) setItems(l => [...l.filter(x => x.id !== e.row.id), e.row])
    })
  }, [contentId, subscribe])
  const send = async () => {
    const t = text.trim()
    if (!t) return
    setText('')
    const [row] = await backend.insert<Comment>('comments', [{ content_id: contentId, body: t, author: user?.id }])
    setItems(l => [...l.filter(x => x.id !== row!.id), row!])
  }
  const sorted = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at))
  return (
    <section className="sec">
      <div className="sec-head"><h4>Commenti</h4>{items.length > 0 && <span className="count">{items.length}</span>}</div>
      <div className="comments">
        {sorted.map(c => {
          const a = profiles.find(p => p.id === c.author)
          return (
            <div key={c.id} className="comment">
              {c.author ? <Avatar profile={a} size={26} /> : <AiAvatar ai={c.ai} size={26} />}
              <div className="comment-body">
                <div className="comment-meta"><b>{c.author ? (a?.display_name ?? 'Utente') : (aiById(c.ai) ?? AIS[0]).name}</b><span>{timeAgo(c.created_at)}</span>
                  {(c.author === user?.id || !c.author) && <button className="link-btn" onClick={() => { setItems(l => l.filter(x => x.id !== c.id)); backend.remove('comments', c.id) }}>Elimina</button>}
                </div>
                <div className="comment-text">{c.body}</div>
              </div>
            </div>
          )
        })}
        <div className="comment-new">
          <textarea className="field" rows={1} value={text} placeholder="Scrivi un commento… (Invio per inviare)" onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
          <button className="icon-btn primary" onClick={send} disabled={!text.trim()} aria-label="Invia"><Send size={16} /></button>
        </div>
      </div>
    </section>
  )
}

/** Avviso: il Reel è programmato (o ha una data) ma il video lungo collegato non è ancora pubblicato. */
export function linkWarning(a: Content, b: Content): string | null {
  const [v, r] = normFormat(a.format) === 'Video lungo' && normFormat(b.format) === 'Reel' ? [a, b]
    : normFormat(b.format) === 'Video lungo' && normFormat(a.format) === 'Reel' ? [b, a] : [null, null]
  if (!v || !r || v.status === 'pubblicato') return null
  if (r.status === 'programmato' || r.status === 'pubblicato' || r.publish_date)
    return `Il Reel è programmato${r.publish_date ? ` per il ${fmt(r.publish_date, 'd MMM')}` : ''}, ma il video lungo non è ancora pubblicato (${statusById[v.status].short}${v.publish_date ? `, ${fmt(v.publish_date, 'd MMM')}` : ''}).`
  return null
}

function LinkedContent({ c, save }: { c: Content; save(p: Partial<Content>): void }) {
  const { contents } = useStore()
  const other = c.linked_content_id ? contents.find(x => x.id === c.linked_content_id) : undefined
  const open = (id: string) => { location.hash = location.hash.replace(/\/[^/]*$/, '/' + id) }
  const candidates = contents
    .filter(x => x.id !== c.id && (!x.linked_content_id || x.linked_content_id === c.id))
    .filter(x => { const f = normFormat(c.format); return f === 'Video lungo' ? normFormat(x.format) === 'Reel' : f === 'Reel' ? normFormat(x.format) === 'Video lungo' : true })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  const warn = other ? linkWarning(c, other) : null
  return (
    <>
      {other ? (
        <div className="row linked-row">
          <button className="linked-card" onClick={() => open(other.id)} title="Apri la scheda collegata">
            <Link2 size={14} /><b>{other.title || 'Senza titolo'}</b>
            <span className="muted-text small">{normFormat(other.format) ?? ''} · {statusById[other.status].short}</span>
          </button>
          <button className="link-btn" onClick={() => save({ linked_content_id: null })}>Scollega</button>
        </div>
      ) : (
        <select className="field select" value="" onChange={e => e.target.value && save({ linked_content_id: e.target.value })}>
          <option value="">Nessuno: scegli la scheda da collegare…</option>
          {candidates.map(x => <option key={x.id} value={x.id}>{x.title || 'Senza titolo'} ({normFormat(x.format) ?? '—'})</option>)}
        </select>
      )}
      {warn && <div className="link-warn"><TriangleAlert size={14} />{warn}</div>}
    </>
  )
}

const ORIGINAL_LABEL = 'Video originale'
/** «Link del video originale»: di solito non serve (si carica e si butta), quindi compare solo se c'è o se lo aggiungi. */
function OriginalLink({ c, save }: { c: Content; save(p: Partial<Content>): void }) {
  const current = c.links.find(l => l.label === ORIGINAL_LABEL)?.url ?? ''
  const [adding, setAdding] = useState(false)
  const set = (url: string) => {
    const u = url.trim()
    const others = c.links.filter(l => l.label !== ORIGINAL_LABEL)
    save({ links: u ? [{ label: ORIGINAL_LABEL, url: u }, ...others] : others })
  }
  if (!current && !adding) {
    return <button className="link-btn add-original" onClick={() => setAdding(true)}>+ Aggiungi link del video originale</button>
  }
  const href = /^https?:\/\//i.test(current) ? current : current ? 'https://' + current : ''
  return (
    <section className="sec">
      <div className="sec-head"><h4>Link del video originale</h4></div>
      <div className="row original-row">
        <Field value={current} onSave={set} className="boxed" placeholder="Incolla il link (Drive, ecc.)" autoFocus={adding && !current} />
        {href && <a className="btn btn-primary btn-sm" href={href} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Apri</a>}
      </div>
    </section>
  )
}

export function ContentSheet({ id, onClose, autoFocusTitle }: { id: string; onClose(): void; autoFocusTitle?: boolean }) {
  const { contents, platforms, profiles, updateContent, setStatus, deleteContent, createContent, canApprove } = useStore()
  const c = contents.find(x => x.id === id)
  const [confirmDel, setConfirmDel] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement)?.closest?.('input,textarea')) onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  useEffect(() => setConfirmDel(false), [id])
  useEffect(() => { markSeen(id) }, [id])

  if (!c) return null
  const save = (patch: Partial<Content>) => updateContent(c.id, patch)
  const togglePlatform = (pid: string) =>
    save({ platforms: c.platforms.includes(pid) ? c.platforms.filter(x => x !== pid) : [...c.platforms, pid] })
  const comp = COMPLIANCE.find(x => x.id === c.compliance)!
  const author = profiles.find(p => p.id === c.created_by)
  const fullText = joinText(c.caption, c.hashtags)
  const copyAll = async () => {
    try { await navigator.clipboard.writeText(fullText) } catch {
      const t = document.createElement('textarea'); t.value = fullText; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove()
    }
    setCopied(true); window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="sheet" role="dialog" aria-label="Contenuto">
        <header className="sheet-head">
          <div className="status-steps">
            {STATUSES.map(s => (
              <button key={s.id} className={cx('step', c.status === s.id && 'on')} style={{ ['--sc' as any]: s.color }}
                onClick={() => setStatus(c.id, s.id)} title={s.label}>
                <i /><span>{s.label}</span>
              </button>
            ))}
          </div>
          <div className="sheet-actions">
            <button className="btn btn-primary btn-sm" onClick={copyAll} disabled={!fullText} title="Copia didascalia + hashtag (due righe vuote in mezzo)">
              {copied ? <><Check size={14} /> Copiato</> : <><Copy size={14} /> Copia tutto il testo</>}
            </button>
            <button className="icon-btn ghost" title="Duplica" onClick={async () => {
              const { id: _i, created_at: _c, updated_at: _u, notion_id: _n, created_by: _b, linked_content_id: _l, ...rest } = c
              await createContent({ ...rest, title: c.title + ' (copia)', compliance: 'non_controllata', compliance_checks: {}, linked_content_id: null, approved: false, approved_at: null, approved_by: null, position: Date.now() })
            }}><Copy size={17} /></button>
            {confirmDel ? (
              <span className="confirm">Eliminare?
                <button className="btn btn-danger" onClick={() => { deleteContent(c.id); onClose() }}>Elimina</button>
                <button className="btn btn-quiet" onClick={() => setConfirmDel(false)}>No</button>
              </span>
            ) : (
              <button className="icon-btn ghost" title="Elimina" onClick={() => setConfirmDel(true)}><Trash2 size={17} /></button>
            )}
            <button className="icon-btn" onClick={onClose} aria-label="Chiudi"><X size={18} /></button>
          </div>
        </header>

        <div className="sheet-body">
          <Field value={c.title} onSave={v => save({ title: v })} multiline rows={1} className="title-field" placeholder="Titolo del contenuto" autoFocus={autoFocusTitle} />

          {c.status === 'idea' && (
            <section className="idea-box">
              <div className="sec-head"><h4>L’idea</h4>
                <button className="btn btn-primary btn-sm" onClick={() => save({ status: 'bozza' })} title="Sposta in Bozza: poi scrivi copione e didascalia">
                  Trasforma in bozza<ArrowRight size={14} />
                </button>
              </div>
              <Field value={c.notes} onSave={v => save({ notes: v })} multiline rows={3} className="doc-field" placeholder="Descrivi lo spunto: da dove nasce, cosa vuoi dire…" />
            </section>
          )}

          <section className="sec">
            <div className="sec-head"><h4 className="h-pink">Descrizione / didascalia</h4><span className="owner owner-pink">Alina</span><span className="muted-text small">{fullText.length} caratteri</span></div>
            <Field value={fullText} onSave={v => save(splitText(v))} multiline rows={6} className="doc-field" placeholder="Testo del post o descrizione del video… (gli #hashtag vanno in fondo, dopo due righe vuote)" />
          </section>

          <section className="sec">
            <div className="sec-head"><h4 className="h-blue">Copione</h4><span className="owner owner-blue">Daniele</span><span className="muted-text small">{wordCount(c.script)}</span></div>
            <Field value={c.script} onSave={v => save({ script: v })} multiline rows={6} className="doc-field" placeholder="Scrivi o incolla il copione…" />
          </section>

          {!!c.compliance_checks?.answers && <ComplianceCheck key={c.id} c={c} save={save} />}

          <div className="props">
            <label className="prop-label">Piattaforme</label>
            <div className="prop chips">
              {platforms.map(p => (
                <button key={p.id} className={cx('ptoggle', c.platforms.includes(p.id) && 'on', !p.active && 'paused')}
                  style={{ ['--pc' as any]: p.color }} onClick={() => togglePlatform(p.id)} title={p.active ? '' : 'Piattaforma in pausa'}>
                  {p.name}
                </button>
              ))}
            </div>

            <label className="prop-label">Formato</label>
            <div className="prop">
              <select className="field select" value={c.format ?? ''} onChange={e => save({ format: e.target.value || null })}>
                <option value="">—</option>
                {FORMATS.map(f => <option key={f}>{f}</option>)}
              </select>
            </div>

            <label className="prop-label">Pubblicazione</label>
            <div className="prop row">
              {c.status === 'riserva' ? (
                <span className="muted-text small">In riserva: privato su YouTube, la data si sceglie quando lo programmi.</span>
              ) : (<>
                <input type="date" className="field date" value={c.publish_date ?? ''} onChange={e => save({ publish_date: e.target.value || null })} />
                <input type="time" className="field time" value={c.publish_time ?? ''} onChange={e => save({ publish_time: e.target.value || null })} />
                {c.publish_date && <span className="muted-text small">{fmt(c.publish_date, 'EEEE')}</span>}
              </>)}
            </div>

            <label className="prop-label">Contenuto collegato</label>
            <div className="prop col"><LinkedContent c={c} save={save} /></div>

            <label className="prop-label">Scadenza</label>
            <div className="prop row">
              <input type="date" className="field date" value={c.due_date ?? ''} onChange={e => save({ due_date: e.target.value || null })} />
              <span className="muted-text small">per il prossimo passaggio</span>
            </div>

            <label className="prop-label">Se ne occupa</label>
            <div className="prop chips">
              {profiles.map(p => (
                <button key={p.id} className={cx('person', c.assignee === p.id && 'on')} onClick={() => save({ assignee: c.assignee === p.id ? null : p.id })}>
                  <Avatar profile={p} size={20} />{p.display_name}
                </button>
              ))}
              {profiles.length === 0 && <span className="muted-text small"><Users size={13} /> nessun profilo</span>}
            </div>

            <label className="prop-label">Origine</label>
            <div className="prop">
              <div className="seg small">
                <button className={cx(c.origin === 'noi' && 'on')} onClick={() => save({ origin: 'noi' })}>Noi</button>
                {AIS.map(a => (
                  <button key={a.id} className={cx(c.origin === a.id && 'on')} onClick={() => save({ origin: a.id })}><Sparkles size={12} /> {a.name}</button>
                ))}
              </div>
            </div>

            <label className="prop-label">Approvato da Daniele</label>
            <div className="prop col">
              {canApprove ? (
                <div className="seg small">
                  <button className={cx(!c.approved && 'on')} onClick={() => c.approved && save({ approved: false })}>No</button>
                  <button className={cx(c.approved && 'on', 'seg-yes')} onClick={() => !c.approved && save({ approved: true })}><BadgeCheck size={13} /> Sì</button>
                </div>
              ) : (
                <span className={cx('approval', c.approved && 'yes')}>
                  {c.approved ? <><BadgeCheck size={14} /> Sì{c.approved_at ? `, il ${new Date(c.approved_at).toLocaleDateString('it-IT')}` : ''}</> : 'No: lo decide solo Daniele'}
                </span>
              )}
            </div>

            {(c.compliance === 'dubbio' || c.compliance === 'da_riscrivere' || c.compliance_note) && (
              <>
                <label className="prop-label">Nota di controllo</label>
                <div className="prop col">
                  <div className="doubt">
                    {(c.compliance === 'dubbio' || c.compliance === 'da_riscrivere') && <strong style={{ color: comp.color }}>{comp.label}{c.compliance_note ? ': ' : ''}</strong>}
                    {c.compliance_note}
                    <button className="link-btn" onClick={() => save({ compliance: 'non_controllata', compliance_note: '' })}>Risolto</button>
                  </div>
                </div>
              </>
            )}
          </div>

          <MetricsSection key={'m' + c.id} c={c} />

          <PubblicazioniSection key={'p' + c.id} c={c} />

          <Comments contentId={c.id} />

          <OriginalLink c={c} save={save} />

          {c.status !== 'idea' && <section className="sec">
            <div className="sec-head"><h4>Note</h4></div>
            <Field value={c.notes} onSave={v => save({ notes: v })} multiline rows={2} className="doc-field" placeholder="Appunti liberi, riferimenti, idee per la miniatura…" />
          </section>}

          <footer className="sheet-foot muted-text small">
            Creato {author ? `da ${author.display_name} ` : ''}{timeAgo(c.created_at)} · modificato {timeAgo(c.updated_at)}
          </footer>
        </div>
      </aside>
    </>
  )
}

/** Didascalia e hashtag sono mostrati come un solo testo: gli hashtag stanno in fondo, dopo due righe vuote. */
function joinText(caption: string, hashtags: string) {
  return [caption.trim(), hashtags.trim()].filter(Boolean).join('\n\n\n')
}
function splitText(v: string): Pick<Content, 'caption' | 'hashtags'> {
  const parts = v.replace(/\s+$/, '').split(/\n[ \t]*\n/)
  const last = parts[parts.length - 1].trim()
  if (/^(#\S+\s*)+$/.test(last)) return { caption: parts.slice(0, -1).join('\n\n').trim(), hashtags: last }
  return { caption: v.trim(), hashtags: '' }
}

function wordCount(s: string) {
  const n = s.trim() ? s.trim().split(/\s+/).length : 0
  if (!n) return ''
  const min = Math.max(1, Math.round(n / 150))
  return `${n} parole · ~${min} min`
}
