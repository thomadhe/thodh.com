-- Tillat server-sporede økter i spill_okter for Omriss og Mer eller mindre,
-- slik at alle fem hovedspillene er server-verifisert på ledertavlen.

do $$
declare
  v_navn text;
begin
  for v_navn in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'spill_okter'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%spill_id%'
  loop
    execute format('alter table public.spill_okter drop constraint %I', v_navn);
  end loop;
end
$$;

alter table public.spill_okter
  add constraint spill_okter_spill_id_check check (spill_id in (
    'anelseslos', '67-stegern', 'gjettelos', 'omriss', 'mer-eller-mindre',
    'soket', 'emovi', 'tilkoblinger', 'sanglos', 'heksagonal-jakt'
  ));
