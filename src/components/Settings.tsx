import { useState } from 'react'
import { LogOut, Upload } from 'lucide-react'
import { backend } from '../lib/backend'
import { useStore } from '../lib/store'
import type { Content } from '../lib/types'
import { cx } from '../lib/utils'

const COLORS = ['#0090FF', '#D6409F', '#30A46C', '#E5A000', '#8E4EC6', '#E5484D', '#12A594', '#1C1C1F']

export function Settings() {
  const { me, user, platforms, updatePlatform, updateProfile, contents, reload } = useStore()
  const [name, setName] = useState(me?.display_name ?? '')
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [pwMsg, setPwMsg] = useState<string | null>(null)
  const changePw = async () => {
    if (pw.length < 8) { setPwMsg('Almeno 8 caratteri.'); return }
    try { await backend.changePassword(pw); setPw(''); setPwMsg('Password aggiornata.') }
    catch (e: any) { setPwMsg('Non riuscito: ' + e.message) }
  }

  const importFile = async (f: File) => {
    try {
      const rows: Partial<Content>[] = JSON.parse(await f.text())
      const existing = new Set(contents.map(c => c.notion_id).filter(Boolean))
      const fresh = rows.filter(r => !r.notion_id || !existing.has(r.notion_id))
      for (let i = 0; i < fresh.length; i += 50) {
        setImportMsg(`Importazione… ${i}/${fresh.length}`)
        await backend.insert('contents', fresh.slice(i, i + 50))
      }
      setImportMsg(`Importati ${fresh.length} contenuti (${rows.length - fresh.length} già presenti, saltati).`)
      reload()
    } catch (e: any) {
      setImportMsg('Import non riuscito: ' + (e?.message ?? e))
    }
  }

  return (
    <div className="settings">
      <section className="panel">
        <h3>Profilo</h3>
        <p className="muted-text small">{user?.email}</p>
        {me ? (
          <>
            <label className="lbl">Nome visualizzato
              <input className="field boxed" value={name} onChange={e => setName(e.target.value)} onBlur={() => name !== me.display_name && updateProfile(me.id, { display_name: name })} />
            </label>
            <div className="lbl">Colore</div>
            <div className="swatches">
              {COLORS.map(c => <button key={c} className={cx('swatch', me.color === c && 'on')} style={{ background: c }} onClick={() => updateProfile(me.id, { color: c })} aria-label={c} />)}
            </div>
          </>
        ) : <p className="muted-text small">Profilo non trovato.</p>}
        <div className="lbl">Nuova password</div>
        <div className="link-new">
          <input className="field boxed" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Almeno 8 caratteri" />
          <button className="btn btn-quiet" onClick={changePw} disabled={!pw}>Cambia</button>
        </div>
        {pwMsg && <p className="small">{pwMsg}</p>}
      </section>

      <section className="panel">
        <h3>Piattaforme</h3>
        <p className="muted-text small">Le piattaforme in pausa restano nei contenuti ma non vengono proposte nei filtri.</p>
        {platforms.map(p => (
          <div key={p.id} className="plat-row">
            <span className="pdot" style={{ background: p.color }} />
            <span className="grow">{p.name}</span>
            <span className="muted-text small">{p.active ? 'Attiva' : 'In pausa'}</span>
            <button className={cx('switch', p.active && 'on')} onClick={() => updatePlatform(p.id, { active: !p.active })} aria-label={`Attiva ${p.name}`}><i /></button>
          </div>
        ))}
      </section>

      <section className="panel">
        <h3>Importa contenuti</h3>
        <p className="muted-text small">Carica un file JSON preparato da Claude (ad esempio l’export da Notion). I contenuti già importati vengono saltati.</p>
        <label className="btn btn-quiet file-btn"><Upload size={15} />Scegli file JSON
          <input type="file" accept="application/json,.json" hidden onChange={e => e.target.files?.[0] && importFile(e.target.files[0])} />
        </label>
        {importMsg && <p className="small">{importMsg}</p>}
      </section>

      <section className="panel">
        <h3>Installa sull’iPhone</h3>
        <p className="muted-text small">Apri questa pagina in Safari, tocca Condividi e poi «Aggiungi alla schermata Home». Sul Mac, in Safari: File › Aggiungi al Dock.</p>
      </section>

      <button className="btn btn-quiet" onClick={() => backend.signOut()}><LogOut size={15} />Esci</button>
      {backend.mode === 'demo' && <p className="muted-text small">Modalità prova: i dati sono salvati solo in questo browser.</p>}
    </div>
  )
}
