-- Games table
create table public.games (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now() not null,
  ended_at timestamptz,
  rounds int default 0 not null,
  settings jsonb not null default '{}'::jsonb
);

-- Game players
create table public.game_players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references public.games on delete cascade not null,
  player_id uuid references public.profiles on delete set null,
  seat_position int not null,
  final_score int not null,
  is_winner boolean default false not null,
  is_bot boolean default false not null,
  bot_name text,

  unique(game_id, seat_position)
);

-- Game rounds
create table public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references public.games on delete cascade not null,
  round_number int not null,
  round_wind text not null,
  winner_seat int,
  loser_seat int,
  tai int,
  patterns jsonb,
  point_changes jsonb not null,

  unique(game_id, round_number)
);

-- RLS
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.game_rounds enable row level security;

create policy "Anyone can read games"
  on public.games for select using (true);

create policy "Anyone can read game players"
  on public.game_players for select using (true);

create policy "Anyone can read game rounds"
  on public.game_rounds for select using (true);

-- Function to increment player stats (called from server)
create or replace function public.increment_player_stats(
  p_player_id uuid,
  p_won boolean,
  p_score int,
  p_tai int default 0
)
returns void as $$
begin
  insert into public.player_stats (id, games_played, games_won, total_score, highest_tai)
  values (p_player_id, 1, case when p_won then 1 else 0 end, p_score, p_tai)
  on conflict (id) do update set
    games_played = player_stats.games_played + 1,
    games_won = player_stats.games_won + case when p_won then 1 else 0 end,
    total_score = player_stats.total_score + p_score,
    highest_tai = greatest(player_stats.highest_tai, p_tai),
    updated_at = now();
end;
$$ language plpgsql security definer set search_path = '';
