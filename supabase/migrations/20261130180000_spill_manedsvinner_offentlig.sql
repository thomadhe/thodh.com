-- Månedens vinner vises for alle, også utloggede. Bare avsluttede måneder kan leses, med samme felter som den
-- globale ledertavlen (visningsnavn + resultatfelter + signatur, aldri e-post). Figurer kan da også leses av anon.

create or replace function public.spill_manedsvinner_rader(p_spill_id text, p_maned text)
returns table (
  bruker_id uuid,
  visningsnavn text,
  dato date,
  status text,
  poeng numeric,
  forsok integer,
  hint_antall integer,
  tid_sek integer,
  signatur text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_fra date;
  v_til date;
begin
  if p_maned is null or p_maned !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    return;
  end if;
  v_fra := to_date(p_maned || '-01', 'YYYY-MM-DD');
  v_til := (v_fra + interval '1 month' - interval '1 day')::date;
  -- Bare måneder som er helt ferdige i Oslo.
  if v_til >= (now() at time zone 'Europe/Oslo')::date then
    return;
  end if;
  return query
    select p.user_id, p.visningsnavn, r.dato, r.status, r.poeng, r.forsok, r.hint_antall, r.tid_sek, r.signatur
    from public.spill_resultater r
    join public.spill_profiler p on p.user_id = r.user_id
    where r.spill_id = p_spill_id
      and r.dato >= v_fra
      and r.dato <= v_til
      and r.verifisert = true;
end;
$$;
revoke all on function public.spill_manedsvinner_rader(text, text) from public;
grant execute on function public.spill_manedsvinner_rader(text, text) to anon, authenticated;

create or replace function public.spill_profil_figurer(p_brukere uuid[])
returns table (bruker_id uuid, figur jsonb)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.figur
  from public.spill_profiler p
  where p.user_id = any (p_brukere[1:10])
    and p.figur is not null;
$$;
revoke all on function public.spill_profil_figurer(uuid[]) from public;
grant execute on function public.spill_profil_figurer(uuid[]) to anon, authenticated;
