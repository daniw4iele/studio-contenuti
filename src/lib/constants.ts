import type { StatusId, Compliance, Platform } from './types'

export const STATUSES: { id: StatusId; label: string; short: string; color: string; hint: string }[] = [
  { id: 'idea', label: 'Cassetto idee', short: 'Idea', color: '#8B8D98', hint: 'Spunti nostri o di Claude' },
  { id: 'bozza', label: 'Bozza', short: 'Bozza', color: '#E5A000', hint: 'Testo da revisionare' },
  { id: 'da_creare', label: 'Da girare / Canva', short: 'Da creare', color: '#E5484D', hint: 'Riprese o grafica da fare' },
  { id: 'da_approvare', label: 'Da approvare', short: 'Da approvare', color: '#8E4EC6', hint: 'Pronto, manca l’ok' },
  { id: 'programmato', label: 'Programmato', short: 'Programmato', color: '#0090FF', hint: 'Caricato e in coda' },
  { id: 'pubblicato', label: 'Pubblicato', short: 'Pubblicato', color: '#30A46C', hint: 'Online' },
]
export const statusById = Object.fromEntries(STATUSES.map(s => [s.id, s])) as Record<StatusId, (typeof STATUSES)[number]>

export const DEFAULT_PLATFORMS: Platform[] = [
  { id: 'youtube', name: 'YouTube', color: '#E5484D', active: true, position: 1 },
  { id: 'instagram', name: 'Instagram', color: '#D6409F', active: true, position: 2 },
  { id: 'tiktok', name: 'TikTok', color: '#1C1C1F', active: true, position: 3 },
  { id: 'linkedin', name: 'LinkedIn', color: '#0A66C2', active: false, position: 4 },
]

export const FORMATS = ['Video lungo', 'Short', 'Reel', 'Carosello', 'Storia', 'Post', 'Articolo']

export const COMPLIANCE: { id: Compliance; label: string; color: string }[] = [
  { id: 'non_controllata', label: 'Non controllata', color: '#8B8D98' },
  { id: 'superata', label: 'Superata', color: '#30A46C' },
  { id: 'da_riscrivere', label: 'Da riscrivere', color: '#E5A000' },
  { id: 'dubbio', label: 'Dubbio', color: '#E5484D' },
]
