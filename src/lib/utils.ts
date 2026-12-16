import { format, parseISO, isToday, isTomorrow, isYesterday, differenceInCalendarDays } from 'date-fns'
import { it } from 'date-fns/locale'

export const fmt = (d: string | Date, f: string) => format(typeof d === 'string' ? parseISO(d) : d, f, { locale: it })
export const isoDay = (d: Date) => format(d, 'yyyy-MM-dd')

export function relDay(d: string | null): string {
  if (!d) return ''
  const x = parseISO(d)
  if (isToday(x)) return 'Oggi'
  if (isTomorrow(x)) return 'Domani'
  if (isYesterday(x)) return 'Ieri'
  const diff = differenceInCalendarDays(x, new Date())
  if (diff > 0 && diff < 7) return fmt(x, 'EEEE')
  return fmt(x, 'd MMM')
}

export const isOverdue = (d: string | null) => !!d && differenceInCalendarDays(parseISO(d), new Date()) < 0

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0]!.toUpperCase()).join('') || '?'

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'ora'
  if (s < 3600) return `${Math.floor(s / 60)} min fa`
  if (s < 86400) return `${Math.floor(s / 3600)} h fa`
  return fmt(iso, "d MMM 'alle' HH:mm")
}

// Proposte di Claude già aperte su questo dispositivo
const SEEN_KEY = 'studio-seen'
const seenListeners = new Set<() => void>()
let seen: Set<string> = (() => { try { return new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')) } catch { return new Set<string>() } })()
export function isSeen(id: string) { return seen.has(id) }
export function markSeen(id: string) {
  if (seen.has(id)) return
  seen = new Set(seen).add(id)
  localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-2000)))
  seenListeners.forEach(f => f())
}
export function subscribeSeen(f: () => void) { seenListeners.add(f); return () => { seenListeners.delete(f) } }
export function getSeenSnapshot() { return seen }
