import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AppUser, ChangeEvent, TableName } from './types'
import { DEFAULT_PLATFORMS } from './constants'

/**
 * Small data layer with two implementations:
 *  - Supabase (real use): auth, Postgres, realtime
 *  - Demo (no env vars): localStorage + BroadcastChannel, for local previews
 */
export interface Backend {
  mode: 'supabase' | 'demo'
  getUser(): Promise<AppUser | null>
  onAuth(cb: (u: AppUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  changePassword(pw: string): Promise<void>
  select<T>(table: TableName, filter?: Record<string, string>): Promise<T[]>
  insert<T>(table: TableName, rows: Partial<T>[]): Promise<T[]>
  update<T>(table: TableName, id: string, patch: Partial<T>): Promise<T>
  remove(table: TableName, id: string): Promise<void>
  subscribe(cb: (e: ChangeEvent) => void): () => void
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

const TABLES: TableName[] = ['contents', 'platforms', 'profiles', 'checklist_items', 'comments', 'metrics', 'docs', 'pubblicazioni', 'metriche_snapshot', 'account_snapshot', 'report_analisi', 'report_commenti']

function supabaseBackend(sb: SupabaseClient): Backend {
  const toUser = (u: any): AppUser | null => (u ? { id: u.id, email: u.email ?? '' } : null)
  return {
    mode: 'supabase',
    async getUser() {
      const { data } = await sb.auth.getSession()
      return toUser(data.session?.user)
    },
    onAuth(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(toUser(s?.user)))
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email o password non corretti' : error.message)
    },
    async signOut() { await sb.auth.signOut() },
    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password })
      if (error) throw new Error(error.message)
    },
    async select(table, filter) {
      const all: any[] = []
      const page = 1000
      for (let from = 0; ; from += page) {
        let q = sb.from(table).select('*').range(from, from + page - 1)
        for (const [k, v] of Object.entries(filter ?? {})) q = q.eq(k, v)
        const { data, error } = await q
        if (error) throw error
        all.push(...(data ?? []))
        if (!data || data.length < page) break
      }
      return all
    },
    async insert(table, rows) {
      const { data, error } = await sb.from(table).insert(rows as any).select()
      if (error) throw error
      return data as any
    },
    async update(table, id, patch) {
      const { data, error } = await sb.from(table).update(patch as any).eq('id', id).select().single()
      if (error) throw error
      return data as any
    },
    async remove(table, id) {
      const { error } = await sb.from(table).delete().eq('id', id)
      if (error) throw error
    },
    subscribe(cb) {
      const ch = sb.channel('db-changes')
      for (const t of TABLES) {
        ch.on('postgres_changes' as any, { event: '*', schema: 'public', table: t }, (p: any) =>
          cb({ table: t, type: p.eventType, row: p.new, oldId: p.old?.id }),
        )
      }
      ch.subscribe()
      return () => { sb.removeChannel(ch) }
    },
  }
}

// ---------- Demo backend ----------
const LS = 'studio-demo-v3'
const uid = () => crypto.randomUUID()
const nowIso = () => new Date().toISOString()

