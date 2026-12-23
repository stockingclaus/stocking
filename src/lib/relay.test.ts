import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBatch, runRelay } from "./relay";
import { upstreamError } from "./feeds/rpc-errors";

const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const KEEPER = "0x1111111111111111111111111111111111111111";
const KNOWN = new Set([USDG, KEEPER]);
const call = (to: string, data = "0x", extra: Record<string, unknown> = {}) => ({ method: "eth_call", params: [{ to, data, ...extra }, "latest"] });
const logs = (extra: Record<string, unknown> = {}) => ({ method: "eth_getLogs", params: [{ address: KEEPER, fromBlock: "0x10", toBlock: "0x20", ...extra }] });

test("known targets are read; unknown targets, overrides, value and odd fields are refused", () => {
  assert.ok("units" in checkBatch([call(USDG, "0x70a08231" + "0".repeat(64))], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([call("0x000000000000000000000000000000000000dead", "0x18160ddd")], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [{ to: USDG, data: "0x" }, "latest", { [USDG]: { code: "0x00" } }] }], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([call(USDG, "0x00", { TO: USDG })], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([call(USDG, "0x00", { value: "0x1" })], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([call(USDG, "0x12", { gas: "0xffffffff" })], KNOWN, KEEPER));
});

test("signed transactions and other methods are refused", () => {
  assert.ok("error" in checkBatch([{ method: "eth_sendRawTransaction", params: ["0x02f8"] }], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([{ method: "debug_traceCall", params: [] }], KNOWN, KEEPER));
});

test("logs: only the keeper, numeric range within the window", () => {
  assert.ok("units" in checkBatch([logs()], KNOWN, KEEPER));
  assert.ok("units" in checkBatch([logs({ topics: ["0x" + "a".repeat(64), null, "0x" + "b".repeat(64)] })], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([logs({ address: USDG })], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([logs({ toBlock: "latest" })], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([logs({ fromBlock: "0x0", toBlock: "0x30d41" })], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([logs({ blockHash: "0x" + "1".repeat(64) })], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([logs()], KNOWN, ""), "no keeper deployed: no logs");
});

test("receipts need a hash and blocks are relayed without full transactions", () => {
  assert.ok("units" in checkBatch([{ method: "eth_getTransactionReceipt", params: ["0x" + "1".repeat(64)] }], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([{ method: "eth_getTransactionReceipt", params: ["0x12"] }], KNOWN, KEEPER));
  assert.ok("units" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", false] }], KNOWN, KEEPER));
  assert.ok("error" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", true] }], KNOWN, KEEPER));
});

test("the default target list holds USDG, both vaults and the feeds", () => {
  assert.ok("units" in checkBatch([call(USDG, "0x313ce567")]));
  assert.ok("units" in checkBatch([call("0xbeeff033f34c046626b8d0a041844c5d1a5409dd", "0x01e1d114")]));
  assert.ok("units" in checkBatch([call("0x61b7e5650328764b076a108eff5fa7282a1b9ad2", "0xfeaf968c")]));
});

test("a refused request never reaches the RPC and is not charged", async () => {
  let reached = false;
  let charged = 0;
  const out = await runRelay({ method: "eth_sendRawTransaction", params: ["0x02"] }, { charge: async (u) => ((charged += u), null), one: async () => ((reached = true), { result: "0x" }), many: async () => [] });
  assert.equal(out.status, 400);
  assert.equal(reached, false);
  assert.equal(charged, 0);
});

test("an upstream error with a provider URL never reaches the response", async () => {
  const leaky = { code: -32000, message: "failed at https://x.example-rpc.com/v2/SECRETKEY123456789012345" };
  class E extends Error {
    constructor(message: string, readonly revert = false, readonly data: string | null = null) {
      super(message);
    }
  }
  const out = await runRelay(call(USDG, "0x313ce567"), {
    charge: async () => null,
    one: async (method) => {
      const e = upstreamError(leaky, E, method);
      return e.revert ? { error: { code: 3, message: "execution reverted" } } : { error: { code: -32000, message: e.message } };
    },
    many: async () => [],
  });
  const text = JSON.stringify(out.body);
  assert.ok(!text.includes("example-rpc") && !text.includes("SECRET"));
  assert.match(text, /RPC refused the request/);
});

test("a batch the upstream refuses is answered call by call instead of a 502", async () => {
  const USDG_ = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
  const calls = [
    { jsonrpc: "2.0", id: 0, method: "eth_call", params: [{ to: USDG_, data: "0x313ce567" }, "latest"] },
    { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] },
  ];
  const out = await runRelay(calls, {
    charge: async () => null,
    one: async (m) => ({ result: m === "eth_blockNumber" ? "0x10" : "0x06" }),
    many: async () => {
      throw new Error("batch refused");
    },
  });
  assert.equal(out.status, 200);
  assert.deepEqual((out.body as { result: string }[]).map((x) => x.result), ["0x06", "0x10"]);
  const down = await runRelay(calls, { charge: async () => null, one: async () => ({ down: true }), many: async () => Promise.reject(new Error("x")) });
  assert.equal(down.status, 502);
});
