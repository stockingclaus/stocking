import "server-only";
import { decodeFunctionResult, encodeFunctionData, toFunctionSelector, type Abi } from "viem";
import { CHAIN_FACTS, CONTRACTS, VAULTS, keeperLive, type VaultEntry } from "@/config/contracts";
import { BLUE_ABI, ERC20_ABI, FEED_ABI, KEEPER_ABI, VAULT_ABI } from "@/lib/abi";
import { rpcBatch } from "@/lib/feeds/rpc";
import { cacheGet, cacheSet } from "@/lib/server/cache";

/*
 * Live reads of the locked vault list, the USDG/USD feed and StockingKeeper (once deployed), all in one JSON-RPC batch at one
 * block. Every figure carries the block and its time; nothing is typed by hand. Cached 60 s.
 */

type R = { to: string; abi: Abi; fn: string; args?: readonly unknown[] };
const enc = (r: R) => encodeFunctionData({ abi: r.abi, functionName: r.fn, args: r.args ?? [] } as never);

export type VaultRead = {
  address: string;
  name: string;
  symbol: string;
  note: string;
  totalAssets: string | null; // USDG units (6 decimals), decimal string
  idle: string | null; // USDG held by the vault itself
  marketFree: string | null; // supply - borrow of its liquidity market
  marketUtilisationBps: number | null;
  sharePrice: string | null; // USDG units per 1e18 shares
  owner: string | null;
  curator: string | null;
  performanceFee: string | null; // WAD
  managementFee: string | null; // WAD per second
  sendAssetsGate: string | null;
  receiveAssetsGate: string | null;
  timelocks: { addAdapter: number | null; setPerformanceFee: number | null; setSendAssetsGate: number | null };
  retired: boolean | null; // from StockingKeeper once deployed
};

export type ChainRead = {
  block: number;
  time: number; // unix seconds of that block
  readAt: number; // server clock, ms
  usdgUsd: { answer: string; decimals: 8; updatedAt: number } | null;
  vaults: VaultRead[];
  keeper: { deployed: boolean; address: string | null; lister: string | null; vaultCount: number | null };
};

const sel = (sig: string) => toFunctionSelector(sig);

function reads(v: VaultEntry): R[] {
  const list: R[] = [
    { to: v.address, abi: VAULT_ABI, fn: "totalAssets" },
    { to: CHAIN_FACTS.usdg, abi: ERC20_ABI, fn: "balanceOf", args: [v.address] },
    { to: v.address, abi: VAULT_ABI, fn: "convertToAssets", args: [10n ** 18n] },
    { to: v.address, abi: VAULT_ABI, fn: "owner" },
    { to: v.address, abi: VAULT_ABI, fn: "curator" },
    { to: v.address, abi: VAULT_ABI, fn: "performanceFee" },
    { to: v.address, abi: VAULT_ABI, fn: "managementFee" },
    { to: v.address, abi: VAULT_ABI, fn: "sendAssetsGate" },
    { to: v.address, abi: VAULT_ABI, fn: "receiveAssetsGate" },
    { to: v.address, abi: VAULT_ABI, fn: "timelock", args: [sel("function addAdapter(address)")] },
    { to: v.address, abi: VAULT_ABI, fn: "timelock", args: [sel("function setPerformanceFee(uint256)")] },
    { to: v.address, abi: VAULT_ABI, fn: "timelock", args: [sel("function setSendAssetsGate(address)")] },
    v.liquidityMarket
      ? { to: CHAIN_FACTS.morphoBlue, abi: BLUE_ABI, fn: "market", args: [v.liquidityMarket] }
      : { to: CHAIN_FACTS.usdg, abi: ERC20_ABI, fn: "decimals" },
    keeperLive() ? { to: CONTRACTS.keeper, abi: KEEPER_ABI, fn: "vaultInfo", args: [v.address] } : { to: CHAIN_FACTS.usdg, abi: ERC20_ABI, fn: "decimals" },
  ];
  return list;
}
const PER_VAULT = 14;

