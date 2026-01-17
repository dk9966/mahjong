# Database and Authentication Plan

## Current State

The mahjong project has **no database**. All game state lives in memory on the server (`RoomManager.ts`, `GameEngine.ts`). Players are identified by socket IDs and temporary names.

## Proposed Stack

**Supabase** - Postgres database with built-in auth, real-time subscriptions, and row-level security. Same stack as teach-me.

Why Supabase:

- OAuth providers (Google, Facebook) out of the box
- Postgres with good TypeScript support
- Free tier is generous
- Local development with Docker
- Migrations for schema versioning

---

## Implementation Phases

| Phase | Name                  | Description                                 |
| ----- | --------------------- | ------------------------------------------- |
| 1     | Local Infrastructure  | Supabase CLI, Docker, config, setup script  |
| 2     | Database Schema       | Profiles table, migrations, RLS policies    |
| 3     | Client Auth Library   | Supabase client, AuthProvider, useAuth hook |
| 4     | Auth UI               | Login page, AuthButton, OAuth callback      |
| 5     | Profile Page          | User profile, stats display, sign out       |
| 6     | Game Stats Tables     | Games, rounds, player_stats tables          |
| 7     | Server Integration    | Socket auth, game persistence               |
| 8     | Production Deployment | Hosted Supabase, OAuth providers, env vars  |

---

# Phase 1: Local Infrastructure

Set up local Supabase development environment.

## 1.1 Install Dependencies

```bash
# Install Supabase CLI
brew install supabase/tap/supabase

# Add client packages
cd client
pnpm add @supabase/supabase-js @supabase/ssr
```

## 1.2 Initialize Supabase

```bash
# From project root
supabase init
```

## 1.3 Create supabase/config.toml

```toml
project_id = "mahjong"

[api]
port = 54321

[db]
port = 54322

[studio]
port = 54323

[auth]
site_url = "http://localhost:5173"
additional_redirect_urls = ["http://localhost:5173"]

[auth.external.google]
enabled = true
client_id = "env(SUPABASE_AUTH_GOOGLE_CLIENT_ID)"
secret = "env(SUPABASE_AUTH_GOOGLE_SECRET)"
skip_nonce_check = true

[auth.external.facebook]
enabled = true
client_id = "env(SUPABASE_AUTH_FACEBOOK_CLIENT_ID)"
secret = "env(SUPABASE_AUTH_FACEBOOK_SECRET)"
```

## 1.4 Create Setup Script

Create `scripts/setup.sh`:

```bash
#!/bin/bash
set -e
cd "$(dirname "$0")/.."

if ! command -v supabase &> /dev/null; then
    echo "Install Supabase CLI: brew install supabase/tap/supabase"
    exit 1
fi

if ! docker info &> /dev/null 2>&1; then
    echo "Start Docker first"
    exit 1
fi

[ ! -L "supabase/.env" ] && ln -sf ../.env.local supabase/.env

echo "Starting Supabase..."
supabase start

echo "Running migrations..."
supabase db reset --no-seed

STATUS=$(supabase status 2>/dev/null)
API_URL=$(echo "$STATUS" | grep "Project URL" | awk -F'│' '{print $3}' | xargs)
ANON_KEY=$(echo "$STATUS" | grep "Publishable" | awk -F'│' '{print $3}' | xargs)

cat > .env.local << EOF
NEXT_PUBLIC_SUPABASE_URL=$API_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY
EOF

echo "Done! Run 'pnpm dev' to start."
echo "Supabase Studio: http://localhost:54323"
```

## 1.5 Add Package Scripts

Add to root `package.json`:

```json
{
  "scripts": {
    "set-up": "./scripts/setup.sh",
    "db:start": "supabase start",
    "db:stop": "supabase stop",
    "db:reset": "supabase db reset"
  }
}
```

## 1.6 Testing Phase 1

- [ ] Docker is running
- [ ] Run `pnpm set-up` completes without errors
- [ ] Supabase Studio accessible at http://localhost:54323
- [ ] `.env.local` created with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
- [ ] `supabase status` shows all services running

