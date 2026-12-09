-- A saved day result could only be inserted, never changed. When an answer list is fixed (6/7-Stegern accepted
-- «Pusur» as Garfield on 9.12.2026), the server now judges the saved answers again and raises the score, so the
-- row has to be updatable by its owner.
--
-- This gives a player nothing they could use on their own: the leaderboards and the monthly winner only count a
-- row whose `signatur` the server made for exactly these values (resultat-signatur.ts), and only the server holds
-- that key. `verifisert`, the user, game, day, tries, hints and time stay as they were.
grant update (status, etikett, poeng, signatur) on public.spill_resultater to authenticated;

drop policy if exists "Rett egne spillresultater" on public.spill_resultater;
create policy "Rett egne spillresultater" on public.spill_resultater
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
