"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** Shared submit/auth logic for every login design system.
 *  `gateTeam` = Prisma Team enum of a BRANDED login page (/login/<slug>).
 *  When set, the API rejects accounts belonging to any other team, so a
 *  team page can only be entered by that team's players and the post-login
 *  redirect always lands on that team's own game. The generic /login passes
 *  null and stays open to every team. */
export function useLoginSubmit(gateTeam?: string | null) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const submit = async (e: React.FormEvent) => {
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
        body: JSON.stringify({
          username: username.trim(),
          password,
          ...(gateTeam ? { team: gateTeam } : {}),
        }),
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

  return { username, setUsername, password, setPassword, rememberMe, setRememberMe, isLoading, error, submit };
}
