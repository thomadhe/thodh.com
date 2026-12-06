-- Millionærn (spill_id 'millionaern'): a new server-judged daily game. Both sessions (spill_okter) and saved results
-- (spill_resultater) check spill_id against a list; without this migration the database rejects the rows, and the
-- game only works logged out (signed token) with no history or leaderboard.
-- Points are stored as steps climbed (0–15), so the poeng column's limit (<= 100000) needs no change.
-- Replaces the existing spill_id checks on both tables, the same way 20261128220000 did for spill_okter.

do $$
declare
  v_tabell text;
  v_navn text;
begin
  foreach v_tabell in array array['spill_okter', 'spill_resultater']
  loop
    for v_navn in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = v_tabell
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) like '%spill_id%'
    loop
      execute format('alter table public.%I drop constraint %I', v_tabell, v_navn);
    end loop;
  end loop;
end
$$;

alter table public.spill_okter
  add constraint spill_okter_spill_id_check check (spill_id in (
    'anelseslos', '67-stegern', 'gjettelos', 'omriss', 'mer-eller-mindre',
    'soket', 'emovi', 'tilkoblinger', 'sanglos', 'heksagonal-jakt',
    'millionaern'
  ));

alter table public.spill_resultater
  add constraint spill_resultater_spill_id_check check (spill_id in (
    'mer-eller-mindre', 'anelseslos', 'stavebien', 'sanglos', 'omriss',
    'canvas', 'soket', 'emovi', 'rusle', 'tilkoblinger', 'havet',
    'heksagonal-jakt', '67-stegern', 'gjettelos',
    'millionaern'
  ));
