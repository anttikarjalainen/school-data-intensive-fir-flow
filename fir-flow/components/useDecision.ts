"use client";
/**
 * Sends a controller decision (clear / hold / override) to the API together
 * with the `version` the controller saw. If another controller was faster, the
 * API answers 409 and we show who changed the aircraft and when (ch. 4.3).
 */
import { useState } from "react";
import { useTraffic } from "./TrafficProvider";
import type { Decision, InboundFlight } from "@/lib/shared/types";

export type DecisionMessage = { tone: "success" | "conflict" | "error"; text: string };

function successText(decision: Decision, flight: InboundFlight): string {
  switch (decision) {
    case "clear":
      return `Clearance granted. ${flight.callsign} is now part of Finnish traffic and shown on the map.`;
    case "hold":
      return `${flight.callsign} held. The aircraft holds before entry point ${flight.entryPoint} until clearance is granted.`;
    case "override":
      return `${flight.callsign} is pending again and waits for a new decision.`;
  }
}

export function useDecision() {
  const { refresh } = useTraffic();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<DecisionMessage | null>(null);

  async function decide(flight: InboundFlight, decision: Decision) {
    setBusy(true);
    try {
      const response = await fetch(`/api/inbound/${flight.flightId}/${decision}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ version: flight.version }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok) setMessage({ tone: "success", text: successText(decision, flight) });
      else if (response.status === 409) setMessage({ tone: "conflict", text: body.error });
      else setMessage({ tone: "error", text: body.error ?? "The decision could not be saved. Try again." });
    } catch {
      setMessage({ tone: "error", text: "No connection to the server. Try again." });
    } finally {
      setBusy(false);
      await refresh(); // show the latest state either way
    }
  }

  return { decide, busy, message };
}
