/*
 * Geometry and arithmetic of the home gauge: the scale a wallet is drawn on, where the keep and low lines may be dragged, and
 * the balance after the move the contract would make. Pure (no DOM), so it is unit-tested; the decision itself is plan() from
 * lib/rule, the same one StockingKeeper makes.
 */
import { MIN_MOVE, TIP, type Plan } from "./rule";

export const U = 1_000_000n; // one USDG in units (6 decimals)
const MIN_SCALE = 1_000n * U;

/** Rounds up to 1, 2, 2.5 or 5 times a power of ten (in whole USDG), so the scale ticks read cleanly. */
export function niceCeil(units: bigint): bigint {
  const usdg = units <= 0n ? 1n : (units + U - 1n) / U;
  let p = 1n;
  while (p * 10n <= usdg) p *= 10n;
  for (const m of [10n, 20n, 25n, 50n, 100n]) {
    const v = (p * m) / 10n;
    if (v >= usdg && v > 0n) return v * U;
  }
  return p * 10n * U;
}

/** The top of the scale: 30% headroom over the largest of balance and lines, never below 1,000 USDG. */
export function scaleMax(balance: bigint, keep: bigint, low: bigint): bigint {
  let m = balance > keep ? balance : keep;
  if (low > m) m = low;
  const want = (m * 13n) / 10n;
  return niceCeil(want > MIN_SCALE ? want : MIN_SCALE);
}

/** Drag/keyboard step: about 1/200 of the scale, snapped to 1, 5, 10, 25, 50 … USDG. */
export function stepFor(max: bigint): bigint {
  const raw = max / 200n;
  const steps = [1n, 5n, 10n, 25n, 50n, 100n, 250n, 500n, 1_000n, 5_000n, 10_000n, 50_000n, 100_000n, 500_000n, 1_000_000n];
  for (const s of steps) if (s * U >= raw) return s * U;
  return niceCeil(raw);
}

const snap = (v: bigint, step: bigint) => ((v + step / 2n) / step) * step;

/**
 * Where a dragged line may go. The keep line stays at least MIN_MOVE above the low line and within the scale; the low line
 * stays at least MIN_MOVE below the keep line and at or above zero. Values snap to the step.
 */
export function clampLine(which: "keep" | "low", value: bigint, other: bigint, max: bigint, step: bigint): bigint {
  let v = snap(value < 0n ? 0n : value, step);
  if (which === "keep") {
    const lo = other + MIN_MOVE;
    if (v < lo) v = lo;
    if (v > max) v = max;
  } else {
    const hi = other - MIN_MOVE;
    if (v > hi) v = hi;
    if (v < 0n) v = 0n;
  }
  return v;
}

/** The wallet's USDG after the move: a deposit takes the whole amount (tip included); a refill brings the amount minus the tip. */
export function afterBalance(wallet: bigint, p: Plan): bigint {
  if (p.direction === 1) return wallet - p.amount;
  if (p.direction === 2) return wallet + p.amount - TIP;
  return wallet;
}

/** Position on the scale, 0 at the bottom and 1 at the top, clamped. */
export function frac(v: bigint, max: bigint): number {
  if (max <= 0n) return 0;
  const f = Number((v * 10_000n) / max) / 10_000;
  return f < 0 ? 0 : f > 1 ? 1 : f;
}

/** Short scale label: 750, 1.5k, 20k, 2.5M. */
export function short(units: bigint): string {
  const n = Number(units / U);
  const t = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, ""));
  if (n >= 1_000_000) return `${t(n / 1_000_000)}M`;
  if (n >= 1_000) return `${t(n / 1_000)}k`;
  return String(n);
}
