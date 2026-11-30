-- Duellfiguren (6/7-stegern-karakteren) lagres på spillprofilen, slik at månedsvinneren kan vises med sin egen figur.
-- Bare indekser lagres; API-et validerer formen før skriving. Figuren er kosmetisk og kan leses av innloggede.

alter table public.spill_profiler
  add column if not exists figur jsonb check (
    figur is null or (jsonb_typeof(figur) = 'object' and octet_length(figur::text) <= 200)
  );

create or replace function public.spill_profil_figurer(p_brukere uuid[])
returns table (bruker_id uuid, figur jsonb)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.figur
  from public.spill_profiler p
  where auth.uid() is not null
    and p.user_id = any (p_brukere[1:10])
    and p.figur is not null;
$$;
revoke all on function public.spill_profil_figurer(uuid[]) from public, anon;
grant execute on function public.spill_profil_figurer(uuid[]) to authenticated;
