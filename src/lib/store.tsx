import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { backend } from './backend'
import type { AccountSnapshot, AppUser, ChangeEvent, Content, StatusId, Doc, MetricheSnapshot, Metric, Platform, Profile, Pubblicazione, Report, ReportCommento, TableName } from './types'
import { APPROVER_IDS, DEFAULT_PLATFORMS, canBeRiserva } from './constants'

interface Store {
  user: AppUser | null
  authReady: boolean
  loading: boolean
  error: string | null
  contents: Content[]
  platforms: Platform[]
  profiles: Profile[]
  me: Profile | null
  metrics: Metric[]
  docs: Doc[]
  pubblicazioni: Pubblicazione[]
  snapshots: MetricheSnapshot[]
  accountSnapshots: AccountSnapshot[]
  reports: Report[]
  reportComments: ReportCommento[]
  /** Scrittura generica per le tabelle di analisi (inserisce o modifica e aggiorna lo stato locale). */
  analisiInsert<T>(table: TableName, row: Partial<T>): Promise<T>
  analisiUpdate<T>(table: TableName, id: string, patch: Partial<T>): Promise<T>
  canApprove: boolean
  saveDoc(id: string, patch: Partial<Doc>): Promise<void>
  createDoc(init: Partial<Doc>): Promise<Doc>
  removeDoc(id: string): Promise<void>
  addMetric(m: Partial<Metric>): Promise<void>
  removeMetric(id: string): Promise<void>
  createContent(init: Partial<Content>): Promise<Content>
  updateContent(id: string, patch: Partial<Content>): Promise<void>
  /** Cambia stato rispettando le regole della riserva; da «riserva» a «programmato» chiede la data. */
  setStatus(id: string, status: StatusId): void
  schedulePrompt: Content | null
  confirmSchedule(date: string, time: string | null): void
  cancelSchedule(): void
  deleteContent(id: string): Promise<void>
  updatePlatform(id: string, patch: Partial<Platform>): Promise<void>
  updateProfile(id: string, patch: Partial<Profile>): Promise<void>
  subscribe(cb: (e: ChangeEvent) => void): () => void
  reload(): Promise<void>
}

const Ctx = createContext<Store | null>(null)
const normContent = (c: Content): Content => (c.format === 'Short' ? { ...c, format: 'Reel' } : c)

export const useStore = () => {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider mancante')
  return s
}

