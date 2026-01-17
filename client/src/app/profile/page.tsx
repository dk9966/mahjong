"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { createClient } from "@/lib/auth/client";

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

export default function ProfilePage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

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
      router.push("/");
    }
  };

  if (loading) {
    return (
      <main className="profile-page">
        <div className="profile-page__loading">Loading...</div>
      </main>
    );
  }

  if (!user) {
    return null;
  }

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
          <button className="profile-page__sign-out-btn" onClick={handleSignOut}>
            Sign out
          </button>
        </header>

        <section className="profile-page__section">
          <h2 className="profile-page__section-title">Statistics</h2>

          {statsLoading ? (
            <div className="profile-page__stats-loading">Loading stats...</div>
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
            <p className="profile-page__no-stats">
              No games played yet. Start playing to track your stats!
            </p>
          )}
        </section>

        <button
          className="profile-page__back-btn"
          onClick={() => router.push("/")}
        >
          Back to Lobby
        </button>
      </div>
    </main>
  );
}
