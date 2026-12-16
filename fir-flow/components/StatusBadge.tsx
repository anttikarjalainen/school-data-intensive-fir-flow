import type { FlightPhase, InboundStatus } from "@/lib/shared/types";
import { PHASE_LABEL, STATUS_LABEL } from "@/lib/shared/format";

/** Colours per status, from the mockups: cyan = Finnish traffic, amber = pending, red = held. */
export const STATUS_STYLE: Record<InboundStatus | "DOMESTIC", { color: string; badge: string }> = {
  DOMESTIC: { color: "#5CC8D6", badge: "bg-cleared-bg text-accent" },
  CLEARED: { color: "#5CC8D6", badge: "bg-cleared-bg text-accent" },
  PENDING: { color: "#F2B33D", badge: "bg-pending-bg text-amber" },
  HELD: { color: "#FF6F61", badge: "bg-held-bg text-red" },
};

export function StatusBadge({ status, phase }: { status?: InboundStatus; phase?: FlightPhase }) {
  const style = STATUS_STYLE[status ?? "DOMESTIC"];
  const label = status ? STATUS_LABEL[status] : phase ? PHASE_LABEL[phase] : "";
  return <span className={`rounded-xl px-2.5 py-1 text-[13px] font-medium ${style.badge}`}>{label}</span>;
}
