import type { MetricheSnapshot, MetricValues, PeriodType } from './types'

export const PERIOD_LABEL: Record<PeriodType, string> = {
  lifetime: 'Da sempre', ultimi_7_giorni: '7 giorni', ultimi_28_giorni: '28 giorni', personalizzato: 'Periodo personalizzato',
}
export const REPORT_STATUS: Record<string, string> = { bozza: 'Bozza', da_revisionare: 'Da revisionare', approvato: 'Approvato', archiviato: 'Archiviato' }
export const AUTHOR_LABEL: Record<string, string> = { daniele: 'Daniele', alina: 'Alina', claude: 'Claude', muse: 'Muse' }
export const PLATFORM_LABEL: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' }

/** Le «views» hanno definizioni diverse per piattaforma: non vanno sommate tra piattaforme. */
export const VIEWS_DEFINITION: Record<string, string> = {
  instagram: 'Views Instagram (Reel e post, da Insights)',
  tiktok: 'Video views TikTok (da TikTok Studio)',
  youtube: 'Views YouTube (da YouTube Studio)',
  linkedin: 'Impression LinkedIn',
}

export const viewsOf = (m: MetricValues): number | null => {
  const v = m.views ?? m.video_views
  return typeof v === 'number' ? v : null
}

/** Metriche mostrate nella scheda; `keys` = nomi alternativi a seconda della piattaforma. */
export const CARD_METRICS: { label: string; keys: string[] }[] = [
  { label: 'Views', keys: ['views', 'video_views'] },
  { label: 'Tempo medio (s)', keys: ['average_watch_seconds'] },
  { label: 'Salvataggi', keys: ['saves', 'favorites', 'playlist_saves'] },
  { label: 'Condivisioni', keys: ['shares'] },
  { label: 'Commenti', keys: ['comments'] },
  { label: 'Visite al profilo', keys: ['profile_visits', 'profile_views'] },
  { label: 'Click sul link', keys: ['link_clicks', 'bio_link_taps'] },
  { label: 'Nuovi follower/iscritti', keys: ['new_followers', 'subscribers_gained', 'net_subscribers'] },
]

/** null o assente = non disponibile; 0 resta 0. */
export function pick(m: MetricValues | undefined, keys: string[]): number | null {
  if (!m) return null
  for (const k of keys) { const v = m[k]; if (typeof v === 'number') return v }
  return null
}
export const show = (n: number | null) => (n == null ? 'non disponibile' : n.toLocaleString('it-IT'))

/** Snapshot più recente (per data di raccolta) per periodo. */
export function latestPerPeriod(list: MetricheSnapshot[]): Partial<Record<PeriodType, MetricheSnapshot>> {
  const out: Partial<Record<PeriodType, MetricheSnapshot>> = {}
  for (const s of list) {
    const cur = out[s.period_type]
    if (!cur || s.collected_at > cur.collected_at || (s.collected_at === cur.collected_at && s.period_end > cur.period_end)) out[s.period_type] = s
  }
  return out
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const i = Math.floor(s.length / 2)
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2
}
