-- Run once after both functions are deployed, with the project's own address in place of PROJECT_URL.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
-- Calls the sender only when there is something to send.
create or replace function private.tick() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.outbox) or exists (select 1 from private.push p where p.at is not null and (p.last_day is null or p.last_day < (now() at time zone p.tz)::date)
      and (now() at time zone p.tz)::time >= p.at and (now() at time zone p.tz)::time < p.at + interval '1 hour') then
    perform net.http_post(url := 'PROJECT_URL/functions/v1/push', headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select v from private.config where k = 'cron')), body := '{}'::jsonb);
  end if;
end $$;
revoke all on function private.tick() from public, anon, authenticated;
select cron.schedule('fieldwork-push', '*/5 * * * *', 'select private.tick()');
