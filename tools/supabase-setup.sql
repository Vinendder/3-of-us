-- Friendship Arcade accounts, anti-cheat, leaderboards and profiles.
-- Run this in Supabase → SQL Editor → New query → Run. Safe to run again (adds what's missing, replaces functions).
--
-- Players sign up with a username + password (no email). The arcade turns the username into a
-- made-up address behind the scenes, so in Supabase → Authentication → Sign In / Providers → Email,
-- "Confirm email" MUST be OFF.
--
-- Who can do what:
--   anyone             → leaderboards (leaderboard()), player profiles (get_profile()), usernames
--   a signed-in player → play RUNS: start_run() when a game starts, ping_run() every 10 s while playing,
--                        finish_run() at game over. The server times every run and checks each report
--                        against what the game makes possible (see "Anti-cheat limits"). A run that breaks a
--                        limit is flagged and never reaches a leaderboard. A best only ever goes up.
--                      → set_profile() (any of the 50 icons; a title must be EARNED, checked here), rate_player()
--   nobody             → edit or delete rows directly (no write policies, no table write grants)
--   you (dashboard)    → Table Editor: players.banned = true hides a player everywhere and blocks them;
--                        runs.flagged shows why a run was refused; delete any row you like.
--
-- Leaderboards: game (runner / shooter) → mode (normal / hard) → overall or one pilot → all-time or this week.
-- Weeks start Monday 00:00 India time (Asia/Kolkata).

-- ---------- Tables ----------
create table if not exists public.players (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null unique check (username ~ '^[a-z0-9_]{3,16}$'),
  created_at timestamptz not null default now()
);
alter table public.players add column if not exists banned boolean not null default false;
alter table public.players add column if not exists icon text not null default '01';
alter table public.players alter column icon set default '01';
-- 50 picture icons (media/arcade/icons/icon-01 … icon-50), all free; anything else goes back to 01
update public.players set icon = '01' where icon !~ '^(0[1-9]|[1-4][0-9]|50)$';
alter table public.players add column if not exists title text;
-- titles handed out by hand (dashboard / SQL editor only), on top of the earned ones
alter table public.players add column if not exists granted_titles text[] not null default '{}';
alter table public.players add column if not exists bio text not null default '' check (char_length(bio) <= 160);

-- every game played by a signed-in player (only the functions below touch this table)
create table if not exists public.runs (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references public.players (id) on delete cascade,
  game        text not null check (game in ('runner', 'shooter')),
  pilot       text not null check (pilot in ('ganesh', 'varun', 'vinendder')),
  started_at  timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  last_score  bigint not null default 0,
  last_wave   integer not null default 0,
  pings       integer not null default 0,
  finished_at timestamptz,
  final_score bigint,
  final_wave  integer,
  flagged     text              -- why this run was refused (null = clean)
);
alter table public.runs add column if not exists mode text not null default 'normal' check (mode in ('normal', 'hard'));
-- Face Invaders stats of that one game: { kills, bosses, powerups, livesLost, hits } (checked in _stats_check)
alter table public.runs add column if not exists stats jsonb;
create index if not exists runs_player on public.runs (player_id, started_at desc);
create index if not exists runs_week on public.runs (game, mode, finished_at) where finished_at is not null and flagged is null;

-- each player's best per game × mode × pilot (the all-time boards read this)
create table if not exists public.bests (
  player_id uuid not null references public.players (id) on delete cascade,
  game      text not null check (game in ('runner', 'shooter')),
  mode      text not null check (mode in ('normal', 'hard')),
  pilot     text not null check (pilot in ('ganesh', 'varun', 'vinendder')),
  best      bigint not null check (best >= 0),
  wave      integer,
  secs      integer,            -- how long that run lasted
  run_id    uuid,
  set_at    timestamptz not null default now(),
  primary key (player_id, game, mode, pilot)
);
create index if not exists bests_board on public.bests (game, mode, pilot, best desc);

-- star ratings players give each other (0.1 – 5.0)
create table if not exists public.ratings (
  rater      uuid not null references public.players (id) on delete cascade,
  target     uuid not null references public.players (id) on delete cascade,
  stars      numeric(2, 1) not null check (stars between 0.1 and 5.0),
  updated_at timestamptz not null default now(),
  primary key (rater, target),
  check (rater <> target)
);
create index if not exists ratings_target on public.ratings (target);

-- fill bests from every clean finished run (also moves over the old single "scores" table)
insert into public.bests as b (player_id, game, mode, pilot, best, wave, secs, run_id, set_at)
select distinct on (player_id, game, mode, pilot) player_id, game, mode, pilot, final_score, final_wave,
       extract(epoch from finished_at - started_at)::integer, id, finished_at
  from public.runs
 where finished_at is not null and flagged is null and final_score > 0
 order by player_id, game, mode, pilot, final_score desc, finished_at asc
on conflict (player_id, game, mode, pilot) do update
  set best = excluded.best, wave = excluded.wave, secs = excluded.secs, run_id = excluded.run_id, set_at = excluded.set_at
  where excluded.best > b.best;
drop table if exists public.scores;

-- ---------- Row Level Security + grants ----------
alter table public.players enable row level security;
alter table public.runs    enable row level security;   -- no policies: invisible through the API
alter table public.bests   enable row level security;
alter table public.ratings enable row level security;   -- no policies: read through get_profile()

drop policy if exists "anyone can read players" on public.players;
create policy "anyone can read players" on public.players for select using (true);
drop policy if exists "anyone can read bests" on public.bests;
create policy "anyone can read bests" on public.bests for select using (true);

revoke all on public.players, public.runs, public.bests, public.ratings from anon, authenticated;
grant select on public.players, public.bests to anon, authenticated;

-- ---------- New account → player row (username comes from the sign-up form) ----------
create or replace function public.handle_new_player() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.players (id, username) values (new.id, lower(new.raw_user_meta_data ->> 'username'));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_player();

drop function if exists public.submit_score(text, integer, integer, text);

-- ---------- Anti-cheat limits ----------
-- Generous on purpose: a real player can never hit them; a made-up score almost always does.
-- IF THE GAMES' SCORING CHANGES (points, speeds, wave sizes, new ways to score), UPDATE THESE.
--
-- FRIENDSHIP RUNNER (arcade-runner.js): speed = min(940, 380 + 9·t) px/s, score = distance/10 + coins·25 + 200 per friend.
--   Items appear at most every 380 px and are worth at most 200 → at most 0.1 + 0.53 points per pixel run.
--   So: score ≤ 0.65 × (farthest distance possible in the time since the run started) + 1000.
create or replace function public._runner_dist(t double precision) returns double precision
language sql immutable set search_path = '' as $$
  select case when t <= 62.2222 then 380 * t + 4.5 * t * t
              else 380 * 62.2222 + 4.5 * 62.2222 * 62.2222 + 940 * (t - 62.2222) end
$$;

-- FACE INVADERS (arcade-shooter.js): the most waves 1..w can give, each enemy at the best type (300) on the max ×4 combo,
-- plus the clear bonus, plus three bosses at double points on every boss wave. Enemy counts follow buildWave().
create or replace function public._shooter_cap(w integer) returns double precision
language plpgsql immutable set search_path = '' as $$
declare n integer := 6; k integer; total double precision := 0;
begin
  for k in 1 .. least(coalesce(w, 0), 5000) loop
    if k > 1 then n := greatest(n + 1, least(48, round(6 + (k - 1) * 1.3)::integer)); end if;
    total := total + n * 1200 + 150 * k;
    if k % 15 = 0 or k % 50 = 0 then total := total + 3 * 10000 * greatest(1, k / 15); end if;
  end loop;
  return total;
end $$;

-- FACE INVADERS HARD (HARD_MODE in arcade-shooter.js): 8 enemies in wave 1, +2 every wave; the best enemy is worth
-- 300 × 1.5 points, × 4 combo = 1800; same clear bonus; bosses as in normal (generous).
create or replace function public._shooter_cap_hard(w integer) returns double precision
language plpgsql immutable set search_path = '' as $$
declare k integer; total double precision := 0;
begin
  for k in 1 .. least(coalesce(w, 0), 5000) loop
    total := total + (8 + 2 * (k - 1)) * 1800 + 150 * k;
    if k % 15 = 0 or k % 50 = 0 then total := total + 3 * 15000 * greatest(1, k / 15); end if;
  end loop;
  return total;
end $$;
create or replace function public._shooter_cap_for(mode text, w integer) returns double precision
language sql immutable set search_path = '' as $$
  select case when mode = 'hard' then public._shooter_cap_hard(w) else public._shooter_cap(w) end
$$;

-- checks one report of a run; returns null if fine, or the reason it is refused
create or replace function public._run_check(r public.runs, p_score bigint, p_wave integer) returns text
language plpgsql stable set search_path = '' as $$
declare
  elapsed double precision := greatest(0, extract(epoch from now() - r.started_at));
  dt      double precision := least(120, greatest(0, extract(epoch from now() - r.last_at)));
  shifts  double precision;
begin
  if p_score is null or p_score < 0 then return 'bad score'; end if;
  -- HARD: Mega Varun's TIME RIP sends you back 5 waves with the score you had then, so both may go down there
  if p_score < r.last_score and r.mode <> 'hard' then return 'score went down'; end if;
  if r.game = 'runner' then
    if p_score > 0.65 * public._runner_dist(elapsed) + 1000 then return 'score too high for the time played'; end if;
    if p_score - r.last_score > 0.65 * 940 * dt + 1000 then return 'score jumped too fast'; end if;
    return null;
  end if;
  -- shooter
  if p_wave is null or p_wave < r.last_wave - (case when r.mode = 'hard' then 5 else 0 end) then return 'bad wave'; end if;
  -- a wave takes 3 s at the very least; Varun's SPATIAL SHIFT can also skip 3 waves once every 20 s
  shifts := case when r.pilot = 'varun' then 1 else 0 end;
  if p_wave > 2 + floor(elapsed / 3) + shifts * 3 * (1 + floor(elapsed / 20)) then return 'waves too fast'; end if;
  if p_wave - r.last_wave > 1 + floor(dt / 3) + shifts * 3 * (1 + floor(dt / 20)) then return 'waves jumped too fast'; end if;
  -- escorts, heals and leftovers are covered by 2500 points a second on top
  if p_score > public._shooter_cap_for(r.mode, p_wave) + 2500 * elapsed + 15000 then return 'score too high for the wave reached'; end if;
  if p_score - r.last_score > public._shooter_cap_for(r.mode, p_wave) - public._shooter_cap_for(r.mode, greatest(0, r.last_wave - 1)) + 2500 * dt + 15000 then
    return 'score jumped too fast';
  end if;
  return null;
end $$;

-- ---------- Runs: start, ping, finish ----------
drop function if exists public.start_run(text, text);
-- a game the player left without a game over (page closed, phone killed it): it counts with the last score the
-- server checked (ping_run). Flagged games stay refused. Kill / boss stats only come at game over, so no titles from these.
create or replace function public._close_open_runs(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.runs;
begin
  for o in select * from public.runs where player_id = uid and finished_at is null and flagged is null and last_score > 0 for update loop
    update public.runs set finished_at = o.last_at, final_score = o.last_score,
      final_wave = case when o.game = 'shooter' then o.last_wave end where id = o.id;
    insert into public.bests as b (player_id, game, mode, pilot, best, wave, secs, run_id, set_at)
    values (uid, o.game, o.mode, o.pilot, o.last_score, case when o.game = 'shooter' then o.last_wave end,
            extract(epoch from o.last_at - o.started_at)::integer, o.id, o.last_at)
    on conflict (player_id, game, mode, pilot) do update
      set best = excluded.best, wave = excluded.wave, secs = excluded.secs, run_id = excluded.run_id, set_at = excluded.set_at
      where excluded.best > b.best;
  end loop;
end $$;

create or replace function public.start_run(p_game text, p_pilot text, p_mode text default 'normal') returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.players where id = uid and banned) then raise exception 'banned'; end if;
  if p_game not in ('runner', 'shooter') or p_pilot not in ('ganesh', 'varun', 'vinendder') then raise exception 'bad run'; end if;
  if coalesce(p_mode, 'normal') not in ('normal', 'hard') or (p_mode = 'hard' and p_game <> 'shooter') then raise exception 'bad mode'; end if;
  if (select count(*) from public.runs where player_id = uid and started_at > now() - interval '10 minutes') >= 40 then
    raise exception 'too many runs';
  end if;
  perform public._close_open_runs(uid);              -- earlier games left without a game over still count
  insert into public.runs (player_id, game, pilot, mode) values (uid, p_game, p_pilot, coalesce(p_mode, 'normal')) returning id into rid;
  return rid;
end $$;

create or replace function public.ping_run(p_run uuid, p_score bigint, p_wave integer default null) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.runs; why text;
begin
  select * into r from public.runs where id = p_run and player_id = uid for update;
  if not found then return 'unknown run'; end if;
  if r.finished_at is not null then return 'run already finished'; end if;
  if r.started_at < now() - interval '6 hours' then return 'run expired'; end if;
  why := public._run_check(r, p_score, p_wave);
  update public.runs set flagged = coalesce(flagged, why), last_at = now(), pings = pings + 1,
    last_score = greatest(last_score, coalesce(p_score, 0)), last_wave = greatest(last_wave, coalesce(p_wave, 0))
    where id = r.id;
  return coalesce(r.flagged, why);
end $$;

-- Face Invaders: the most enemies waves 1..w can hold (buildWave counts)
create or replace function public._shooter_enemies(w integer) returns bigint
language plpgsql immutable set search_path = '' as $$
declare n integer := 6; k integer; total bigint := 0;
begin
  for k in 1 .. least(coalesce(w, 0), 20000) loop
    if k > 1 then n := greatest(n + 1, least(48, round(6 + (k - 1) * 1.3)::integer)); end if;
    total := total + n;
  end loop;
  return total;
end $$;

-- checks the stats a Face Invaders game reports at the end; null = fine, else the reason it is refused
create or replace function public._stats_check(r public.runs, p_wave integer, st jsonb) returns text
language plpgsql stable set search_path = '' as $$
declare
  elapsed double precision := greatest(0, extract(epoch from now() - r.started_at));
  kills bigint; bosses bigint; pups bigint; lives bigint; hits bigint; bw integer;
begin
  if st is null then return null; end if;
  if jsonb_typeof(st) <> 'object' then return 'bad stats'; end if;
  begin
    kills := coalesce((st ->> 'kills')::bigint, 0); bosses := coalesce((st ->> 'bosses')::bigint, 0);
    pups := coalesce((st ->> 'powerups')::bigint, 0); lives := coalesce((st ->> 'livesLost')::bigint, 0);
    hits := coalesce((st ->> 'hits')::bigint, 0);
  exception when others then return 'bad stats'; end;
  if least(kills, bosses, pups, lives, hits) < 0 then return 'bad stats'; end if;
  -- enemies in the waves reached, plus escorts / extras (generous: 2 a second)
  if kills > (case when r.mode = 'hard' then (select coalesce(sum(8 + 2 * (k - 1)), 0) from generate_series(1, least(coalesce(p_wave, 0), 20000)) k)
               else public._shooter_enemies(p_wave) end) + 2 * elapsed + 60 then return 'too many kills'; end if;
  -- at most three bosses on each boss wave reached
  select count(*) into bw from generate_series(1, least(coalesce(p_wave, 0), 20000)) k where k % 15 = 0 or k % 50 = 0;
  if bosses > 3 * bw + (case when r.mode = 'hard' then 1 else 0 end) then return 'too many bosses'; end if;   -- (+1: HARD test boss on wave 1)
  -- pickups only drop from kills (bosses drop 3)
  if pups > kills + 3 * bosses + 10 then return 'too many power-ups'; end if;
  -- you start with 3 lives; more only come from power-ups; each lost life is at least one hit
  if lives > 3 + pups or lives > hits then return 'bad lives'; end if;
  return null;
end $$;

-- returns { ranked, best (game+mode, any pilot), pilot_best, rank (overall all-time board), reason }
drop function if exists public.finish_run(uuid, bigint, integer);
create or replace function public.finish_run(p_run uuid, p_score bigint, p_wave integer default null, p_stats jsonb default null) returns json
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.runs; why text; b bigint; pb bigint; rk bigint; secs integer;
begin
  select * into r from public.runs where id = p_run and player_id = uid for update;
  if not found then return json_build_object('ranked', false, 'reason', 'unknown run'); end if;
  if r.finished_at is not null then return json_build_object('ranked', false, 'reason', 'run already finished'); end if;
  if r.started_at < now() - interval '6 hours' then why := 'run expired'; end if;
  if exists (select 1 from public.players where id = uid and banned) then why := 'banned'; end if;
  why := coalesce(r.flagged, why, public._run_check(r, p_score, p_wave),
                  case when r.game = 'shooter' then public._stats_check(r, p_wave, p_stats) end);
  secs := extract(epoch from now() - r.started_at)::integer;
  update public.runs set finished_at = now(), final_score = p_score, final_wave = p_wave, flagged = why,
    stats = case when r.game = 'shooter' then p_stats end where id = r.id;
  if why is null and p_score > 0 then
    insert into public.bests as x (player_id, game, mode, pilot, best, wave, secs, run_id, set_at)
    values (uid, r.game, r.mode, r.pilot, p_score, p_wave, secs, r.id, now())
    on conflict (player_id, game, mode, pilot) do update
      set best = excluded.best, wave = excluded.wave, secs = excluded.secs, run_id = excluded.run_id, set_at = excluded.set_at
      where excluded.best > x.best;
  end if;
  select max(best) into b from public.bests where player_id = uid and game = r.game and mode = r.mode;
  select best into pb from public.bests where player_id = uid and game = r.game and mode = r.mode and pilot = r.pilot;
  if b is not null then
    select 1 + count(*) into rk from (
      select x.player_id, max(x.best) m from public.bests x join public.players p on p.id = x.player_id
       where x.game = r.game and x.mode = r.mode and not p.banned group by x.player_id) t
     where t.m > b;
  end if;
  return json_build_object('ranked', why is null, 'best', coalesce(b, 0), 'pilot_best', coalesce(pb, 0), 'rank', rk, 'reason', why);
end $$;

-- ---------- Leaderboards ----------
-- p_pilot null = overall (each player once, with their best pilot). p_period: 'all' or 'week'.
-- returns { rows: [top p_limit], me: my entry (even if far down), total }
create or replace function public.leaderboard(p_game text, p_mode text default 'normal', p_pilot text default null,
                                              p_period text default 'all', p_limit integer default 25) returns json
language sql stable security definer set search_path = '' as $$
  with src as (
    select b.player_id, b.pilot, b.best as score, b.wave, b.secs, b.set_at as at
      from public.bests b
     where p_period = 'all' and b.game = p_game and b.mode = p_mode and (p_pilot is null or b.pilot = p_pilot)
    union all
    select r.player_id, r.pilot, r.final_score, r.final_wave, extract(epoch from r.finished_at - r.started_at)::integer, r.finished_at
      from public.runs r
     where p_period = 'week' and r.game = p_game and r.mode = p_mode and (p_pilot is null or r.pilot = p_pilot)
       and r.finished_at is not null and r.flagged is null and r.final_score > 0
       and r.finished_at >= (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
  ), one as (
    select distinct on (player_id) * from src order by player_id, score desc, at asc
  ), ranked as (
    select o.*, p.username, p.icon, p.title, row_number() over (order by o.score desc, o.at asc) as rank
      from one o join public.players p on p.id = o.player_id
     where not p.banned
  )
  select json_build_object(
    'rows', coalesce((select json_agg(json_build_object('rank', rank, 'username', username, 'icon', icon, 'title', title,
              'pilot', pilot, 'score', score, 'wave', wave, 'secs', secs, 'me', player_id = auth.uid()) order by rank)
              from ranked where rank <= least(greatest(coalesce(p_limit, 25), 1), 50)), '[]'::json),
    'me', (select json_build_object('rank', rank, 'score', score, 'pilot', pilot, 'wave', wave, 'secs', secs)
             from ranked where player_id = auth.uid()),
    'total', (select count(*) from ranked)
  )
$$;

-- ---------- Titles (worked out from clean Face Invaders games, ONE game at a time, so they can't be faked) ----------
-- Keep in step with TITLES in accounts.js. Tier I counts in any mode; the rest need HARD (10x kills/bosses).
-- "survive N waves" = reached wave N + 1.
create or replace function public._progress(uid uuid) returns json
language sql stable set search_path = '' as $$
  with g as (
    select mode, pilot, coalesce(final_score, 0) score, greatest(coalesce(final_wave, 0) - 1, 0) waves,
           coalesce((stats ->> 'kills')::bigint, 0) kills, coalesce((stats ->> 'bosses')::bigint, 0) bosses,
           coalesce((stats ->> 'powerups')::bigint, 0) pups, coalesce((stats ->> 'livesLost')::bigint, 0) lives,
           coalesce((stats ->> 'hits')::bigint, -1) hits
      from public.runs
     where player_id = uid and game = 'shooter' and finished_at is not null and flagged is null
  )
  select json_build_object(
    'any',  (select json_build_object('kills', coalesce(max(kills), 0), 'bosses', coalesce(max(bosses), 0), 'waves', coalesce(max(waves), 0),
                    'powerups', coalesce(max(pups), 0), 'lives', coalesce(max(lives), 0)) from g),
    'hard', (select json_build_object('kills', coalesce(max(kills), 0), 'bosses', coalesce(max(bosses), 0), 'waves', coalesce(max(waves), 0),
                    'powerups', coalesce(max(pups), 0),
                    'ganesh', coalesce(max(waves) filter (where pilot = 'ganesh'), 0),
                    'varun', coalesce(max(waves) filter (where pilot = 'varun'), 0),
                    'vinendder', coalesce(max(waves) filter (where pilot = 'vinendder'), 0),
                    'nohit', coalesce(max(score) filter (where hits = 0), 0)) from g where mode = 'hard')
  )
$$;

create or replace function public._titles(uid uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare p json := public._progress(uid); a json := p -> 'any'; h json := p -> 'hard'; t text[] := '{}';
begin
  -- Tier I · Awakening (one game, any mode)
  if (a ->> 'kills')::bigint    >= 100 then t := t || 'sparkborn'::text; end if;
  if (a ->> 'bosses')::bigint   >= 15  then t := t || 'neon_revenant'::text; end if;
  if (a ->> 'waves')::bigint    >= 25  then t := t || 'crimson_outlaw'::text; end if;
  if (a ->> 'powerups')::bigint >= 25  then t := t || 'voidstrider'::text; end if;
  if (a ->> 'lives')::bigint    >= 20  then t := t || 'solar_wraith'::text; end if;
  -- Tier II (one HARD game)
  if (h ->> 'kills')::bigint    >= 1000 then t := t || 'starforged'::text; end if;
  if (h ->> 'bosses')::bigint   >= 150  then t := t || 'hollow_crown'::text; end if;
  if (h ->> 'waves')::bigint    >= 25   then t := t || 'eclipsed_sovereign'::text; end if;
  if (h ->> 'powerups')::bigint >= 25   then t := t || 'astral_executioner'::text; end if;
  -- Tier V · Transcendent (one HARD game, 250 waves as that friend)
  if (h ->> 'ganesh')::bigint    >= 250 then t := t || 'freedom_unbound'::text; end if;
  if (h ->> 'varun')::bigint     >= 250 then t := t || 'omniversal_rupture'::text; end if;
  if (h ->> 'vinendder')::bigint >= 250 then t := t || 'godfall'::text; end if;
  -- SECRET: one billion points in one HARD game without losing a single health point
  if (h ->> 'nohit')::bigint >= 1000000000 then t := t || 'point_null'::text; end if;
  -- plus any titles given by hand (players.granted_titles)
  return array(select distinct x from unnest(t || coalesce((select granted_titles from public.players where id = uid), '{}'::text[])) x);
end $$;
drop function if exists public._achievements(uuid);
-- titles from the old placeholder list are cleared
update public.players set title = null where title is not null and title not in ('sparkborn', 'neon_revenant', 'crimson_outlaw',
  'voidstrider', 'solar_wraith', 'starforged', 'hollow_crown', 'eclipsed_sovereign', 'astral_executioner', 'freedom_unbound',
  'omniversal_rupture', 'godfall', 'point_null');

drop function if exists public._icon_need(text);

-- ---------- Profiles ----------
create or replace function public.get_profile(p_username text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.players;
begin
  select * into p from public.players where username = lower(p_username);
  if not found or p.banned then return null; end if;
  return json_build_object(
    'username', p.username, 'icon', p.icon, 'title', p.title, 'bio', p.bio, 'joined', p.created_at, 'me', p.id = uid,
    'rating', (select json_build_object('avg', round(avg(stars), 1), 'count', count(*)) from public.ratings where target = p.id),
    'mine', (select stars from public.ratings where target = p.id and rater = uid),
    'titles', to_json(public._titles(p.id)), 'progress', public._progress(p.id),
    'stats', (select json_build_object('games', count(*), 'secs', coalesce(sum(extract(epoch from finished_at - started_at)), 0)::bigint,
                     'fav', pg_catalog.mode() within group (order by pilot))
                from public.runs where player_id = p.id and finished_at is not null and flagged is null),
    'bests', coalesce((select json_agg(json_build_object('game', game, 'mode', mode, 'pilot', pilot, 'best', best, 'wave', wave,
                     'secs', secs, 'at', set_at) order by game, mode, best desc) from public.bests where player_id = p.id), '[]'::json)
  );
end $$;

-- icon: any of the 50 (01 … 50); title must be earned; bio is plain text up to 160 characters
create or replace function public.set_profile(p_icon text, p_title text, p_bio text) returns json
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ach text[]; b text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if coalesce(p_icon, '') !~ '^(0[1-9]|[1-4][0-9]|50)$' then raise exception 'bad icon'; end if;
  ach := public._titles(uid);
  if coalesce(p_title, '') <> '' and not (p_title = any (ach)) then raise exception 'title locked'; end if;
  b := btrim(left(regexp_replace(coalesce(p_bio, ''), '[[:cntrl:]]+', ' ', 'g'), 160));
  update public.players set icon = p_icon, title = nullif(p_title, ''), bio = b where id = uid;
  return json_build_object('ok', true);
end $$;

-- rate another player 0.1 – 5.0 stars (null = take your rating back). You need one finished game first.
create or replace function public.rate_player(p_username text, p_stars numeric) returns json
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t public.players; s numeric;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.players where id = uid and banned) then raise exception 'banned'; end if;
  select * into t from public.players where username = lower(p_username);
  if not found or t.banned then raise exception 'no such player'; end if;
  if t.id = uid then raise exception 'you cannot rate yourself'; end if;
  if not exists (select 1 from public.runs where player_id = uid and finished_at is not null and flagged is null) then
    raise exception 'finish a game before rating players';
  end if;
  if (select count(*) from public.ratings where rater = uid and updated_at > now() - interval '1 minute') >= 20 then
    raise exception 'too many ratings';
  end if;
  if p_stars is null then
    delete from public.ratings where rater = uid and target = t.id;
  else
    s := round(p_stars, 1);
    if s < 0.1 or s > 5 then raise exception 'stars must be 0.1 to 5'; end if;
    insert into public.ratings (rater, target, stars) values (uid, t.id, s)
      on conflict (rater, target) do update set stars = excluded.stars, updated_at = now();
  end if;
  return (select json_build_object('avg', round(avg(stars), 1), 'count', count(*), 'mine', s) from public.ratings where target = t.id);
end $$;

-- ---------- Function permissions ----------
revoke all on function public._runner_dist(double precision), public._shooter_cap(integer),
  public._run_check(public.runs, bigint, integer), public._shooter_enemies(integer), public._shooter_cap_hard(integer), public._shooter_cap_for(text, integer), public._stats_check(public.runs, integer, jsonb),
  public._progress(uuid), public._titles(uuid), public._close_open_runs(uuid) from public, anon, authenticated;
revoke all on function public.start_run(text, text, text), public.ping_run(uuid, bigint, integer),
  public.finish_run(uuid, bigint, integer, jsonb), public.set_profile(text, text, text), public.rate_player(text, numeric),
  public.leaderboard(text, text, text, text, integer), public.get_profile(text) from public, anon;
grant execute on function public.start_run(text, text, text), public.ping_run(uuid, bigint, integer),
  public.finish_run(uuid, bigint, integer, jsonb), public.set_profile(text, text, text), public.rate_player(text, numeric) to authenticated;
grant execute on function public.leaderboard(text, text, text, text, integer), public.get_profile(text) to anon, authenticated;