function demoBackend(): Backend {
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(LS) : null
  const listeners = new Set<(e: ChangeEvent) => void>()
  const authListeners = new Set<(u: AppUser | null) => void>()
  const load = (): Record<TableName, any[]> => {
    const raw = localStorage.getItem(LS)
    if (raw) return JSON.parse(raw)
    const seeded = seed()
    localStorage.setItem(LS, JSON.stringify(seeded))
    return seeded
  }
  const save = (db: Record<TableName, any[]>) => localStorage.setItem(LS, JSON.stringify(db))
  const emit = (e: ChangeEvent) => { listeners.forEach(l => l(e)); bc?.postMessage(e) }
  bc?.addEventListener('message', ev => listeners.forEach(l => l(ev.data)))
  const userKey = LS + '-user'
  const getU = (): AppUser | null => JSON.parse(localStorage.getItem(userKey) || 'null')

  return {
    mode: 'demo',
    async getUser() { return getU() },
    onAuth(cb) { authListeners.add(cb); return () => authListeners.delete(cb) },
    async signIn(email) {
      const u = { id: email.toLowerCase().startsWith('m') ? 'demo-2' : 'demo-1', email }
      localStorage.setItem(userKey, JSON.stringify(u))
      authListeners.forEach(l => l(u))
    },
    async signOut() { localStorage.removeItem(userKey); authListeners.forEach(l => l(null)) },
    async changePassword() {},
    async select(table, filter) {
      const rows = load()[table] ?? []
      return rows.filter(r => Object.entries(filter ?? {}).every(([k, v]) => r[k] === v))
    },
    async insert(table, rows) {
      const db = load()
      const out = rows.map(r => ({ id: uid(), created_at: nowIso(), updated_at: nowIso(), created_by: getU()?.id ?? null, ...r, ...(table === 'contents' ? { approved: false, approved_at: null, approved_by: null } : {}) }))
      db[table] = [...(db[table] ?? []), ...out]
      save(db)
      out.forEach(row => emit({ table, type: 'INSERT', row }))
      return out as any
    },
    async update(table, id, patch) {
      const db = load()
      let row: any
      const extra: any = table === 'contents' && 'approved' in (patch as any)
        ? ((patch as any).approved ? { approved_at: nowIso(), approved_by: getU()?.id ?? null } : { approved_at: null, approved_by: null }) : {}
      db[table] = db[table].map(r => (r.id === id ? (row = { ...r, ...patch, ...extra, updated_at: nowIso() }) : r))
      save(db)
      emit({ table, type: 'UPDATE', row })
      return row
    },
    async remove(table, id) {
      const db = load()
      db[table] = db[table].filter(r => r.id !== id)
      if (table === 'contents') {
        db.checklist_items = db.checklist_items.filter(r => r.content_id !== id)
        db.comments = db.comments.filter(r => r.content_id !== id)
        db.metrics = (db.metrics ?? []).filter(r => r.content_id !== id)
      }
      save(db)
      emit({ table, type: 'DELETE', row: null, oldId: id })
    },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb) },
  }
}

