"use client";
/**
 * Grant clearance / Hold / Override buttons and the result message for one
 * inbound aircraft. Render it with key={flight.flightId} so the message is
 * reset when another aircraft is selected.
 */
import { useDecision } from "./useDecision";
import type { InboundFlight } from "@/lib/shared/types";

const MESSAGE_STYLE = {
  success: "bg-cleared-bg text-accent",
  conflict: "bg-pending-bg text-amber",
  error: "bg-held-bg text-red",
};

export function DecisionPanel({ flight, large = false }: { flight: InboundFlight; large?: boolean }) {
  const { decide, busy, message } = useDecision();

  const height = large ? "min-h-[52px] text-base" : "min-h-12 text-[15px]";
  return (
    <div className="flex flex-col gap-3">
      {message && (
        <p role="status" className={`rounded-md px-3.5 py-3 text-sm leading-normal ${MESSAGE_STYLE[message.tone]}`}>
          {message.text}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy || flight.status === "CLEARED"}
          onClick={() => decide(flight, "clear")}
          className={`flex-[1_1_180px] rounded-md bg-accent font-semibold text-accent-ink ${height}`}
        >
          Grant clearance
        </button>
        <button
          type="button"
          disabled={busy || flight.status !== "PENDING"}
          onClick={() => decide(flight, "hold")}
          className={`flex-[1_1_140px] rounded-md border border-amber font-semibold text-amber ${height}`}
        >
          Hold
        </button>
      </div>
      {flight.status !== "PENDING" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => decide(flight, "override")}
          className={`flex items-center justify-center gap-2 rounded-md border border-line font-medium text-ink-strong hover:border-ink-strong ${height}`}
        >
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M4 3 1.5 5.5 4 8" />
            <path d="M1.5 5.5H10a4 4 0 0 1 0 8H6" />
          </svg>
          Override: return to pending
        </button>
      )}
      {flight.lastChangedBy && flight.lastChangedAt && (
        <p className="text-xs text-muted">
          Last decision by {flight.lastChangedBy} at {new Date(flight.lastChangedAt).toISOString().slice(11, 19)} UTC ·
          version {flight.version}
        </p>
      )}
    </div>
  );
}
