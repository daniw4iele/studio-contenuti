-- Muse (AI di Meta) lavora nell'app accanto a Claude, tramite la edge function muse-api.
-- Le schede sono riconoscibili (origin = 'muse') e i commenti firmati (comments.ai = 'muse').
alter table public.contents drop constraint contents_origin_check;
alter table public.contents add constraint contents_origin_check check (origin in ('noi', 'claude', 'muse'));

-- Autore AI del commento; null con author null = Claude (commenti già esistenti).
alter table public.comments add column if not exists ai text check (ai in ('claude', 'muse'));

create or replace function public._muse_checks(p jsonb) returns jsonb
language sql stable set search_path to '' as $$
  select public._claude_checks(p) || '{"by":"muse"}'::jsonb
$$;

-- Crea una scheda: solo Cassetto idee o Bozza, mai con data di pubblicazione.
create or replace function public.muse_add_content(
  p_title text, p_platforms text[], p_status text default 'idea', p_format text default null,
  p_script text default '', p_caption text default '', p_hashtags text default '',
  p_notes text default '', p_compliance_note text default '', p_links jsonb default '[]', p_checks jsonb default null)
returns uuid language plpgsql security definer set search_path to '' as $$
declare new_id uuid;
begin
  if p_status is null or p_status not in ('idea', 'bozza') then raise exception 'Muse può creare solo schede in «idea» o «bozza»'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Titolo obbligatorio'; end if;
  if coalesce(cardinality(p_platforms), 0) = 0 then raise exception 'Indica almeno una piattaforma'; end if;
  if exists (select 1 from unnest(p_platforms) x where x is null or x not in (select id from public.platforms)) then
    raise exception 'Piattaforma sconosciuta';
  end if;
  if (select count(*) from public.contents where origin = 'muse' and created_at > now() - interval '1 day') >= 40 then
    raise exception 'Limite di 40 schede al giorno raggiunto';
  end if;
  insert into public.contents (title, status, platforms, format, script, caption, hashtags, notes,
    compliance, compliance_note, compliance_checks, links, origin, created_by, position)
  values (trim(p_title), p_status::public.content_status, p_platforms, p_format, coalesce(p_script, ''), coalesce(p_caption, ''),
    coalesce(p_hashtags, ''), coalesce(p_notes, ''), 'non_controllata', coalesce(p_compliance_note, ''),
    coalesce(public._muse_checks(p_checks), '{}'::jsonb), coalesce(p_links, '[]'::jsonb), 'muse', null,
    extract(epoch from now()) * 1000)
  returning id into new_id;
  return new_id;
end $$;

-- Modifica solo le proprie schede, finché sono in idea o bozza e non approvate da Daniele.
create or replace function public.muse_update_draft(
  p_id uuid, p_title text default null, p_script text default null, p_caption text default null,
  p_hashtags text default null, p_notes text default null, p_compliance_note text default null, p_checks jsonb default null)
returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.contents set
    title = coalesce(nullif(trim(p_title), ''), title),
    script = coalesce(p_script, script),
    caption = coalesce(p_caption, caption),
    hashtags = coalesce(p_hashtags, hashtags),
    notes = coalesce(p_notes, notes),
    compliance_note = coalesce(p_compliance_note, compliance_note),
    compliance_checks = coalesce(public._muse_checks(p_checks), compliance_checks)
  where id = p_id and origin = 'muse' and status in ('idea', 'bozza') and not approved;
  if not found then raise exception 'Scheda non modificabile da Muse: non è sua, è già approvata o è oltre la Bozza'; end if;
end $$;

create or replace function public.muse_comment(p_content_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare new_id uuid;
begin
  if coalesce(trim(p_body), '') = '' then raise exception 'Commento vuoto'; end if;
  if not exists (select 1 from public.contents where id = p_content_id) then raise exception 'Scheda non trovata'; end if;
  if (select count(*) from public.comments where ai = 'muse' and created_at > now() - interval '1 day') >= 60 then
    raise exception 'Limite di 60 commenti al giorno raggiunto';
  end if;
  insert into public.comments (content_id, author, ai, body) values (p_content_id, null, 'muse', trim(p_body)) returning id into new_id;
  return new_id;
end $$;

-- Solo la edge function (service_role) può chiamarle.
revoke all on function public._muse_checks(jsonb),
  public.muse_add_content(text, text[], text, text, text, text, text, text, text, jsonb, jsonb),
  public.muse_update_draft(uuid, text, text, text, text, text, text, jsonb),
  public.muse_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.muse_add_content(text, text[], text, text, text, text, text, text, text, jsonb, jsonb),
  public.muse_update_draft(uuid, text, text, text, text, text, text, jsonb),
  public.muse_comment(uuid, text) to service_role;
