import { decodeFunctionResult, encodeFunctionData } from "viem";
import { CONTRACTS, VAULTS, keeperLive } from "@/config/contracts";
import { KEEPER_ABI } from "@/lib/abi";
import { ChainError, explain, rpcCall } from "@/lib/client";
import { currentRule, toRuleArgs, type KeeperEvent } from "@/lib/events";
import { plan, type Plan } from "@/lib/rule";
import { readWallet, type WalletRead } from "@/lib/reads";

/*
 * "Would this stocking rebalance now?" — the one-click check. With a published rule it runs StockingKeeper.rebalance as an
 * eth_call (nothing is sent; any address may be the caller, so the check uses a fixed placeholder caller) and reports what the
 * contract itself answered. Without a deployed contract or a published rule it reads the wallet and shows what the example
 * rule would do, labelled as such.
 */
export const CHECK_CALLER = "0x000000000000000000000000000000000000dEaD";
export const EXAMPLE = { keepAmount: 500_000_000n, lowWater: 400_000_000n, maxMovePerDay: 2_000_000_000n };

export type CheckResult = {
  wallet: WalletRead;
  rule: Extract<KeeperEvent, { kind: "published" }> | null;
  onChain: { ok: true; direction: number; amount: bigint } | { ok: false; reason: string } | null;
  example: Plan | null;
  vaultName: string | null;
  note: string;
};

export async function checkStocking(addr: string): Promise<CheckResult> {
  const wallet = await readWallet(addr);
  if (keeperLive()) {
    const r = await fetch(`/api/stocking?a=${addr.toLowerCase()}`, { cache: "no-store" });
    const j = (await r.json().catch(() => null)) as { events?: KeeperEvent[] } | null;
    const rule = currentRule(j?.events ?? [], addr, wallet.publishedRule, Math.floor(Date.now() / 1000));
    if (rule) {
      const data = encodeFunctionData({ abi: KEEPER_ABI, functionName: "rebalance", args: [toRuleArgs(rule.rule), rule.signature as `0x${string}`] } as never);
      const vaultName = VAULTS.find((v) => v.address === rule.rule.vault.toLowerCase())?.name ?? rule.rule.vault;
      try {
        const raw = await rpcCall<`0x${string}`>("eth_call", [{ from: CHECK_CALLER, to: CONTRACTS.keeper, data }, "latest"]);
        const [direction, amount] = decodeFunctionResult({ abi: KEEPER_ABI, functionName: "rebalance", data: raw } as never) as unknown as [number, bigint];
        return { wallet, rule, onChain: { ok: true, direction: Number(direction), amount }, example: null, vaultName, note: "StockingKeeper.rebalance run as eth_call at the latest block. Nothing was sent." };
      } catch (e) {
        if (e instanceof ChainError && e.final) return { wallet, rule, onChain: { ok: false, reason: explain(e) }, example: null, vaultName, note: "StockingKeeper.rebalance run as eth_call at the latest block. Nothing was sent." };
        throw e;
      }
    }
  }
  const best = wallet.positions.reduce((a, p) => ((p.assets ?? 0n) > a ? (p.assets ?? 0n) : a), 0n);
  const example = plan(EXAMPLE, { wallet: wallet.usdg ?? 0n, usedToday: 0n, usdgAllowance: 2n ** 255n, redeemable: best });
  return {
    wallet,
    rule: null,
    onChain: null,
    example,
    vaultName: null,
    note: keeperLive()
      ? "This wallet has no published rule that the contract still accepts. Shown here: what the example rule (keep 500, low 400, cap 2,000 USDG a day) would do with this wallet's real balances, assuming approvals that cover the move."
      : "StockingKeeper is not deployed yet, so no rule exists on chain. Shown here: what the example rule (keep 500, low 400, cap 2,000 USDG a day) would do with this wallet's real balances, assuming approvals that cover the move.",
  };
}
