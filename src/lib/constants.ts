import type { AiId, StatusId, Compliance, Platform } from './types'

// Le AI che propongono contenuti nell'app
export const AIS: { id: AiId; name: string; color: string }[] = [
  { id: 'claude', name: 'Claude', color: '#8E4EC6' },
  { id: 'muse', name: 'Muse', color: '#0A7CFF' },
]
export const aiById = (id?: string | null) => AIS.find(a => a.id === id)

export const STATUSES: { id: StatusId; label: string; short: string; color: string; hint: string }[] = [
  { id: 'idea', label: 'Cassetto idee', short: 'Idea', color: '#8B8D98', hint: 'Spunti nostri, di Claude o di Muse' },
  { id: 'bozza', label: 'Bozza', short: 'Bozza', color: '#E5A000', hint: 'Testo da revisionare' },
  { id: 'da_creare', label: 'Da girare / Canva', short: 'Da creare', color: '#E5484D', hint: 'Riprese o grafica da fare' },
  { id: 'da_approvare', label: 'Da approvare', short: 'Da approvare', color: '#8E4EC6', hint: 'Pronto, manca l’ok' },
  { id: 'riserva', label: 'Riserva sempreverde', short: 'Riserva', color: '#12A594', hint: 'Video lunghi YouTube e Reel, senza data' },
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

// La «riserva» è per i video lunghi su YouTube (solo YouTube, privati) e per i Reel (qualsiasi piattaforma): sempre senza data finché non vengono programmati.
export const RISERVA_FORMAT = 'Video lungo'
export const RISERVA_PLATFORM = 'youtube'
export const canBeRiserva = (c: { format: string | null; platforms: string[] }) =>
  (c.format === RISERVA_FORMAT && c.platforms.length === 1 && c.platforms[0] === RISERVA_PLATFORM) ||
  (normFormat(c.format) === 'Reel' && c.platforms.length >= 1)

// «Reel» = qualsiasi video breve (Reel, TikTok, YouTube Short): un solo formato, nessuna distinzione per canale.
// Su YouTube un Reel vale come Short. Il vecchio valore «Short» resta nei dati ma si legge come «Reel».
export const FORMATS = ['Video lungo', 'Reel', 'Carosello', 'Storia', 'Post', 'Articolo']
export const normFormat = (f: string | null | undefined) => (f === 'Short' ? 'Reel' : f ?? null)

export const COMPLIANCE: { id: Compliance; label: string; color: string }[] = [
  { id: 'non_controllata', label: 'Non controllata', color: '#8B8D98' },
  { id: 'superata', label: 'Superata', color: '#30A46C' },
  { id: 'da_riscrivere', label: 'Da riscrivere', color: '#E5A000' },
  { id: 'dubbio', label: 'Dubbio', color: '#E5484D' },
]

// Dalla pagina Notion «Regole», sezione 1. Il contenuto passa se TUTTE le risposte sono «no».
export const COMPLIANCE_QUESTIONS: { id: string; text: string; short: string }[] = [
  { id: '1', short: 'Strumento specifico', text: 'Nomina uno strumento specifico (ETF, fondo, azione, obbligazione, prodotto, emittente, ISIN)?' },
  { id: '2', short: 'Confronto tra strumenti', text: 'Confronta strumenti, o dice quale strumento è meglio di un altro?' },
  { id: '3', short: 'Portafoglio o allocazione', text: 'Mostra o descrive un portafoglio, un’asset allocation, una percentuale di composizione («60/40», «dove metterei X euro»)?' },
  { id: '4', short: 'Rendimenti o simulazioni', text: 'Mostra rendimenti passati, simulazioni, grafici di performance o proiezioni?' },
  { id: '5', short: 'Promessa di risultato', text: 'Promette o lascia intendere un risultato, un guadagno o l’assenza di rischio?' },
  { id: '6', short: 'Consiglio personalizzato', text: 'Dà un consiglio personalizzato («tu dovresti…») invece di un principio generale?' },
  { id: '7', short: 'Indipendente / fee-only', text: 'Presenta Daniele come indipendente, fee-only, o contrappone se stesso alle banche o ai «distributori»?' },
  { id: '8', short: 'Attacchi o nome banca', text: 'Attacca banche, colleghi o altri operatori, o usa il nome della banca in modo improprio?' },
  { id: '9', short: 'Urgenza o pressione', text: 'Crea urgenza o pressione («ora o mai», «non perdere l’occasione»)?' },
  { id: '10', short: 'Dati di clienti', text: 'Include dati personali o storie riconoscibili di clienti?' },
]
export const COMPLIANCE_DUTIES: { id: string; text: string }[] = [
  { id: 'b1', text: 'Il nome della banca non compare nel contenuto' },
  { id: 'b2', text: 'Nessun materiale che richiami la banca (loghi, grafiche) senza autorizzazione' },
]

// Solo questo account può mettere «Approvato da Daniele» = sì (regola applicata anche dal database)
export const APPROVER_IDS = ['1cd930fb-43ee-4519-8e16-507d82ee6d14', 'demo-1']

export const DOC_AREAS: { id: string; label: string }[] = [
  { id: 'regole', label: 'Regole' },
  { id: 'contesto', label: 'Contesto' },
  { id: 'stato', label: 'Stati e storici' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
]
