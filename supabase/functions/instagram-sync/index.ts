// Aggiorna ogni notte i numeri dei post Instagram nell'app (tabella metrics, source 'instagram').
// Chiamata ogni notte da pg_cron (private.run_instagram_sync) con l'header x-cron-token.
// Segreti: IG_ACCESS_TOKEN (token dell'utente di sistema Meta, non scade).
// Opzionale: IG_USER_ID; se manca viene cercato tra le Pagine collegate al token.
import { createClient } from 'npm:@supabase/supabase-js@2'

const GRAPH = 'https://graph.facebook.com/v24.0'
const USERNAME = 'danieleanzellotti_consulente'

const codeFrom = (url: string) => url.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1] ?? null

async function graph(path: string, params: Record<string, string>, token: string) {
  const u = new URL(path.startsWith('http') ? path : GRAPH + path)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
  const body = await r.json()
  if (!r.ok) throw new Error(`Graph ${path}: ${r.status} ${JSON.stringify(body.error ?? body)}`)
  return body
}

async function findIgUser(token: string): Promise<string> {
  const env = Deno.env.get('IG_USER_ID')
  if (env) return env
  const res = await graph('/me/accounts', { fields: 'name,instagram_business_account{id,username},connected_instagram_account{id,username}', limit: '100' }, token)
  const accts = (res.data ?? []).flatMap((p: any) => [p.instagram_business_account, p.connected_instagram_account]).filter(Boolean)
  const ig = accts.find((a: any) => a.username === USERNAME) ?? accts[0]
  if (!ig) {
    // Account Instagram del portfolio non collegato a una Pagina: provo l'ID della risorsa business
    try { const r = await graph('/103112912453374', { fields: 'id,username' }, token); if (r.username) return r.id } catch (e) { throw new Error('Prova ID diretto: ' + String(e)) }
  }
  if (!ig) throw new Error('Nessun account Instagram collegato al token. Pagine viste: ' + JSON.stringify((res.data ?? []).map((p: any) => p.name)))
  return ig.id
}

// Statistiche di un post: views, likes, comments, shares, saved
async function insights(id: string, token: string) {
  const out: Record<string, number> = {}
  try {
    const res = await graph(`/${id}/insights`, { metric: 'views,likes,comments,shares,saved' }, token)
    for (const m of res.data ?? []) out[m.name] = Number(m.values?.[0]?.value ?? m.total_value?.value ?? 0)
  } catch (_) {
    // alcuni tipi (es. storie scadute, vecchi post) non supportano tutte le metriche
  }
  return out
}

Deno.serve(async (req) => {
  const token = Deno.env.get('IG_ACCESS_TOKEN')
  if (!token) return new Response('IG_ACCESS_TOKEN mancante', { status: 500 })
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: ok } = await sb.rpc('check_cron_token', { t: req.headers.get('x-cron-token') ?? '' })
  if (!ok) return new Response('Non autorizzato', { status: 401 })

  try {
    // 1. Tutti i post dell'account
    const igId = await findIgUser(token)
    const media: any[] = []
    let next: string | null = `/${igId}/media`
    let params: Record<string, string> = { fields: 'id,permalink,shortcode,timestamp,like_count,comments_count', limit: '50' }
    for (let i = 0; i < 20 && next; i++) {
      const res = await graph(next, params, token)
      media.push(...(res.data ?? []))
      next = res.paging?.next ?? null
      params = {}
    }
    const byCode = new Map<string, any>()
    const byDay = new Map<string, any[]>()
    for (const m of media) {
      const code = m.shortcode ?? codeFrom(m.permalink ?? '')
      if (code) byCode.set(code, m)
      const day = new Date(m.timestamp).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
      byDay.set(day, [...(byDay.get(day) ?? []), m])
    }

    // 2. Contenuti Instagram dell'app
    const { data: contents, error } = await sb.from('contents').select('id,title,links,status,publish_date').contains('platforms', ['instagram']).in('status', ['programmato', 'pubblicato'])
    if (error) throw error
    const { data: latest } = await sb.from('metrics').select('content_id,views,likes,comments,shares,saves,taken_at').eq('platform', 'instagram').order('taken_at', { ascending: false })
    const last = new Map<string, any>()
    for (const m of latest ?? []) if (!last.has(m.content_id)) last.set(m.content_id, m)

    let linked = 0
    const rows: any[] = []
    for (const c of contents ?? []) {
      let post: any = null
      for (const l of c.links ?? []) { const code = codeFrom(l.url ?? ''); if (code && byCode.has(code)) { post = byCode.get(code); break } }
      if (!post && c.publish_date && !(c.links ?? []).some((l: any) => codeFrom(l.url ?? ''))) {
        const same = byDay.get(c.publish_date) ?? []
        if (same.length === 1) { // un solo post quel giorno: lo collego
          post = same[0]
          await sb.from('contents').update({ links: [...(c.links ?? []), { label: 'Instagram', url: post.permalink }] }).eq('id', c.id)
          linked++
        }
      }
      if (!post) continue
      const s = await insights(post.id, token)
      const row = {
        views: s.views ?? null,
        likes: s.likes ?? post.like_count ?? null,
        comments: s.comments ?? post.comments_count ?? null,
        shares: s.shares ?? null,
        saves: s.saved ?? null,
      }
      const p = last.get(c.id)
      if (p && p.views === row.views && p.likes === row.likes && p.comments === row.comments && p.shares === row.shares && p.saves === row.saves) continue
      rows.push({ content_id: c.id, platform: 'instagram', source: 'instagram', created_by: null, ...row })
    }
    if (rows.length) { const { error: e } = await sb.from('metrics').insert(rows); if (e) throw e }
    return Response.json({ posts: media.length, contents: contents?.length ?? 0, linked, written: rows.length })
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 })
  }
})
