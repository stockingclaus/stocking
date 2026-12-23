/* A few twinkling stars over the empty middle of the painted sky. The same seed always gives the same sky. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function SkyStars({ seed }: { seed: number }) {
  const rand = rng(seed);
  const stars = Array.from({ length: 34 }, (_, i) => ({ i, x: Math.round(340 + rand() * 740), y: Math.round(40 + rand() * 380), r: Math.round((0.8 + rand() * 1.2) * 10) / 10, warm: rand() < 0.4, d: Math.round(rand() * 40) / 10 }));
  return (
    <svg className="sc-sky" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      {stars.map((s) => (
        <circle key={s.i} cx={s.x} cy={s.y} r={s.r} className={`sc-star tw ${s.warm ? "warm" : ""}`} style={{ animationDelay: `${s.d}s` }} />
      ))}
    </svg>
  );
}
