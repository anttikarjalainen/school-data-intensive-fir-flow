"use client";
/**
 * Keeps the signed-in user and the live traffic picture for all controller
 * pages. The browser only talks to the API (never to a database): it polls
 * GET /api/traffic every 2 seconds, which matches the worker's update rate.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { SessionUser, SnapshotInfo, TrafficPicture } from "@/lib/shared/types";

const POLL_INTERVAL_MS = 2000;

type TrafficContextValue = {
  traffic: TrafficPicture | null;
  user: SessionUser | null;
  snapshot: SnapshotInfo | null;
  connectionError: boolean;
  refresh: () => Promise<void>;
};

const TrafficContext = createContext<TrafficContextValue | null>(null);

export function useTraffic() {
  const value = useContext(TrafficContext);
  if (!value) throw new Error("useTraffic must be used inside <TrafficProvider>");
  return value;
}

export function TrafficProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [traffic, setTraffic] = useState<TrafficPicture | null>(null);
  const [me, setMe] = useState<{ user: SessionUser; snapshot: SnapshotInfo } | null>(null);
  const [connectionError, setConnectionError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/traffic", { cache: "no-store" });
      if (response.status === 401) return router.replace("/login");
      if (!response.ok) throw new Error(String(response.status));
      setTraffic(await response.json());
      setConnectionError(false);
    } catch {
      setConnectionError(true);
    }
  }, [router]);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setMe)
      .catch(() => {});
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  return (
    <TrafficContext.Provider
      value={{ traffic, user: me?.user ?? null, snapshot: me?.snapshot ?? null, connectionError, refresh }}
    >
      {children}
    </TrafficContext.Provider>
  );
}
