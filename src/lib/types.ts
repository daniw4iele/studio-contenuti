export type StatusId = 'idea' | 'bozza' | 'da_creare' | 'da_approvare' | 'riserva' | 'programmato' | 'pubblicato'
export type Compliance = 'non_controllata' | 'superata' | 'da_riscrivere' | 'dubbio'

export type AiId = 'claude' | 'muse'

export interface LinkItem { label: string; url: string }

export interface Content {
  id: string
  title: string
  status: StatusId
  platforms: string[]
  format: string | null
  publish_date: string | null // yyyy-MM-dd
  publish_time: string | null // HH:mm
  due_date: string | null
  assignee: string | null
  origin: 'noi' | AiId
  script: string
  caption: string
  hashtags: string
  links: LinkItem[]
  linked_content_id: string | null // «Contenuto collegato» (video lungo ↔ Reel), reciproco
  compliance: Compliance
  compliance_note: string
  compliance_checks: ComplianceChecks
  approved: boolean            // «Approvato da Daniele»: lo imposta solo Daniele
  approved_at: string | null
  approved_by: string | null
  notes: string
  position: number
  notion_id: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface Platform { id: string; name: string; color: string; active: boolean; position: number }
export interface Profile { id: string; display_name: string; color: string }
export interface ChecklistItem { id: string; content_id: string; text: string; done: boolean; position: number; created_at: string }
export interface Comment { id: string; content_id: string; author: string | null; ai?: AiId | null; body: string; created_at: string }

export interface Doc {
  id: string
  slug: string
  title: string
  area: string
  owner: string        // chi può scriverla: 'daniele', 'alina', 'claude-social', 'claude-youtube', 'tutti'
  body: string
  position: number
  updated_at: string
  updated_by: string | null
}

export interface AppUser { id: string; email: string }

export type TableName = 'contents' | 'platforms' | 'profiles' | 'checklist_items' | 'comments' | 'metrics' | 'docs' | 'pubblicazioni' | 'metriche_snapshot' | 'account_snapshot' | 'report_analisi' | 'report_commenti'
export interface ChangeEvent { table: TableName; type: 'INSERT' | 'UPDATE' | 'DELETE'; row: any; oldId?: string }

export type CheckAnswer = 'si' | 'no'
export interface ComplianceChecks {
  answers?: Record<string, CheckAnswer | boolean>
  by?: string        // id del profilo, oppure 'claude' o 'muse'
  at?: string
}

export interface Metric {
  id: string
  content_id: string
  platform: string
  taken_at: string
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  saves: number | null
  followers: number | null
  source: 'manuale' | 'youtube' | 'instagram' | 'claude'
  created_by: string | null
  created_at: string
}

// ---------- Analisi delle performance ----------
export type PubPlatform = 'instagram' | 'tiktok' | 'youtube' | 'linkedin'
export type PeriodType = 'lifetime' | 'ultimi_7_giorni' | 'ultimi_28_giorni' | 'personalizzato'

export interface Pubblicazione {
  id: string
  contenuto_id: string
  platform: PubPlatform
  external_id: string | null
  url: string | null
  published_at: string | null
  format: string | null
  duration_seconds: number | null
  title_on_platform: string | null
  objective: string | null
  cta_type: string | null
  notes: string
  match_status: 'confermato' | 'da_verificare'
  ai: AiId | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** null = «non disponibile» (mai zero). */
export type MetricValues = Record<string, number | string | null>

export interface MetricheSnapshot {
  id: string
  pubblicazione_id: string
  collected_at: string
  period_start: string | null
  period_end: string
  period_type: PeriodType
  timezone: string
  source: string
  source_url: string | null
  metrics: MetricValues
  raw_metrics: Record<string, unknown>
  unavailable_metrics: string[]
  notes: string
  revisions: { at: string; collected_at: string; metrics: MetricValues }[]
  ai: AiId | null
  updated_at: string
}

export interface AccountSnapshot {
  id: string
  platform: PubPlatform
  collected_at: string
  period_start: string | null
  period_end: string
  period_type: PeriodType
  timezone: string
  source: string
  metrics: MetricValues
  format_distribution: Record<string, unknown>
  audience_split: Record<string, unknown>
  geography: Record<string, unknown>
  unavailable_metrics: string[]
  notes: string
  updated_at: string
}

export type ReportStatus = 'bozza' | 'da_revisionare' | 'approvato' | 'archiviato'
export interface Report {
  id: string
  title: string
  period_start: string | null
  period_end: string | null
  period_type: 'settimanale' | 'ultimi_28_giorni' | 'mensile' | 'personalizzato'
  platforms: string[]
  author: 'daniele' | 'alina' | 'claude' | 'muse'
  status: ReportStatus
  summary: string
  data: Record<string, unknown>
  osservazioni: string
  ipotesi: string
  conclusions: string
  recommendations: string
  limits: string
  approved_by: string | null
  approved_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
export interface ReportCommento { id: string; report_id: string; author: string | null; ai: AiId | null; body: string; created_at: string }
