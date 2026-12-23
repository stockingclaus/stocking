// Pure parts of the keeper, unit-tested in lib.test.mts: which published rules are still current, the gas/tip check, which
// outcomes are worth a transaction, and the per-owner backoff after a hold or a reverted transaction.
import type { KeeperEvent } from "../src/lib/events.ts";

export type Published = Extract<KeeperEvent, { kind: "published" }>;

/** The newest published rule per owner, in publish order. Replaced, revoked or expired ones are filtered later by `current`. */
export function latestPerOwner(events: KeeperEvent[]): Map<string, Published> {
  const out = new Map<string, Published>();
  for (const e of events) if (e.kind === "published") out.set(e.owner, e);
  return out;
}

const ZERO_HASH = `0x${"0".repeat(64)}`;

/**
 * Keeps the rules whose hash equals publishedRule(owner) on chain (the only rule the contract lets run) and whose expiry is
 * not past. A revoked owner reads the zero hash and drops out.
 */
export function current(rules: Map<string, Published>, active: Map<string, string>, nowSec: number): Published[] {
  return [...rules.values()].filter((r) => {
    const h = active.get(r.owner)?.toLowerCase();
    return !!h && h !== ZERO_HASH && h === r.ruleHash.toLowerCase() && BigInt(r.rule.expiry) >= BigInt(nowSec);
  });
}

export const DEPOSIT = 1;
export const REFILL = 2;
export const HELD = 3;

/** Only a deposit or a refill moves funds and pays the tip. A hold (3) pays nothing, so it is never worth a transaction. */
export const shouldSend = (direction: number) => direction === DEPOSIT || direction === REFILL;

/** Per-owner state between rounds: a transaction still waiting for its receipt, and a backoff after a hold or a revert. */
export type OwnerState = { pending?: { hash: string; sentAt: number }; until: number; strikes: number };
export type Backoff = Map<string, OwnerState>;

export const BACKOFF_BASE_SEC = 600; // 10 minutes after the first hold or revert
export const BACKOFF_MAX_SEC = 6 * 3600; // doubling, capped at 6 hours
export const PENDING_GIVE_UP_SEC = 1800; // a transaction with no receipt after 30 minutes counts as failed

/** May the keeper look at this owner now? Not while a transaction is pending and not before the backoff ends. */
export function canTry(b: Backoff, owner: string, nowSec: number): boolean {
  const s = b.get(owner);
  if (!s) return true;
  return !s.pending && nowSec >= s.until;
}

/** Record a hold, a reverted transaction or a lost one: wait 10 min, then 20, 40 ... up to 6 h before the next try. */
export function backOff(b: Backoff, owner: string, nowSec: number): OwnerState {
  const prev = b.get(owner);
  const strikes = (prev?.strikes ?? 0) + 1;
  const wait = Math.min(BACKOFF_MAX_SEC, BACKOFF_BASE_SEC * 2 ** (strikes - 1));
  const s = { until: nowSec + wait, strikes };
  b.set(owner, s);
  return s;
}

export function markSent(b: Backoff, owner: string, hash: string, nowSec: number) {
  const prev = b.get(owner);
  b.set(owner, { until: prev?.until ?? 0, strikes: prev?.strikes ?? 0, pending: { hash, sentAt: nowSec } });
}

export type ReceiptLike = { status: string; logs: { topics: string[] }[] } | null;
export type Outcome = "pending" | "moved" | "held" | "reverted" | "lost";

/**
 * What a sent transaction did. status 0x0 = reverted. status 0x1 with a RefillHeld log = the vault could not pay when it ran
 * (nothing moved, no tip). No receipt yet = pending, until PENDING_GIVE_UP_SEC has passed.
 */
export function outcomeOf(receipt: ReceiptLike, heldTopic: string, sentAt: number, nowSec: number): Outcome {
  if (!receipt) return nowSec - sentAt >= PENDING_GIVE_UP_SEC ? "lost" : "pending";
  if (BigInt(receipt.status) !== 1n) return "reverted";
  if (receipt.logs.some((l) => l.topics[0]?.toLowerCase() === heldTopic.toLowerCase())) return "held";
  return "moved";
}

/** Apply a receipt outcome to the owner's state: a move clears the backoff, a hold/revert/loss extends it. */
export function settle(b: Backoff, owner: string, outcome: Outcome, nowSec: number) {
  if (outcome === "pending") return;
  if (outcome === "moved") b.delete(owner);
  else backOff(b, owner, nowSec);
}

/**
 * Sends only when the 0.10 USDG tip covers the gas at the current price, with the margin asked for (default 1.5x).
 * ethUsd8 = Chainlink ETH/USD answer (8 decimals). A missing price means "do not send" (fail closed).
 */
export function worthIt(gas: bigint, gasPriceWei: bigint, ethUsd8: bigint | null, tipUnits = 100_000n, margin = 1.5): { ok: boolean; costUsd: number | null } {
  if (ethUsd8 === null || ethUsd8 <= 0n) return { ok: false, costUsd: null };
  const costUsd = (Number(gas * gasPriceWei) / 1e18) * (Number(ethUsd8) / 1e8);
  return { ok: costUsd * margin <= Number(tipUnits) / 1e6, costUsd };
}

export function parseArgs(argv: string[]) {
  const a = new Set(argv.filter((x) => x.startsWith("--")).map((x) => x.split("=")[0]));
  const val = (k: string) => argv.find((x) => x.startsWith(`${k}=`))?.split("=")[1];
  return { dryRun: a.has("--dry-run"), once: a.has("--once"), interval: Math.max(30, Number(val("--interval") ?? 300)), margin: Number(val("--margin") ?? 1.5) };
}
