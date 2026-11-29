import { useId } from "react";

/**
 * TechBeez "T" mark: slanted indigo→blue crossbar, angled stem, circuit traces and pixel squares.
 * `onDark` swaps the navy stem for a light one so it reads on the navy sidebar.
 */
export function LogoMark({ size = 36, onDark = false, className }: { size?: number; onDark?: boolean; className?: string }) {
  const id = useId().replace(/:/g, "");
  const stem = onDark ? "#e7ecf5" : "#0f1d33";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden>
      <defs>
        <linearGradient id={`tb-bar-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4f5ef0" />
          <stop offset="1" stopColor="#2f6bf5" />
        </linearGradient>
      </defs>
      {/* crossbar */}
      <path d="M9.5 9.5h22.8c.9 0 1.4 1 .8 1.7l-3.6 4.3c-.4.5-1 .8-1.6.8H3.6c-.9 0-1.3-1-.8-1.7l4.9-4.3c.5-.5 1.1-.8 1.8-.8z" fill={`url(#tb-bar-${id})`} />
      {/* stem */}
      <path d="M12.5 17.5h8.3v24.3c0 .6-.7 1-1.2.6l-6.6-5.2c-.3-.2-.5-.6-.5-1z" fill={stem} />
      {/* circuit traces */}
      <g stroke="#3a6cf4" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M23 24l4-4h6.5" />
        <path d="M23 30.5l4-4h8.5" />
        <path d="M23 37l3.5-3.5h6" />
      </g>
      <g fill="#3a6cf4">
        <circle cx="35" cy="20" r="2.4" />
        <circle cx="37.5" cy="26.5" r="2.4" />
        <circle cx="34" cy="33.5" r="2.4" />
        {/* pixels */}
        <rect x="37.5" y="2.5" width="5.5" height="5.5" rx="0.8" fill="#4f5ef0" />
        <rect x="32" y="7" width="4.5" height="4.5" rx="0.7" />
        <rect x="38" y="10.5" width="3" height="3" rx="0.5" />
        <path d="M23 18.5l3.5-3.5h5.5v3.5h-5.8z" fill="#2f6bf5" />
      </g>
    </svg>
  );
}

/** Full product lockup: mark + "TB-ERP" wordmark. */
export function Logo({ onDark = false, sub }: { onDark?: boolean; sub?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={34} onDark={onDark} />
      <div className="leading-none">
        <div className={`text-[17px] font-extrabold tracking-tight ${onDark ? "text-white" : "text-[#0f1d33]"}`}>
          TB<span className={onDark ? "text-[#6d8bff]" : "text-[#2563eb]"}>-ERP</span>
        </div>
        {sub && <div className={`mt-1 text-[9.5px] font-medium uppercase tracking-[0.16em] ${onDark ? "text-[#8193b3]" : "text-[#66748c]"}`}>{sub}</div>}
      </div>
    </div>
  );
}

/** TechBeez company lockup: mark + "TechBeez" wordmark + tagline (as in the TechBeez logo). */
export function TechBeezLogo({ onDark = false, size = "md" }: { onDark?: boolean; size?: "md" | "lg" }) {
  const lg = size === "lg";
  return (
    <div className="flex items-center gap-3">
      <LogoMark size={lg ? 56 : 40} onDark={onDark} />
      <div className="leading-none">
        <div className={`${lg ? "text-[34px]" : "text-[24px]"} font-extrabold tracking-[-0.02em]`}>
          <span className={onDark ? "text-white" : "text-[#0f1d33]"}>Tech</span>
          <span className={onDark ? "text-[#5b8cff]" : "text-[#2563eb]"}>Beez</span>
        </div>
        <div className={`mt-1.5 ${lg ? "text-[10.5px]" : "text-[8.5px]"} font-medium uppercase tracking-[0.28em] ${onDark ? "text-[#a3b1cc]" : "text-[#3a4a63]"}`}>
          AI Product &amp; Software Solutions
        </div>
      </div>
    </div>
  );
}
