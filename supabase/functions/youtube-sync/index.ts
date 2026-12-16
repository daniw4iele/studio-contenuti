// Aggiorna ogni notte i numeri dei video YouTube nell'app (tabella metrics, source 'youtube').
// Chiamata ogni notte da pg_cron (private.run_youtube_sync) con l'header x-cron-token.
// Segreti: YOUTUBE_API_KEY. SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY sono forniti da Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CHANNEL_ID = 'UCDERCXMv_wRIUpsvRIycSUA'
const YT = 'https://www.googleapis.com/youtube/v3'

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(titolo di lavoro\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const videoIdFrom = (url: string) => url.match(/(?:youtu\.be\/|v=|shorts\/)([A-Za-z0-9_-]{11})/)?.[1] ?? null

async function yt(path: string, params: Record<string, string>, key: string) {
  const u = new URL(YT + path)
  for (const [k, v] of Object.entries({ ...params, key })) u.searchParams.set(k, v)
  const r = await fetch(u)
  if (!r.ok) throw new Error(`YouTube ${path}: ${r.status} ${await r.text()}`)
  return r.json()
}

Deno.serve(async (req) => {
  const key = Deno.env.get('YOUTUBE_API_KEY')
  if (!key) return new Response('YOUTUBE_API_KEY mancante', { status: 500 })
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  // Solo il job notturno (pg_cron) conosce questo token
  const { data: ok } = await sb.rpc('check_cron_token', { t: req.headers.get('x-cron-token') ?? '' })
  if (!ok) return new Response('Non autorizzato', { status: 401 })

  // 1. Tutti i video del canale
  const uploads = 'UU' + CHANNEL_ID.slice(2)
  const ids: string[] = []
  const titles = new Map<string, string>()
  let pageToken = ''
  for (let i = 0; i < 20; i++) {
    const res = await yt('/playlistItems', { part: 'snippet', playlistId: uploads, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, key)
    for (const it of res.items ?? []) { const id = it.snippet.resourceId.videoId; ids.push(id); titles.set(id, it.snippet.title) }
    if (!res.nextPageToken) break
    pageToken = res.nextPageToken
  }
  const stats = new Map<string, { views: number; likes: number | null; comments: number | null }>()
  for (let i = 0; i < ids.length; i += 50) {
    const res = await yt('/videos', { part: 'statistics', id: ids.slice(i, i + 50).join(',') }, key)
    for (const v of res.items ?? []) stats.set(v.id, {
      views: Number(v.statistics.viewCount ?? 0),
      likes: v.statistics.likeCount != null ? Number(v.statistics.likeCount) : null,
      comments: v.statistics.commentCount != null ? Number(v.statistics.commentCount) : null,
    })
  }
  const byTitle = new Map([...titles].map(([id, t]) => [norm(t), id]))

  // 2. Contenuti YouTube dell'app
  const { data: contents, error } = await sb.from('contents').select('id,title,links,status').contains('platforms', ['youtube']).in('status', ['programmato', 'pubblicato'])
  if (error) throw error
  const { data: latest } = await sb.from('metrics').select('content_id,views,likes,comments,taken_at').eq('platform', 'youtube').order('taken_at', { ascending: false })
  const last = new Map<string, any>()
  for (const m of latest ?? []) if (!last.has(m.content_id)) last.set(m.content_id, m)

  let linked = 0, written = 0
  const rows: any[] = []
  for (const c of contents ?? []) {
    let vid: string | null = null
    for (const l of c.links ?? []) { vid = videoIdFrom(l.url ?? ''); if (vid) break }
    if (!vid) {
      vid = byTitle.get(norm(c.title)) ?? null
      if (vid) { // collega il video trovato per titolo
        await sb.from('contents').update({ links: [...(c.links ?? []), { label: 'YouTube', url: `https://youtu.be/${vid}` }] }).eq('id', c.id)
        linked++
      }
    }
    const s = vid ? stats.get(vid) : null
    if (!s) continue
    const p = last.get(c.id)
    if (p && p.views === s.views && p.likes === s.likes && p.comments === s.comments) continue
    rows.push({ content_id: c.id, platform: 'youtube', source: 'youtube', views: s.views, likes: s.likes, comments: s.comments, created_by: null })
  }
  if (rows.length) { const { error: e } = await sb.from('metrics').insert(rows); if (e) throw e; written = rows.length }
  return Response.json({ videos: ids.length, contents: contents?.length ?? 0, linked, written })
})