---

# Phase 2: Database Schema

Create profiles table for user data.

## 2.1 Create Migration: Profiles Table

Create `supabase/migrations/20260113000000_create_profiles_table.sql`:

```sql
-- Create profiles table
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  display_name text,
  avatar_url text
);

-- Enable RLS
alter table public.profiles enable row level security;

-- Users can read their own profile
create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = id);

-- Users can update their own profile
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Users can insert their own profile
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

## 2.2 Apply Migration

```bash
supabase db reset
```

## 2.3 Testing Phase 2

- [ ] Run `supabase db reset` completes without errors
- [ ] Open Supabase Studio > Table Editor > `profiles` table exists
- [ ] Check RLS is enabled (lock icon on table)
- [ ] Manually test trigger by creating a user in Auth > Users

---

# Phase 3: Client Auth Library

Create Supabase client and React auth context. This setup mirrors teach-me's `src/lib/auth/` structure exactly (with Vite env var names instead of Next.js).

## 3.1 Directory Structure

Same structure as teach-me's `src/lib/auth/`:

```
client/src/lib/auth/
  client.ts        # Browser Supabase client (singleton)
  auth-context.tsx # AuthProvider + useAuth hook
  index.ts         # Public exports
```

## 3.2 Create client.ts

```typescript
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

let browserClient: SupabaseClient | null = null;

export function createClient() {
  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  if (browserClient) {
    return browserClient;
  }

  browserClient = createBrowserClient(supabaseUrl, supabaseAnonKey);
  return browserClient;
}
```

## 3.3 Create auth-context.tsx

```typescript
import type { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createClient } from "./client";

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  profile: null,
  loading: true,
});

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const supabase = createClient();
    if (!user || !supabase) {
      setProfile(null);
      return;
    }

    supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single()
      .then(({ data }) => setProfile(data));
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, session, profile, loading }}>
      {children}
    </AuthContext.Provider>
  );
}
```

## 3.4 Create index.ts

Same exports as teach-me:

```typescript
// Client-side exports only
export { createClient } from "./client";
export { AuthProvider, useAuth, type Profile } from "./auth-context";
```

## 3.5 Wrap App with AuthProvider

In `client/src/main.tsx` or `App.tsx`:

```tsx
import { AuthProvider } from "./lib/auth";

function App() {
  return <AuthProvider>{/* existing app content */}</AuthProvider>;
}
```

## 3.6 Testing Phase 3

- [ ] App loads without errors
- [ ] No console errors about missing env vars
- [ ] Add temporary debug: `console.log(useAuth())` in a component
- [ ] Verify `loading` starts `true`, becomes `false`
- [ ] Verify `user` is `null` when not logged in

---

# Phase 4: Auth UI

Create login page, auth button, and OAuth callback. Same patterns as teach-me's auth components.

## 4.1 Install React Router (if not already)

```bash
cd client
pnpm add react-router-dom
```

## 4.2 Create LoginPage.tsx

`client/src/components/auth/LoginPage.tsx`:

```tsx
import { createClient } from "../../lib/auth/client";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { useEffect } from "react";

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading } = useAuth();
  const error = searchParams.get("error");

  useEffect(() => {
    if (!loading && user) {
      navigate("/");
    }
  }, [loading, user, navigate]);

  const signInWithProvider = async (provider: "google" | "facebook") => {
    const supabase = createClient();
    if (!supabase) return;

    await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  if (loading) {
    return (
      <main className="login-page">
        <div>Loading...</div>
      </main>
    );
  }

  return (
    <main className="login-page">
      <div className="login-page__card">
        <div className="login-page__header">
          <h1 className="login-page__title">Mahjong</h1>
          <p className="login-page__subtitle">Sign in to continue</p>
        </div>

        {error && (
          <div className="login-page__error">
            Authentication failed. Please try again.
          </div>
        )}

        <div className="login-page__providers">
          <button
            className="login-page__provider-btn"
            onClick={() => signInWithProvider("google")}
          >
            Continue with Google
          </button>
          <button
            className="login-page__provider-btn"
            onClick={() => signInWithProvider("facebook")}
          >
            Continue with Facebook
          </button>
        </div>

        <p className="login-page__footer">
          Or continue as a guest from the lobby
        </p>
      </div>
    </main>
  );
}
```

## 4.3 Create AuthCallback.tsx

`client/src/components/auth/AuthCallback.tsx`:

```tsx
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { createClient } from "../../lib/auth/client";

