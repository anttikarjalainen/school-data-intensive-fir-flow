"use client";
/**
 * The selected aircraft, kept in the URL (?sel=CALLSIGN) so that "Show on map"
 * links from the Incoming Flights view open the map with the aircraft selected.
 */
import { useSearchParams } from "next/navigation";
import { useState } from "react";

export function useSelectedCallsign() {
  const searchParams = useSearchParams();
  const [selected, setSelected] = useState<string | null>(searchParams.get("sel"));

  function select(callsign: string) {
    setSelected(callsign);
    const url = new URL(window.location.href);
    url.searchParams.set("sel", callsign);
    window.history.replaceState(null, "", url); // no navigation, just keep the URL in sync
  }
  return [selected, select] as const;
}