export async function readChain(force = false): Promise<ChainRead> {
  if (!force) {
    const hit = await cacheGet("chain:v1");
    if (hit) return JSON.parse(hit) as ChainRead;
  }
  const head = await rpcBatch<{ number: string; timestamp: string }>([{ method: "eth_getBlockByNumber", params: ["latest", false] }]);
  const b = head[0];
  if (!b) throw new Error("no block");
  const tag = b.number;
  const all: R[] = [
    { to: CHAIN_FACTS.feedUsdgUsd, abi: FEED_ABI, fn: "latestRoundData" },
    ...(keeperLive() ? [{ to: CONTRACTS.keeper, abi: KEEPER_ABI, fn: "lister" }, { to: CONTRACTS.keeper, abi: KEEPER_ABI, fn: "vaults" }] : []),
    ...VAULTS.flatMap(reads),
  ];
  const raw: (string | null)[] = [];
  for (let i = 0; i < all.length; i += 20) {
    const chunk = all.slice(i, i + 20);
    raw.push(...(await rpcBatch<string>(chunk.map((r) => ({ method: "eth_call", params: [{ to: r.to, data: enc(r) }, tag] })))));
  }
  const dec = (k: number): unknown => {
    const r = all[k];
    const d = raw[k];
    if (typeof d !== "string" || d.length <= 2) return null;
    try {
      return decodeFunctionResult({ abi: r.abi, functionName: r.fn, data: d as `0x${string}` } as never);
    } catch {
      return null;
    }
  };
  let k = 0;
  const feed = dec(k++) as readonly [bigint, bigint, bigint, bigint, bigint] | null;
  let lister: string | null = null;
  let vaultCount: number | null = null;
  if (keeperLive()) {
    lister = (dec(k++) as string | null) ?? null;
    const vs = dec(k++) as readonly string[] | null;
    vaultCount = vs ? vs.length : null;
  }
  const s = (x: unknown) => (typeof x === "bigint" ? x.toString() : null);
  const n = (x: unknown) => (typeof x === "bigint" ? Number(x) : null);
  const vaults: VaultRead[] = VAULTS.map((v) => {
    const base = k;
    k += PER_VAULT;
    const market = v.liquidityMarket ? (dec(base + 12) as readonly bigint[] | null) : null;
    const info = keeperLive() ? (dec(base + 13) as readonly [boolean, boolean, bigint, bigint] | null) : null;
    const supply = market ? market[0] : null;
    const borrow = market ? market[2] : null;
    return {
      address: v.address,
      name: v.name,
      symbol: v.symbol,
      note: v.note,
      totalAssets: s(dec(base)),
      idle: s(dec(base + 1)),
      marketFree: supply !== null && borrow !== null ? (supply - borrow).toString() : v.liquidityMarket ? null : "0",
      marketUtilisationBps: supply && borrow !== null && supply > 0n ? Number((borrow * 10_000n) / supply) : null,
      sharePrice: s(dec(base + 2)),
      owner: (dec(base + 3) as string | null) ?? null,
      curator: (dec(base + 4) as string | null) ?? null,
      performanceFee: s(dec(base + 5)),
      managementFee: s(dec(base + 6)),
      sendAssetsGate: (dec(base + 7) as string | null) ?? null,
      receiveAssetsGate: (dec(base + 8) as string | null) ?? null,
      timelocks: { addAdapter: n(dec(base + 9)), setPerformanceFee: n(dec(base + 10)), setSendAssetsGate: n(dec(base + 11)) },
      retired: info ? Boolean(info[1]) : null,
    };
  });
  const out: ChainRead = {
    block: Number(BigInt(b.number)),
    time: Number(BigInt(b.timestamp)),
    readAt: Date.now(),
    usdgUsd: feed ? { answer: feed[1].toString(), decimals: 8, updatedAt: Number(feed[3]) } : null,
    vaults,
    keeper: { deployed: keeperLive(), address: CONTRACTS.keeper || null, lister, vaultCount },
  };
  if (out.vaults.some((v) => v.totalAssets !== null)) await cacheSet("chain:v1", JSON.stringify(out), 60);
  return out;
}

/** Sum of USDG held by the listed vaults (their totalAssets), or null when no vault answered. */
export function listedTotal(c: ChainRead): bigint | null {
  const xs = c.vaults.map((v) => v.totalAssets).filter((x): x is string => x !== null);
  return xs.length ? xs.reduce((a, x) => a + BigInt(x), 0n) : null;
}

/** USDG that could leave the listed vaults at the read block: idle in the vault plus free in its liquidity market. */
export function listedLiquid(c: ChainRead): bigint | null {
  const xs = c.vaults.filter((v) => v.idle !== null && v.marketFree !== null);
  return xs.length ? xs.reduce((a, v) => a + BigInt(v.idle!) + BigInt(v.marketFree!), 0n) : null;
}
