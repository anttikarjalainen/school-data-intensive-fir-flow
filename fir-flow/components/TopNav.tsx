"use client";
/** Top navigation bar shared by all controller views (project work part 1, ch. 2.2). */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { useTraffic } from "./TrafficProvider";
import { ROLE_LABELS } from "@/lib/shared/types";
import { utcDateTime } from "@/lib/shared/format";

const LINKS = [
  { href: "/monitoring", label: "Flight Monitoring" },
  { href: "/incoming", label: "Incoming Flights" },
  { href: "/weather", label: "Weather Information" },
];

/** Current UTC time, updated every second. Rendered only in the browser. */
function UtcClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return (
    <span className="font-mono text-[15px] text-ink-strong" aria-label="Current time (UTC)">
      {now ? `${now.toISOString().slice(11, 16)} UTC` : "--:-- UTC"}
    </span>
  );
}

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { traffic, user, snapshot, connectionError } = useTraffic();
  const pendingCount = traffic?.inbound.filter((f) => f.status === "PENDING").length ?? 0;

  async function logOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line bg-bar px-6 py-2">
      <div className="flex flex-wrap items-center gap-7">
        <Logo />
        <nav aria-label="Main menu" className="flex flex-wrap gap-1">
          {LINKS.map((link) => {
            const active = pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 rounded-md px-4 text-sm no-underline ${
                  active ? "bg-selected font-medium text-ink-strong" : "text-dim hover:text-ink-strong"
                }`}
              >
                {link.label}
                {link.href === "/incoming" && pendingCount > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber px-1.5 text-xs font-semibold text-[#1A1206]">
                    {pendingCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex flex-wrap items-center gap-5 text-[13px]">
        {connectionError && <span className="text-red">Connection lost – retrying…</span>}
        {snapshot && (
          <span className="text-muted" title={Object.values(snapshot.sources).join("\n")}>
            Data snapshot: {utcDateTime(snapshot.fetchedAt)} UTC
          </span>
        )}
        <UtcClock />
        {user && (
          <span className="text-dim">
            {user.displayName} · {ROLE_LABELS[user.role]}
          </span>
        )}
        <button type="button" onClick={logOut} className="min-h-11 text-[13px] text-accent underline">
          Log out
        </button>
      </div>
    </header>
  );
}
