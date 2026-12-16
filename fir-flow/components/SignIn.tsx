"use client";
/**
 * Sign-in card (mockup "1b · Sign in"). The real design redirects to the
 * organization's Microsoft Entra ID sign-in with MFA. This demo replaces that
 * step with a list of demo accounts – no passwords are stored anywhere.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ROLE_LABELS, type SessionUser } from "@/lib/shared/types";

type Step = "start" | "choose" | "done";

export function SignIn() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("start");
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<SessionUser | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/users");
      if (!response.ok) throw new Error();
      setUsers(await response.json());
      setStep("choose");
    } catch {
      setError("The sign-in service is not available. Check that the databases are running and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signInAs(user: SessionUser) {
    setBusy(true);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: user.userId }),
    });
    setBusy(false);
    if (!response.ok) return setError("Sign-in failed. Try again.");
    setSignedIn(user);
    setStep("done");
    router.replace("/monitoring");
  }

  return (
    <div className="flex w-full max-w-[420px] flex-col gap-7">
      {step === "start" && (
        <>
          <div className="flex flex-col gap-2">
            <h2 className="text-[28px] font-semibold">Sign in</h2>
            <p className="text-[15px] leading-relaxed text-dim">
              Sign in with your organization account. Your access rights and role come with your account.
            </p>
          </div>
          {error && (
            <div role="alert" className="flex flex-col gap-1 rounded-md border border-[#5A2A24] bg-held-bg px-4 py-3.5">
              <strong className="text-sm text-[#FF8F84]">Sign-in failed</strong>
              <span className="text-sm leading-normal text-[#E6C9C5]">{error}</span>
            </div>
          )}
          <button type="button" onClick={start} disabled={busy} className="h-14 rounded-md bg-accent text-base font-semibold text-accent-ink">
            {busy ? "Connecting…" : "Sign in"}
          </button>
          <p className="text-[13px] leading-relaxed text-muted">
            Demo version: instead of the organization&apos;s sign-in page (Microsoft Entra ID with MFA) you choose one of
            the demo accounts. No password is needed.
          </p>
        </>
      )}

      {step === "choose" && (
        <>
          <div className="flex flex-col gap-2">
            <h2 className="text-[28px] font-semibold">Choose an account</h2>
            <p className="text-[15px] text-dim">Demo accounts of the organization</p>
          </div>
          <ul className="flex flex-col gap-2">
            {users.map((u) => (
              <li key={u.userId}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => signInAs(u)}
                  className="flex min-h-14 w-full flex-col items-start justify-center rounded-md border border-line bg-panel px-4 text-left hover:border-accent"
                >
                  <span className="font-medium text-ink-strong">{u.displayName}</span>
                  <span className="text-[13px] text-dim">{ROLE_LABELS[u.role]}</span>
                </button>
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="text-sm text-red">{error}</p>}
        </>
      )}

      {step === "done" && signedIn && (
        <div role="status" className="flex flex-col gap-2">
          <h2 className="text-[26px] font-semibold">Signed in</h2>
          <p className="text-dim">Welcome, {signedIn.displayName}. Opening Flight Monitoring…</p>
        </div>
      )}
    </div>
  );
}
