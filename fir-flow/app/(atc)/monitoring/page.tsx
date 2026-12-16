import { Suspense } from "react";
import { MonitoringView } from "@/components/MonitoringView";

export const metadata = { title: "Flight Monitoring · FIR Flow" };

export default function MonitoringPage() {
  return (
    <Suspense fallback={<p className="p-6 text-muted">Loading…</p>}>
      <MonitoringView />
    </Suspense>
  );
}
