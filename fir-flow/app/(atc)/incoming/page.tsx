import { Suspense } from "react";
import { IncomingView } from "@/components/IncomingView";

export const metadata = { title: "Incoming Flights · FIR Flow" };

export default function IncomingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-muted">Loading…</p>}>
      <IncomingView />
    </Suspense>
  );
}
