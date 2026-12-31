import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { BadgeCheck, BarChart3, BookOpen, CalendarDays, Columns3, LineChart, Lightbulb, List, Plus, Search, Settings as Gear, Sparkles, X } from 'lucide-react'
import { StoreProvider, useStore } from './lib/store'
import type { AiId, Content } from './lib/types'
import { AIS } from './lib/constants'
import { cx, subscribeSeen, getSeenSnapshot } from './lib/utils'
import { Login } from './components/Login'
import { Logo } from './components/Logo'
import { Board } from './components/Board'
import { CalendarView } from './components/CalendarView'
import { ListView } from './components/ListView'
import { ContentSheet } from './components/ContentSheet'
import { Settings } from './components/Settings'
import { ResultsView } from './components/ResultsView'
import { DocsView } from './components/DocsView'
import { ApprovaView } from './components/ApprovaView'
import { AnalisiView } from './components/AnalisiView'
import { QuickIdea, Toast } from './components/QuickIdea'
import { Avatar } from './components/bits'
import { ScheduleDialog } from './components/ScheduleDialog'

type View = 'bacheca' | 'calendario' | 'elenco' | 'approva' | 'risultati' | 'analisi' | 'documenti' | 'impostazioni'
const VIEWS: { id: View; label: string; icon: any }[] = [
  { id: 'approva', label: 'Da approvare', icon: BadgeCheck },
  { id: 'bacheca', label: 'Bacheca', icon: Columns3 },
  { id: 'calendario', label: 'Calendario', icon: CalendarDays },
  { id: 'elenco', label: 'Elenco', icon: List },
  { id: 'risultati', label: 'Risultati', icon: BarChart3 },
  { id: 'analisi', label: 'Analisi', icon: LineChart },
  { id: 'documenti', label: 'Documenti', icon: BookOpen },
  { id: 'impostazioni', label: 'Impostazioni', icon: Gear },
]

function parseHash(): { view: View; open: string | null } {
  const [, v, id] = location.hash.split('/')
  const view = (VIEWS.some(x => x.id === v) ? v : 'bacheca') as View
  return { view, open: id || null }
}

interface Filters { q: string; platforms: string[]; assignee: string | null; ai: AiId | null }
const FKEY = 'studio-filters'

