import Head from "next/head";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isPending && session) {
      void router.replace("/");
    }
  }, [isPending, session, router]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === "sign-up") {
        const { error: signUpError } = await authClient.signUp.email({
          email,
          password,
          name: name.trim() || email.split("@")[0] || "User",
        });
        if (signUpError) {
          setError(signUpError.message ?? "Sign up failed");
          return;
        }
      }

      const { error: signInError } = await authClient.signIn.email({
        email,
        password,
      });
      if (signInError) {
        setError(signInError.message ?? "Sign in failed");
        return;
      }

      await router.replace("/");
    } finally {
      setLoading(false);
    }
  };

  if (isPending || session) {
    return (
      <main className="auth-page">
        <p className="auth-loading">Loading…</p>
      </main>
    );
  }

  return (
    <>
      <Head>
        <title>Sign in · Mini-Dokploy</title>
      </Head>
      <main className="auth-page">
        <div className="auth-card">
          <header className="auth-header">
            <h1>Mini-Dokploy</h1>
            <p className="auth-subtitle">
              {mode === "sign-in"
                ? "Sign in to manage your deployments."
                : "Create an account to deploy apps."}
            </p>
          </header>

          <form className="auth-form" onSubmit={onSubmit}>
            {mode === "sign-up" && (
              <label>
                Name
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                />
              </label>
            )}
            <label>
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                minLength={8}
                autoComplete={
                  mode === "sign-up" ? "new-password" : "current-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </label>
            {error && <p className="error-text auth-error">{error}</p>}
            <button
              type="submit"
              className="btn btn-primary auth-submit"
              disabled={loading}
            >
              {loading
                ? "Please wait…"
                : mode === "sign-in"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>

          <footer className="auth-footer">
            <p className="auth-toggle">
            {mode === "sign-in" ? (
              <>
                No account?{" "}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setMode("sign-up");
                    setError(null);
                  }}
                >
                  Sign up
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setMode("sign-in");
                    setError(null);
                  }}
                >
                  Sign in
                </button>
              </>
            )}
            </p>
          </footer>
        </div>
      </main>
    </>
  );
}
