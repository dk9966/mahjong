-- Create player_stats table
create table public.player_stats (
  id uuid references public.profiles on delete cascade primary key,
  games_played int default 0 not null,
  games_won int default 0 not null,
  total_score bigint default 0 not null,
  highest_tai int default 0 not null,
  updated_at timestamptz default now() not null
);

-- Enable RLS
alter table public.player_stats enable row level security;

-- Users can read their own stats
create policy "Users can read own stats"
  on public.player_stats for select
  using ((select auth.uid()) = id);

-- Auto-create stats row on profile creation
create or replace function public.handle_new_profile()
returns trigger as $$
begin
  insert into public.player_stats (id) values (new.id);
  return new;
end;
$$ language plpgsql security definer set search_path = '';

create trigger on_profile_created
  after insert on public.profiles
  for each row execute function public.handle_new_profile();
