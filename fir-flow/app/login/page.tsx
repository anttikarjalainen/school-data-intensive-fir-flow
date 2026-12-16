/** Sign-in page (project work part 1, ch. 2.2.1; mockup "1b · Sign in"). */
import { Logo } from "@/components/Logo";
import { SignIn } from "@/components/SignIn";

export const metadata = { title: "Sign in · FIR Flow" };

const FEATURES = [
  { label: "Flight Monitoring", color: "#5CC8D6" },
  { label: "Incoming Flights", color: "#F2B33D" },
  { label: "Weather Information", color: "#A9B8C3" },
];

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-wrap">
      <section className="relative flex min-w-0 flex-[1_1_560px] flex-col justify-between gap-10 overflow-hidden border-r border-line bg-bar px-16 py-12">
        <svg aria-hidden width="520" height="520" viewBox="0 0 520 520" className="absolute -right-[140px] top-40 opacity-55">
          <g fill="none" stroke="#1F3340" strokeWidth="1">
            <circle cx="260" cy="260" r="60" />
            <circle cx="260" cy="260" r="120" />
            <circle cx="260" cy="260" r="180" />
            <circle cx="260" cy="260" r="240" />
            <line x1="20" y1="260" x2="500" y2="260" />
            <line x1="260" y1="20" x2="260" y2="500" />
          </g>
          <g className="radar-sweep">
            <path d="M260 260 L260 20 A240 240 0 0 1 430 90 Z" fill="#5CC8D6" opacity="0.08" />
            <line x1="260" y1="260" x2="260" y2="20" stroke="#5CC8D6" strokeWidth="1.5" opacity="0.6" />
          </g>
        </svg>
        <div className="relative">
          <Logo size={28} />
        </div>
        <div className="relative flex max-w-[470px] flex-col gap-4">
          <p className="font-mono text-xs tracking-[0.12em] text-muted">HELSINKI FIR · EFIN</p>
          <h1 className="text-[40px] font-semibold leading-[1.15] text-balance">The Finnish airspace picture on one screen.</h1>
          <p className="text-base leading-relaxed text-dim">
            Monitor Finnish air traffic, clear incoming aircraft into the airspace and check airport weather.
          </p>
        </div>
        <ul className="relative flex flex-wrap gap-x-7 gap-y-2.5 text-sm text-dim">
          {FEATURES.map((f) => (
            <li key={f.label} className="flex items-center gap-2">
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: f.color }} />
              {f.label}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex min-w-0 flex-[1_1_560px] items-center justify-center px-8 py-12">
        <SignIn />
      </section>
    </div>
  );
}
