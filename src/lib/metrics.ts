import type { Content, Metric } from './types'

export const METRIC_FIELDS: { key: 'views' | 'likes' | 'comments' | 'shares' | 'saves'; label: string; short: string }[] = [
  { key: 'views', label: 'Visualizzazioni', short: 'Visual.' },
  { key: 'likes', label: 'Mi piace', short: 'Mi piace' },
  { key: 'comments', label: 'Commenti', short: 'Commenti' },
  { key: 'shares', label: 'Condivisioni', short: 'Condiv.' },
  { key: 'saves', label: 'Salvataggi', short: 'Salvat.' },
]

/** Ultima rilevazione per contenuto e piattaforma. */
export function latestByKey(metrics: Metric[]) {
  const map = new Map<string, Metric>()
  for (const m of metrics) {
    const k = m.content_id + '|' + m.platform
    const cur = map.get(k)
    if (!cur || m.taken_at > cur.taken_at) map.set(k, m)
  }
  return map
}

export interface ContentTotals { views: number; likes: number; comments: number; shares: number; saves: number; has: boolean; latest: Metric[] }

/** Somma delle ultime rilevazioni di un contenuto, solo per le piattaforme richieste. */
export function totalsFor(c: Content, latest: Map<string, Metric>, onlyPlatforms?: string[]): ContentTotals {
  const t: ContentTotals = { views: 0, likes: 0, comments: 0, shares: 0, saves: 0, has: false, latest: [] }
  for (const p of c.platforms) {
    if (onlyPlatforms?.length && !onlyPlatforms.includes(p)) continue
    const m = latest.get(c.id + '|' + p)
    if (!m) continue
    t.has = true
    t.latest.push(m)
    t.views += m.views ?? 0; t.likes += m.likes ?? 0; t.comments += m.comments ?? 0; t.shares += m.shares ?? 0; t.saves += m.saves ?? 0
  }
  return t
}

export const interactions = (t: { likes: number; comments: number; shares: number; saves: number }) => t.likes + t.comments + t.shares + t.saves

const nf = new Intl.NumberFormat('it-IT', { useGrouping: 'always' } as any)
const cf = new Intl.NumberFormat('it-IT', { notation: 'compact', maximumFractionDigits: 1 })
export const num = (n: number | null | undefined) => (n == null ? '–' : nf.format(n))
export const compact = (n: number) => (n >= 10000 ? cf.format(n) : nf.format(n))
export const pct = (x: number) => (isFinite(x) ? (x * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + '%' : '–')
