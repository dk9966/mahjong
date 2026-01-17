"use client";

import { createClient } from "@/lib/auth";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  const signInWithProvider = async (provider: "google" | "facebook") => {
    console.log("signInWithProvider called with:", provider);
    const supabase = createClient();
    console.log("supabase client:", supabase);
    if (!supabase) {
      console.error("Supabase client is null - check env vars");
      return;
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    console.log("signInWithOAuth result:", { data, error });
  };

  return (
    <main className="login-page">
      <div className="login-page__card">
        <div className="login-page__header">
          <div className="login-page__tiles">
            <span className="login-page__tile">東</span>
            <span className="login-page__tile">南</span>
            <span className="login-page__tile login-page__tile--red">中</span>
            <span className="login-page__tile login-page__tile--green">發</span>
          </div>
          <h1 className="login-page__title">Mahjong</h1>
          <p className="login-page__subtitle">Sign in to track your stats</p>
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

        <div className="login-page__divider">
          <span>or</span>
        </div>

        <button
          className="login-page__guest-btn"
          onClick={() => router.push("/")}
        >
          Continue as Guest
        </button>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="login-page">
          <div>Loading...</div>
        </main>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
