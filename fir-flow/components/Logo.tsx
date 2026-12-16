/** The FIR FLOW radar mark and word mark. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg aria-hidden width={size} height={size} viewBox="0 0 28 28" fill="none" stroke="#5CC8D6" strokeWidth="2">
        <circle cx="14" cy="14" r="11" />
        <circle cx="14" cy="14" r="5" />
        <line x1="14" y1="14" x2="24" y2="6" />
      </svg>
      <span className="font-mono text-sm font-bold tracking-[0.14em]">FIR FLOW</span>
    </div>
  );
}
