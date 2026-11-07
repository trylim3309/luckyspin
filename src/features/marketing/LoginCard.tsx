"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import type { TeamBrand } from "@/lib/team-brand";

/**
 * The single login form, styled per team via CSS variables.
 * Rendered by: /login (generic) and /login/<team-slug> (branded).
 */
export default function LoginCard({
  brand,
  fallbackLogo = "/logo.png",
}: {
  brand: TeamBrand;
  fallbackLogo?: string;
}) {
  const logoSrc = brand.logo || fallbackLogo;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    if (!username.trim() || !password) {
      setError("Please enter both username and password");
      setIsLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Login failed");
        setIsLoading(false);
        return;
      }

      // Game-bound accounts land directly on their game
      router.push(data.redirectTo || "/games");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
      setIsLoading(false);
    }
  };

  return (
    <div
      className="spin-login-container"
      style={{
        // TypeScript needs coercion for custom properties
        ["--brand-accent" as string]: brand.accent,
        ["--brand-accent2" as string]: brand.accent2,
        ["--brand-glow-a" as string]: brand.glowA,
        ["--brand-glow-b" as string]: brand.glowB,
      } as React.CSSProperties}
    >
      <div className="spin-bg">
        <div className="spin-bg-gradient"></div>
        <div className="spin-wheel-effect"></div>
        <div className="spin-particles">
          <div className="spin-particle"></div>
          <div className="spin-particle"></div>
          <div className="spin-particle"></div>
          <div className="spin-particle"></div>
          <div className="spin-particle"></div>
          <div className="spin-particle"></div>
          <div className="spin-particle"></div>
          <div className="spin-particle"></div>
        </div>
      </div>

      <div className="spin-card">
        <div className="spin-logo">
          <Image
            src={logoSrc}
            alt={brand.name}
            fill
            priority
            sizes="300px"
            style={{ objectFit: 'contain' }}
          />
        </div>
        <p className="spin-tagline">{brand.tagline}</p>

        {error && (
          <div className="spin-error">
            <svg width="18" height="18" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="spin-form">
          <div className="spin-field">
            <label className="spin-label">Username</label>
            <div className="spin-input-wrap">
              <span className="spin-input-icon">
                <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
                </svg>
              </span>
              <input
                type="text"
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
                className="spin-input"
              />
            </div>
          </div>

          <div className="spin-field">
            <label className="spin-label">Password</label>
            <div className="spin-input-wrap">
              <span className="spin-input-icon">
                <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/>
                </svg>
              </span>
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="spin-input"
              />
              <button
                type="button"
                className="spin-toggle-password"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/>
                  </svg>
                ) : (
                  <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z"/>
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div className="spin-options">
            <label className="spin-checkbox-label">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="spin-checkbox-input"
              />
              <span className="spin-checkbox-custom">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              </span>
              <span>Remember me</span>
            </label>
            <a href="#" className="spin-forgot">Forgot password?</a>
          </div>

          <button type="submit" className="spin-submit" disabled={isLoading}>
            {isLoading ? (
              <span className="spin-loading">
                <span className="spin-spinner"></span>
                Signing in...
              </span>
            ) : (
              <>
                <span>Sign In</span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </>
            )}
          </button>
        </form>

        <p className="spin-signup">
          New here? <a href={brand.signupUrl} target="_blank" rel="noopener noreferrer">Create an account</a>
        </p>
      </div>
    </div>
  );
}