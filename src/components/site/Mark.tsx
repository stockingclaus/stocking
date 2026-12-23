import { ASSETS } from "@/config/assets";
import { BRAND } from "@/config/brand";

/* The STOCKING mascot (config/assets.ts) as the mark, with the wordmark next to it. */
export function Mark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return <img src={ASSETS.mark} alt="" aria-hidden="true" height={size} className={`inline-block w-auto shrink-0 ${className}`} style={{ height: size }} />;
}

export function Wordmark({ className = "", size = 28, compact = false }: { className?: string; size?: number; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Mark size={size} />
      <span className={`font-display ${compact ? "max-[399px]:hidden" : ""}`} style={{ fontSize: size * 0.7, letterSpacing: "-0.01em", lineHeight: 1, fontWeight: 700 }}>
        {BRAND.name}
      </span>
    </span>
  );
}