export function AuthCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) {
      navigate("/login?error=config");
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") {
        navigate("/");
      } else if (event === "SIGNED_OUT") {
        navigate("/login?error=auth");
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        navigate("/");
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  return (
    <main className="auth-callback">
      <div className="auth-callback__spinner" />
      <p>Signing in...</p>
    </main>
  );
}
```

## 4.4 Create AuthButton.tsx

`client/src/components/auth/AuthButton.tsx`:

```tsx
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { createClient } from "../../lib/auth/client";

function getInitials(name: string | null, email: string): string {
  if (name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  return email.slice(0, 2).toUpperCase();
}

export function AuthButton() {
  const navigate = useNavigate();
  const { user, profile, loading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSignOut = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
      navigate("/");
    }
  };

  if (loading) {
    return <div className="auth-button auth-button--loading" />;
  }

  if (!user) {
    return (
      <button
        className="auth-button auth-button--sign-in"
        onClick={() => navigate("/login")}
      >
        Sign in
      </button>
    );
  }

  const email = user.email || "";
  const initials = getInitials(profile?.display_name || null, email);
  const displayName = profile?.display_name || email.split("@")[0];

  return (
    <div className="auth-button__container">
      <button
        className="auth-button auth-button--avatar"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        {profile?.avatar_url ? (
          <img
            src={profile.avatar_url}
            alt=""
            className="auth-button__avatar-img"
          />
        ) : (
          <span className="auth-button__initials">{initials}</span>
        )}
      </button>

      {menuOpen && (
        <div className="auth-button__menu">
          <div className="auth-button__menu-header">
            <span className="auth-button__menu-name">{displayName}</span>
            <span className="auth-button__menu-email">{email}</span>
          </div>
          <div className="auth-button__menu-divider" />
          <button
            className="auth-button__menu-item"
            onClick={() => {
              setMenuOpen(false);
              navigate("/profile");
            }}
          >
            Profile
          </button>
          <button
            className="auth-button__menu-item auth-button__menu-item--danger"
            onClick={handleSignOut}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
```

## 4.5 Add Routes

Update router setup:

```tsx
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./lib/auth";
import { LoginPage } from "./components/auth/LoginPage";
import { AuthCallback } from "./components/auth/AuthCallback";
import { Lobby } from "./components/Lobby";

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Lobby />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
```

## 4.6 Add AuthButton to Lobby Header

In your Lobby component, add:

```tsx
import { AuthButton } from "./auth/AuthButton";

// In the header area:
<AuthButton />;
```

## 4.7 Testing Phase 4

- [ ] Navigate to `/login` - login page renders
- [ ] "Sign in" button appears in lobby header when not logged in
- [ ] Click Google/Facebook button - redirects to OAuth provider
- [ ] After OAuth - redirects to `/auth/callback` then to `/`
- [ ] Avatar/initials appear in header when logged in
- [ ] Click avatar - dropdown menu appears
- [ ] Click "Sign out" - user is logged out, "Sign in" button reappears
- [ ] Refresh page while logged in - session persists

---

# Phase 5: Profile Page

User profile with stats display.

## 5.1 Create ProfilePage.tsx

`client/src/components/auth/ProfilePage.tsx`:

```tsx
import { useAuth } from "../../lib/auth";
import { createClient } from "../../lib/auth/client";
import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";

interface PlayerStats {
  games_played: number;
  games_won: number;
  total_score: number;
  highest_tai: number;
}

function getInitials(name: string | null, email: string): string {
  if (name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }
  return email.slice(0, 2).toUpperCase();
}

export function ProfilePage() {
  const navigate = useNavigate();
  const { user, profile, loading } = useAuth();
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    if (!loading && !user) {
      navigate("/login");
    }
  }, [loading, user, navigate]);

  useEffect(() => {
    const supabase = createClient();
    if (!user || !supabase) {
      setStatsLoading(false);
      return;
    }

    supabase
      .from("player_stats")
      .select("*")
      .eq("id", user.id)
      .single()
      .then(({ data }) => {
        setStats(data);
        setStatsLoading(false);
      });
  }, [user]);

  const handleSignOut = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
      navigate("/");
    }
  };

  if (loading) {
    return (
      <main className="profile-page">
        <div>Loading...</div>
      </main>
    );
  }

  if (!user) return null;

  const email = user.email || "";
  const displayName = profile?.display_name || email.split("@")[0];
  const initials = getInitials(profile?.display_name || null, email);
  const winRate =
    stats && stats.games_played > 0
      ? Math.round((stats.games_won / stats.games_played) * 100)
      : 0;

  return (
    <main className="profile-page">
      <div className="profile-page__container">
        <header className="profile-page__header">
          <div className="profile-page__avatar-section">
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt=""
                className="profile-page__avatar"
              />
            ) : (
              <div className="profile-page__avatar profile-page__avatar--initials">
                {initials}
              </div>
            )}
            <div className="profile-page__info">
              <h1 className="profile-page__name">{displayName}</h1>
              <p className="profile-page__email">{email}</p>
            </div>
          </div>
          <button
            className="profile-page__sign-out-btn"
            onClick={handleSignOut}
          >
            Sign out
          </button>
        </header>

        <section className="profile-page__section">
          <h2 className="profile-page__section-title">Statistics</h2>

          {statsLoading ? (
            <div>Loading stats...</div>
          ) : stats ? (
            <div className="profile-page__stats-grid">
              <div className="profile-page__stat">
                <span className="profile-page__stat-value">
                  {stats.games_played}
                </span>
                <span className="profile-page__stat-label">Games Played</span>
              </div>
              <div className="profile-page__stat">
                <span className="profile-page__stat-value">
                  {stats.games_won}
                </span>
                <span className="profile-page__stat-label">Games Won</span>
              </div>
              <div className="profile-page__stat">
                <span className="profile-page__stat-value">{winRate}%</span>
                <span className="profile-page__stat-label">Win Rate</span>
              </div>
              <div className="profile-page__stat">
                <span className="profile-page__stat-value">
                  {stats.highest_tai}
                </span>
                <span className="profile-page__stat-label">Highest Tai</span>
              </div>
            </div>
          ) : (
            <p>No games played yet. Start playing to track your stats!</p>
          )}
        </section>

        <button
          className="profile-page__back-btn"
          onClick={() => navigate("/")}
        >
          Back to Lobby
        </button>
      </div>
    </main>
  );
}
```

## 5.2 Add Route

```tsx
import { ProfilePage } from "./components/auth/ProfilePage";

