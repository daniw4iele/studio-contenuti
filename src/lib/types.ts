export type StatusId = 'idea' | 'bozza' | 'da_creare' | 'da_approvare' | 'programmato' | 'pubblicato'
export type Compliance = 'non_controllata' | 'superata' | 'da_riscrivere' | 'dubbio'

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
  origin: 'noi' | 'claude'
  script: string
  caption: string
  hashtags: string
  links: LinkItem[]
  compliance: Compliance
  compliance_note: string
  compliance_checks: ComplianceChecks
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
export interface Comment { id: string; content_id: string; author: string | null; body: string; created_at: string }

export interface AppUser { id: string; email: string }

export type TableName = 'contents' | 'platforms' | 'profiles' | 'checklist_items' | 'comments' | 'metrics'
export interface ChangeEvent { table: TableName; type: 'INSERT' | 'UPDATE' | 'DELETE'; row: any; oldId?: string }

export type CheckAnswer = 'si' | 'no'
export interface ComplianceChecks {
  answers?: Record<string, CheckAnswer | boolean>
  by?: string        // id del profilo, oppure 'claude'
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
