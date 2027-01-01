-- Accounts, synced progress, friends, cheers and push reminders.
-- Clients read and write only through the functions below. Every table has row level security and no policies,
-- so a leaked publishable key gives no direct access to any row.
create schema if not exists private;
revoke all on schema private from public;

create table private.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  lang text not null default 'es' check (lang in ('es','fr','ru')),
  unit int not null default 1 check (unit between 1 and 12),
  streak int not null default 0 check (streak between 0 and 100000),
  streak_day date,
  goal int not null default 2 check (goal between 1 and 6),
  created_at timestamptz not null default now()
);
create table private.saves (
  id uuid primary key references private.profiles on delete cascade,
  data jsonb not null check (octet_length(data::text) < 4000000),
  rev int not null default 1,
  updated_at timestamptz not null default now()
);
create table private.days (
  id uuid references private.profiles on delete cascade,
  day date not null, lessons int not null check (lessons between 0 and 60),
  primary key (id, day)
);
create table private.friends (
  asker uuid references private.profiles on delete cascade,
  other uuid references private.profiles on delete cascade,
  accepted boolean not null default false, at timestamptz not null default now(),
  primary key (asker, other), check (asker <> other)
);
create unique index friends_pair on private.friends (least(asker, other), greatest(asker, other));
create index friends_other on private.friends (other);
create table private.cheers (
  sender uuid references private.profiles on delete cascade, receiver uuid references private.profiles on delete cascade,
  day date not null default (now() at time zone 'utc')::date, seen boolean not null default false,
  primary key (receiver, sender, day)
);
create index cheers_sender on private.cheers (sender);
create table private.push (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) < 1000),
  id uuid not null references private.profiles on delete cascade, p256dh text not null check (length(p256dh) < 200), auth text not null check (length(auth) < 100),
  tz text not null default 'UTC', at time, social boolean not null default true, last_day date
);
create index push_id on private.push (id);
create table private.outbox (n bigint generated always as identity primary key, id uuid not null references private.profiles on delete cascade, body text not null, at timestamptz not null default now());
create index outbox_id on private.outbox (id);
create table private.recovery (id uuid primary key references private.profiles on delete cascade, hash text not null);
create table private.tries (who text not null, at timestamptz not null default now());
create index tries_who on private.tries (who, at);
create table private.config (k text primary key, v text not null);
insert into private.config values ('cron', gen_random_uuid()::text || gen_random_uuid()::text);
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'private' loop execute format('alter table private.%I enable row level security', t); end loop; end $$;

/* ---- for signed-in people ---- */
create function private.me() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null or not exists (select 1 from private.profiles where id = u) then raise exception 'not signed in' using errcode = '28000'; end if;
  return u;
end $$;

create function public.load() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('username', p.username, 'data', s.data, 'rev', coalesce(s.rev, 0)) from private.profiles p left join private.saves s using (id) where p.id = private.me() $$;

-- Saves only on top of the revision the device last saw. Returns null if another device got there first.
create function public.save(data jsonb, rev int, lang text, unit int, goal int, streak int, streak_day date, days jsonb) returns int language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := private.me(); r int;
begin
  if save.rev = 0 then insert into private.saves (id, data) values (u, save.data) on conflict do nothing returning saves.rev into r;
  else update private.saves s set data = save.data, rev = s.rev + 1, updated_at = now() where s.id = u and s.rev = save.rev returning s.rev into r; end if;
  if r is null then return null; end if;
  update private.profiles p set lang = save.lang, unit = save.unit, goal = save.goal, streak = save.streak, streak_day = save.streak_day where p.id = u;
  insert into private.days (id, day, lessons)
    select u, d.day, d.lessons from jsonb_to_recordset(save.days) d(day date, lessons int)
    where d.day between current_date - 15 and current_date + 1
  on conflict (id, day) do update set lessons = excluded.lessons;
  return r;
end $$;

create function private.pals(u uuid) returns setof uuid language sql stable security definer set search_path = '' as $$
  select case when asker = u then other else asker end from private.friends where accepted and u in (asker, other) $$;

-- The week starts on Monday, on the caller's calendar.
create function public.circle(today date) returns json language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := private.me(); td date := current_date; wk date; r json;
begin
  if circle.today between current_date - 1 and current_date + 1 then td := circle.today; end if;
  wk := date_trunc('week', td)::date;
  select json_build_object(
    'board', (select coalesce(json_agg(x order by x.lessons desc, x.username), '[]') from (
      select p.username, p.id = u as you, p.lang, p.unit, case when p.streak_day >= td - 1 then p.streak else 0 end as streak,
        coalesce((select sum(d.lessons) from private.days d where d.id = p.id and d.day >= wk), 0)::int as lessons,
        exists (select 1 from private.days d where d.id = p.id and d.day = td and d.lessons > 0) as today,
        exists (select 1 from private.cheers c where c.sender = u and c.receiver = p.id and c.day = (now() at time zone 'utc')::date) as cheered
      from private.profiles p where p.id = u or p.id in (select private.pals(u))) x),
    'asks', (select coalesce(json_agg(p.username order by f.at), '[]') from private.friends f join private.profiles p on p.id = f.asker where f.other = u and not f.accepted),
    'sent', (select coalesce(json_agg(p.username order by f.at), '[]') from private.friends f join private.profiles p on p.id = f.other where f.asker = u and not f.accepted),
    'cheers', (select coalesce(json_agg(distinct p.username), '[]') from private.cheers c join private.profiles p on p.id = c.sender where c.receiver = u and not c.seen)
  ) into r;
  update private.cheers set seen = true where receiver = u and not seen;
  return r;
end $$;

