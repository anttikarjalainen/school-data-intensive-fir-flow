/** Layout of the signed-in controller views: top bar + live traffic data. */
import { TopNav } from "@/components/TopNav";
import { TrafficProvider } from "@/components/TrafficProvider";

export default function ControllerLayout({ children }: LayoutProps<"/">) {
  return (
    <TrafficProvider>
      <div className="flex min-h-screen flex-col">
        <TopNav />
        {children}
      </div>
    </TrafficProvider>
  );
}
