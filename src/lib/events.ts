import { decodeEventLog, type Abi } from "viem";
import { KEEPER_ABI } from "@/lib/abi";

/* StockingKeeper events, decoded the same way in the browser, on the server and in the keeper script. */

export type RuleJson = { owner: string; asset: string; vault: string; keepAmount: string; lowWater: string; maxMovePerDay: string; expiry: string; nonce: string };

export type KeeperEvent =
  | { kind: "published"; block: number; tx: string; owner: string; ruleHash: string; rule: RuleJson; signature: string }
  | { kind: "revoked"; block: number; tx: string; owner: string; nonce: string }
  | { kind: "rebalanced"; block: number; tx: string; owner: string; vault: string; direction: number; amount: string; tip: string; caller: string; walletAfter: string }
  | { kind: "held"; block: number; tx: string; owner: string; vault: string; wanted: string; caller: string }
  | { kind: "vault"; block: number; tx: string; what: "proposed" | "cancelled" | "listed" | "retired"; vault: string; eta?: string }
  | { kind: "lister-renounced"; block: number; tx: string; former: string };

export type RawLog = { topics: string[]; data: string; blockNumber: string; transactionHash: string };

const s = (v: unknown) => (typeof v === "bigint" ? v.toString() : String(v));

export function decodeKeeperLog(log: RawLog): KeeperEvent | null {
  let d: { eventName: string; args: Record<string, unknown> };
  try {
    d = decodeEventLog({ abi: KEEPER_ABI as Abi, topics: log.topics as [`0x${string}`], data: log.data as `0x${string}` }) as never;
  } catch {
    return null;
  }
  const block = Number(BigInt(log.blockNumber));
  const tx = log.transactionHash;
  const a = d.args;
  switch (d.eventName) {
    case "RulePublished": {
      const r = a.rule as Record<string, unknown>;
      return {
        kind: "published",
        block,
        tx,
        owner: s(a.owner).toLowerCase(),
        ruleHash: s(a.ruleHash),
        signature: s(a.signature),
        rule: { owner: s(r.owner), asset: s(r.asset), vault: s(r.vault), keepAmount: s(r.keepAmount), lowWater: s(r.lowWater), maxMovePerDay: s(r.maxMovePerDay), expiry: s(r.expiry), nonce: s(r.nonce) },
      };
    }
    case "Revoked":
      return { kind: "revoked", block, tx, owner: s(a.owner).toLowerCase(), nonce: s(a.newNonce) };
    case "Rebalanced":
      return { kind: "rebalanced", block, tx, owner: s(a.owner).toLowerCase(), vault: s(a.vault), direction: Number(a.direction), amount: s(a.amount), tip: s(a.tip), caller: s(a.caller), walletAfter: s(a.walletBalanceAfter) };
    case "RefillHeld":
      return { kind: "held", block, tx, owner: s(a.owner).toLowerCase(), vault: s(a.vault), wanted: s(a.wanted), caller: s(a.caller) };
    case "VaultProposed":
      return { kind: "vault", block, tx, what: "proposed", vault: s(a.vault), eta: s(a.eta) };
    case "VaultProposalCancelled":
      return { kind: "vault", block, tx, what: "cancelled", vault: s(a.vault) };
    case "VaultListed":
      return { kind: "vault", block, tx, what: "listed", vault: s(a.vault) };
    case "VaultRetired":
      return { kind: "vault", block, tx, what: "retired", vault: s(a.vault) };
    case "ListerRenounced":
      return { kind: "lister-renounced", block, tx, former: s(a.formerLister) };
    default:
      return null;
  }
}

const ZERO_HASH = `0x${"0".repeat(64)}`;

/**
 * The owner's active rule: the published rule whose hash equals publishedRule(owner) on chain, if not expired.
 * Only that rule can run; a replaced or revoked rule is never returned, even if it is newer in the index.
 */
export function currentRule(events: KeeperEvent[], owner: string, activeHash: string | null | undefined, nowSec: number) {
  if (!activeHash || activeHash.toLowerCase() === ZERO_HASH) return null;
  const o = owner.toLowerCase();
  const h = activeHash.toLowerCase();
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.kind === "published" && e.owner === o && e.ruleHash.toLowerCase() === h) return BigInt(e.rule.expiry) >= BigInt(nowSec) ? e : null;
  }
  return null;
}

export const toRuleArgs = (r: RuleJson) => ({
  owner: r.owner as `0x${string}`,
  asset: r.asset as `0x${string}`,
  vault: r.vault as `0x${string}`,
  keepAmount: BigInt(r.keepAmount),
  lowWater: BigInt(r.lowWater),
  maxMovePerDay: BigInt(r.maxMovePerDay),
  expiry: BigInt(r.expiry),
  nonce: BigInt(r.nonce),
});
