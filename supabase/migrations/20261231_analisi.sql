-- Analisi delle performance: pubblicazioni, snapshot, report, audit log, funzioni per Muse.
-- Nessun dato personale: solo conteggi aggregati. Nessuna password social.

-- ---------- Audit log ----------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,            -- 'muse', 'claude' o id del profilo
  action text not null,           -- insert / update / delete
  table_name text not null,
  row_id text,
  diff jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);

create or replace function public._audit() returns trigger
language plpgsql security definer set search_path to '' as $$
declare a text := coalesce(nullif(current_setting('app.actor', true), ''), auth.uid()::text, 'sistema');
begin
  insert into public.audit_log (actor, action, table_name, row_id, diff)
  values (a, lower(tg_op), tg_table_name, coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id')),
    case tg_op when 'INSERT' then to_jsonb(new) when 'DELETE' then to_jsonb(old)
      else jsonb_build_object('prima', to_jsonb(old), 'dopo', to_jsonb(new)) end);
  return coalesce(new, old);
end $$;

-- ---------- Pubblicazioni ----------
create table if not exists public.pubblicazioni (
  id uuid primary key default gen_random_uuid(),
  contenuto_id uuid not null references public.contents(id) on delete cascade,
  platform text not null check (platform in ('instagram','tiktok','youtube','linkedin')),
  external_id text,
  url text check (url is null or url ~* '^https?://'),
  published_at timestamptz,
  format text check (format is null or format in ('Reel','Short','Video lungo','Carosello','Storia','Post','Articolo')),
  duration_seconds int check (duration_seconds is null or duration_seconds >= 0),
  title_on_platform text,
  objective text,
  cta_type text check (cta_type is null or cta_type in ('salvataggio','commento','visita_profilo','link_in_bio','video_lungo','nessuna')),
  notes text not null default '',
  match_status text not null default 'confermato' check (match_status in ('confermato','da_verificare')),
  ai text check (ai in ('claude','muse')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pubblicazioni_contenuto_idx on public.pubblicazioni (contenuto_id);
create unique index if not exists pubblicazioni_ext_uq on public.pubblicazioni (platform, external_id) where external_id is not null;
create unique index if not exists pubblicazioni_url_uq on public.pubblicazioni (contenuto_id, platform, url) where url is not null;

-- ---------- Metriche: controllo dei nomi e dei valori ----------
-- null = «non disponibile», mai zero. Percentuali tra 0 e 100.
create or replace function public._metrics_ok(m jsonb, unavailable text[]) returns text
language plpgsql immutable set search_path to '' as $$
declare
  k text; v jsonb;
  allowed text[] := array[
    'views','viewers','likes','comments','shares','saves','reposts','profile_visits','link_clicks','new_followers',
    'followers_gained','followers_lost','net_followers','average_watch_seconds','completion_rate','interactions',
    'views_followers','views_non_followers','interactions_followers','interactions_non_followers','profile_activity',
    'bio_link_taps','story_replies','account_views','account_viewers','account_profile_visits','account_bio_link_taps',
    'video_views','profile_views','favorites','total_play_seconds','traffic_for_you_percent','traffic_profile_percent',
    'traffic_search_percent','new_viewers_percent','returning_viewers_percent','audience_italy_percent',
    'watch_hours','unique_viewers','impressions','impressions_ctr','subscribers_gained','subscribers_lost',
    'net_subscribers','playlist_saves','traffic_shorts_feed_percent','traffic_browse_percent','traffic_suggested_percent',
    'appointment_requests','appointment_source','utm_source','utm_medium','utm_campaign','utm_content',
    'followers_total','followers_net'];
begin
  if jsonb_typeof(m) <> 'object' then return 'metrics deve essere un oggetto'; end if;
  for k, v in select * from jsonb_each(m) loop
    if not (k = any(allowed)) then return format('Metrica sconosciuta: %s', k); end if;
    if jsonb_typeof(v) = 'null' then continue; end if;
    if k in ('appointment_source','utm_source','utm_medium','utm_campaign','utm_content') then
      if jsonb_typeof(v) <> 'string' then return format('%s deve essere testo o null', k); end if;
    else
      if jsonb_typeof(v) <> 'number' then return format('%s deve essere un numero o null (non disponibile = null, mai 0)', k); end if;
      if k not in ('net_followers','net_subscribers','followers_net') and (v::text)::numeric < 0 then return format('%s non può essere negativo', k); end if;
      if (k like '%percent' or k in ('completion_rate','impressions_ctr')) and (v::text)::numeric > 100 and k <> 'completion_rate' then
        return format('%s è una percentuale tra 0 e 100', k);
      end if;
    end if;
    if k = any(coalesce(unavailable, '{}')) then return format('%s è dichiarata non disponibile ma ha un valore: usa null', k); end if;
  end loop;
  return null;
end $$;

create table if not exists public.metriche_snapshot (
  id uuid primary key default gen_random_uuid(),
  pubblicazione_id uuid not null references public.pubblicazioni(id) on delete cascade,
  collected_at timestamptz not null,
  period_start date,
  period_end date not null,
  period_type text not null check (period_type in ('lifetime','ultimi_7_giorni','ultimi_28_giorni','personalizzato')),
  timezone text not null default 'Europe/Rome',
  source text not null check (source in ('instagram_insights','tiktok_studio','youtube_studio','linkedin_analytics','manuale')),
  source_url text,
  metrics jsonb not null default '{}'::jsonb,
  raw_metrics jsonb not null default '{}'::jsonb,
  unavailable_metrics text[] not null default '{}',
  notes text not null default '',
  revisions jsonb not null default '[]'::jsonb,   -- correzioni: [{at, collected_at, metrics}]
  ai text check (ai in ('claude','muse')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_start is null or period_start <= period_end),
  check (public._metrics_ok(metrics, unavailable_metrics) is null)
);
create unique index if not exists snapshot_uq on public.metriche_snapshot
  (pubblicazione_id, source, period_type, coalesce(period_start, date '1900-01-01'), period_end);
create index if not exists snapshot_pub_idx on public.metriche_snapshot (pubblicazione_id, collected_at desc);

create table if not exists public.account_snapshot (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('instagram','tiktok','youtube','linkedin')),
  collected_at timestamptz not null,
  period_start date,
  period_end date not null,
  period_type text not null check (period_type in ('lifetime','ultimi_7_giorni','ultimi_28_giorni','personalizzato')),
  timezone text not null default 'Europe/Rome',
  source text not null,
  metrics jsonb not null default '{}'::jsonb,   -- followers_total, followers_net, views, viewers, profile_visits, link_clicks, interactions...
  format_distribution jsonb not null default '{}'::jsonb,
  audience_split jsonb not null default '{}'::jsonb,
  geography jsonb not null default '{}'::jsonb,
  unavailable_metrics text[] not null default '{}',
  notes text not null default '',
  revisions jsonb not null default '[]'::jsonb,
  ai text check (ai in ('claude','muse')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_start is null or period_start <= period_end),
  check (public._metrics_ok(metrics, unavailable_metrics) is null)
);
create unique index if not exists account_snapshot_uq on public.account_snapshot
  (platform, source, period_type, coalesce(period_start, date '1900-01-01'), period_end);

-- ---------- Report ----------
create table if not exists public.report_analisi (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  period_start date,
  period_end date,
  period_type text not null default 'personalizzato' check (period_type in ('settimanale','ultimi_28_giorni','mensile','personalizzato')),
  platforms text[] not null default '{}',
  author text not null check (author in ('daniele','alina','claude','muse')),
  status text not null default 'bozza' check (status in ('bozza','da_revisionare','approvato','archiviato')),
  summary text not null default '',
  data jsonb not null default '{}'::jsonb,   -- tabelle e dati strutturati, anche la riconciliazione tra piattaforme
  osservazioni text not null default '',      -- dato osservato
  ipotesi text not null default '',
  conclusions text not null default '',
  recommendations text not null default '',   -- prossime azioni proposte: testo, mai schede
  limits text not null default '',            -- limiti dei dati e metriche non disponibili
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.report_commenti (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.report_analisi(id) on delete cascade,
  author uuid default auth.uid() references public.profiles(id) on delete set null,
  ai text check (ai in ('claude','muse')),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists report_commenti_idx on public.report_commenti (report_id);

-- Solo Daniele può portare un report ad «approvato»; un report approvato lo cambia solo lui.
create or replace function public._report_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
declare daniele constant uuid := '1cd930fb-43ee-4519-8e16-507d82ee6d14';
begin
  if tg_op = 'INSERT' and new.status = 'approvato' and auth.uid() is distinct from daniele then
    raise exception 'Solo Daniele può approvare un report';
  end if;
  if tg_op = 'UPDATE' then
    if (new.status = 'approvato' and old.status <> 'approvato') and auth.uid() is distinct from daniele then
      raise exception 'Solo Daniele può approvare un report';
    end if;
    if old.status = 'approvato' and auth.uid() is distinct from daniele and current_setting('app.actor', true) = 'muse' then
      raise exception 'Il report è approvato: Muse non può modificarlo';
    end if;
    if new.status = 'approvato' and old.status <> 'approvato' then new.approved_by := auth.uid(); new.approved_at := now();
    elsif new.status <> 'approvato' then new.approved_by := null; new.approved_at := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists report_guard on public.report_analisi;
create trigger report_guard before insert or update on public.report_analisi for each row execute function public._report_guard();

-- ---------- updated_at, audit, RLS, realtime ----------
do $$
declare t text;
begin
  foreach t in array array['pubblicazioni','metriche_snapshot','account_snapshot','report_analisi'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
  foreach t in array array['pubblicazioni','metriche_snapshot','account_snapshot','report_analisi','report_commenti'] loop
    execute format('drop trigger if exists audit on public.%I', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public._audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "membri" on public.%I', t);
    execute format('create policy "membri" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
    begin execute format('alter publication supabase_realtime add table public.%I', t); exception when duplicate_object then null; end;
  end loop;
end $$;
alter table public.audit_log enable row level security;
drop policy if exists "membri_leggono" on public.audit_log;
create policy "membri_leggono" on public.audit_log for select to authenticated using (public.is_member());

-- ---------- Funzioni per Muse (solo service_role) ----------
create or replace function public._muse_limit(tbl text, per_day int, label text) returns void
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  execute format('select count(*) from public.%I where ai = ''muse'' and created_at > now() - interval ''1 day''', tbl) into n;
  if n >= per_day then raise exception 'Limite di % % al giorno raggiunto', per_day, label; end if;
end $$;

create or replace function public._txt(p jsonb, k text) returns text language sql immutable set search_path to '' as $$
  select nullif(trim(p ->> k), '')
$$;

create or replace function public.muse_add_pubblicazione(p_content_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r public.pubblicazioni; existing uuid;
begin
  perform set_config('app.actor', 'muse', true);
  if not exists (select 1 from public.contents where id = p_content_id) then raise exception 'Scheda non trovata'; end if;
  select id into existing from public.pubblicazioni where contenuto_id = p_content_id and platform = p ->> 'platform'
    and ((public._txt(p,'external_id') is not null and external_id = public._txt(p,'external_id'))
      or (public._txt(p,'url') is not null and url = public._txt(p,'url'))) limit 1;
  if existing is null and public._txt(p,'external_id') is not null then
    select id into existing from public.pubblicazioni where platform = p ->> 'platform' and external_id = public._txt(p,'external_id');
    if existing is not null then raise exception 'Questa pubblicazione (id %) è già abbinata a un''altra scheda', existing; end if;
  end if;
  if existing is not null then return jsonb_build_object('id', existing, 'esito', 'esistente'); end if;
  perform public._muse_limit('pubblicazioni', 200, 'pubblicazioni');
  insert into public.pubblicazioni (contenuto_id, platform, external_id, url, published_at, format, duration_seconds,
    title_on_platform, objective, cta_type, notes, match_status, ai, created_by)
  values (p_content_id, p ->> 'platform', public._txt(p,'external_id'), public._txt(p,'url'), (p ->> 'published_at')::timestamptz,
    public._txt(p,'format'), (p ->> 'duration_seconds')::int, public._txt(p,'title_on_platform'), public._txt(p,'objective'),
    public._txt(p,'cta_type'), coalesce(p ->> 'notes', ''), coalesce(public._txt(p,'match_status'), 'confermato'), 'muse', null)
  returning * into r;
  return jsonb_build_object('id', r.id, 'esito', 'creato');
exception when check_violation or invalid_text_representation or invalid_datetime_format or unique_violation then
  raise exception 'Dati non validi: %', sqlerrm;
end $$;

create or replace function public.muse_update_pubblicazione(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform set_config('app.actor', 'muse', true);
  update public.pubblicazioni set
    url = case when p ? 'url' then public._txt(p,'url') else url end,
    external_id = case when p ? 'external_id' then public._txt(p,'external_id') else external_id end,
    published_at = case when p ? 'published_at' then (p ->> 'published_at')::timestamptz else published_at end,
    format = case when p ? 'format' then public._txt(p,'format') else format end,
    duration_seconds = case when p ? 'duration_seconds' then (p ->> 'duration_seconds')::int else duration_seconds end,
    title_on_platform = case when p ? 'title_on_platform' then public._txt(p,'title_on_platform') else title_on_platform end,
    objective = case when p ? 'objective' then public._txt(p,'objective') else objective end,
    cta_type = case when p ? 'cta_type' then public._txt(p,'cta_type') else cta_type end,
    notes = coalesce(p ->> 'notes', notes),
    match_status = coalesce(public._txt(p,'match_status'), match_status)
  where id = p_id;
  if not found then raise exception 'Pubblicazione non trovata'; end if;
exception when check_violation or invalid_text_representation or invalid_datetime_format or unique_violation then
  raise exception 'Dati non validi: %', sqlerrm;
end $$;

-- Invio in blocco: ogni elemento ha il suo esito; un errore non blocca gli altri.
create or replace function public.muse_upsert_snapshots(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  item jsonb; i int := 0; out jsonb := '[]'; sid uuid; old public.metriche_snapshot;
  ps date; pe date; err text; unav text[];
begin
  perform set_config('app.actor', 'muse', true);
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 then raise exception 'Serve una lista non vuota di snapshot'; end if;
  if jsonb_array_length(p) > 100 then raise exception 'Massimo 100 snapshot per invio'; end if;
  if (select count(*) from public.audit_log where actor = 'muse' and table_name = 'metriche_snapshot' and at > now() - interval '1 day') >= 5000 then
    raise exception 'Limite giornaliero di snapshot raggiunto';
  end if;
  for item in select * from jsonb_array_elements(p) loop
    begin
      if not exists (select 1 from public.pubblicazioni where id = (item ->> 'pubblicazione_id')::uuid) then raise exception 'Pubblicazione non trovata'; end if;
      ps := (item ->> 'period_start')::date; pe := (item ->> 'period_end')::date;
      if pe is null then raise exception 'period_end obbligatorio'; end if;
      if item ->> 'period_type' = 'lifetime' then ps := null; end if;
      unav := coalesce(array(select jsonb_array_elements_text(coalesce(item -> 'unavailable_metrics', '[]'))), '{}');
      err := public._metrics_ok(coalesce(item -> 'metrics', '{}'), unav);
      if err is not null then raise exception '%', err; end if;
      select * into old from public.metriche_snapshot where pubblicazione_id = (item ->> 'pubblicazione_id')::uuid
        and source = item ->> 'source' and period_type = item ->> 'period_type'
        and period_start is not distinct from ps and period_end = pe;
      if found then
        update public.metriche_snapshot set
          collected_at = (item ->> 'collected_at')::timestamptz, timezone = coalesce(item ->> 'timezone', timezone),
          source_url = public._txt(item,'source_url'), metrics = coalesce(item -> 'metrics', '{}'),
          raw_metrics = coalesce(item -> 'raw_metrics', '{}'), unavailable_metrics = unav, notes = coalesce(item ->> 'notes', ''),
          revisions = case when old.metrics is distinct from coalesce(item -> 'metrics', '{}')
            then revisions || jsonb_build_array(jsonb_build_object('at', now(), 'collected_at', old.collected_at, 'metrics', old.metrics)) else revisions end
        where id = old.id;
        out := out || jsonb_build_object('indice', i, 'id', old.id, 'esito', 'aggiornato');
      else
        insert into public.metriche_snapshot (pubblicazione_id, collected_at, period_start, period_end, period_type, timezone, source,
          source_url, metrics, raw_metrics, unavailable_metrics, notes, ai, created_by)
        values ((item ->> 'pubblicazione_id')::uuid, (item ->> 'collected_at')::timestamptz, ps, pe, item ->> 'period_type',
          coalesce(item ->> 'timezone', 'Europe/Rome'), item ->> 'source', public._txt(item,'source_url'),
          coalesce(item -> 'metrics', '{}'), coalesce(item -> 'raw_metrics', '{}'), unav, coalesce(item ->> 'notes', ''), 'muse', null)
        returning id into sid;
        out := out || jsonb_build_object('indice', i, 'id', sid, 'esito', 'creato');
      end if;
    exception when others then
      out := out || jsonb_build_object('indice', i, 'esito', 'errore', 'error', sqlerrm);
    end;
    i := i + 1;
  end loop;
  return out;
end $$;

create or replace function public.muse_upsert_account_snapshot(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare old public.account_snapshot; sid uuid; ps date; pe date; err text; unav text[];
begin
  perform set_config('app.actor', 'muse', true);
  ps := (p ->> 'period_start')::date; pe := (p ->> 'period_end')::date;
  if pe is null then raise exception 'period_end obbligatorio'; end if;
  if p ->> 'period_type' = 'lifetime' then ps := null; end if;
  unav := coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'unavailable_metrics', '[]'))), '{}');
  err := public._metrics_ok(coalesce(p -> 'metrics', '{}'), unav);
  if err is not null then raise exception '%', err; end if;
  select * into old from public.account_snapshot where platform = p ->> 'platform' and source = p ->> 'source'
    and period_type = p ->> 'period_type' and period_start is not distinct from ps and period_end = pe;
  if found then
    update public.account_snapshot set collected_at = (p ->> 'collected_at')::timestamptz, timezone = coalesce(p ->> 'timezone', timezone),
      metrics = coalesce(p -> 'metrics', '{}'), format_distribution = coalesce(p -> 'format_distribution', '{}'),
      audience_split = coalesce(p -> 'audience_split', '{}'), geography = coalesce(p -> 'geography', '{}'),
      unavailable_metrics = unav, notes = coalesce(p ->> 'notes', ''),
      revisions = case when old.metrics is distinct from coalesce(p -> 'metrics', '{}')
        then revisions || jsonb_build_array(jsonb_build_object('at', now(), 'collected_at', old.collected_at, 'metrics', old.metrics)) else revisions end
    where id = old.id;
    return jsonb_build_object('id', old.id, 'esito', 'aggiornato');
  end if;
  insert into public.account_snapshot (platform, collected_at, period_start, period_end, period_type, timezone, source, metrics,
    format_distribution, audience_split, geography, unavailable_metrics, notes, ai, created_by)
  values (p ->> 'platform', (p ->> 'collected_at')::timestamptz, ps, pe, p ->> 'period_type', coalesce(p ->> 'timezone', 'Europe/Rome'),
    p ->> 'source', coalesce(p -> 'metrics', '{}'), coalesce(p -> 'format_distribution', '{}'), coalesce(p -> 'audience_split', '{}'),
    coalesce(p -> 'geography', '{}'), unav, coalesce(p ->> 'notes', ''), 'muse', null)
  returning id into sid;
  return jsonb_build_object('id', sid, 'esito', 'creato');
exception when check_violation or invalid_text_representation or invalid_datetime_format then
  raise exception 'Dati non validi: %', sqlerrm;
end $$;

create or replace function public.muse_add_report(p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare new_id uuid;
begin
  perform set_config('app.actor', 'muse', true);
  if (select count(*) from public.report_analisi where author = 'muse' and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Limite di 20 report al giorno raggiunto';
  end if;
  insert into public.report_analisi (title, period_start, period_end, period_type, platforms, author, status, summary, data,
    osservazioni, ipotesi, conclusions, recommendations, limits, created_by)
  values (coalesce(p ->> 'title', ''), (p ->> 'period_start')::date, (p ->> 'period_end')::date,
    coalesce(p ->> 'period_type', 'personalizzato'), coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'platforms', '[]'))), '{}'),
    'muse', 'bozza', coalesce(p ->> 'summary', ''), coalesce(p -> 'data', '{}'), coalesce(p ->> 'osservazioni', ''), coalesce(p ->> 'ipotesi', ''),
    coalesce(p ->> 'conclusions', ''), coalesce(p ->> 'recommendations', ''), coalesce(p ->> 'limits', ''), null)
  returning id into new_id;
  return new_id;
exception when check_violation or invalid_text_representation or invalid_datetime_format then
  raise exception 'Dati non validi: %', sqlerrm;
end $$;

create or replace function public.muse_update_report(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform set_config('app.actor', 'muse', true);
  update public.report_analisi set
    title = coalesce(public._txt(p,'title'), title), period_start = coalesce((p ->> 'period_start')::date, period_start),
    period_end = coalesce((p ->> 'period_end')::date, period_end), period_type = coalesce(p ->> 'period_type', period_type),
    platforms = case when p ? 'platforms' then array(select jsonb_array_elements_text(p -> 'platforms')) else platforms end,
    summary = coalesce(p ->> 'summary', summary), data = coalesce(p -> 'data', data), osservazioni = coalesce(p ->> 'osservazioni', osservazioni),
    ipotesi = coalesce(p ->> 'ipotesi', ipotesi), conclusions = coalesce(p ->> 'conclusions', conclusions),
    recommendations = coalesce(p ->> 'recommendations', recommendations), limits = coalesce(p ->> 'limits', limits)
  where id = p_id and author = 'muse' and status = 'bozza';
  if not found then raise exception 'Report non modificabile da Muse: non è suo o non è più in bozza'; end if;
exception when check_violation or invalid_text_representation or invalid_datetime_format then
  raise exception 'Dati non validi: %', sqlerrm;
end $$;

create or replace function public.muse_comment_report(p_report_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare new_id uuid;
begin
  perform set_config('app.actor', 'muse', true);
  if coalesce(trim(p_body), '') = '' then raise exception 'Commento vuoto'; end if;
  if not exists (select 1 from public.report_analisi where id = p_report_id) then raise exception 'Report non trovato'; end if;
  perform public._muse_limit('report_commenti', 60, 'commenti ai report');
  insert into public.report_commenti (report_id, author, ai, body) values (p_report_id, null, 'muse', trim(p_body)) returning id into new_id;
  return new_id;
end $$;

revoke all on function public._muse_limit(text, int, text), public._txt(jsonb, text), public._audit(), public._report_guard(),
  public.muse_add_pubblicazione(uuid, jsonb), public.muse_update_pubblicazione(uuid, jsonb), public.muse_upsert_snapshots(jsonb),
  public.muse_upsert_account_snapshot(jsonb), public.muse_add_report(jsonb), public.muse_update_report(uuid, jsonb),
  public.muse_comment_report(uuid, text) from public, anon, authenticated;
grant execute on function public.muse_add_pubblicazione(uuid, jsonb), public.muse_update_pubblicazione(uuid, jsonb),
  public.muse_upsert_snapshots(jsonb), public.muse_upsert_account_snapshot(jsonb), public.muse_add_report(jsonb),
  public.muse_update_report(uuid, jsonb), public.muse_comment_report(uuid, text) to service_role;
grant execute on function public._metrics_ok(jsonb, text[]) to authenticated, service_role;

-- ---------- Guida per Muse: sezione «Analisi dei contenuti» (aggiunta una sola volta alla pagina guida-muse) ----------
update public.docs set body = body || E'\n\n## Analisi dei contenuti\n' ||
E'Scrivi pubblicazioni, snapshot e report con la tua chiave di sempre (se Daniele attiva una chiave separata per l''analisi, userai quella).\n\n' ||
E'**Quando leggere i dati.** Prima di proporre nuovi contenuti chiama GET /analisi/pubblicazioni e GET /analisi/snapshot: guarda cosa ha funzionato e cosa no.\n\n' ||
E'**Abbinare schede e pubblicazioni.** Prima GET /analisi/pubblicazioni per vedere cosa esiste, poi POST /contenuti/{id}/pubblicazioni con piattaforma, URL reale, data con fuso orario e, se la hai, external_id. Una scheda può avere una pubblicazione per piattaforma. Se non sei sicura dell''abbinamento, usa match_status "da_verificare": non inventare mai l''associazione. Reinviare la stessa pubblicazione non la duplica.\n\n' ||
E'**Periodo, lifetime, data di raccolta.** period_start/period_end dicono a quale periodo si riferisce il dato; period_type è lifetime, ultimi_7_giorni, ultimi_28_giorni o personalizzato; collected_at è il momento in cui hai letto il dato. Sono tre cose diverse. Lo stesso periodo, pubblicazione e fonte reinviati aggiornano lo snapshot esistente.\n\n' ||
E'**Non disponibile non è zero.** Se la piattaforma non dà una metrica, scrivi null e aggiungila a unavailable_metrics. Non stimarla e non sostituirla con una simile. profile_visits e profile_activity sono metriche diverse.\n\n' ||
E'**Sempre dichiarare** fonte (source), periodo, fuso orario e limiti (notes). Metti i nomi originali della piattaforma in raw_metrics. Mai dati di clienti: per gli appuntamenti solo conteggi aggregati e fonte del contatto.\n\n' ||
E'**Prima di ogni POST o PATCH** mostra a Daniele il testo o il riepilogo del batch e aspetta il suo ok. Dopo, dichiara riuscito un inserimento solo se l''API ti ha restituito gli ID. Controlla anche gli esiti per riga degli invii in blocco: una riga può essere in errore.\n\n' ||
E'**Report.** Crei solo report in bozza (POST /analisi/report) e modifichi solo i tuoi finché sono in bozza. Tieni separati dato osservato, ipotesi e raccomandazione; dichiara i limiti e riconcilia le somme che non tornano. Le prossime azioni sono solo proposte. Solo Daniele approva. Non sommare views di piattaforme diverse: hanno definizioni diverse.\n\n' ||
E'**Come giudicare.** Contano visite al profilo, click sul link, follower italiani in target e contatti per il primo appuntamento, non like e views da soli. Confronta le mediane per formato, non solo le medie.\n'
where slug = 'guida-muse' and body not like '%## Analisi dei contenuti%';
