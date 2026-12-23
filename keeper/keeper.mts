// STOCKING keeper: finds published rules, asks StockingKeeper (eth_call) whether each would move now, and sends only those.
// Anyone can run it. It never decides an amount: the contract does.
//
//   npm run keeper -- --dry-run --once            read and report, send nothing (no key needed)
//   npm run keeper -- --interval=300              loop every 300 s and send
//
// Environment (names only; values belong to whoever runs it):
//   STOCKING_KEEPER_KEY_PATH  path to a file holding the sender's private key (0x + 64 hex). Required to send. The key itself is
//                             never read from the environment. The file should be readable by its owner only (chmod 600).
//   STOCKING_RPC_URL          JSON-RPC URL of Robinhood Chain (optional; default: the official RPC, resolved over DNS-over-HTTPS)
//   STOCKING_KEEPER_ADDRESS   StockingKeeper address (optional; default: src/config/contracts.ts)
//   STOCKING_FROM_BLOCK       first block to scan (optional; default: the deploy block in src/config/contracts.ts)
import { readFileSync, statSync } from "node:fs";
import { decodeFunctionResult, encodeFunctionData, toEventSelector, type Abi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import keeperAbi from "../src/lib/contracts/keeper-abi.json" with { type: "json" };
import { DEPLOYED } from "../src/config/contracts.ts";
import { decodeKeeperLog, toRuleArgs, type KeeperEvent, type RawLog } from "../src/lib/events.ts";
import { HELD, backOff, canTry, current, latestPerOwner, markSent, outcomeOf, parseArgs, settle, shouldSend, worthIt, type Backoff } from "./lib.mts";

const ABI = keeperAbi as Abi;
const CHAIN_ID = 4663;
const ETH_USD = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9";
const DRY_CALLER = "0x000000000000000000000000000000000000dEaD";
const WINDOW = 100_000;
const HELD_TOPIC = toEventSelector("RefillHeld(address,address,uint256,address,bytes)");
const nowSec = () => Math.floor(Date.now() / 1000);

const opts = parseArgs(process.argv.slice(2));
const keeper = (process.env.STOCKING_KEEPER_ADDRESS || DEPLOYED.keeper).toLowerCase();
const fromBlock = Number(process.env.STOCKING_FROM_BLOCK || DEPLOYED.deployBlock || 0);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Rpc = (method: string, params?: unknown[]) => Promise<any>;
async function makeRpc(): Promise<Rpc> {
  const url = process.env.STOCKING_RPC_URL;
  if (!url) {
    const m = await import("../scripts/rhrpc.mjs");
    return m.rpc as Rpc;
  }
  let id = 0;
  return async (method, params = []) => {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
    const j = (await r.json()) as { result?: unknown; error?: { message: string; data?: string } };
    if (j.error) throw Object.assign(new Error(`${method}: ${j.error.message}`), { data: j.error.data });
    return j.result;
  };
}

function loadKey(): `0x${string}` | null {
  const p = process.env.STOCKING_KEEPER_KEY_PATH;
  if (!p) return null;
  const st = statSync(p);
  if (st.mode & 0o077) console.warn(`warning: ${p} is readable by other users; chmod 600 it`);
  const k = readFileSync(p, "utf8").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(k)) throw new Error("the key file must hold 0x followed by 64 hex characters");
  return k as `0x${string}`;
}

let cursor = fromBlock - 1;
const events: KeeperEvent[] = [];
const backoff: Backoff = new Map();

async function scan(rpc: Rpc) {
  const head = Number(BigInt(await rpc("eth_blockNumber")));
  while (cursor < head) {
    const from = cursor + 1;
    const to = Math.min(head, from + WINDOW - 1);
    const logs = (await rpc("eth_getLogs", [{ address: keeper, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }])) as RawLog[];
    for (const l of logs) {
      const e = decodeKeeperLog(l);
      if (e) events.push(e);
    }
    cursor = to;
  }
  return head;
}