// Add to routes:
<Route path="/profile" element={<ProfilePage />} />;
```

## 5.3 Testing Phase 5

- [ ] Navigate to `/profile` when logged out - redirects to `/login`
- [ ] Navigate to `/profile` when logged in - profile page renders
- [ ] Avatar/initials display correctly
- [ ] Display name and email show correctly
- [ ] Stats section shows "No games played yet" (no stats table yet)
- [ ] "Sign out" button works
- [ ] "Back to Lobby" button works
- [ ] Click "Profile" in AuthButton dropdown - navigates to `/profile`

---

# Phase 6: Game Stats Tables

Add tables for tracking game history and player stats.

## 6.1 Create Migration: Player Stats

Create `supabase/migrations/20260113000001_create_player_stats_table.sql`:

```sql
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
  using (auth.uid() = id);

-- Auto-create stats row on profile creation
create or replace function public.handle_new_profile()
returns trigger as $$
begin
  insert into public.player_stats (id) values (new.id);
  return new;
end;
$$ language plpgsql security definer;

create trigger on_profile_created
  after insert on public.profiles
  for each row execute function public.handle_new_profile();
```

## 6.2 Create Migration: Games Tables

Create `supabase/migrations/20260113000002_create_games_tables.sql`:

```sql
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
$$ language plpgsql security definer;
```

## 6.3 Apply Migrations

```bash
supabase db reset
```

## 6.4 Testing Phase 6

- [ ] Run `supabase db reset` completes without errors
- [ ] `player_stats` table exists in Supabase Studio
- [ ] `games`, `game_players`, `game_rounds` tables exist
- [ ] Sign up a new user - `player_stats` row auto-created
- [ ] Profile page now shows stats (all zeros for new user)
- [ ] Test `increment_player_stats` function in SQL editor:
  ```sql
  select increment_player_stats('user-uuid-here', true, 500, 5);
  ```

---

# Phase 7: Server Integration

Connect game server to Supabase for auth and persistence.

## 7.1 Add Server Dependencies

```bash
cd server
pnpm add @supabase/supabase-js
```

## 7.2 Create Server Supabase Client

`server/src/lib/supabase.ts`:

```typescript
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export function getSupabase() {
  if (!supabaseUrl || !serviceKey) {
    return null;
  }
  return createClient(supabaseUrl, serviceKey);
}
```

## 7.3 Add Socket Auth Middleware

In `server/src/index.ts`:

```typescript
import { getSupabase } from "./lib/supabase";