create function private.tell(u uuid, body text) returns void language sql security definer set search_path = '' as $$
  insert into private.outbox (id, body) select u, body where exists (select 1 from private.push where id = u and social) $$;

-- Asks for a friendship, or accepts if they already asked.
create function public.befriend(name text) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); o uuid; mine text;
begin
  select id into o from private.profiles where username = lower(trim(leading '@' from trim(name)));
  if o is null then return 'unknown'; end if;
  if o = u then return 'self'; end if;
  if (select count(*) from private.friends where u in (asker, other)) >= 200 then return 'full'; end if;
  select username into mine from private.profiles where id = u;
  update private.friends set accepted = true where asker = o and other = u and not accepted;
  if found then perform private.tell(o, mine || ' accepted. You are friends now.'); return 'friends'; end if;
  insert into private.friends (asker, other) values (u, o) on conflict do nothing;
  if not found then return 'already'; end if;
  perform private.tell(o, mine || ' wants to be friends.');
  return 'asked';
end $$;
create function public.unfriend(name text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); o uuid := (select id from private.profiles where username = lower(name));
begin delete from private.friends where (asker = u and other = o) or (asker = o and other = u); end $$;
create function public.cheer(name text) returns boolean language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); o uuid := (select id from private.profiles where username = lower(name));
begin
  if o is null or o not in (select private.pals(u)) then return false; end if;
  insert into private.cheers (sender, receiver) values (u, o) on conflict do nothing;
  if found then perform private.tell(o, (select username from private.profiles where id = u) || ' cheered you on.'); end if;
  return found;
end $$;
create function public.push_on(endpoint text, p256dh text, auth text, tz text, at time, social boolean) returns void language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare u uuid := private.me(); zone text := case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = push_on.tz) then push_on.tz else 'UTC' end;
begin
  insert into private.push as p (endpoint, id, p256dh, auth, tz, at, social) values (push_on.endpoint, u, push_on.p256dh, push_on.auth, zone, push_on.at, push_on.social)
  on conflict (endpoint) do update set id = u, p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz, at = excluded.at, social = excluded.social;
  delete from private.push where id = u and ctid not in (select ctid from private.push where id = u limit 20);
end $$;
create function public.push_off(endpoint text) returns void language sql security definer set search_path = '' as $$ delete from private.push p where p.endpoint = push_off.endpoint and p.id = private.me() $$;
create function public.push_key() returns text language sql stable security definer set search_path = '' as $$ select v from private.config where k = 'vapid_public' $$;

/* ---- for the server functions only ---- */
create function public.srv_join(u uuid, name text, hash text) returns void language plpgsql security definer set search_path = '' as $$
begin insert into private.profiles (id, username) values (u, name); insert into private.recovery values (u, srv_join.hash); end $$;
create function public.srv_taken(name text) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from private.profiles where username = name) $$;
-- Counts a try and says whether it is allowed.
create function public.srv_try(who text, most int, mins int) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from private.tries where at < now() - interval '1 day';
  if (select count(*) from private.tries t where t.who = srv_try.who and t.at > now() - make_interval(mins => srv_try.mins)) >= most then return false; end if;
  insert into private.tries (who) values (srv_try.who); return true;
end $$;
-- Swaps the recovery code if the old one matches, and returns whose it was.
create function public.srv_recover(name text, old text, new text) returns uuid language sql security definer set search_path = '' as $$
  update private.recovery r set hash = srv_recover.new from private.profiles p where p.id = r.id and p.username = srv_recover.name and r.hash = srv_recover.old returning r.id $$;
create function public.srv_config(key text, val text default null) returns text language plpgsql security definer set search_path = '' as $$
begin if val is not null then insert into private.config values (key, val) on conflict do nothing; end if; return (select v from private.config where k = key); end $$;
-- Takes what is due now: daily reminders for people who have not met their goal, and news from friends.
create function public.srv_due() returns json language plpgsql security definer set search_path = '' as $$
declare r json;
begin
  with rem as (
    update private.push p set last_day = (now() at time zone p.tz)::date from private.profiles f
    where f.id = p.id and p.at is not null and (p.last_day is null or p.last_day < (now() at time zone p.tz)::date)
      and (now() at time zone p.tz)::time >= p.at and (now() at time zone p.tz)::time < p.at + interval '1 hour'
    returning p.endpoint, p.p256dh, p.auth, p.id, f.goal - coalesce((select d.lessons from private.days d where d.id = p.id and d.day = (now() at time zone p.tz)::date), 0) as left, f.streak, f.streak_day, p.tz),
  news as (delete from private.outbox returning id, body, at)
  select coalesce(json_agg(x), '[]') into r from (
    select endpoint, p256dh, auth, 'daily' as tag, case when streak > 1 and streak_day >= (now() at time zone tz)::date - 1 then 'Ten minutes keeps your ' || streak || '-day streak.' else 'Your next lesson takes ten minutes.' end as body from rem where rem.left > 0
    union all select p.endpoint, p.p256dh, p.auth, 'friends', n.body from news n join private.push p on p.id = n.id and p.social where n.at > now() - interval '1 day') x;
  return r;
end $$;
create function public.srv_gone(endpoint text) returns void language sql security definer set search_path = '' as $$ delete from private.push p where p.endpoint = srv_gone.endpoint $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname in ('me','pals','tell')) or (n.nspname = 'public' and p.proname in ('load','save','circle','befriend','unfriend','cheer','push_on','push_off','push_key','srv_join','srv_taken','srv_try','srv_recover','srv_config','srv_due','srv_gone')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to %s', f.sig, case when f.proname like 'srv\_%' then 'service_role' else 'authenticated' end); end if;
  end loop;
end $$;
