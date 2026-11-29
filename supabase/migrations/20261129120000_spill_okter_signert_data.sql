-- spill_okter: serveren signerer nå øktdata (`data = { n, j, s }`) og stoler bare på det signerte innholdet.
-- Appen har ingen administrativ nøkkel og skriver raden med brukerens egen tilgang, så eieren kan fortsatt skrive
-- raden via PostgREST. Signaturen gjør at forfalsket innhold avvises (og økten diskvalifiseres fra ledertavlen).
-- Denne migrasjonen stenger det siste hullet: å legge tilbake en eldre, gyldig signert tilstand.
-- `data.n` øker for hver lagring; en oppdatering med lavere eller lik teller avvises.
-- Rader uten teller (fra før signeringen) kan fortsatt oppdateres, så migrasjonen kan kjøres før eller etter koden.

create or replace function public.spill_okter_monoton() returns trigger
  language plpgsql security invoker set search_path = '' as $$
begin
  new.user_id := old.user_id;
  new.spill_id := old.spill_id;
  new.dato := old.dato;
  new.startet_kl := old.startet_kl;
  new.forsok := greatest(old.forsok, new.forsok);
  new.hint_antall := greatest(old.hint_antall, new.hint_antall);
  new.fasit_hentet := old.fasit_hentet or new.fasit_hentet;
  if jsonb_typeof(old.data -> 'n') = 'number' and (
    jsonb_typeof(new.data -> 'n') is distinct from 'number'
    or (new.data ->> 'n')::numeric <= (old.data ->> 'n')::numeric
  ) then
    raise exception 'spill_okter: eldre øktdata kan ikke erstatte nyere'
      using errcode = 'check_violation';
  end if;
  new.oppdatert_kl := now();
  return new;
end;
$$;
revoke all on function public.spill_okter_monoton() from public;

-- Ingen sletting for klienter (uendret, men gjort eksplisitt): en slettet rad ville nullstilt økten.
revoke delete, truncate on public.spill_okter from anon, authenticated;