io.use(async (socket, next) => {
  const token = socket.handshake.auth.token;
  const supabase = getSupabase();

  if (!token || !supabase) {
    socket.data.userId = null;
    socket.data.profile = null;
    return next();
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser(token);

  if (error || !user) {
    socket.data.userId = null;
    socket.data.profile = null;
    return next();
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  socket.data.userId = user.id;
  socket.data.profile = profile;
  next();
});
```

## 7.4 Pass Token from Client

In client socket setup:

```typescript
import { createClient } from "./lib/auth/client";

const supabase = createClient();
const session = supabase ? await supabase.auth.getSession() : null;

const socket = io(serverUrl, {
  auth: {
    token: session?.data.session?.access_token,
  },
});
```

## 7.5 Save Game on Completion

`server/src/lib/saveGame.ts`:

```typescript
import { getSupabase } from "./supabase";
import type { GameState, PlayerState } from "@mahjong/shared";

export async function saveGame(
  gameState: GameState,
  players: PlayerState[],
  rounds: RoundResult[]
) {
  const supabase = getSupabase();
  if (!supabase) return;

  // Insert game
  const { data: game, error: gameError } = await supabase
    .from("games")
    .insert({
      rounds: rounds.length,
      settings: gameState.settings,
      ended_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (gameError || !game) return;

  // Insert players
  const winner = players.reduce((max, p) => (p.score > max.score ? p : max));

  await supabase.from("game_players").insert(
    players.map((p, i) => ({
      game_id: game.id,
      player_id: p.isBot ? null : p.odId,
      seat_position: i,
      final_score: p.score,
      is_winner: p.id === winner.id,
      is_bot: !!p.isBot,
      bot_name: p.isBot ? p.name : null,
    }))
  );

  // Insert rounds
  await supabase.from("game_rounds").insert(
    rounds.map((r, i) => ({
      game_id: game.id,
      round_number: i + 1,
      round_wind: r.roundWind,
      winner_seat: r.winner,
      loser_seat: r.loser,
      tai: r.scoreResult?.tai,
      patterns: r.scoreResult?.patterns,
      point_changes: r.pointChanges,
    }))
  );

  // Update stats for human players
  for (const p of players.filter((p) => !p.isBot && p.odId)) {
    const maxTai = rounds
      .filter((r) => r.winner === players.indexOf(p))
      .reduce((max, r) => Math.max(max, r.scoreResult?.tai ?? 0), 0);

    await supabase.rpc("increment_player_stats", {
      p_player_id: p.odId,
      p_won: p.id === winner.id,
      p_score: p.score,
      p_tai: maxTai,
    });
  }
}
```

## 7.6 Server Environment Variables

Add to server `.env`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_SERVICE_ROLE_KEY=<from supabase status>
```

## 7.7 Testing Phase 7

- [ ] Server starts without errors
- [ ] Connect as guest - can join games
- [ ] Connect as logged-in user - `socket.data.userId` populated
- [ ] Player name uses profile display_name if available
- [ ] Complete a game - game record created in database
- [ ] Check `games`, `game_players`, `game_rounds` tables
- [ ] Check `player_stats` updated for human players
- [ ] Profile page shows updated stats after game

---

# Phase 8: Production Deployment

Deploy to production Supabase.

## 8.1 Create Supabase Project

1. Go to [supabase.com](https://supabase.com)
2. Create new project
3. Note project ref and passwords

## 8.2 Link and Push Migrations

```bash
supabase link --project-ref <project-ref>
supabase db push
```

## 8.3 Configure OAuth Providers

In Supabase Dashboard > Authentication > Providers:

**Google:**

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create OAuth 2.0 credentials
3. Add authorized redirect URI: `https://<project>.supabase.co/auth/v1/callback`
4. Copy Client ID and Secret to Supabase

**Facebook:**

1. Go to [Meta for Developers](https://developers.facebook.com)
2. Create a new app (Consumer type)
3. Add Facebook Login product
4. Set Valid OAuth Redirect URI: `https://<project>.supabase.co/auth/v1/callback`
5. Copy App ID and App Secret to Supabase

## 8.4 Set Production Environment Variables

**Client** (hosting platform env vars):

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

**Server** (hosting platform env vars):

```
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
```

## 8.5 Update Auth Redirect URLs

In Supabase Dashboard > Authentication > URL Configuration:

- Site URL: `https://your-production-domain.com`
- Redirect URLs: `https://your-production-domain.com/auth/callback`

## 8.6 Testing Phase 8

- [ ] Production site loads without errors
- [ ] Google OAuth works end-to-end
- [ ] Facebook OAuth works end-to-end
- [ ] Profile created on first login
- [ ] Games save to production database
- [ ] Stats update correctly
- [ ] Logout works correctly

---

# Reference: CSS Styles

For BEM CSS styles for all auth components, see Phase 4 implementation above.

---

# Summary

## Tech Stack

| Component      | Choice                | Notes                                  |
| -------------- | --------------------- | -------------------------------------- |
| Database       | Supabase (Postgres)   | Hosted or local via Docker             |
| Auth           | Supabase Auth         | Google + Facebook OAuth                |
| Auth State     | AuthContext + useAuth | React context for user/profile/session |
| Real-time game | Socket.IO (in-memory) | No change                              |
| Persistence    | Supabase tables       | Games, stats, profiles                 |
| UI             | React components      | Login, Profile, AuthButton             |

## Migration Files

```
supabase/migrations/
  20260113000000_create_profiles_table.sql
  20260113000001_create_player_stats_table.sql
  20260113000002_create_games_tables.sql
```

## UI Flow

1. **Not logged in**: Header shows "Sign in" button -> `/login` page
2. **Login page**: Google/Facebook OAuth buttons, or continue as guest
3. **After OAuth**: Redirect to `/auth/callback` -> auto-redirect to `/`
4. **Logged in**: Header shows avatar dropdown with Profile and Sign out
5. **Profile page**: Avatar, name, email, game stats, sign out button

## Phase Checklist

- [ ] **Phase 1**: Local Infrastructure - Supabase CLI, Docker, setup script
- [ ] **Phase 2**: Database Schema - Profiles table, trigger, RLS
- [ ] **Phase 3**: Client Auth Library - Supabase client, AuthProvider, useAuth
- [ ] **Phase 4**: Auth UI - LoginPage, AuthButton, AuthCallback
- [ ] **Phase 5**: Profile Page - User info, stats display, sign out
- [ ] **Phase 6**: Game Stats Tables - player_stats, games, game_players, game_rounds
- [ ] **Phase 7**: Server Integration - Socket auth, game persistence
- [ ] **Phase 8**: Production Deployment - Hosted Supabase, OAuth providers

The real-time gameplay stays in-memory via Socket.IO. Supabase handles auth and persists completed game data for stats/history.
