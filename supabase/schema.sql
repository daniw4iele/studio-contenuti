-- Studio Contenuti: schema Supabase
-- Accesso consentito solo alle email elencate in public.allowed_emails.

create extension if not exists pgcrypto;

-- ---------- Accesso ----------
create table if not exists public.allowed_emails (
  email text primary key
);

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.allowed_emails
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------- Profili ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '',
  color text not null default '#0090FF'
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Piattaforme ----------
create table if not exists public.platforms (
  id text primary key,
  name text not null,
  color text not null,
  active boolean not null default true,
  position int not null default 0
);

insert into public.platforms (id, name, color, active, position) values
  ('youtube', 'YouTube', '#E5484D', true, 1),
  ('instagram', 'Instagram', '#D6409F', true, 2),
  ('tiktok', 'TikTok', '#1C1C1F', true, 3),
  ('linkedin', 'LinkedIn', '#0A66C2', false, 4)
on conflict (id) do nothing;

-- ---------- Contenuti ----------
do $$ begin
  create type public.content_status as enum ('idea','bozza','da_creare','da_approvare','programmato','pubblicato');
exception when duplicate_object then null; end $$;

create table if not exists public.contents (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  status public.content_status not null default 'idea',
  platforms text[] not null default '{}',
  format text,
  publish_date date,
  publish_time text,
  due_date date,
  assignee uuid references public.profiles(id) on delete set null,
  origin text not null default 'noi' check (origin in ('noi','claude','muse')),
  script text not null default '',
  caption text not null default '',
  hashtags text not null default '',
  links jsonb not null default '[]'::jsonb,
  compliance text not null default 'non_controllata'
    check (compliance in ('non_controllata','superata','da_riscrivere','dubbio')),
  compliance_note text not null default '',
  notes text not null default '',
  position double precision not null default 0,
  notion_id text unique,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists contents_status_idx on public.contents (status);
create index if not exists contents_date_idx on public.contents (publish_date);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;

drop trigger if exists contents_touch on public.contents;
create trigger contents_touch before update on public.contents
  for each row execute function public.touch_updated_at();

-- ---------- Checklist e commenti ----------
create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.contents on delete cascade,
  text text not null default '',
  done boolean not null default false,
  position double precision not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists checklist_content_idx on public.checklist_items (content_id);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  content_id uuid not null references public.contents on delete cascade,
  author uuid default auth.uid() references public.profiles(id) on delete set null,
  ai text check (ai in ('claude','muse')), -- autore AI; null con author null = Claude
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists comments_content_idx on public.comments (content_id);

-- ---------- Sicurezza (RLS) ----------
alter table public.allowed_emails enable row level security;
alter table public.profiles enable row level security;
alter table public.platforms enable row level security;
alter table public.contents enable row level security;
alter table public.checklist_items enable row level security;
alter table public.comments enable row level security;

do $$
declare t text;
begin
  foreach t in array array['profiles','platforms','contents','checklist_items','comments'] loop
    execute format('drop policy if exists "membri" on public.%I', t);
    execute format(
      'create policy "membri" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

-- ---------- Realtime ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','platforms','contents','checklist_items','comments'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------- Riserva sempreverde ----------
-- Stato «riserva»: solo Video lungo su YouTube, senza data; privati su YouTube finché non vengono programmati.
alter type public.content_status add value if not exists 'riserva' before 'programmato';
-- (da eseguire dopo il comando sopra, in una transazione separata)
alter table public.contents drop constraint if exists contents_riserva_check;
alter table public.contents add constraint contents_riserva_check check (
  status <> 'riserva' or (format = 'Video lungo' and platforms = array['youtube']::text[] and publish_date is null and publish_time is null)
);
-- claude_add_content accetta p_status in ('idea','bozza','riserva') (riserva: Video lungo + youtube + nessuna data);
-- claude_update_draft modifica schede di Claude in 'idea', 'bozza' o 'riserva'. Definizioni aggiornate nelle migrations su Supabase.
-- Formato: «Reel» vale per qualsiasi video breve (Reel, TikTok, YouTube Short); l'app legge il vecchio «Short» come «Reel».

-- Metriche e aggiornamento notturno YouTube (vedi migrations su Supabase: metrics, youtube_sync_cron)
-- cron: 'youtube-sync-notte' alle 03:17 UTC chiama private.run_youtube_sync() -> edge function youtube-sync

-- Instagram: la funzione instagram-sync (secret IG_ACCESS_TOKEN, token utente di sistema Meta) gira ogni notte alle 03:27 UTC
-- tramite pg_cron job 'instagram-sync-notte' -> private.run_instagram_sync(). Source delle metriche: 'instagram'.

-- ---------- Contenuto collegato (video lungo ↔ Reel) ----------
-- contents.linked_content_id: collegamento reciproco tra due schede (trigger contents_sync_link tiene allineate le due parti).
-- claude_link_contents(p_a, p_b) collega due schede (p_b null = scollega); claude_get_link(p_id) legge il collegamento e l'avviso.
-- link_warning(): avviso se il Reel è programmato/ha data ma il video lungo collegato non è ancora pubblicato.
-- Riserva ora accetta anche i Reel su qualsiasi piattaforma (sempre senza data); claude_add_content('riserva') aggiornata.
-- Definizioni complete nella migration «contenuto_collegato_e_riserva_reel» su Supabase.
alter table public.contents add column if not exists linked_content_id uuid references public.contents(id) on delete set null;

-- ---------- Muse (AI di Meta) ----------
-- Lavora solo tramite la edge function muse-api (secret MUSE_API_KEY). Funzioni muse_*: vedi migrations/20261226_muse.sql.

-- ---------- Analisi delle performance (Muse analista) ----------
-- Tabelle pubblicazioni, metriche_snapshot, account_snapshot, report_analisi, report_commenti, audit_log e funzioni muse_* per l'analisi:
-- vedi migrations/20261231_analisi.sql. Secret aggiuntivo della edge function muse-api: MUSE_ANALISI_KEY (scrittura analisi).
