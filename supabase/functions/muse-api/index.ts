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
const clean = (s: string) => s.trim().replace(/^MUSE_(API|ANALISI)_KEY\s*=\s*/, '').replace(/^(Bearer\s+)+/i, '').replace(/^["'`]+|["'`]+$/g, '').trim()
const KEY = clean(Deno.env.get('MUSE_API_KEY') ?? '')
const KEY_ANALISI = clean(Deno.env.get('MUSE_ANALISI_KEY') ?? '')
const sha = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const same = async (given: string, key: string) => {
  if (key.length < 24) return false
  const [a, b] = await Promise.all([sha(given), sha(key)])
  return a.reduce((d, x, i) => d | (x ^ b[i]), 0) === 0
}
// 'analisi' = può anche scrivere pubblicazioni, snapshot e report; 'schede' = schede e sola lettura dell'analisi.
// Senza MUSE_ANALISI_KEY, la chiave di Muse (MUSE_API_KEY) scrive anche l'analisi. Mai la chiave nei log.
async function access(req: Request): Promise<{ who: 'schede' | 'analisi' } | { error: string }> {
  const given = clean(req.headers.get('authorization') ?? '') || clean(req.headers.get('x-muse-key') ?? '')
  const log = (motivo: string) => console.warn(JSON.stringify({ motivo, lunghezza_ricevuta: given.length, lunghezza_attesa: KEY.length }))
  if (KEY.length < 24) {
    log('secret assente o corto')
    return { error: KEY ? 'La chiave MUSE_API_KEY salvata su Supabase è troppo corta: servono almeno 24 caratteri' : 'La chiave MUSE_API_KEY non è ancora salvata nei Secrets di Supabase' }
  }
  if (!given) { log('chiave non inviata'); return { error: 'La richiesta è arrivata senza chiave. Usa Authorization: Bearer <chiave>' } }
  if (await same(given, KEY_ANALISI)) return { who: 'analisi' }
  if (await same(given, KEY)) return { who: KEY_ANALISI.length < 24 ? 'analisi' : 'schede' }
  log('chiave diversa')
  return { error: 'La chiave ricevuta è diversa da quella salvata su Supabase (MUSE_API_KEY)' }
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


// ---------- Analisi delle performance ----------
const PIATTAFORME = ['instagram', 'tiktok', 'youtube', 'linkedin']
const FORMATI_PUB = ['Reel', 'Short', 'Video lungo', 'Carosello', 'Storia', 'Post', 'Articolo']
const PERIODI = ['lifetime', 'ultimi_7_giorni', 'ultimi_28_giorni', 'personalizzato']
const PERIODI_REPORT = ['settimanale', 'ultimi_28_giorni', 'mensile', 'personalizzato']
const FONTI = ['instagram_insights', 'tiktok_studio', 'youtube_studio', 'linkedin_analytics', 'manuale']
const PUB_FIELDS = ['platform', 'external_id', 'url', 'published_at', 'format', 'duration_seconds', 'title_on_platform', 'objective', 'cta_type', 'notes', 'match_status']
const SNAP_FIELDS = ['pubblicazione_id', 'collected_at', 'period_start', 'period_end', 'period_type', 'timezone', 'source', 'source_url', 'metrics', 'raw_metrics', 'unavailable_metrics', 'notes']
const ACC_FIELDS = ['platform', 'collected_at', 'period_start', 'period_end', 'period_type', 'timezone', 'source', 'metrics', 'format_distribution', 'audience_split', 'geography', 'unavailable_metrics', 'notes']
const REPORT_FIELDS = ['title', 'period_start', 'period_end', 'period_type', 'platforms', 'summary', 'data', 'osservazioni', 'ipotesi', 'conclusions', 'recommendations', 'limits']
const DATE = /^\d{4}-\d{2}-\d{2}$/
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

function check(b: any, allowed: string[], what: string) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Bad(`${what}: serve un oggetto JSON`)
  const extra = Object.keys(b).filter(k => !allowed.includes(k))
  if (extra.length) throw new Bad(`${what}: campi non ammessi: ${extra.join(', ')}. Ammessi: ${allowed.join(', ')}`)
}
async function jsonBody(req: Request) {
  try { return await req.json() } catch { throw new Bad('JSON non valido') }
}
function validDate(v: any, k: string, what: string, required = false) {
  if (v == null) { if (required) throw new Bad(`${what}: ${k} obbligatorio`); return }
  if (typeof v !== 'string' || !DATE.test(v)) throw new Bad(`${what}: ${k} deve essere una data AAAA-MM-GG`)
}
function validStamp(v: any, k: string, what: string, required = false) {
  if (v == null) { if (required) throw new Bad(`${what}: ${k} obbligatorio`); return }
  if (typeof v !== 'string' || !STAMP.test(v)) throw new Bad(`${what}: ${k} deve essere data e ora con fuso orario, per esempio 2026-12-31T12:00:00+01:00`)
}
function validObj(v: any, k: string, what: string) {
  if (v != null && (typeof v !== 'object' || Array.isArray(v))) throw new Bad(`${what}: ${k} deve essere un oggetto`)
}
function validPub(b: any, partial: boolean) {
  check(b, PUB_FIELDS, 'Pubblicazione')
  if (!partial || b.platform !== undefined) if (!PIATTAFORME.includes(b.platform)) throw new Bad(`platform ammessa: ${PIATTAFORME.join(', ')}`)
  if (b.format != null && !FORMATI_PUB.includes(b.format)) throw new Bad(`format ammesso: ${FORMATI_PUB.join(', ')}`)
  if (b.url != null && !/^https?:\/\//i.test(b.url)) throw new Bad('url deve iniziare con http(s)://')
  if (b.match_status != null && !['confermato', 'da_verificare'].includes(b.match_status)) throw new Bad('match_status ammesso: confermato, da_verificare')
  if (b.duration_seconds != null && (!Number.isInteger(b.duration_seconds) || b.duration_seconds < 0)) throw new Bad('duration_seconds deve essere un intero non negativo')
  validStamp(b.published_at, 'published_at', 'Pubblicazione')
  for (const k of ['external_id', 'url', 'title_on_platform', 'objective', 'cta_type', 'notes', 'match_status', 'format']) if (b[k] != null && typeof b[k] !== 'string') throw new Bad(`${k} deve essere testo`)
}
function validSnapshot(b: any, what: string, account: boolean) {
  check(b, account ? ACC_FIELDS : SNAP_FIELDS, what)
  if (account) { if (!PIATTAFORME.includes(b.platform)) throw new Bad(`${what}: platform ammessa: ${PIATTAFORME.join(', ')}`) }
  else if (typeof b.pubblicazione_id !== 'string' || !UUID.test(b.pubblicazione_id)) throw new Bad(`${what}: pubblicazione_id non valido`)
  if (!PERIODI.includes(b.period_type)) throw new Bad(`${what}: period_type ammesso: ${PERIODI.join(', ')}`)
  if (typeof b.source !== 'string' || !b.source) throw new Bad(`${what}: source obbligatoria (${FONTI.join(', ')})`)
  if (!account && !FONTI.includes(b.source)) throw new Bad(`${what}: source ammessa: ${FONTI.join(', ')}`)
  validStamp(b.collected_at, 'collected_at', what, true)
  validDate(b.period_start, 'period_start', what); validDate(b.period_end, 'period_end', what, true)
  if (b.period_start && b.period_start > b.period_end) throw new Bad(`${what}: period_start dopo period_end`)
  if (!b.metrics || typeof b.metrics !== 'object' || Array.isArray(b.metrics)) throw new Bad(`${what}: metrics obbligatorio (oggetto; non disponibile = null)`)
  for (const k of ['raw_metrics', 'format_distribution', 'audience_split', 'geography']) validObj(b[k], k, what)
  if (b.unavailable_metrics != null && (!Array.isArray(b.unavailable_metrics) || b.unavailable_metrics.some((x: any) => typeof x !== 'string'))) throw new Bad(`${what}: unavailable_metrics deve essere una lista di nomi`)
  if (b.timezone != null && typeof b.timezone !== 'string') throw new Bad(`${what}: timezone deve essere testo`)
}
function validReport(b: any, partial: boolean) {
  check(b, REPORT_FIELDS, 'Report')
  if (!partial && !(typeof b.title === 'string' && b.title.trim())) throw new Bad('Report: title obbligatorio')
  if (b.period_type != null && !PERIODI_REPORT.includes(b.period_type)) throw new Bad(`period_type ammesso: ${PERIODI_REPORT.join(', ')}`)
  validDate(b.period_start, 'period_start', 'Report'); validDate(b.period_end, 'period_end', 'Report')
  if (b.platforms != null && (!Array.isArray(b.platforms) || b.platforms.some((x: any) => !PIATTAFORME.includes(x)))) throw new Bad(`platforms: lista con valori tra ${PIATTAFORME.join(', ')}`)
  validObj(b.data, 'data', 'Report')
  for (const k of ['title', 'summary', 'osservazioni', 'ipotesi', 'conclusions', 'recommendations', 'limits']) {
    if (b[k] != null && typeof b[k] !== 'string') throw new Bad(`${k} deve essere testo`)
    if ((b[k]?.length ?? 0) > 30000) throw new Bad(`${k} è troppo lungo`)
  }
}
function needWrite(who: string) {
  if (who !== 'analisi') throw new Bad('Questa chiave può solo leggere i dati di analisi. Per scrivere serve la chiave di analisi (MUSE_ANALISI_KEY)', 403)
}
const page = (url: URL) => Math.max(1, Math.trunc(Number(url.searchParams.get('pagina') ?? 1)) || 1)

async function handleAnalisi(req: Request, url: URL, path: string, who: 'schede' | 'analisi'): Promise<Response | null> {
  const route = `${req.method} ${path}`
  const p = url.searchParams
  const enumParam = (k: string, allowed: string[]) => { const v = p.get(k); if (v && !allowed.includes(v)) throw new Bad(`${k} ammesso: ${allowed.join(', ')}`); return v }
  const dateParam = (k: string) => { const v = p.get(k); if (v && !DATE.test(v)) throw new Bad(`${k} deve essere una data AAAA-MM-GG`); return v }
  const idParam = (k: string) => { const v = p.get(k); if (v && !UUID.test(v)) throw new Bad(`${k} non valido`); return v }

  let m = path.match(/^\/contenuti\/([^/]+)\/pubblicazioni$/)
  if (m && req.method === 'POST') {
    needWrite(who)
    if (!UUID.test(m[1])) throw new Bad('id non valido')
    const b = await jsonBody(req); validPub(b, false)
    return json(must(await db.rpc('muse_add_pubblicazione', { p_content_id: m[1], p: b })))
  }

  if (route === 'GET /analisi/pubblicazioni') {
    const pg = page(url)
    const platform = enumParam('piattaforma', PIATTAFORME), stato = enumParam('stato', STATI)
    const da = dateParam('da'), a = dateParam('a'), contenuto = idParam('contenuto_id'), match = enumParam('match_status', ['confermato', 'da_verificare'])
    let q = db.from('pubblicazioni').select('*, contents!inner(title,status,origin)', { count: 'exact' })
    if (platform) q = q.eq('platform', platform)
    if (stato) q = q.eq('contents.status', stato)
    if (da) q = q.gte('published_at', da)
    if (a) q = q.lte('published_at', a + 'T23:59:59Z')
    if (contenuto) q = q.eq('contenuto_id', contenuto)
    if (match) q = q.eq('match_status', match)
    const { data, error, count } = await q.order('published_at', { ascending: false, nullsFirst: false }).order('id').range((pg - 1) * 100, pg * 100 - 1)
    if (error) throw new Bad(error.message)
    return json({ totale: count, pagina: pg, pubblicazioni: data })
  }
  m = path.match(/^\/analisi\/pubblicazioni\/([^/]+)$/)
  if (m && req.method === 'PATCH') {
    needWrite(who)
    if (!UUID.test(m[1])) throw new Bad('id non valido')
    const b = await jsonBody(req); validPub(b, true)
    if (!Object.keys(b).length) throw new Bad('Nessun campo da modificare')
    must(await db.rpc('muse_update_pubblicazione', { p_id: m[1], p: b }))
    return json({ id: m[1], esito: 'aggiornato' })
  }

  if (route === 'POST /analisi/snapshot') {
    needWrite(who)
    const b = await jsonBody(req)
    check(b, ['snapshot'], 'Invio snapshot')
    if (!Array.isArray(b.snapshot) || !b.snapshot.length) throw new Bad('snapshot: serve una lista non vuota')
    if (b.snapshot.length > 100) throw new Bad('Massimo 100 snapshot per invio')
    // Gli errori di forma non bloccano gli altri elementi: tornano per riga
    const ok: any[] = [], errors = new Map<number, string>()
    b.snapshot.forEach((s: any, i: number) => { try { validSnapshot(s, `snapshot[${i}]`, false); ok.push([i, s]) } catch (e) { errors.set(i, (e as Error).message) } })
    const done: any[] = ok.length ? must(await db.rpc('muse_upsert_snapshots', { p: ok.map(([, s]) => s) })) as any[] : []
    const risultati = b.snapshot.map((_: any, i: number) => {
      if (errors.has(i)) return { indice: i, esito: 'errore', error: errors.get(i) }
      const j = ok.findIndex(([k]) => k === i)
      return { ...done[j], indice: i }
    })
    return json({ risultati, creati: risultati.filter((r: any) => r.esito === 'creato').length, aggiornati: risultati.filter((r: any) => r.esito === 'aggiornato').length, errori: risultati.filter((r: any) => r.esito === 'errore').length })
  }
  if (route === 'GET /analisi/snapshot') {
    const pg = page(url)
    const platform = enumParam('piattaforma', PIATTAFORME), periodo = enumParam('periodo', PERIODI)
    const pub = idParam('pubblicazione_id'), dal = dateParam('raccolti_dal'), al = dateParam('raccolti_al')
    let q = db.from('metriche_snapshot').select('*, pubblicazioni!inner(platform,contenuto_id,url)', { count: 'exact' })
    if (platform) q = q.eq('pubblicazioni.platform', platform)
    if (periodo) q = q.eq('period_type', periodo)
    if (pub) q = q.eq('pubblicazione_id', pub)
    if (dal) q = q.gte('collected_at', dal)
    if (al) q = q.lte('collected_at', al + 'T23:59:59Z')
    const { data, error, count } = await q.order('collected_at', { ascending: false }).order('id').range((pg - 1) * 100, pg * 100 - 1)
    if (error) throw new Bad(error.message)
    return json({ totale: count, pagina: pg, snapshot: data })
  }

  if (route === 'POST /analisi/account-snapshot') {
    needWrite(who)
    const b = await jsonBody(req); validSnapshot(b, 'Snapshot account', true)
    return json(must(await db.rpc('muse_upsert_account_snapshot', { p: b })))
  }
  if (route === 'GET /analisi/account-snapshot') {
    const pg = page(url)
    const platform = enumParam('piattaforma', PIATTAFORME), periodo = enumParam('periodo', PERIODI)
    let q = db.from('account_snapshot').select('*', { count: 'exact' })
    if (platform) q = q.eq('platform', platform)
    if (periodo) q = q.eq('period_type', periodo)
    const { data, error, count } = await q.order('collected_at', { ascending: false }).order('id').range((pg - 1) * 100, pg * 100 - 1)
    if (error) throw new Bad(error.message)
    return json({ totale: count, pagina: pg, snapshot: data })
  }

  if (route === 'GET /analisi/report') {
    const pg = page(url)
    const stato = enumParam('stato', ['bozza', 'da_revisionare', 'approvato', 'archiviato'])
    let q = db.from('report_analisi').select('id,title,period_start,period_end,period_type,platforms,author,status,summary,created_at,updated_at', { count: 'exact' })
    if (stato) q = q.eq('status', stato)
    const { data, error, count } = await q.order('updated_at', { ascending: false }).order('id').range((pg - 1) * 40, pg * 40 - 1)
    if (error) throw new Bad(error.message)
    return json({ totale: count, pagina: pg, report: data })
  }
  if (route === 'POST /analisi/report') {
    needWrite(who)
    const b = await jsonBody(req); validReport(b, false)
    return json({ id: must(await db.rpc('muse_add_report', { p: b })) })
  }
  m = path.match(/^\/analisi\/report\/([^/]+)(\/commenti)?$/)
  if (m) {
    if (!UUID.test(m[1])) throw new Bad('id non valido')
    if (req.method === 'GET' && !m[2]) {
      const r = must(await db.from('report_analisi').select('*').eq('id', m[1]).maybeSingle())
      if (!r) throw new Bad('Report non trovato', 404)
      const cs = must(await db.from('report_commenti').select('body,created_at,ai,profiles(display_name)').eq('report_id', m[1]).order('created_at'))!
      return json({ ...(r as object), commenti: cs.map((x: any) => ({ da: x.profiles?.display_name ?? (x.ai === 'muse' ? 'Muse' : 'Claude'), testo: x.body, il: x.created_at })) })
    }
    if (req.method === 'PATCH' && !m[2]) {
      needWrite(who)
      const b = await jsonBody(req); validReport(b, true)
      if (!Object.keys(b).length) throw new Bad('Nessun campo da modificare')
      must(await db.rpc('muse_update_report', { p_id: m[1], p: b }))
      return json({ id: m[1], esito: 'aggiornato' })
    }
    if (req.method === 'POST' && m[2]) {
      needWrite(who)
      const b = await jsonBody(req); check(b, ['body'], 'Commento')
      if (typeof b.body !== 'string' || (b.body.length > 30000)) throw new Bad('body deve essere testo')
      return json({ id: must(await db.rpc('muse_comment_report', { p_report_id: m[1], p_body: b.body })) })
    }
  }
  return null
}

const anyObj = (description: string) => ({ type: 'object', description, additionalProperties: true })
const pubProps = {
  platform: { type: 'string', enum: PIATTAFORME }, external_id: text('ID del contenuto sulla piattaforma, se disponibile'),
  url: text('Link pubblico reale'), published_at: { type: 'string', format: 'date-time', description: 'Data e ora con fuso orario' },
  format: { type: 'string', enum: FORMATI_PUB }, duration_seconds: { type: 'integer', minimum: 0 }, title_on_platform: text('Titolo sulla piattaforma'),
  objective: text('scoperta, fiducia, conversione, presenza'), cta_type: { type: 'string', enum: ['salvataggio', 'commento', 'visita_profilo', 'link_in_bio', 'video_lungo', 'nessuna'] },
  notes: text('Note'), match_status: { type: 'string', enum: ['confermato', 'da_verificare'], description: 'da_verificare se l\'abbinamento scheda-contenuto è incerto' },
}
const snapProps = {
  collected_at: { type: 'string', format: 'date-time', description: 'Quando hai letto il dato' },
  period_start: { type: 'string', format: 'date', nullable: true }, period_end: { type: 'string', format: 'date' },
  period_type: { type: 'string', enum: PERIODI }, timezone: { type: 'string', example: 'Europe/Rome' },
  metrics: { ...anyObj('Metriche normalizzate. Non disponibile = null, MAI zero. Chiavi ammesse: views, viewers, likes, comments, shares, saves, reposts, profile_visits, profile_activity, link_clicks, new_followers, followers_gained/lost, net_followers, average_watch_seconds, completion_rate, interactions, views_followers, views_non_followers, bio_link_taps, video_views, profile_views, favorites, total_play_seconds, traffic_*_percent, new_viewers_percent, returning_viewers_percent, audience_italy_percent, watch_hours, unique_viewers, impressions, impressions_ctr, subscribers_gained/lost, net_subscribers, playlist_saves, appointment_requests (aggregato), appointment_source, utm_*'), },
  unavailable_metrics: { type: 'array', items: { type: 'string' } }, notes: text('Limiti, definizioni particolari, discrepanze'),
}
const risultatoRiga = { type: 'object', properties: { indice: { type: 'integer' }, id: { type: 'string', format: 'uuid' }, esito: { type: 'string', enum: ['creato', 'aggiornato', 'errore'] }, error: { type: 'string' } } }
const readOp = (operationId: string, summary: string, parameters: object[] = []) => op(operationId, summary, { parameters })
const q = (name: string, description: string, schema: object = { type: 'string' }) => ({ name, in: 'query', description, schema })
const exInstagram = { pubblicazione_id: '00000000-0000-4000-8000-000000000001', collected_at: '2026-12-31T12:00:00+01:00', period_start: '2026-12-01', period_end: '2026-12-28', period_type: 'ultimi_28_giorni', timezone: 'Europe/Rome', source: 'instagram_insights', metrics: { views: 562, views_non_followers: 405, likes: 15, comments: 0, saves: 1, profile_visits: null, new_followers: 1 }, unavailable_metrics: ['shares', 'profile_visits'], notes: 'Per i Reel Instagram non restituisce Profile Visits per contenuto; Profile activity è una metrica diversa.' }
const exYoutube = { pubblicazione_id: '00000000-0000-4000-8000-000000000002', collected_at: '2026-12-31T12:00:00+01:00', period_start: '2026-11-28', period_end: '2026-12-25', period_type: 'ultimi_28_giorni', timezone: 'Europe/Rome', source: 'youtube_studio', metrics: { views: 2437, average_watch_seconds: 51, shares: 5, comments: 10, subscribers_gained: 3, subscribers_lost: 0, net_subscribers: 3, playlist_saves: null, profile_visits: null }, unavailable_metrics: ['playlist_saves', 'profile_visits'], notes: 'YouTube Studio non mostra salvataggi playlist e visite al canale attribuite al singolo contenuto.' }
const exTiktok = { pubblicazione_id: '00000000-0000-4000-8000-000000000003', collected_at: '2026-12-31T12:00:00+01:00', period_start: '2026-12-01', period_end: '2026-12-28', period_type: 'ultimi_28_giorni', timezone: 'Europe/Rome', source: 'tiktok_studio', metrics: { video_views: 1180, likes: 64, comments: 3, shares: 7, favorites: 12, average_watch_seconds: 14, total_play_seconds: 16520, profile_views: 21, traffic_for_you_percent: 88.5, audience_italy_percent: 71, new_viewers_percent: 82, returning_viewers_percent: 18, saves: null }, unavailable_metrics: ['saves'], notes: 'TikTok Studio chiama «favorites» i salvataggi: tenuti nel campo originale.' }
const jsonRes = (description: string, schema: object) => ({ description, content: { 'application/json': { schema } } })
Object.assign(openapi.paths, {
  '/contenuti/{id}/pubblicazioni': { parameters: [idParam], post: op('abbinaPubblicazione', 'Abbina la scheda a un contenuto pubblicato. Idempotente: se esiste già restituisce l\'id con esito "esistente". Serve la chiave di analisi. Mostra prima il testo a Daniele.', { ...reqBody(pubProps, ['platform']), responses: { 200: jsonRes('{id, esito: creato|esistente}', { type: 'object', properties: { id: { type: 'string', format: 'uuid' }, esito: { type: 'string' } } }), 400: { description: 'Errore, spiegato nel campo error' }, 401: { description: 'Chiave non valida' }, 403: { description: 'Chiave solo in lettura per l\'analisi' } } }) },
  '/analisi/pubblicazioni': { get: readOp('elencaPubblicazioni', 'Pubblicazioni collegate alle schede, 100 per pagina', [q('piattaforma', 'instagram, tiktok, youtube, linkedin'), q('stato', 'Stato della scheda'), q('da', 'Pubblicate dal AAAA-MM-GG'), q('a', 'Pubblicate fino al AAAA-MM-GG'), q('contenuto_id', 'Id della scheda'), q('match_status', 'confermato o da_verificare'), q('pagina', 'Da 1', { type: 'integer' })]) },
  '/analisi/pubblicazioni/{id}': { parameters: [idParam], patch: op('correggiPubblicazione', 'Corregge URL, data, formato, obiettivo, CTA o stato dell\'abbinamento. Inviare solo i campi da cambiare.', reqBody(pubProps, [])) },
  '/analisi/snapshot': {
    get: readOp('elencaSnapshot', 'Snapshot delle metriche per pubblicazione', [q('piattaforma', 'Piattaforma'), q('periodo', PERIODI.join(', ')), q('pubblicazione_id', 'Id pubblicazione'), q('raccolti_dal', 'Raccolti dal AAAA-MM-GG'), q('raccolti_al', 'Raccolti fino al AAAA-MM-GG'), q('pagina', 'Da 1', { type: 'integer' })]),
    post: op('inviaSnapshot', 'Inserisce o aggiorna in blocco (max 100). Stessa pubblicazione + fonte + periodo = aggiorna, non duplica. Ogni riga ha il suo esito: controlla "risultati".', {
      requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', additionalProperties: false, required: ['snapshot'], properties: { snapshot: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'object', additionalProperties: false, required: ['pubblicazione_id', 'collected_at', 'period_end', 'period_type', 'source', 'metrics'], properties: { pubblicazione_id: { type: 'string', format: 'uuid' }, source: { type: 'string', enum: FONTI }, source_url: { type: 'string' }, raw_metrics: anyObj('Nomi originali della piattaforma'), ...snapProps } } } } }, examples: { instagram: { value: { snapshot: [exInstagram] } }, youtube: { value: { snapshot: [exYoutube] } }, tiktok: { value: { snapshot: [exTiktok] } } } } } },
      responses: { 200: jsonRes('Esito per riga', { type: 'object', properties: { risultati: { type: 'array', items: risultatoRiga }, creati: { type: 'integer' }, aggiornati: { type: 'integer' }, errori: { type: 'integer' } } }), 400: { description: 'Errore, spiegato nel campo error' }, 401: { description: 'Chiave non valida' }, 403: { description: 'Chiave solo in lettura per l\'analisi' } },
    }),
  },
  '/analisi/account-snapshot': {
    get: readOp('elencaSnapshotAccount', 'Totali di canale per periodo', [q('piattaforma', 'Piattaforma'), q('periodo', PERIODI.join(', ')), q('pagina', 'Da 1', { type: 'integer' })]),
    post: op('inviaSnapshotAccount', 'Inserisce o aggiorna i totali di canale (stessa piattaforma + fonte + periodo = aggiorna)', reqBody({ platform: { type: 'string', enum: PIATTAFORME }, source: text('Fonte, per esempio instagram_insights'), ...snapProps, format_distribution: anyObj('Distribuzione per formato'), audience_split: anyObj('follower/non follower o nuovi/abituali'), geography: anyObj('Geografia principale') }, ['platform', 'collected_at', 'period_end', 'period_type', 'source', 'metrics'])),
  },
  '/analisi/report': {
    get: readOp('elencaReport', 'Elenco dei report analitici', [q('stato', 'bozza, da_revisionare, approvato, archiviato'), q('pagina', 'Da 1', { type: 'integer' })]),
    post: op('creaReport', 'Crea un report sempre in stato bozza. Mostra prima il testo a Daniele. Solo Daniele può approvarlo.', reqBody(reportProps(), ['title'])),
  },
  '/analisi/report/{id}': { parameters: [idParam], get: op('leggiReport', 'Un report completo, con i commenti'), patch: op('modificaReport', 'Modifica un tuo report ancora in bozza. Inviare solo i campi da cambiare.', reqBody(reportProps(), [])) },
  '/analisi/report/{id}/commenti': { parameters: [idParam], post: op('commentaReport', 'Commento firmato Muse a un report', reqBody({ body: text('Testo del commento') }, ['body'])) },
})
openapi.info.version = '1.1.0'
openapi.info.description += ' Analisi: Muse legge le metriche fuori dall\'app e le invia strutturate; non disponibile = null, mai zero. Le scritture di analisi richiedono la chiave dedicata.'
function reportProps() {
  return {
    title: text('Titolo'), period_start: { type: 'string', format: 'date' }, period_end: { type: 'string', format: 'date' },
    period_type: { type: 'string', enum: PERIODI_REPORT }, platforms: { type: 'array', items: { type: 'string', enum: PIATTAFORME } },
    summary: text('Sintesi'), data: anyObj('Tabelle e dati strutturati, anche la riconciliazione tra piattaforme'),
    osservazioni: text('Dato osservato'), ipotesi: text('Ipotesi, distinte dai dati'), conclusions: text('Conclusioni'),
    recommendations: text('Raccomandazioni e prossime azioni: solo proposte, mai schede'), limits: text('Limiti dei dati e metriche non disponibili'),
  }
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const path = url.pathname.replace(/^.*?\/muse-api/, '').replace(/\/+$/, '')
  if (req.method === 'GET' && (path === '' || path === '/openapi.json')) return json(openapi)
  const acc = await access(req)
  if ('error' in acc) return json({ error: acc.error }, 401)
  const who = acc.who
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

  if (path.startsWith('/analisi') || /^\/contenuti\/[^/]+\/pubblicazioni$/.test(path)) {
    const r = await handleAnalisi(req, url, path, who)
    if (r) return r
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
