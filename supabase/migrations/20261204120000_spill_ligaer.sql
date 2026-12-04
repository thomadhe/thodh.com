-- Ligaer: en fast gruppe som ser nøyaktig samme ledertavle. Hvem som helst kan opprette en liga og dele koden;
-- alle med koden kan bli med. Tabellene leses og skrives bare via funksjonene under (security definer), aldri direkte.

create table public.spill_ligaer (
  id uuid primary key default gen_random_uuid(),
  navn text not null check (
    char_length(trim(navn)) between 2 and 32
    and navn !~ E'[\\x00-\\x1f\\x7f]'
  ),
  kode text not null unique check (kode ~ '^[BCDFGHJKLMNPQRSTVWXZ23456789]{6}$'),
  eier_id uuid not null references auth.users(id) on delete cascade,
  opprettet_kl timestamptz not null default now()
);

create table public.spill_liga_medlemmer (
  liga_id uuid not null references public.spill_ligaer(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  opprettet_kl timestamptz not null default now(),
  primary key (liga_id, user_id)
);
create index spill_liga_medlemmer_user_idx on public.spill_liga_medlemmer (user_id);

alter table public.spill_ligaer enable row level security;
alter table public.spill_liga_medlemmer enable row level security;
revoke all on public.spill_ligaer from anon, authenticated;
revoke all on public.spill_liga_medlemmer from anon, authenticated;

-- Opprett en liga (maks 10 egne, maks 20 medlemskap). Krever visningsnavn, så navnet vises på tavlen.
create function public.spill_liga_opprett(p_navn text)
returns table (id uuid, navn text, kode text)
language plpgsql security definer set search_path = '' as $$
declare
  v_meg uuid := auth.uid();
  v_navn text := trim(regexp_replace(coalesce(p_navn, ''), '\s+', ' ', 'g'));
  v_kode text;
  v_id uuid;
  v_alfabet constant text := 'BCDFGHJKLMNPQRSTVWXZ23456789';
begin
  if v_meg is null then
    raise exception 'ikke innlogget' using errcode = '28000';
  end if;
  if not exists (select 1 from public.spill_profiler p where p.user_id = v_meg) then
    raise exception 'mangler visningsnavn' using errcode = 'P0001', hint = 'visningsnavn';
  end if;
  if char_length(v_navn) < 2 or char_length(v_navn) > 32 then
    raise exception 'ugyldig navn' using errcode = 'P0001', hint = 'navn';
  end if;
  if (select count(*) from public.spill_ligaer l where l.eier_id = v_meg) >= 10 then
    raise exception 'for mange ligaer' using errcode = 'P0001', hint = 'grense';
  end if;
  if (select count(*) from public.spill_liga_medlemmer m where m.user_id = v_meg) >= 20 then
    raise exception 'for mange medlemskap' using errcode = 'P0001', hint = 'grense';
  end if;

  for i in 1..20 loop
    select string_agg(substr(v_alfabet, 1 + floor(random() * length(v_alfabet))::int, 1), '')
      into v_kode
      from generate_series(1, 6);
    exit when not exists (select 1 from public.spill_ligaer l where l.kode = v_kode);
  end loop;

  insert into public.spill_ligaer (navn, kode, eier_id) values (v_navn, v_kode, v_meg) returning spill_ligaer.id into v_id;
  insert into public.spill_liga_medlemmer (liga_id, user_id) values (v_id, v_meg);
  return query select v_id, v_navn, v_kode;
end;
$$;
revoke all on function public.spill_liga_opprett(text) from public, anon;
grant execute on function public.spill_liga_opprett(text) to authenticated;

-- Forhåndsvis en liga via kode før man blir med (navn og antall medlemmer, aldri hvem).
create function public.spill_liga_forhandsvis(p_kode text)
returns table (id uuid, navn text, antall integer, er_medlem boolean)
language sql stable security definer set search_path = '' as $$
  select
    l.id,
    l.navn,
    (select count(*)::int from public.spill_liga_medlemmer m where m.liga_id = l.id),
    exists (select 1 from public.spill_liga_medlemmer m where m.liga_id = l.id and m.user_id = auth.uid())
  from public.spill_ligaer l
  where auth.uid() is not null and l.kode = upper(trim(p_kode));
$$;
revoke all on function public.spill_liga_forhandsvis(text) from public, anon;
grant execute on function public.spill_liga_forhandsvis(text) to authenticated;

-- Bli med i en liga via kode (maks 50 medlemmer per liga, maks 20 medlemskap per spiller).
create function public.spill_liga_bli_med(p_kode text)
returns table (id uuid, navn text)
language plpgsql security definer set search_path = '' as $$
declare
  v_meg uuid := auth.uid();
  v_liga public.spill_ligaer;
begin
  if v_meg is null then
    raise exception 'ikke innlogget' using errcode = '28000';
  end if;
  select * into v_liga from public.spill_ligaer l where l.kode = upper(trim(p_kode));
  if v_liga.id is null then
    return;
  end if;
  if exists (select 1 from public.spill_liga_medlemmer m where m.liga_id = v_liga.id and m.user_id = v_meg) then
    return query select v_liga.id, v_liga.navn;
    return;
  end if;
  if not exists (select 1 from public.spill_profiler p where p.user_id = v_meg) then
    raise exception 'mangler visningsnavn' using errcode = 'P0001', hint = 'visningsnavn';
  end if;
  if (select count(*) from public.spill_liga_medlemmer m where m.liga_id = v_liga.id) >= 50 then
    raise exception 'ligaen er full' using errcode = 'P0001', hint = 'full';
  end if;
  if (select count(*) from public.spill_liga_medlemmer m where m.user_id = v_meg) >= 20 then
    raise exception 'for mange medlemskap' using errcode = 'P0001', hint = 'grense';
  end if;
  insert into public.spill_liga_medlemmer (liga_id, user_id) values (v_liga.id, v_meg);
  return query select v_liga.id, v_liga.navn;
end;
$$;
revoke all on function public.spill_liga_bli_med(text) from public, anon;
grant execute on function public.spill_liga_bli_med(text) to authenticated;

-- Forlat en liga. Går eieren, overtar det eldste gjenværende medlemmet; er ingen igjen, slettes ligaen.
create function public.spill_liga_forlat(p_liga uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_meg uuid := auth.uid();
  v_ny_eier uuid;
begin
  if v_meg is null then
    raise exception 'ikke innlogget' using errcode = '28000';
  end if;
  delete from public.spill_liga_medlemmer m where m.liga_id = p_liga and m.user_id = v_meg;
  if exists (select 1 from public.spill_ligaer l where l.id = p_liga and l.eier_id = v_meg) then
    select m.user_id into v_ny_eier
      from public.spill_liga_medlemmer m
      where m.liga_id = p_liga
      order by m.opprettet_kl, m.user_id
      limit 1;
    if v_ny_eier is null then
      delete from public.spill_ligaer l where l.id = p_liga;
    else
      update public.spill_ligaer l set eier_id = v_ny_eier where l.id = p_liga;
    end if;
  end if;
end;
$$;
revoke all on function public.spill_liga_forlat(uuid) from public, anon;
grant execute on function public.spill_liga_forlat(uuid) to authenticated;

-- Eieren kan fjerne et medlem (ikke seg selv; da brukes forlat).
create function public.spill_liga_fjern_medlem(p_liga uuid, p_bruker uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_meg uuid := auth.uid();
begin
  if v_meg is null or p_bruker = v_meg then
    return false;
  end if;
  if not exists (select 1 from public.spill_ligaer l where l.id = p_liga and l.eier_id = v_meg) then
    return false;
  end if;
  delete from public.spill_liga_medlemmer m where m.liga_id = p_liga and m.user_id = p_bruker;
  return found;
end;
$$;
revoke all on function public.spill_liga_fjern_medlem(uuid, uuid) from public, anon;
grant execute on function public.spill_liga_fjern_medlem(uuid, uuid) to authenticated;

-- Mine ligaer, med medlemmene (visningsnavn, aldri e-post). Medlemmer uten profil får tomt navn.
create function public.spill_mine_ligaer()
returns table (
  liga_id uuid,
  navn text,
  kode text,
  eier_id uuid,
  opprettet_kl timestamptz,
  bruker_id uuid,
  visningsnavn text,
  medlem_siden timestamptz
)
language sql stable security definer set search_path = '' as $$
  select l.id, l.navn, l.kode, l.eier_id, l.opprettet_kl, m.user_id, coalesce(p.visningsnavn, ''), m.opprettet_kl
  from public.spill_ligaer l
  join public.spill_liga_medlemmer meg on meg.liga_id = l.id and meg.user_id = auth.uid()
  join public.spill_liga_medlemmer m on m.liga_id = l.id
  left join public.spill_profiler p on p.user_id = m.user_id
  order by l.opprettet_kl, l.id, m.opprettet_kl, m.user_id;
$$;
revoke all on function public.spill_mine_ligaer() from public, anon;
grant execute on function public.spill_mine_ligaer() to authenticated;

-- Signerte resultatrader for én liga (samme felter som spill_ledertavle_rader). Tomt hvis man ikke er medlem.
create function public.spill_liga_ledertavle_rader(
  p_spill_id text,
  p_fra date,
  p_til date,
  p_liga uuid
)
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
language sql stable security definer set search_path = '' as $$
  select
    p.user_id,
    p.visningsnavn,
    r.dato,
    r.status,
    r.poeng,
    r.forsok,
    r.hint_antall,
    r.tid_sek,
    r.signatur
  from public.spill_liga_medlemmer m
  join public.spill_profiler p on p.user_id = m.user_id
  join public.spill_resultater r on r.user_id = m.user_id
  where m.liga_id = p_liga
    and exists (
      select 1 from public.spill_liga_medlemmer meg where meg.liga_id = p_liga and meg.user_id = auth.uid()
    )
    and r.spill_id = p_spill_id
    and r.dato >= p_fra
    and r.dato <= p_til
    and r.verifisert = true;
$$;
revoke all on function public.spill_liga_ledertavle_rader(text, date, date, uuid) from public, anon;
grant execute on function public.spill_liga_ledertavle_rader(text, date, date, uuid) to authenticated;
