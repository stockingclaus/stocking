import "server-only";
import { CONTRACTS, keeperLive } from "@/config/contracts";
import { decodeKeeperLog, type KeeperEvent, type RawLog } from "@/lib/events";
import { rpc } from "@/lib/feeds/rpc";
import { cacheGet, cacheSet } from "@/lib/server/cache";

/*
 * Every StockingKeeper event since deploy, read with eth_getLogs in windows of WINDOW blocks from a cursor kept in the cache
 * (shared store when configured, else this server's memory). At most MAX_WINDOWS windows per request, so a cold start catches
 * up over a few requests; the response says how far it has read. Single-flight per server instance.
 */
const WINDOW = 100_000;
const MAX_WINDOWS = 12;
const KEEP = 20_000;
const KEY = () => `idx:v1:${CONTRACTS.keeper}`;

export type Index = { from: number; cursor: number; head: number; events: KeeperEvent[]; complete: boolean; readAt: number };

let inflight: Promise<Index> | null = null;

export function readIndex(): Promise<Index> {
  if (!keeperLive()) return Promise.resolve({ from: 0, cursor: 0, head: 0, events: [], complete: true, readAt: Date.now() });
  inflight ??= step().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function step(): Promise<Index> {
  const saved = await cacheGet(KEY());
  const state: Index = saved ? (JSON.parse(saved) as Index) : { from: CONTRACTS.deployBlock, cursor: CONTRACTS.deployBlock - 1, head: 0, events: [], complete: false, readAt: 0 };
  const head = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
  let cursor = state.cursor;
  for (let n = 0; n < MAX_WINDOWS && cursor < head; n++) {
    const from = cursor + 1;
    const to = Math.min(head, from + WINDOW - 1);
    const logs = await rpc<RawLog[]>("eth_getLogs", [{ address: CONTRACTS.keeper, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }]);
    if (!Array.isArray(logs)) throw new Error("getLogs did not answer with a list");
    for (const l of logs) {
      const e = decodeKeeperLog(l);
      if (e) state.events.push(e);
    }
    cursor = to;
  }
  if (state.events.length > KEEP) state.events = state.events.slice(-KEEP);
  const out: Index = { ...state, cursor, head, complete: cursor >= head, readAt: Date.now() };
  await cacheSet(KEY(), JSON.stringify(out), 30 * 86_400);
  return out;
}
