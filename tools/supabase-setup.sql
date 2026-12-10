-- Friendship Arcade accounts + anti-cheat: run this in Supabase → SQL Editor → New query → Run.
-- Safe to run again (it adds what's missing and replaces the functions and policies).
--
-- Players sign up with a username + password (no email). The arcade turns the username into a
-- made-up address behind the scenes, so in Supabase → Authentication → Sign In / Providers → Email,
-- "Confirm email" MUST be OFF.
--
-- Who can do what:
--   anyone             → read usernames and high scores (the leaderboard)
--   a signed-in player → play RUNS: start_run() when a game starts, ping_run() every 10 s while playing,
--                        finish_run() at game over. The server times every run and checks each report
--                        against what the game makes possible (see "Anti-cheat limits"). A run that breaks a
--                        limit is flagged and never reaches the leaderboard. A best only ever goes up.
--   nobody             → edit or delete rows directly (there are no write policies, no table write grants)
--   you (dashboard)    → Table Editor: players.banned = true blocks a player and hides them from the board;
--                        runs.flagged shows why a run was refused; delete any row you like.

-- ---------- Tables ----------
create table if not exists public.players (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null unique check (username ~ '^[a-z0-9_]{3,16}$'),
  created_at timestamptz not null default now()
);
alter table public.players add column if not exists banned boolean not null default false;

create table if not exists public.scores (
  player_id  uuid not null references public.players (id) on delete cascade,
  game       text not null check (game in ('runner', 'shooter')),
  best       bigint not null default 0 check (best >= 0),
  wave       integer,           -- Face Invaders: the wave reached in the best run
  pilot      text,              -- who they flew / ran as in the best run
  updated_at timestamptz not null default now(),
  primary key (player_id, game)
);
alter table public.scores alter column best type bigint;
alter table public.scores add column if not exists run_id uuid;
create index if not exists scores_board on public.scores (game, best desc);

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
create index if not exists runs_player on public.runs (player_id, started_at desc);

-- ---------- Row Level Security + grants ----------
alter table public.players enable row level security;
alter table public.scores  enable row level security;
alter table public.runs    enable row level security;   -- no policies at all: invisible through the API

drop policy if exists "anyone can read players" on public.players;
create policy "anyone can read players" on public.players for select using (true);
drop policy if exists "anyone can read scores" on public.scores;
create policy "anyone can read scores" on public.scores for select using (true);

revoke all on public.players, public.scores, public.runs from anon, authenticated;
grant select on public.players, public.scores to anon, authenticated;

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

-- the old "just send a score" function is gone: scores only come from checked runs
drop function if exists public.submit_score(text, integer, integer, text);

-- ---------- Anti-cheat limits ----------
-- Generous on purpose: a real player can never hit them; a made-up score almost always does.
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

-- checks one report of a run; returns null if fine, or the reason it is refused
create or replace function public._run_check(r public.runs, p_score bigint, p_wave integer) returns text
language plpgsql stable set search_path = '' as $$
declare
  elapsed double precision := greatest(0, extract(epoch from now() - r.started_at));
  dt      double precision := least(120, greatest(0, extract(epoch from now() - r.last_at)));
  shifts  double precision;
begin
  if p_score is null or p_score < 0 then return 'bad score'; end if;
  if p_score < r.last_score then return 'score went down'; end if;
  if r.game = 'runner' then
    if p_score > 0.65 * public._runner_dist(elapsed) + 1000 then return 'score too high for the time played'; end if;
    if p_score - r.last_score > 0.65 * 940 * dt + 1000 then return 'score jumped too fast'; end if;
    return null;
  end if;
  -- shooter
  if p_wave is null or p_wave < r.last_wave then return 'bad wave'; end if;
  -- a wave takes 3 s at the very least; Varun's SPATIAL SHIFT can also skip 3 waves once every 20 s
  shifts := case when r.pilot = 'varun' then 1 else 0 end;
  if p_wave > 2 + floor(elapsed / 3) + shifts * 3 * (1 + floor(elapsed / 20)) then return 'waves too fast'; end if;
  if p_wave - r.last_wave > 1 + floor(dt / 3) + shifts * 3 * (1 + floor(dt / 20)) then return 'waves jumped too fast'; end if;
  -- escorts, heals and leftovers are covered by 2500 points a second on top
  if p_score > public._shooter_cap(p_wave) + 2500 * elapsed + 15000 then return 'score too high for the wave reached'; end if;
  if p_score - r.last_score > public._shooter_cap(p_wave) - public._shooter_cap(greatest(0, r.last_wave - 1)) + 2500 * dt + 15000 then
    return 'score jumped too fast';
  end if;
  return null;
end $$;

-- ---------- Runs: start, ping, finish ----------
create or replace function public.start_run(p_game text, p_pilot text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.players where id = uid and banned) then raise exception 'banned'; end if;
  if p_game not in ('runner', 'shooter') or p_pilot not in ('ganesh', 'varun', 'vinendder') then raise exception 'bad run'; end if;
  if (select count(*) from public.runs where player_id = uid and started_at > now() - interval '10 minutes') >= 40 then
    raise exception 'too many runs';
  end if;
  insert into public.runs (player_id, game, pilot) values (uid, p_game, p_pilot) returning id into rid;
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

-- returns { ranked, best, reason }
create or replace function public.finish_run(p_run uuid, p_score bigint, p_wave integer default null) returns json
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.runs; why text; b bigint;
begin
  select * into r from public.runs where id = p_run and player_id = uid for update;
  if not found then return json_build_object('ranked', false, 'reason', 'unknown run'); end if;
  if r.finished_at is not null then return json_build_object('ranked', false, 'reason', 'run already finished'); end if;
  if r.started_at < now() - interval '6 hours' then why := 'run expired'; end if;
  if exists (select 1 from public.players where id = uid and banned) then why := 'banned'; end if;
  why := coalesce(r.flagged, why, public._run_check(r, p_score, p_wave));
  update public.runs set finished_at = now(), final_score = p_score, final_wave = p_wave, flagged = why where id = r.id;
  if why is null then
    insert into public.scores as s (player_id, game, best, wave, pilot, run_id, updated_at)
    values (uid, r.game, p_score, p_wave, r.pilot, r.id, now())
    on conflict (player_id, game) do update
      set best = excluded.best, wave = excluded.wave, pilot = excluded.pilot, run_id = excluded.run_id, updated_at = now()
      where excluded.best > s.best;
  end if;
  select best into b from public.scores where player_id = uid and game = r.game;
  return json_build_object('ranked', why is null, 'best', coalesce(b, 0), 'reason', why);
end $$;

revoke all on function public._runner_dist(double precision), public._shooter_cap(integer),
  public._run_check(public.runs, bigint, integer) from public, anon, authenticated;
revoke all on function public.start_run(text, text), public.ping_run(uuid, bigint, integer),
  public.finish_run(uuid, bigint, integer) from public, anon;
grant execute on function public.start_run(text, text), public.ping_run(uuid, bigint, integer),
  public.finish_run(uuid, bigint, integer) to authenticated;
