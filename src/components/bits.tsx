import type { AiId, Content, Platform, Profile } from '../lib/types'
import { statusById, COMPLIANCE, normFormat, aiById, AIS } from '../lib/constants'
import { useSyncExternalStore } from 'react'
import { initials, relDay, isOverdue, cx, subscribeSeen, getSeenSnapshot } from '../lib/utils'
import { useStore } from '../lib/store'
import { Sparkles, CalendarDays, AlertTriangle, Clock, BadgeCheck, CircleDashed } from 'lucide-react'

export function PlatformChip({ p, small }: { p: Platform; small?: boolean }) {
  return (
    <span className={cx('pchip', small && 'pchip-sm', !p.active && 'pchip-off')} style={{ ['--pc' as any]: p.color }}>
      {small ? p.name.slice(0, 2) : p.name}
    </span>
  )
}

export function Avatar({ profile, size = 22 }: { profile?: Profile | null; size?: number }) {
  if (!profile) return null
  return (
    <span className="avatar" title={profile.display_name} style={{ width: size, height: size, background: profile.color, fontSize: size * 0.42 }}>
      {initials(profile.display_name)}
    </span>
  )
}

export function AiAvatar({ ai, size = 22 }: { ai?: AiId | null; size?: number }) {
  const a = aiById(ai) ?? AIS[0]
  return (
    <span className="avatar avatar-ai" title={a.name} style={{ width: size, height: size, ['--ai' as any]: a.color }}>
      <Sparkles size={size * 0.55} />
    </span>
  )
}

export function StatusPill({ status }: { status: Content['status'] }) {
  const s = statusById[status]
  return <span className="spill" style={{ ['--sc' as any]: s.color }}><i />{s.short}</span>
}

// Bandierina dei canali: un segmento colorato per ogni social. YouTube + Reel (= Short) = solo contorno rosso, interno bianco.
export function FlagStrip({ c, platforms }: { c: Content; platforms: Platform[] }) {
  const ps = platforms.filter(p => c.platforms.includes(p.id))
  if (!ps.length) return null
  const isShort = normFormat(c.format) === 'Reel'
  return (
    <div className="flag" aria-hidden="true" title={ps.map(p => p.name + (p.id === 'youtube' && isShort ? ' (Short)' : '')).join(' · ')}>
      {ps.map(p => (
        <i key={p.id} className={cx(p.id === 'youtube' && isShort && 'flag-outline')} style={{ ['--pc' as any]: p.color }} />
      ))}
    </div>
  )
}

export function ContentCard({ c, onOpen, compact, dragging }: { c: Content; onOpen?: () => void; compact?: boolean; dragging?: boolean }) {
  const { platforms, profiles } = useStore()
  const ps = platforms.filter(p => c.platforms.includes(p.id))
  const who = profiles.find(p => p.id === c.assignee)
  const comp = COMPLIANCE.find(x => x.id === c.compliance)
  const seenSet = useSyncExternalStore(subscribeSeen, getSeenSnapshot)
  const ai = aiById(c.origin)
  const fresh = !!ai && !seenSet.has(c.id)
  const awaiting = c.status === 'da_approvare' || c.status === 'programmato'
  const late = c.status !== 'pubblicato' && c.status !== 'programmato' && isOverdue(c.publish_date)
  return (
    <div className={cx('card', compact && 'card-compact', dragging && 'card-dragging')} onClick={onOpen} role="button" tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') onOpen?.() }}
      style={{ ['--sc' as any]: statusById[c.status].color, ['--ai' as any]: ai?.color }}>
      {compact ? (
        <div className="card-compact-row">
          <span className="sdot" />
          {fresh && <span className="ai-dot" title={`Nuova proposta di ${ai.name}`} />}
          <span className="card-title">{c.title || 'Senza titolo'}</span>
        </div>
      ) : (
        <>
          <div className="card-top">
            <div className="chips">{ps.map(p => <PlatformChip key={p.id} p={p} />)}{c.format && <span className="fmt">{c.format}</span>}</div>
            {ai && (fresh
              ? <span className="ai-new" title={`Nuova proposta di ${ai.name}, non ancora aperta`}><Sparkles size={11} />Nuovo</span>
              : <span className="ai-tag" title={`Proposto da ${ai.name}`}><Sparkles size={12} /></span>)}
          </div>
          <div className="card-title">{c.title || 'Senza titolo'}</div>
          {c.status === 'idea' && c.notes.trim() && <div className="card-snippet">{c.notes.trim()}</div>}
          {(c.publish_date || (c.due_date && c.status !== 'pubblicato') || who || awaiting || c.compliance === 'dubbio' || c.compliance === 'da_riscrivere') && <div className="card-meta">
            {c.publish_date && (
              <span className={cx('meta', late && 'meta-late')}>
                <CalendarDays size={13} />{relDay(c.publish_date)}{c.publish_time ? ` · ${c.publish_time}` : ''}
              </span>
            )}
            {c.due_date && c.status !== 'pubblicato' && (
              <span className={cx('meta', isOverdue(c.due_date) && 'meta-late')} title="Scadenza"><Clock size={13} />{relDay(c.due_date)}</span>
            )}
            {comp && (c.compliance === 'dubbio' || c.compliance === 'da_riscrivere') && (
              <span className="meta" style={{ color: comp.color }} title={`Compliance: ${comp.label}`}><AlertTriangle size={13} />{comp.label}</span>
            )}
            {awaiting && (c.approved
              ? <span className="meta meta-approved" title="Approvata da Daniele"><BadgeCheck size={13} />Approvata</span>
              : <span className="meta meta-unchecked" title="Non ancora approvata da Daniele"><CircleDashed size={13} />Non approvata</span>)}
            <span className="grow" />
            <Avatar profile={who} />
          </div>}
        </>
      )}
      <FlagStrip c={c} platforms={platforms} />
    </div>
  )
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>
}
