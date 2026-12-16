import { useState } from 'react'
import { backend } from '../lib/backend'
import { Logo } from './Logo'

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr(null)
    try { await backend.signIn(email.trim(), password) } catch (x: any) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <Logo size={44} />
        <h1>Studio Contenuti</h1>
        <p className="muted-text">Idee, copioni e calendario dei vostri canali.</p>
        <label>Email<input className="field boxed" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>Password<input className="field boxed" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required={backend.mode === 'supabase'} /></label>
        {err && <div className="err">{err}</div>}
        <button className="btn btn-primary wide" disabled={busy}>{busy ? 'Accesso…' : 'Entra'}</button>
        {backend.mode === 'demo' && <p className="muted-text small center">Modalità prova: i dati restano solo su questo dispositivo. Qualsiasi email va bene.</p>}
      </form>
    </div>
  )
}
