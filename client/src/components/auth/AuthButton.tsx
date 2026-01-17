"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { createClient } from "@/lib/auth/client";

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
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSignOut = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
      router.push("/");
    }
  };

  if (loading) {
    return <div className="auth-button auth-button--loading" />;
  }

  if (!user) {
    return (
      <button
        className="auth-button auth-button--sign-in"
        onClick={() => router.push("/login")}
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
        <>
          <div
            className="auth-button__backdrop"
            onClick={() => setMenuOpen(false)}
          />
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
                router.push("/profile");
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
        </>
      )}
    </div>
  );
}
