import { useEffect, useRef, useState } from 'react'
import { Lightbulb, X } from 'lucide-react'
import { useStore } from '../lib/store'
import type { Content } from '../lib/types'

const DRAFT_KEY = 'studio-idea-draft'

function loadDraft(): { title: string; body: string } {
  try { return { title: '', body: '', ...JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') } } catch { return { title: '', body: '' } }
}

/** Foglio rapido per segnare un'idea: solo titolo e descrizione, finisce nel Cassetto idee.
 *  Quello che si scrive resta salvato sul dispositivo finché non lo si salva, così chiudere per sbaglio non fa perdere nulla. */
export function QuickIdea({ onClose, onSaved }: { onClose(): void; onSaved(c: Content): void }) {
  const { createContent } = useStore()
  const [title, setTitle] = useState(() => loadDraft().title)
  const [body, setBody] = useState(() => loadDraft().body)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (title || body) localStorage.setItem(DRAFT_KEY, JSON.stringify({ title, body }))
    else localStorage.removeItem(DRAFT_KEY)
  }, [title, body])

  useEffect(() => {
    const el = bodyRef.current
    if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 320) + 'px' }
  }, [body])

  // Su iPhone la tastiera copre i fogli ancorati in basso: alziamo il foglio di quanto la tastiera occupa.
  const [kb, setKb] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const on = () => setKb(Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    on()
    vv.addEventListener('resize', on); vv.addEventListener('scroll', on)
    return () => { vv.removeEventListener('resize', on); vv.removeEventListener('scroll', on) }
  }, [])

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const canSave = !!(title.trim() || body.trim()) && !saving
  const save = async () => {
    if (!canSave) return
    setSaving(true); setErr('')
    try {
      // Il titolo è l'unica cosa che si vede in bacheca: se manca, usiamo l'inizio della descrizione.
      const t = title.trim() || body.trim().split('\n')[0]!.slice(0, 80)
      const c = await createContent({ status: 'idea', title: t, notes: body.trim(), position: Date.now() })
      localStorage.removeItem(DRAFT_KEY)
      onSaved(c)
    } catch (e: any) {
      setErr('Idea non salvata: ' + (e?.message ?? 'errore') + '. Il testo resta qui, riprova.')
      setSaving(false)
    }
  }
  const onKey = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save() } }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="quick" role="dialog" aria-label="Idea al volo" style={{ ['--kb' as any]: kb + 'px' }}>
        <div className="quick-grab" />
        <header className="quick-head">
          <span className="quick-ic"><Lightbulb size={16} /></span>
          <h3>Idea al volo</h3>
          <span className="muted-text small hide-sm">finisce nel Cassetto idee</span>
          <button className="icon-btn ghost" onClick={onClose} aria-label="Chiudi"><X size={18} /></button>
        </header>
        <input className="field boxed quick-title" placeholder="Titolo dell’idea" value={title} autoFocus enterKeyHint="next"
          onChange={e => setTitle(e.target.value)} onKeyDown={e => { onKey(e); if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); bodyRef.current?.focus() } }} />
        <textarea ref={bodyRef} className="field boxed quick-body" rows={4} placeholder="Descrizione: lo spunto, da dove nasce, cosa vuoi dire…"
          value={body} onChange={e => setBody(e.target.value)} onKeyDown={onKey} />
        {err && <div className="quick-err">{err}</div>}
        <footer className="quick-foot">
          <span className="muted-text small hide-sm"><kbd className="kbd-plain">⌘</kbd> <kbd className="kbd-plain">Invio</kbd> per salvare</span>
          <span className="grow" />
          <button className="btn btn-quiet" onClick={onClose}>Annulla</button>
          <button className="btn btn-primary" onClick={save} disabled={!canSave}>{saving ? 'Salvo…' : 'Metti nel cassetto'}</button>
        </footer>
      </div>
    </>
  )
}

export function Toast({ text, action, onAction, onDone }: { text: string; action?: string; onAction?(): void; onDone(): void }) {
  useEffect(() => { const t = window.setTimeout(onDone, 4500); return () => window.clearTimeout(t) }, [onDone, text])
  return (
    <div className="toast" role="status">
      <span>{text}</span>
      {action && <button className="toast-act" onClick={() => { onAction?.(); onDone() }}>{action}</button>}
    </div>
  )
}
