/* A small static gauge glyph for the rule table: a column filled to `fill` (0..1) with the keep and low lines. Same colours as the hero. */
export function MiniGauge({ fill, keep = 0.55, low = 0.4, arrow }: { fill: number; keep?: number; low?: number; arrow?: "in" | "out" | "held" }) {
  const top = 6;
  const bot = 66;
  const y = (f: number) => bot - f * (bot - top);
  return (
    <svg width="64" height="72" viewBox="0 0 64 72" aria-hidden="true" className="shrink-0">
      <rect x="10" y={top} width="22" height={bot - top} rx="3" fill="#01193e" stroke="#fdfcfa" strokeWidth="1.5" />
      <rect x="10.75" y={y(fill)} width="20.5" height={bot - y(fill) - 0.75} rx="2" fill="#4377ba" />
      <line x1="4" x2="38" y1={y(keep)} y2={y(keep)} stroke="var(--color-gold)" strokeWidth="2" />
      <line x1="4" x2="38" y1={y(low)} y2={y(low)} stroke="var(--color-ember)" strokeWidth="2" strokeDasharray="3 2.5" />
      {arrow === "in" ? <path d="M42 30 H58 M53 25 L58 30 L53 35" fill="none" stroke="#fdfcfa" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /> : null}
      {arrow === "out" ? <path d="M58 46 H42 M47 41 L42 46 L47 51" fill="none" stroke="#fdfcfa" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /> : null}
      {arrow === "held" ? <path d="M58 46 H48 M44 41 V51" fill="none" stroke="var(--color-ember-deep)" strokeWidth="1.6" strokeLinecap="round" /> : null}
    </svg>
  );
}