async function round(rpc: Rpc, account: ReturnType<typeof privateKeyToAccount> | null) {
  const head = await scan(rpc);
  const latest = latestPerOwner(events);
  // the contract runs only the rule whose hash is publishedRule(owner); a replaced or revoked rule is skipped here too
  const active = new Map<string, string>();
  for (const owner of latest.keys()) {
    const raw = await rpc("eth_call", [{ to: keeper, data: encodeFunctionData({ abi: ABI, functionName: "publishedRule", args: [owner] }) }, "latest"]);
    active.set(owner, String(raw));
  }
  // receipts first: an owner with a transaction in flight is not tried again until its receipt says what happened
  for (const [owner, st] of backoff) {
    if (!st.pending) continue;
    const receipt = await rpc("eth_getTransactionReceipt", [st.pending.hash]).catch(() => null);
    const outcome = outcomeOf(receipt, HELD_TOPIC, st.pending.sentAt, nowSec());
    if (outcome !== "pending") console.log(`[keeper] ${owner}: ${st.pending.hash} ${outcome}`);
    settle(backoff, owner, outcome, nowSec());
  }
  const block = await rpc("eth_getBlockByNumber", ["latest", false]);
  const rules = current(latest, active, Number(BigInt(block.timestamp)));
  const feed = await rpc("eth_call", [{ to: ETH_USD, data: "0xfeaf968c" }, "latest"]).catch(() => null);
  const ethUsd = typeof feed === "string" && feed.length >= 130 ? BigInt(`0x${feed.slice(66, 130)}`) : null;
  const gasPrice = BigInt(await rpc("eth_gasPrice"));
  console.log(`[keeper] block ${head}: ${latest.size} owner(s) published, ${rules.length} current; gas price ${gasPrice} wei; ETH/USD ${ethUsd === null ? "unread" : Number(ethUsd) / 1e8}`);
  const from = account?.address ?? DRY_CALLER;
  for (const r of rules) {
    if (!canTry(backoff, r.owner, nowSec())) {
      const st = backoff.get(r.owner)!;
      console.log(`[keeper] ${r.owner}: waiting (${st.pending ? `tx ${st.pending.hash} has no receipt yet` : `backoff until ${new Date(st.until * 1000).toISOString()}`})`);
      continue;
    }
    const data = encodeFunctionData({ abi: ABI, functionName: "rebalance", args: [toRuleArgs(r.rule), r.signature as `0x${string}`] });
    let out: { direction: number; amount: bigint };
    try {
      const raw = await rpc("eth_call", [{ from, to: keeper, data }, "latest"]);
      const [d, a] = decodeFunctionResult({ abi: ABI, functionName: "rebalance", data: raw }) as unknown as [number, bigint];
      out = { direction: Number(d), amount: a };
    } catch (e) {
      console.log(`[keeper] ${r.owner}: no move (${(e as Error).message.slice(0, 120)})`);
      continue;
    }
    const what = ["none", "deposit", "refill", "held"][out.direction];
    if (!shouldSend(out.direction)) {
      // a hold pays no tip and moves nothing: do not spend gas on it, and wait before asking about this owner again
      if (out.direction === HELD && !opts.dryRun) {
        const st = backOff(backoff, r.owner, nowSec());
        console.log(`[keeper] ${r.owner}: the vault would hold the refill; not sending, next try after ${new Date(st.until * 1000).toISOString()}`);
      } else console.log(`[keeper] ${r.owner}: would ${what}; not sending`);
      continue;
    }
    const gas = BigInt(await rpc("eth_estimateGas", [{ from, to: keeper, data }, "latest"]));
    const w = worthIt(gas, gasPrice, ethUsd, 100_000n, opts.margin);
    console.log(`[keeper] ${r.owner}: would ${what} ${Number(out.amount) / 1e6} USDG; gas ${gas}, cost $${w.costUsd?.toFixed(4) ?? "?"}; ${w.ok ? "tip covers it" : "tip does not cover it"}`);
    if (opts.dryRun || !account || !w.ok) continue;
    const nonce = Number(BigInt(await rpc("eth_getTransactionCount", [account.address, "pending"])));
    const signed = await account.signTransaction({ chainId: CHAIN_ID, type: "eip1559", to: keeper as `0x${string}`, data, nonce, gas: (gas * 13n) / 10n, maxFeePerGas: gasPrice * 2n, maxPriorityFeePerGas: 0n });
    let hash: string;
    try {
      hash = String(await rpc("eth_sendRawTransaction", [signed]));
    } catch (e) {
      backOff(backoff, r.owner, nowSec());
      console.log(`[keeper] ${r.owner}: send failed (${(e as Error).message.slice(0, 120)}); backing off`);
      continue;
    }
    markSent(backoff, r.owner, hash, nowSec());
    console.log(`[keeper] sent ${hash}`);
    // wait briefly for the receipt so the next round already knows the outcome (Robinhood Chain blocks are fast)
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 1500));
      const receipt = await rpc("eth_getTransactionReceipt", [hash]).catch(() => null);
      if (!receipt) continue;
      const outcome = outcomeOf(receipt, HELD_TOPIC, nowSec(), nowSec());
      console.log(`[keeper] ${r.owner}: ${hash} ${outcome}`);
      settle(backoff, r.owner, outcome, nowSec());
      break;
    }
  }
}

async function main() {
  if (!/^0x[0-9a-f]{40}$/.test(keeper)) {
    console.log("[keeper] StockingKeeper address is not set (src/config/contracts.ts DEPLOYED.keeper or STOCKING_KEEPER_ADDRESS). Nothing to do.");
    return;
  }
  const rpc = await makeRpc();
  const key = opts.dryRun ? null : loadKey();
  if (!opts.dryRun && !key) throw new Error("STOCKING_KEEPER_KEY_PATH is not set. Use --dry-run to only read.");
  const account = key ? privateKeyToAccount(key) : null;
  console.log(`[keeper] ${opts.dryRun ? "dry run" : `sending from ${account!.address}`}, keeper ${keeper}, from block ${fromBlock}`);
  for (;;) {
    try {
      await round(rpc, account);
    } catch (e) {
      console.error(`[keeper] round failed: ${(e as Error).message}`);
    }
    if (opts.once) return;
    await new Promise((r) => setTimeout(r, opts.interval * 1000));
  }
}

await main();