function upsert<T extends { id: string }>(list: T[], row: T): T[] {
  const i = list.findIndex(x => x.id === row.id)
  if (i === -1) return [...list, row]
  const copy = list.slice()
  copy[i] = { ...copy[i], ...row }
  return copy
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [contents, setContents] = useState<Content[]>([])
  const [platforms, setPlatforms] = useState<Platform[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [metrics, setMetrics] = useState<Metric[]>([])
  const [docs, setDocs] = useState<Doc[]>([])
  const [pubblicazioni, setPubblicazioni] = useState<Pubblicazione[]>([])
  const [snapshots, setSnapshots] = useState<MetricheSnapshot[]>([])
  const [accountSnapshots, setAccountSnapshots] = useState<AccountSnapshot[]>([])
  const [reports, setReports] = useState<Report[]>([])
  const [reportComments, setReportComments] = useState<ReportCommento[]>([])
  const [listeners] = useState(() => new Set<(e: ChangeEvent) => void>())

  useEffect(() => {
    backend.getUser().then(u => { setUser(u); setAuthReady(true) })
    return backend.onAuth(u => setUser(prev => (prev?.id === u?.id ? prev : u)))
  }, [])

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [c, p, pr, m, dc, pub, sn, acc, rep, repc] = await Promise.all([
        backend.select<Content>('contents'),
        backend.select<Platform>('platforms'),
        backend.select<Profile>('profiles'),
        backend.select<Metric>('metrics').catch(() => [] as Metric[]),
        backend.select<Doc>('docs').catch(() => [] as Doc[]),
        backend.select<Pubblicazione>('pubblicazioni').catch(() => [] as Pubblicazione[]),
        backend.select<MetricheSnapshot>('metriche_snapshot').catch(() => [] as MetricheSnapshot[]),
        backend.select<AccountSnapshot>('account_snapshot').catch(() => [] as AccountSnapshot[]),
        backend.select<Report>('report_analisi').catch(() => [] as Report[]),
        backend.select<ReportCommento>('report_commenti').catch(() => [] as ReportCommento[]),
      ])
      setPubblicazioni(pub); setSnapshots(sn); setAccountSnapshots(acc); setReports(rep); setReportComments(repc)
      setMetrics(m)
      setDocs(dc)
      setContents(c.map(normContent))
      setPlatforms(p.length ? p : DEFAULT_PLATFORMS)
      setProfiles(pr)
    } catch (e: any) {
      setError(e?.message ?? 'Errore di caricamento')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    reload()
    const unsub = backend.subscribe(e => {
      if (e.table === 'contents') {
        if (e.type === 'DELETE') setContents(l => l.filter(x => x.id !== e.oldId))
        else setContents(l => upsert(l, normContent(e.row)))
      } else if (e.table === 'platforms' && e.type !== 'DELETE') setPlatforms(l => upsert(l, e.row))
      else if (e.table === 'profiles' && e.type !== 'DELETE') setProfiles(l => upsert(l, e.row))
      else if (e.table === 'docs') {
        if (e.type === 'DELETE') setDocs(l => l.filter(x => x.id !== e.oldId))
        else setDocs(l => upsert(l, e.row))
      } else if (e.table === 'metrics') {
        if (e.type === 'DELETE') setMetrics(l => l.filter(x => x.id !== e.oldId))
        else setMetrics(l => upsert(l, e.row))
      }
      else {
        const setters: Partial<Record<TableName, (f: (l: any[]) => any[]) => void>> = {
          pubblicazioni: setPubblicazioni, metriche_snapshot: setSnapshots, account_snapshot: setAccountSnapshots,
          report_analisi: setReports, report_commenti: setReportComments,
        }
        const set = setters[e.table]
        if (set) set(l => (e.type === 'DELETE' ? l.filter(x => x.id !== e.oldId) : upsert(l, e.row)))
      }
      listeners.forEach(l => l(e))
    })
    // When the app comes back to the foreground (iPhone), refresh to catch anything missed.
    const onVis = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', onVis)
    return () => { unsub(); document.removeEventListener('visibilitychange', onVis) }
  }, [user, reload, listeners])

  const createContent = useCallback(async (init: Partial<Content>) => {
    const row: Partial<Content> = {
      title: '', status: 'idea', platforms: [], format: null, publish_date: null, publish_time: null, due_date: null,
      assignee: null, origin: 'noi', script: '', caption: '', hashtags: '', links: [], compliance: 'non_controllata',
      compliance_note: '', compliance_checks: {}, approved: false, approved_at: null, approved_by: null, notes: '', position: Date.now(), ...init,
    }
    const [created] = await backend.insert<Content>('contents', [row])
    setContents(l => upsert(l, created))
    return created
  }, [])

  const updateContent = useCallback(async (id: string, patch: Partial<Content>) => {
    let prev: Content | undefined
    setContents(l => l.map(x => (x.id === id ? ((prev = x), { ...x, ...patch }) : x)))
    try {
      const saved = await backend.update<Content>('contents', id, patch)
      setContents(l => upsert(l, saved))
    } catch (e: any) {
      if (prev) setContents(l => upsert(l, prev!))
      setError('Modifica non salvata: ' + (e?.message ?? 'errore'))
    }
  }, [])

  const [scheduleId, setScheduleId] = useState<string | null>(null)
  const setStatus = useCallback((id: string, status: StatusId) => {
    const c = contents.find(x => x.id === id)
    if (!c || c.status === status) return
    if (status === 'riserva') {
      if (!canBeRiserva(c)) { setError('La riserva è solo per Video lungo su YouTube (solo YouTube) o per Reel, con almeno una piattaforma.'); return }
      updateContent(id, { status, publish_date: null, publish_time: null, format: c.format })
    } else if (status === 'programmato' && c.status === 'riserva') {
      setScheduleId(id) // la data si chiede prima di cambiare stato
    } else updateContent(id, { status })
  }, [contents, updateContent])
  const confirmSchedule = useCallback((date: string, time: string | null) => {
    if (scheduleId) updateContent(scheduleId, { status: 'programmato', publish_date: date, publish_time: time })
    setScheduleId(null)
  }, [scheduleId, updateContent])
  const cancelSchedule = useCallback(() => setScheduleId(null), [])
  const schedulePrompt = useMemo(() => contents.find(x => x.id === scheduleId) ?? null, [contents, scheduleId])

  const deleteContent = useCallback(async (id: string) => {
    setContents(l => l.filter(x => x.id !== id))
    await backend.remove('contents', id)
  }, [])

  const updatePlatform = useCallback(async (id: string, patch: Partial<Platform>) => {
    setPlatforms(l => l.map(x => (x.id === id ? { ...x, ...patch } : x)))
    await backend.update<Platform>('platforms', id, patch)
  }, [])

  const updateProfile = useCallback(async (id: string, patch: Partial<Profile>) => {
    setProfiles(l => l.map(x => (x.id === id ? { ...x, ...patch } : x)))
    await backend.update<Profile>('profiles', id, patch)
  }, [])

  const addMetric = useCallback(async (m: Partial<Metric>) => {
    try {
      const [row] = await backend.insert<Metric>('metrics', [m])
      setMetrics(l => upsert(l, row))
    } catch (e: any) { setError('Numeri non salvati: ' + (e?.message ?? 'errore')) }
  }, [])

  const removeMetric = useCallback(async (id: string) => {
    setMetrics(l => l.filter(x => x.id !== id))
    await backend.remove('metrics', id)
  }, [])

  const saveDoc = useCallback(async (id: string, patch: Partial<Doc>) => {
    const full = { ...patch, updated_at: new Date().toISOString() }
    setDocs(l => l.map(x => (x.id === id ? { ...x, ...full } : x)))
    try { await backend.update<Doc>('docs', id, full) } catch (e: any) { setError('Pagina non salvata: ' + (e?.message ?? 'errore')); reload() }
  }, [reload])

  const createDoc = useCallback(async (init: Partial<Doc>) => {
    const [row] = await backend.insert<Doc>('docs', [{ title: '', area: 'contesto', owner: 'daniele', body: '', position: 50, ...init }])
    setDocs(l => upsert(l, row))
    return row
  }, [])

  const removeDoc = useCallback(async (id: string) => {
    setDocs(l => l.filter(x => x.id !== id))
    await backend.remove('docs', id)
  }, [])

  const settersFor = useMemo<Partial<Record<TableName, (f: (l: any[]) => any[]) => void>>>(() => ({
    pubblicazioni: setPubblicazioni, metriche_snapshot: setSnapshots, account_snapshot: setAccountSnapshots,
    report_analisi: setReports, report_commenti: setReportComments,
  }), [])
  const analisiInsert = useCallback(async <T,>(table: TableName, row: Partial<T>) => {
    const [created] = await backend.insert<T>(table, [row])
    settersFor[table]?.(l => upsert(l, created as any))
    return created as T
  }, [settersFor])
  const analisiUpdate = useCallback(async <T,>(table: TableName, id: string, patch: Partial<T>) => {
    try {
      const saved = await backend.update<T>(table, id, patch)
      settersFor[table]?.(l => upsert(l, saved as any))
      return saved
    } catch (e: any) { setError('Modifica non salvata: ' + (e?.message ?? 'errore')); throw e }
  }, [settersFor])

  const subscribe = useCallback((cb: (e: ChangeEvent) => void) => {
    listeners.add(cb)
    return () => { listeners.delete(cb) }
  }, [listeners])

  const me = useMemo(() => profiles.find(p => p.id === user?.id) ?? null, [profiles, user])

  const value: Store = {
    user, authReady, loading, error, contents, platforms: [...platforms].sort((a, b) => a.position - b.position), profiles, me, metrics, docs, pubblicazioni, snapshots, accountSnapshots, reports, reportComments, analisiInsert, analisiUpdate, canApprove: !!user && APPROVER_IDS.includes(user.id), saveDoc, createDoc, removeDoc, addMetric, removeMetric,
    createContent, updateContent, setStatus, schedulePrompt, confirmSchedule, cancelSchedule, deleteContent, updatePlatform, updateProfile, subscribe, reload,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
