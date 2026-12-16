import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { FileText, Pencil, Plus, Sparkles, Trash2, Check } from 'lucide-react'
import { useStore } from '../lib/store'
import { DOC_AREAS } from '../lib/constants'
import type { Doc } from '../lib/types'
import { cx, timeAgo } from '../lib/utils'

// Piccolo lettore di Markdown: titoli, elenchi, grassetto, codice, paragrafi
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0, m: RegExpExecArray | null, i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    out.push(t.startsWith('**') ? <strong key={i++}>{t.slice(2, -2)}</strong> : <code key={i++}>{t.slice(1, -1)}</code>)
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => {
    const lines = text.replace(/\r/g, '').split('\n')
    const res: ReactNode[] = []
    let k = 0
    for (let i = 0; i < lines.length; ) {
      const l = lines[i]
      if (!l.trim()) { i++; continue }
      const h = l.match(/^(#{1,4})\s+(.*)$/)
      if (h) { const Tag = (`h${Math.min(h[1].length + 1, 5)}`) as 'h2'; res.push(<Tag key={k++}>{inline(h[2])}</Tag>); i++; continue }
      if (/^\s*[-*]\s+/.test(l)) {
        const items: ReactNode[] = []
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) { items.push(<li key={i}>{inline(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>); i++ }
        res.push(<ul key={k++}>{items}</ul>); continue
      }
      if (/^\s*\d+\.\s+/.test(l)) {
        const items: ReactNode[] = []
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(<li key={i}>{inline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>); i++ }
        res.push(<ol key={k++}>{items}</ol>); continue
      }
      const para: string[] = []
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*[-*]\s+|\s*\d+\.\s+)/.test(lines[i])) para.push(lines[i++])
      res.push(<p key={k++}>{inline(para.join(' '))}</p>)
    }
    return res
  }, [text])
  return <div className="md">{blocks}</div>
}

const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pagina'

export function DocsView() {
  const { docs, me, canApprove, saveDoc, createDoc, removeDoc } = useStore()
  const sorted = useMemo(() => [...docs].sort((a, b) => a.position - b.position || a.title.localeCompare(b.title)), [docs])
  const [sel, setSel] = useState<string | null>(null)
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newArea, setNewArea] = useState('contesto')
  const [confirmDel, setConfirmDel] = useState(false)

  useEffect(() => { if (!sel && sorted[0]) setSel(sorted[0].id) }, [sorted, sel])
  const doc: Doc | undefined = sorted.find(d => d.id === sel)
  useEffect(() => { setEdit(false); setConfirmDel(false) }, [sel])

  const myName = (me?.display_name ?? '').toLowerCase()
  const canEdit = !!doc && (canApprove || doc.owner === 'tutti' || doc.owner === myName)
  const claudeOwner = doc?.owner.startsWith('claude')

  const startEdit = () => { if (doc) { setDraft(doc.body); setEdit(true) } }
  const saveEdit = async () => { if (doc) { await saveDoc(doc.id, { body: draft, updated_by: myName || 'app' }); setEdit(false) } }
  const add = async () => {
    if (!newTitle.trim()) return
    const row = await createDoc({ title: newTitle.trim(), slug: slugify(newTitle), area: newArea, owner: myName || 'daniele', updated_by: myName })
    setAdding(false); setNewTitle(''); setSel(row.id)
  }

  return (
    <div className="docs">
      <aside className="docs-list">
        {DOC_AREAS.map(a => {
          const items = sorted.filter(d => d.area === a.id)
          if (!items.length) return null
          return (
            <div key={a.id} className="docs-group">
              <div className="docs-group-title">{a.label}</div>
              {items.map(d => (
                <button key={d.id} className={cx('docs-item', sel === d.id && 'on')} onClick={() => setSel(d.id)}>
                  <FileText size={15} /><span>{d.title}</span>
                  {d.owner.startsWith('claude') && <Sparkles size={12} className="docs-claude" />}
                </button>
              ))}
            </div>
          )
        })}
        {adding ? (
          <div className="docs-new">
            <input className="field" placeholder="Titolo della pagina" value={newTitle} autoFocus onChange={e => setNewTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
            <select className="field" value={newArea} onChange={e => setNewArea(e.target.value)}>{DOC_AREAS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
            <div className="docs-new-row"><button className="btn btn-primary" onClick={add}>Crea</button><button className="btn btn-quiet" onClick={() => setAdding(false)}>Annulla</button></div>
          </div>
        ) : (
          <button className="docs-add" onClick={() => setAdding(true)}><Plus size={15} />Nuova pagina</button>
        )}
      </aside>

      <article className="docs-body">
        {!doc ? <p className="muted-text">Nessuna pagina.</p> : (
          <>
            <header className="docs-head">
              <div>
                <h2>{doc.title}</h2>
                <div className="muted-text small">
                  Scrive: <strong>{doc.owner}</strong>{doc.updated_by && ` · ultima modifica di ${doc.updated_by}`} · {timeAgo(doc.updated_at)}
                </div>
              </div>
              <div className="docs-actions">
                {canEdit && !edit && <button className="btn btn-quiet" onClick={startEdit}><Pencil size={15} />Modifica</button>}
                {edit && <><button className="btn btn-primary" onClick={saveEdit}><Check size={15} />Salva</button><button className="btn btn-quiet" onClick={() => setEdit(false)}>Annulla</button></>}
                {canApprove && !edit && (confirmDel
                  ? <span className="confirm">Eliminare?<button className="btn btn-danger" onClick={() => { removeDoc(doc.id); setSel(null) }}>Elimina</button><button className="btn btn-quiet" onClick={() => setConfirmDel(false)}>No</button></span>
                  : <button className="icon-btn ghost" title="Elimina pagina" onClick={() => setConfirmDel(true)}><Trash2 size={16} /></button>)}
              </div>
            </header>
            {!canEdit && <p className="docs-note">Questa pagina la scrive {doc.owner}: tu puoi solo leggerla.</p>}
            {canEdit && claudeOwner && !edit && <p className="docs-note">Pagina scritta da Claude. Se la modifichi tu, Claude la troverà cambiata alla prossima lettura.</p>}
            {edit
              ? <textarea className="field docs-editor" value={draft} onChange={e => setDraft(e.target.value)} />
              : <Markdown text={doc.body} />}
          </>
        )}
      </article>
    </div>
  )
}
