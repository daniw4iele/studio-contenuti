import { useMemo, useRef, useState } from 'react'
import { BadgeCheck, ChevronRight, X } from 'lucide-react'
import { backend } from '../lib/backend'
import { COMPLIANCE, aiById } from '../lib/constants'
import { useStore } from '../lib/store'
import type { Content } from '../lib/types'
import { cx, fmt } from '../lib/utils'
import { Empty, StatusPill } from './bits'
import { Toast } from './QuickIdea'

const THRESHOLD = 90

/** Coda personale di Daniele: schede in «Da approvare» non ancora approvate. Destra = approva, sinistra = rimanda in Bozza. */
export function ApprovaView({ onOpen }: { onOpen(id: string): void }) {
  const { contents, platforms, canApprove, updateContent, user } = useStore()
  const [skipped, setSkipped] = useState<string[]>([])
  const [dx, setDx] = useState(0)
  const [drag, setDrag] = useState(false)
  const [note, setNote] = useState('')
  const [toast, setToast] = useState<{ text: string; undo(): void } | null>(null)
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  const queue = useMemo(() => contents
    .filter(c => c.status === 'da_approvare' && !c.approved && !skipped.includes(c.id))
    .sort((a, b) => (a.publish_date ?? '9999').localeCompare(b.publish_date ?? '9999') || a.updated_at.localeCompare(b.updated_at)), [contents, skipped])

  if (!canApprove) return <Empty>Questa pagina è solo per Daniele: è lui l'unico che approva.</Empty>
  const c: Content | undefined = queue[0]

  const approve = (x: Content) => {
    updateContent(x.id, { approved: true })
    setToast({ text: `Approvata: ${x.title || 'Senza titolo'}`, undo: () => updateContent(x.id, { approved: false }) })
  }
  const reject = async (x: Content) => {
    const n = note.trim()
    updateContent(x.id, { status: 'bozza' })
    if (n) await backend.insert('comments', [{ content_id: x.id, body: 'Da rivedere: ' + n, author: user?.id }])
    setToast({ text: `Rimandata in Bozza: ${x.title || 'Senza titolo'}`, undo: () => updateContent(x.id, { status: 'da_approvare' }) })
  }
  const decide = (dir: 'sx' | 'dx') => {
    if (!c) return
    dir === 'dx' ? approve(c) : reject(c)
    setNote(''); setDx(0); setDrag(false)
  }

  const down = (e: React.PointerEvent) => { start.current = { x: e.clientX, y: e.clientY, moved: false }; setDrag(true); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) }
  const move = (e: React.PointerEvent) => {
    const s = start.current; if (!s) return
    const d = e.clientX - s.x
    if (Math.abs(d) > 6) s.moved = true
    setDx(d)
  }
  const up = () => {
    const s = start.current; start.current = null; setDrag(false)
    if (!s || !c) return
    if (dx > THRESHOLD) decide('dx')
    else if (dx < -THRESHOLD) decide('sx')
    else { setDx(0); if (!s.moved) onOpen(c.id) }
  }

  const comp = c ? COMPLIANCE.find(k => k.id === c.compliance) : null
  const ai = c && c.origin !== 'noi' ? aiById(c.origin) : null
  const pnames = c ? platforms.filter(p => c.platforms.includes(p.id)).map(p => p.name).join(', ') : ''

  return (
    <div className="approva">
      <div className="approva-count muted-text">{queue.length === 0 ? 'Niente da approvare' : `${queue.length} da approvare`}{skipped.length > 0 && <button className="link-btn" onClick={() => setSkipped([])}> · Rimetti in coda i saltati ({skipped.length})</button>}</div>
      {!c ? <Empty>Hai finito: non c'è altro da approvare.</Empty> : (
        <>
          <div className="approva-stage">
            <div className={cx('approva-hint hint-sx', dx < -30 && 'on')}><X size={22} /> Rivedere</div>
            <div className={cx('approva-hint hint-dx', dx > 30 && 'on')}><BadgeCheck size={22} /> Approva</div>
            <article className={cx('approva-card', drag && 'dragging', dx > THRESHOLD && 'ok', dx < -THRESHOLD && 'ko')}
              style={{ transform: `translateX(${dx}px) rotate(${dx / 25}deg)`, touchAction: 'pan-y' }}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(false); setDx(0) }}>
              <div className="approva-top"><StatusPill status={c.status} />{ai && <span className="muted-text small">Da {ai.name}</span>}{pnames && <span className="muted-text small">{pnames}{c.format ? ' · ' + c.format : ''}</span>}</div>
              <h2 className="approva-title">{c.title || 'Senza titolo'}</h2>
              {c.publish_date && <div className="muted-text small">Previsto il {fmt(c.publish_date, 'd MMMM yyyy')}{c.publish_time ? ' alle ' + c.publish_time : ''}</div>}
              {comp && <div className="small" style={{ color: comp.color }}>Compliance: {comp.label}{c.compliance_note ? ' — ' + c.compliance_note : ''}</div>}
              {c.script && <><h4>Copione</h4><div className="approva-text">{c.script}</div></>}
              {c.caption && <><h4>Didascalia</h4><div className="approva-text">{c.caption}{c.hashtags ? '\n\n' + c.hashtags : ''}</div></>}
              <button className="link-btn small" onPointerDown={e => e.stopPropagation()} onClick={() => onOpen(c.id)}>Apri la scheda intera <ChevronRight size={12} /></button>
            </article>
          </div>
          <input className="approva-note" placeholder="Se rimandi: cosa cambiare? (facoltativo)" value={note} onChange={e => setNote(e.target.value)} />
          <div className="approva-btns">
            <button className="btn btn-quiet" onClick={() => decide('sx')}><X size={16} /> Da rivedere</button>
            <button className="btn btn-quiet" onClick={() => { setSkipped(s => [...s, c.id]); setDx(0) }}>Salta</button>
            <button className="btn btn-primary" onClick={() => decide('dx')}><BadgeCheck size={16} /> Approva</button>
          </div>
        </>
      )}
      {toast && <Toast text={toast.text} action="Annulla" onAction={toast.undo} onDone={() => setToast(null)} />}
    </div>
  )
}
