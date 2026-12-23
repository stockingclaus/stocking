import { CHAIN_FACTS, CONTRACTS, VAULTS, keeperLive } from "@/config/contracts";
import { ERC20_ABI, KEEPER_ABI, VAULT_ABI } from "@/lib/abi";
import { readMany, type Read } from "@/lib/client";

/* Browser reads of one wallet: USDG, its shares in each listed vault, and (once deployed) its StockingKeeper state. */

export type WalletRead = {
  usdg: bigint | null;
  positions: { vault: string; name: string; shares: bigint | null; assets: bigint | null; shareAllowance: bigint | null; redeemableByKeeper: bigint | null }[];
  usdgAllowance: bigint | null;
  nonce: bigint | null;
  usedToday: bigint | null;
  publishedRule: string | null;
};

export async function readWallet(addr: string): Promise<WalletRead> {
  const live = keeperLive();
  const day = BigInt(Math.floor(Date.now() / 1000 / 86_400));
  const reads: Read[] = [{ to: CHAIN_FACTS.usdg, abi: ERC20_ABI, fn: "balanceOf", args: [addr] }];
  for (const v of VAULTS) {
    reads.push({ to: v.address, abi: VAULT_ABI, fn: "balanceOf", args: [addr] });
    reads.push(live ? { to: v.address, abi: VAULT_ABI, fn: "allowance", args: [addr, CONTRACTS.keeper] } : { to: CHAIN_FACTS.usdg, abi: ERC20_ABI, fn: "decimals" });
  }
  if (live) {
    reads.push({ to: CHAIN_FACTS.usdg, abi: ERC20_ABI, fn: "allowance", args: [addr, CONTRACTS.keeper] });
    reads.push({ to: CONTRACTS.keeper, abi: KEEPER_ABI, fn: "nonces", args: [addr] });
    reads.push({ to: CONTRACTS.keeper, abi: KEEPER_ABI, fn: "movedOnDay", args: [addr, day] });
    reads.push({ to: CONTRACTS.keeper, abi: KEEPER_ABI, fn: "publishedRule", args: [addr] });
  }
  const r = await readMany(reads);
  const big = (x: unknown) => (typeof x === "bigint" ? x : null);
  const shares = VAULTS.map((_, i) => big(r[1 + i * 2]));
  const allow = VAULTS.map((_, i) => (live ? big(r[2 + i * 2]) : null));
  // value of the shares, and of what the keeper may redeem
  const second: Read[] = [];
  VAULTS.forEach((v, i) => {
    second.push({ to: v.address, abi: VAULT_ABI, fn: "previewRedeem", args: [shares[i] ?? 0n] });
    const s = shares[i] ?? 0n;
    const a = allow[i] ?? 0n;
    second.push({ to: v.address, abi: VAULT_ABI, fn: "previewRedeem", args: [s < a ? s : a] });
  });
  const r2 = await readMany(second);
  const base = 1 + VAULTS.length * 2;
  return {
    usdg: big(r[0]),
    positions: VAULTS.map((v, i) => ({ vault: v.address, name: v.name, shares: shares[i], assets: big(r2[i * 2]), shareAllowance: allow[i], redeemableByKeeper: live ? big(r2[i * 2 + 1]) : null })),
    usdgAllowance: live ? big(r[base]) : null,
    nonce: live ? big(r[base + 1]) : null,
    usedToday: live ? big(r[base + 2]) : null,
    publishedRule: live ? ((r[base + 3] as string | null) ?? null) : null,
  };
}
