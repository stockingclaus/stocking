/*
 * The STOCKING rule, isomorphic (browser, server, keeper script, tests). Mirrors StockingKeeper exactly: the EIP-712 type, the
 * shape checks, and the plan (direction and amount) the contract would compute from the same numbers.
 */

export const TIP = 100_000n; // 0.10 USDG
export const MIN_MOVE = 50_000_000n; // 50 USDG
export const DAY = 86_400;

export type Rule = {
  owner: `0x${string}`;
  asset: `0x${string}`;
  vault: `0x${string}`;
  keepAmount: bigint;
  lowWater: bigint;
  maxMovePerDay: bigint;
  expiry: bigint;
  nonce: bigint;
};

export const RULE_TYPES = {
  EIP712Domain: [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    { name: "verifyingContract", type: "address" },
  ],
  Rule: [
    { name: "owner", type: "address" },
    { name: "asset", type: "address" },
    { name: "vault", type: "address" },
    { name: "keepAmount", type: "uint256" },
    { name: "lowWater", type: "uint256" },
    { name: "maxMovePerDay", type: "uint256" },
    { name: "expiry", type: "uint64" },
    { name: "nonce", type: "uint64" },
  ],
} as const;

/** eth_signTypedData_v4 payload (numbers as decimal strings, which every wallet accepts). */
export function typedData(rule: Rule, keeper: string, chainId: number) {
  return {
    types: RULE_TYPES,
    primaryType: "Rule",
    domain: { name: "StockingKeeper", version: "1", chainId, verifyingContract: keeper },
    message: {
      owner: rule.owner,
      asset: rule.asset,
      vault: rule.vault,
      keepAmount: rule.keepAmount.toString(),
      lowWater: rule.lowWater.toString(),
      maxMovePerDay: rule.maxMovePerDay.toString(),
      expiry: rule.expiry.toString(),
      nonce: rule.nonce.toString(),
    },
  };
}

/** Why a rule would be refused before it is signed, in plain words; null when the shape is fine. */
export function shapeProblem(r: Pick<Rule, "keepAmount" | "lowWater" | "maxMovePerDay" | "expiry">, nowSec: number): string | null {
  if (r.lowWater > r.keepAmount) return "The low line must be at or below the keep line.";
  if (r.keepAmount - r.lowWater < MIN_MOVE) return "Leave at least 50 USDG between the keep line and the low line, so the rule does not flip back and forth.";
  if (r.maxMovePerDay < MIN_MOVE) return "The daily cap must be at least 50 USDG (the smallest move).";
  if (r.expiry <= BigInt(nowSec)) return "The expiry must be in the future.";
  return null;
}

export type PlanInput = {
  wallet: bigint; // USDG in the owner's wallet
  usedToday: bigint; // movedOnDay for the current UTC day
  usdgAllowance: bigint; // owner -> keeper
  redeemable: bigint; // previewRedeem(min(shares, share allowance))
  retired?: boolean;
};

export type Plan = { direction: 0 | 1 | 2; amount: bigint; why: string };

const min = (a: bigint, b: bigint) => (a < b ? a : b);

/** The same decision StockingKeeper._plan makes. */
export function plan(r: Pick<Rule, "keepAmount" | "lowWater" | "maxMovePerDay">, s: PlanInput): Plan {
  const room = s.usedToday >= r.maxMovePerDay ? 0n : r.maxMovePerDay - s.usedToday;
  if (s.wallet > r.keepAmount) {
    if (s.retired) return { direction: 0, amount: 0n, why: "The vault is retired for new deposits." };
    const amount = min(min(s.wallet - r.keepAmount, room), s.usdgAllowance);
    if (amount < MIN_MOVE) {
      if (room < MIN_MOVE) return { direction: 0, amount: 0n, why: "Today's cap is used up." };
      if (s.usdgAllowance < MIN_MOVE) return { direction: 0, amount: 0n, why: "The USDG approval is below 50 USDG." };
      return { direction: 0, amount: 0n, why: "The excess over the keep line is under 50 USDG." };
    }
    return { direction: 1, amount, why: "Above the keep line: the excess goes into the vault." };
  }
  if (s.wallet < r.lowWater) {
    const redeemable = s.redeemable > 0n ? s.redeemable - 1n : 0n;
    const amount = min(min(r.keepAmount - s.wallet, room), redeemable);
    if (amount < MIN_MOVE) {
      if (room < MIN_MOVE) return { direction: 0, amount: 0n, why: "Today's cap is used up." };
      return { direction: 0, amount: 0n, why: "Less than 50 USDG can come back from the vault (shares or share approval)." };
    }
    return { direction: 2, amount, why: "Below the low line: USDG comes back from the vault up to the keep line." };
  }
  return { direction: 0, amount: 0n, why: "Between the low line and the keep line: nothing to do." };
}

/** USDG has 6 decimals. */
export function toUnits(text: string): bigint | null {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d{1,12}(\.\d{0,6})?$/.test(t)) return null;
  const [w, f = ""] = t.split(".");
  return BigInt(w) * 1_000_000n + BigInt((f + "000000").slice(0, 6));
}

export function fmtUsdg(units: bigint, digits = 2): string {
  const neg = units < 0n;
  const v = neg ? -units : units;
  const whole = v / 1_000_000n;
  const frac = (v % 1_000_000n).toString().padStart(6, "0").slice(0, digits);
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${w}${digits > 0 ? `.${frac}` : ""}`;
}
