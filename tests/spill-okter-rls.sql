-- Run with the Supabase SQL tool after 20261129120000_spill_okter_signert_data.sql. Uses two account IDs without
-- reading user data. All synthetic rows are rolled back, including on connection closure.
-- The server only trusts signed `data`; this checks what the database itself guarantees around it.
begin;
do $$
declare
  users uuid[];
  changed integer;
  d constant date := date '2026-10-01';
begin
  select array_agg(id) into users from (
    select id from auth.users
    where id not in (select user_id from public.spill_okter where spill_id = 'gjettelos' and dato = d)
    limit 2
  ) candidates;
  if array_length(users, 1) <> 2 then raise exception 'Need two accounts without a test session'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', users[1], 'role', 'authenticated')::text, true);
  set local role authenticated;

  insert into public.spill_okter(user_id, spill_id, dato, forsok, data)
    values (users[1], 'gjettelos', d, 2, '{"n":5,"j":"{}","s":"x"}');
  begin
    insert into public.spill_okter(user_id, spill_id, dato, data) values (users[2], 'gjettelos', d, '{}');
    raise exception 'Cross-user insert was allowed';
  exception when insufficient_privilege then null;
  end;

  -- Counters only go up, and the start time stays.
  update public.spill_okter set forsok = 0, startet_kl = now() + interval '1 hour',
      data = '{"n":6,"j":"{}","s":"y"}'
    where user_id = users[1] and spill_id = 'gjettelos' and dato = d;
  if (select forsok from public.spill_okter where user_id = users[1] and spill_id = 'gjettelos' and dato = d) <> 2 then
    raise exception 'Attempt counter was lowered';
  end if;
  if (select startet_kl > now() from public.spill_okter where user_id = users[1] and spill_id = 'gjettelos' and dato = d) then
    raise exception 'Start time was moved';
  end if;

  -- An older (lower or equal n) or counter-less state cannot replace a newer one.
  begin
    update public.spill_okter set data = '{"n":5,"j":"{}","s":"x"}' where user_id = users[1] and spill_id = 'gjettelos' and dato = d;
    raise exception 'Rollback to an older state was allowed';
  exception when check_violation then null;
  end;
  begin
    update public.spill_okter set data = '{}' where user_id = users[1] and spill_id = 'gjettelos' and dato = d;
    raise exception 'Clearing the signed state was allowed';
  exception when check_violation then null;
  end;

  -- No deleting (it would reset the session).
  begin
    delete from public.spill_okter where user_id = users[1];
    raise exception 'Delete was allowed';
  exception when insufficient_privilege then null;
  end;

  -- The other user sees and changes nothing.
  perform set_config('request.jwt.claims', json_build_object('sub', users[2], 'role', 'authenticated')::text, true);
  if exists(select 1 from public.spill_okter where user_id = users[1]) then raise exception 'Other user session visible'; end if;
  update public.spill_okter set data = '{"n":99}' where user_id = users[1];
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Cross-user update allowed'; end if;

  reset role;
  set local role anon;
  begin
    perform 1 from public.spill_okter;
    raise exception 'Anonymous read allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$$;
rollback;
select 'PASS: owner-only rows, monotonic counters, no rollback/clear of signed state, no delete, no anonymous access; all rolled back' as verification;