function seed(): Record<TableName, any[]> {
  const d = (offset: number) => {
    const x = new Date(); x.setDate(x.getDate() + offset)
    return x.toISOString().slice(0, 10)
  }
  const base = {
    format: null, publish_time: null, due_date: null, assignee: null, origin: 'noi', script: '', caption: '', hashtags: '',
    links: [], compliance: 'non_controllata', compliance_note: '', compliance_checks: {}, approved: false, approved_at: null, approved_by: null, notes: '', position: 0, notion_id: null, created_by: 'demo-1',
    created_at: nowIso(), updated_at: nowIso(),
  }
  const items: any[] = [
    { title: 'Inflazione di novembre: cosa cambia per i risparmi', status: 'idea', platforms: ['youtube'], format: 'Video lungo', origin: 'claude', publish_date: null },
    { title: '3 errori sul fondo pensione', status: 'idea', platforms: ['instagram', 'tiktok'], format: 'Reel', publish_date: null },
    { title: 'Conto deposito o BTP? Il confronto onesto', status: 'bozza', platforms: ['youtube'], format: 'Video lungo', origin: 'claude', publish_date: d(6), script: 'Apertura: la domanda che mi fanno tutti...\n\n1. Cos’è un conto deposito\n2. Cos’è un BTP\n3. Quando scegliere l’uno o l’altro' },
    { title: 'Perché rimandiamo le decisioni sui soldi', status: 'idea', platforms: ['instagram'], format: 'Reel', origin: 'muse', publish_date: null },
    { title: 'Il PAC spiegato in 30 secondi', status: 'da_creare', platforms: ['instagram', 'tiktok', 'youtube'], format: 'Reel', publish_date: d(2), assignee: 'demo-1' },
    { title: 'Carosello: la regola del 50/30/20', status: 'da_creare', platforms: ['instagram'], format: 'Carosello', publish_date: d(3), assignee: 'demo-2', links: [{ label: 'Canva', url: 'https://www.canva.com' }] },
    { title: 'Perché non inseguire i rendimenti passati', status: 'da_approvare', platforms: ['instagram'], format: 'Reel', publish_date: d(1), compliance: 'dubbio', compliance_note: 'Verificare la frase sui rendimenti attesi' },
    { title: 'Domande dal pubblico #4', status: 'programmato', platforms: ['youtube'], format: 'Video lungo', publish_date: d(0), publish_time: '18:00', compliance: 'superata' },
    { title: 'Emergenze: quanto tenere sul conto', status: 'pubblicato', platforms: ['instagram'], format: 'Reel', publish_date: d(-3), compliance: 'superata' },
    { title: 'Riprendere LinkedIn: post di presentazione', status: 'idea', platforms: ['linkedin'], format: 'Post', publish_date: null },
  ]
  const archive = ['Il fondo pensione in 5 minuti', 'Quanto costa davvero un mutuo', 'Inflazione: perché i soldi fermi perdono valore', 'Le domande da fare al tuo consulente', 'Orizzonte temporale: la parola chiave', 'Tre errori quando arriva una liquidità', 'Il rapporto con il denaro in coppia', 'Cos’è il TFR e dove va', 'Psicologia del denaro: la paura di perdere', 'Come leggere un estratto conto titoli']
  archive.forEach((t, i) => items.push({ title: t, status: 'pubblicato', platforms: [i % 3 === 0 ? 'instagram' : 'youtube'], format: i % 3 === 0 ? 'Reel' : 'Video lungo', publish_date: d(-12 - i * 17), compliance: 'superata' }))
  const contents = items.map((x, i) => ({ ...base, id: uid(), position: i, ...x }))
  const metrics = contents.filter(c => c.status === 'pubblicato').slice(0, -1).map((c, i) => {
    const v = 400 + ((i * 7919) % 5200)
    return { id: uid(), content_id: c.id, platform: c.platforms[0], taken_at: nowIso(), views: v, likes: Math.round(v * 0.045), comments: Math.round(v * 0.006), shares: Math.round(v * 0.004), saves: c.platforms[0] === 'instagram' ? Math.round(v * 0.02) : null, followers: null, source: 'manuale', created_by: 'demo-1', created_at: nowIso() }
  })
  return {
    contents,
    metrics,
    platforms: DEFAULT_PLATFORMS,
    profiles: [
      { id: 'demo-1', display_name: 'Daniele', color: '#0090FF' },
      { id: 'demo-2', display_name: 'Moglie', color: '#D6409F' },
    ],
    checklist_items: [],
    comments: [],
    pubblicazioni: [], metriche_snapshot: [], account_snapshot: [], report_analisi: [], report_commenti: [],
    docs: [
      { id: uid(), slug: 'regole', title: 'Regole', area: 'regole', owner: 'daniele', position: 1, updated_at: nowIso(), updated_by: 'daniele',
        body: 'Pagina di riferimento per scrivere e controllare le bozze.\n\n**Nessun contenuto è approvato.** Ogni bozza nasce con «Approvato da Daniele» = no.\n\n## 1. Checklist dei 10 controlli\n\nIl contenuto passa se TUTTE le risposte sono "no".\n\n1. Nomina uno strumento specifico?\n2. Confronta strumenti?\n3. Mostra un portafoglio o una asset allocation?\n\n## 2. Vincoli legali\n\n- Solo contenuti **generici ed educativi**.\n- Il nome della banca non compare nei contenuti social.' },
      { id: uid(), slug: 'stato-contenuti', title: 'Stato - Contenuti', area: 'stato', owner: 'claude-social', position: 2, updated_at: nowIso(), updated_by: 'claude-social', body: '## Prossimo passo\n\nEsempio di pagina scritta da Claude.' },
    ],
  }
}

export const backend: Backend = url && key
  ? supabaseBackend(createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }))
  : demoBackend()
