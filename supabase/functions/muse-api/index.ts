// Accesso limitato per Muse (AI di Meta). La chiave MUSE_API_KEY dà solo le azioni qui sotto:
// leggere guida, regole e schede; creare idee e bozze; modificare le proprie; commentare.
// Non può approvare, programmare, pubblicare né eliminare. Per revocare l'accesso: cambiare o togliere il secret.
import { createClient } from 'npm:@supabase/supabase-js@2'

const BASE = `${Deno.env.get('SUPABASE_URL')}/functions/v1/muse-api`
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
class Bad extends Error { constructor(msg: string, public status = 400) { super(msg) } }
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const STATI = ['idea', 'bozza', 'da_creare', 'da_approvare', 'riserva', 'programmato', 'pubblicato']
const FORMATI = ['Video lungo', 'Reel', 'Carosello', 'Storia', 'Post', 'Articolo']

// Tollera spazi, virgolette e «Bearer» incollati per sbaglio insieme alla chiave
const clean = (s: string) => s.trim().replace(/^MUSE_API_KEY\s*=\s*/, '').replace(/^(Bearer\s+)+/i, '').replace(/^["'`]+|["'`]+$/g, '').trim()
const KEY = clean(Deno.env.get('MUSE_API_KEY') ?? '')

// null = accesso consentito, altrimenti il motivo del rifiuto (mai la chiave, nemmeno nei log)
async function denied(req: Request): Promise<string | null> {
  const given = clean(req.headers.get('authorization') ?? '') || clean(req.headers.get('x-muse-key') ?? '')
  const log = (motivo: string) => console.warn(JSON.stringify({ motivo, lunghezza_ricevuta: given.length, lunghezza_attesa: KEY.length }))
  if (KEY.length < 24) {
    log('secret assente o corto')
    return KEY ? 'La chiave MUSE_API_KEY salvata su Supabase è troppo corta: servono almeno 24 caratteri' : 'La chiave MUSE_API_KEY non è ancora salvata nei Secrets di Supabase'
  }
  if (!given) { log('chiave non inviata'); return 'La richiesta è arrivata senza chiave. Usa Authorization: Bearer <chiave>' }
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([h(given), h(KEY)])
  if (a.reduce((d, x, i) => d | (x ^ b[i]), 0) === 0) return null
  log('chiave diversa')
  return 'La chiave ricevuta è diversa da quella salvata su Supabase (MUSE_API_KEY)'
}

function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Bad(r.error.message)
  return r.data
}

const TEXT = ['title', 'script', 'caption', 'hashtags', 'notes', 'compliance_note']
async function body(req: Request, allowed: string[]) {
  let b: any
  try { b = await req.json() } catch { throw new Bad('JSON non valido') }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Bad('Serve un oggetto JSON')
  const extra = Object.keys(b).filter(k => !allowed.includes(k))
  if (extra.length) throw new Bad(`Campi non ammessi: ${extra.join(', ')}. Ammessi: ${allowed.join(', ')}`)
  for (const k of [...TEXT, 'body']) {
    if (b[k] != null && typeof b[k] !== 'string') throw new Bad(`${k} deve essere testo`)
    if ((b[k]?.length ?? 0) > 30000) throw new Bad(`${k} è troppo lungo`)
  }
  return b
}

const text = (description: string) => ({ type: 'string', description })
const draftProps = {
  title: text('Titolo della scheda'),
  script: text('Copione, pronto da leggere o copiare, senza etichette'),
  caption: text('Didascalia o descrizione'),
  hashtags: text('Hashtag separati da spazio'),
  notes: text('Perché questa idea, contesto, fonti'),
  compliance_note: text('Dubbi da far verificare a Daniele'),
  checks: {
    type: 'object',
    description: 'Autocontrollo sui 10 punti delle Regole: chiavi "1"-"10" con "si" o "no"; b1 = la banca non è nominata, b2 = nessun materiale della banca',
    properties: {
      ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(i + 1), { type: 'string', enum: ['si', 'no'] }])),
      b1: { type: 'boolean' }, b2: { type: 'boolean' },
    },
  },
}
const op = (operationId: string, summary: string, extra: object = {}) => ({ operationId, summary, responses: { 200: { description: 'OK' }, 400: { description: 'Errore, spiegato nel campo error' }, 401: { description: 'Chiave non valida' } }, ...extra })
const reqBody = (properties: object, required: string[]) => ({ requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', additionalProperties: false, required, properties } } } } })
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }
const openapi = {
  openapi: '3.0.3',
  info: { title: 'Studio Contenuti per Muse', version: '1.0.0', description: 'Legge le schede dei contenuti social e propone idee e bozze. Prima di ogni lavoro chiamare GET /inizia e seguire guida e regole. Non approva, non programma, non pubblica, non elimina.' },
  servers: [{ url: BASE }],
  security: [{ chiave: [] }],
  components: { securitySchemes: { chiave: { type: 'http', scheme: 'bearer' } } },
  paths: {
    '/inizia': { get: op('inizia', 'Guida per Muse e Regole aggiornate. Da leggere per prima, in ogni sessione.') },
    '/contenuti': {
      get: op('elencaContenuti', 'Elenco delle schede, dalla più recente, con un estratto del copione', { parameters: [
        { name: 'q', in: 'query', description: 'Parole da cercare in titolo e copione', schema: { type: 'string' } },
        { name: 'stato', in: 'query', schema: { type: 'string', enum: STATI } },
        { name: 'origine', in: 'query', schema: { type: 'string', enum: ['noi', 'claude', 'muse'] } },
        { name: 'pagina', in: 'query', description: '40 schede per pagina, da 1', schema: { type: 'integer', minimum: 1 } },
      ] }),
      post: op('creaContenuto', 'Crea una nuova idea o bozza', reqBody({
        ...draftProps,
        platforms: { type: 'array', minItems: 1, items: { type: 'string', enum: ['youtube', 'instagram', 'tiktok', 'linkedin'] } },
        status: { type: 'string', enum: ['idea', 'bozza'], default: 'idea' },
        format: { type: 'string', enum: FORMATI },
        links: { type: 'array', description: 'Fonti reali, mai inventate', items: { type: 'object', required: ['label', 'url'], properties: { label: { type: 'string' }, url: { type: 'string' } } } },
      }, ['title', 'platforms', 'checks'])),
    },
    '/contenuti/{id}': {
      parameters: [idParam],
      get: op('leggiContenuto', 'Una scheda completa, con i commenti'),
      patch: op('modificaBozza', 'Modifica una scheda creata da Muse, ancora in idea o bozza. Inviare solo i campi da cambiare.', reqBody(draftProps, [])),
    },
    '/contenuti/{id}/commenti': { parameters: [idParam], post: op('commenta', 'Aggiunge un commento firmato Muse', reqBody({ body: text('Testo del commento') }, ['body'])) },
  },
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const path = url.pathname.replace(/^.*?\/muse-api/, '').replace(/\/+$/, '')
  if (req.method === 'GET' && (path === '' || path === '/openapi.json')) return json(openapi)
  const no = await denied(req)
  if (no) return json({ error: no }, 401)
  const route = `${req.method} ${path}`

  if (route === 'GET /inizia') {
    const docs = must(await db.from('docs').select('slug,title,body,updated_at').in('slug', ['guida-muse', 'regole']))!
    const [guida, regole] = ['guida-muse', 'regole'].map(s => docs.find((d: any) => d.slug === s))
    if (!guida || !regole) throw new Bad('Guida o Regole mancanti: fermati e avvisa Daniele', 503)
    return json({ guida, regole })
  }

  if (route === 'GET /contenuti') {
    const p = url.searchParams
    const page = Math.max(1, Math.trunc(Number(p.get('pagina') ?? 1)) || 1)
    let q = db.from('contents').select('id,title,status,platforms,format,origin,publish_date,script', { count: 'exact' })
    const stato = p.get('stato'), origine = p.get('origine')
    if (stato) { if (!STATI.includes(stato)) throw new Bad(`stato ammesso: ${STATI.join(', ')}`); q = q.eq('status', stato) }
    if (origine) q = q.eq('origin', origine)
    // solo lettere, cifre e spazi: il testo entra in un filtro PostgREST
    const words = (p.get('q') ?? '').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 8)
    for (const w of words) q = q.or(`title.ilike.%${w}%,script.ilike.%${w}%`)
    const { data, error, count } = await q.order('updated_at', { ascending: false }).order('id').range((page - 1) * 40, page * 40 - 1)
    if (error) throw new Bad(error.message)
    return json({ totale: count, pagina: page, contenuti: data.map(({ script, ...c }: any) => ({ ...c, estratto: script.slice(0, 300) })) })
  }

  if (route === 'POST /contenuti') {
    const b = await body(req, [...TEXT, 'checks', 'platforms', 'status', 'format', 'links'])
    if (!b.checks || Object.keys(b.checks).length !== 12) throw new Bad('checks obbligatorio e completo: "1"-"10" con "si"/"no", b1 e b2 true/false')
    if (b.format != null && !FORMATI.includes(b.format)) throw new Bad(`format ammesso: ${FORMATI.join(', ')}`)
    if (!Array.isArray(b.platforms)) throw new Bad('platforms deve essere una lista')
    const links = b.links ?? []
    if (!Array.isArray(links) || links.some((l: any) => typeof l?.label !== 'string' || !/^https?:\/\//i.test(l?.url))) throw new Bad('links: lista di {label, url}, con url http(s)')
    const id = must(await db.rpc('muse_add_content', {
      p_title: b.title ?? '', p_platforms: b.platforms, p_status: b.status ?? 'idea', p_format: b.format ?? null,
      p_script: b.script ?? '', p_caption: b.caption ?? '', p_hashtags: b.hashtags ?? '', p_notes: b.notes ?? '',
      p_compliance_note: b.compliance_note ?? '', p_links: links.map((l: any) => ({ label: l.label, url: l.url })), p_checks: b.checks,
    }))
    return json({ id })
  }

  const m = path.match(/^\/contenuti\/([^/]+)(\/commenti)?$/)
  if (m) {
    const id = m[1]
    if (!UUID.test(id)) throw new Bad('id non valido')
    if (req.method === 'GET' && !m[2]) {
      const c: any = must(await db.from('contents').select('id,title,status,platforms,format,origin,publish_date,script,caption,hashtags,links,notes,compliance_note,compliance_checks,approved').eq('id', id).maybeSingle())
      if (!c) throw new Bad('Scheda non trovata', 404)
      // Note interne solo sulle schede di Muse
      if (c.origin !== 'muse') { delete c.notes; delete c.compliance_note; delete c.compliance_checks; return json(c) }
      const comments = must(await db.from('comments').select('body,created_at,ai,author,profiles(display_name)').eq('content_id', id).order('created_at'))!
      return json({ ...c, commenti: comments.map((x: any) => ({ da: x.profiles?.display_name ?? (x.ai === 'muse' ? 'Muse' : 'Claude'), testo: x.body, il: x.created_at })) })
    }
    if (req.method === 'PATCH' && !m[2]) {
      const b = await body(req, [...TEXT, 'checks'])
      if (!Object.keys(b).length) throw new Bad('Nessun campo da modificare')
      must(await db.rpc('muse_update_draft', { p_id: id, p_title: b.title, p_script: b.script, p_caption: b.caption, p_hashtags: b.hashtags, p_notes: b.notes, p_compliance_note: b.compliance_note, p_checks: b.checks }))
      return json({ ok: true })
    }
    if (req.method === 'POST' && m[2]) {
      const b = await body(req, ['body'])
      return json({ id: must(await db.rpc('muse_comment', { p_content_id: id, p_body: b.body ?? '' })) })
    }
  }
  return json({ error: `Azione inesistente. Elenco: ${BASE}/openapi.json` }, 404)
}

Deno.serve(async req => {
  try { return await handle(req) }
  catch (e) {
    if (e instanceof Bad) return json({ error: e.message }, e.status)
    console.error(e)
    return json({ error: 'Errore interno' }, 500)
  }
})