function Shell() {
  const { contents, platforms, profiles, me, loading, error, createContent, deleteContent, canApprove } = useStore()
  const toApprove = contents.filter(c => c.status === 'da_approvare' && !c.approved).length
  const [route, setRoute] = useState(parseHash)
  const [fresh, setFresh] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  // «Idea al volo»: si apre anche da un link diretto #/idea (utile come segnalibro o icona sulla Home dell'iPhone).
  const [quickOpen, setQuickOpen] = useState(() => location.hash === '#/idea')
  const [toast, setToast] = useState<{ text: string; id: string } | null>(null)
  const hideToast = useCallback(() => setToast(null), [])
  const [filters, setFilters] = useState<Filters>(() => {
    try { return { q: '', platforms: [], assignee: null, ai: null, ...JSON.parse(localStorage.getItem(FKEY) || '{}') } } catch { return { q: '', platforms: [], assignee: null, ai: null } }
  })
  useEffect(() => { localStorage.setItem(FKEY, JSON.stringify({ platforms: filters.platforms, assignee: filters.assignee, ai: filters.ai })) }, [filters])

  useEffect(() => {
    const on = () => {
      if (location.hash === '#/idea') { setQuickOpen(true); history.replaceState(null, '', '#/bacheca') }
      setRoute(parseHash())
    }
    on()
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = (view: View, open: string | null = null) => { location.hash = `/${view}${open ? '/' + open : ''}` }
  const open = useCallback((id: string) => go(route.view, id), [route.view])

  const close = useCallback(() => {
    const c = contents.find(x => x.id === route.open)
    // Discard a just-created card left completely empty.
    if (c && c.id === fresh && !c.title.trim() && !c.script.trim() && !c.caption.trim()) deleteContent(c.id)
    setFresh(null)
    go(route.view)
  }, [contents, route, fresh, deleteContent])

  const newContent = useCallback(async (init: Partial<Content> = {}) => {
    const activeFilter = filters.platforms.length === 1 ? filters.platforms : []
    const c = await createContent({ platforms: activeFilter, assignee: me?.id ?? null, ...init })
    setFresh(c.id)
    go(route.view === 'impostazioni' ? 'bacheca' : route.view, c.id)
  }, [createContent, filters.platforms, me, route.view])

  // Keyboard: N = nuovo, / = cerca
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select') || e.metaKey || e.ctrlKey) return
      if (e.key === 'n') { e.preventDefault(); newContent() }
      if (e.key === 'i') { e.preventDefault(); setQuickOpen(true) }
      if (e.key === '/') { e.preventDefault(); setSearchOpen(true); setTimeout(() => document.getElementById('q')?.focus(), 0) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [newContent])

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase()
    return contents.filter(c =>
      (!filters.platforms.length || c.platforms.some(p => filters.platforms.includes(p))) &&
      (!filters.assignee || c.assignee === filters.assignee) &&
      (!filters.ai || c.origin === filters.ai) &&
      (!q || c.title.toLowerCase().includes(q) || c.script.toLowerCase().includes(q) || c.caption.toLowerCase().includes(q)),
    )
  }, [contents, filters])

  const seenSet = useSyncExternalStore(subscribeSeen, getSeenSnapshot)
  const ais = AIS.filter(a => filters.ai === a.id || contents.some(c => c.origin === a.id))
    .map(a => ({ ...a, unseen: contents.filter(c => c.origin === a.id && !seenSet.has(c.id)).length }))
  const activePlatforms = platforms.filter(p => p.active || filters.platforms.includes(p.id))
  const anyFilter = filters.q || filters.platforms.length || filters.assignee || filters.ai
  const riservaCount = contents.filter(c => c.status === 'riserva').length
  const views = VIEWS.filter(v => v.id !== 'approva' || canApprove)
  const title = VIEWS.find(v => v.id === route.view)!.label

  return (
    <div className="app">
      <nav className="sidebar">
        <div className="brand"><Logo /><span>Studio Contenuti</span></div>
        <button className="btn btn-primary wide new-btn" onClick={() => newContent()}><Plus size={16} />Nuovo contenuto<kbd>N</kbd></button>
        <button className="btn btn-quiet wide idea-btn" onClick={() => setQuickOpen(true)}><Lightbulb size={16} />Idea al volo<kbd>I</kbd></button>
        {views.map(v => (
          <button key={v.id} className={cx('nav-item', route.view === v.id && 'on', v.id === 'impostazioni' && 'push-down')} onClick={() => go(v.id)}>
            <v.icon size={18} />{v.label}{v.id === 'approva' && toApprove > 0 && <b className="nav-badge">{toApprove}</b>}
          </button>
        ))}
        {me && <div className="me"><Avatar profile={me} size={26} /><span>{me.display_name}</span></div>}
      </nav>

      <main className="main">
        <header className="topbar">
          <h1 className="view-title">{title}</h1>
          {riservaCount > 0 && <span className="riserva-count" title="Video sempreverdi in riserva, privati su YouTube">Riserva: {riservaCount}</span>}
          {route.view !== 'impostazioni' && route.view !== 'documenti' && route.view !== 'analisi' && route.view !== 'approva' && (
            <div className={cx('filters', searchOpen && 'search-open')}>
              <div className="search">
                <Search size={15} />
                <input id="q" placeholder="Cerca titoli, copioni, didascalie" value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))} />
                {filters.q && <button className="icon-btn ghost tiny" onClick={() => setFilters(f => ({ ...f, q: '' }))}><X size={13} /></button>}
              </div>
              <div className="fgroup">
                {activePlatforms.map(p => (
                  <button key={p.id} className={cx('ptoggle', filters.platforms.includes(p.id) && 'on')} style={{ ['--pc' as any]: p.color }}
                    onClick={() => setFilters(f => ({ ...f, platforms: f.platforms.includes(p.id) ? f.platforms.filter(x => x !== p.id) : [...f.platforms, p.id] }))}>
                    {p.name}
                  </button>
                ))}
              </div>
              {profiles.length > 1 && (
                <div className="fgroup">
                  {profiles.map(p => (
                    <button key={p.id} className={cx('person', filters.assignee === p.id && 'on')} title={`Solo ${p.display_name}`}
                      onClick={() => setFilters(f => ({ ...f, assignee: f.assignee === p.id ? null : p.id }))}>
                      <Avatar profile={p} size={20} /><span className="hide-sm">{p.display_name}</span>
                    </button>
                  ))}
                </div>
              )}
              {ais.map(a => (
                <button key={a.id} className={cx('ptoggle ai-toggle', filters.ai === a.id && 'on')} style={{ ['--pc' as any]: a.color, ['--ai' as any]: a.color }}
                  onClick={() => setFilters(f => ({ ...f, ai: f.ai === a.id ? null : a.id }))} title={`Solo le proposte di ${a.name}`}>
                  <Sparkles size={13} />Da {a.name}{a.unseen > 0 && <b className="ai-count">{a.unseen}</b>}
                </button>
              ))}
              {anyFilter ? <button className="link-btn" onClick={() => setFilters({ q: '', platforms: [], assignee: null, ai: null })}>Azzera filtri</button> : null}
            </div>
          )}
          {route.view !== 'impostazioni' && route.view !== 'documenti' && (
            <button className="icon-btn ghost mobile-only" onClick={() => setSearchOpen(s => !s)} aria-label="Filtri"><Search size={18} /></button>
          )}
        </header>

        {error && <div className="banner">{error}</div>}
        {loading && contents.length === 0 && <div className="loading"><span className="spinner" />Caricamento…</div>}

        <div className="view">
          {route.view === 'approva' && <ApprovaView onOpen={open} />}
          {route.view === 'bacheca' && <Board items={filtered} onOpen={open} onNew={newContent} />}
          {route.view === 'calendario' && <CalendarView items={filtered} onOpen={open} onNew={newContent} />}
          {route.view === 'elenco' && <ListView items={filtered} onOpen={open} />}
          {route.view === 'risultati' && <ResultsView items={filtered} onOpen={open} platformFilter={filters.platforms} />}
          {route.view === 'analisi' && <AnalisiView open={route.open} onNavigate={id => go('analisi', id)} />}
          {route.view === 'documenti' && <DocsView />}
          {route.view === 'impostazioni' && <Settings />}
        </div>
      </main>

      <nav className="tabbar">
        {views.map(v => (
          <button key={v.id} className={cx('tab', route.view === v.id && 'on')} onClick={() => go(v.id)}>
            <v.icon size={22} />{v.id === 'approva' && toApprove > 0 && <b className="nav-badge tab-badge">{toApprove}</b>}<span>{v.id === 'impostazioni' ? 'Altro' : v.id === 'approva' ? 'Approva' : v.label}</span>
          </button>
        ))}
      </nav>
      {route.view !== 'impostazioni' && route.view !== 'documenti' && route.view !== 'approva' && <button className="fab" onClick={() => newContent()} aria-label="Nuovo contenuto"><Plus size={26} /></button>}
      <button className={cx('fab-idea', (route.view === 'impostazioni' || route.view === 'documenti') && 'alone')} onClick={() => setQuickOpen(true)} aria-label="Idea al volo"><Lightbulb size={21} /></button>

      {route.open && route.view !== 'analisi' && <ContentSheet id={route.open} onClose={close} autoFocusTitle={route.open === fresh} />}
      <ScheduleDialog />
      {quickOpen && <QuickIdea onClose={() => setQuickOpen(false)} onSaved={c => { setQuickOpen(false); setToast({ text: 'Idea messa nel Cassetto idee', id: c.id }) }} />}
      {toast && <Toast text={toast.text} action="Apri" onAction={() => go(route.view === 'impostazioni' || route.view === 'documenti' ? 'bacheca' : route.view, toast.id)} onDone={hideToast} />}
    </div>
  )
}

function Gate() {
  const { user, authReady } = useStore()
  if (!authReady) return <div className="loading full"><span className="spinner" /></div>
  return user ? <Shell /> : <Login />
}

export default function App() {
  return <StoreProvider><Gate /></StoreProvider>
}
