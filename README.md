# Studio Contenuti

App web installabile (PWA) per organizzare i contenuti social: bacheca per stato, calendario editoriale con drag and drop, elenco filtrabile, scheda con copione, didascalia, link, checklist e commenti. Aggiornamento in tempo reale tra i dispositivi.

## Stack
- React + Vite + TypeScript, PWA (vite-plugin-pwa)
- Supabase: login email/password, Postgres, realtime
- Hosting: Cloudflare Pages (build `npm run build`, output `dist`)

## Avvio locale
```
npm install
npm run dev
```
Senza variabili d'ambiente parte in **modalità prova** (dati nel browser).

## Configurazione Supabase
1. Esegui `supabase/schema.sql` nell'SQL editor.
2. Inserisci le due email autorizzate: `insert into allowed_emails (email) values ('...'), ('...');`
3. Authentication → disattiva le nuove registrazioni e crea i due utenti.
4. Copia URL e chiave anon in `.env` (vedi `.env.example`) e nelle variabili di Cloudflare Pages.
