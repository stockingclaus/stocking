import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKOFF_BASE_SEC, BACKOFF_MAX_SEC, PENDING_GIVE_UP_SEC, backOff, canTry, current, latestPerOwner, markSent, outcomeOf, parseArgs, settle, shouldSend, worthIt, type Backoff } from "./lib.mts";
import type { KeeperEvent } from "../src/lib/events.ts";

const H = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const pub = (owner: string, nonce: number, expiry: number, block: number): KeeperEvent => ({
  kind: "published",
  block,
  tx: `0x${block}`,
  owner,
  ruleHash: H(block),
  signature: "0x",
  rule: { owner, asset: "0x", vault: "0x", keepAmount: "500000000", lowWater: "400000000", maxMovePerDay: "2000000000", expiry: String(expiry), nonce: String(nonce) },
});

test("the newest published rule per owner wins", () => {
  const m = latestPerOwner([pub("0xa", 0, 999, 1), pub("0xb", 0, 999, 2), pub("0xa", 1, 999, 3)]);
  assert.equal(m.size, 2);
  assert.equal(m.get("0xa")!.rule.nonce, "1");
});

test("only the rule whose hash is publishedRule on chain runs; revoked, replaced and expired ones are dropped", () => {
  const m = latestPerOwner([pub("0xa", 0, 999, 1), pub("0xb", 0, 100, 2), pub("0xc", 2, 999, 3), pub("0xd", 0, 999, 4)]);
  const active = new Map([
    ["0xa", H(1)], // active
    ["0xb", H(2)], // active but expired
    ["0xc", H(0)], // revoked: zero hash
    ["0xd", H(99)], // the chain holds a different (newer) rule than the index has seen
  ]);
  assert.deepEqual(current(m, active, 500).map((r) => r.owner), ["0xa"]);
});

test("a transaction is sent only for a deposit or a refill, never for a hold or nothing", () => {
  assert.equal(shouldSend(0), false);
  assert.equal(shouldSend(1), true);
  assert.equal(shouldSend(2), true);
  assert.equal(shouldSend(3), false);
});

test("backoff after a hold doubles and is capped; a move clears it", () => {
  const b: Backoff = new Map();
  assert.equal(canTry(b, "0xa", 0), true);
  assert.equal(backOff(b, "0xa", 1000).until, 1000 + BACKOFF_BASE_SEC);
  assert.equal(canTry(b, "0xa", 1000 + BACKOFF_BASE_SEC - 1), false);
  assert.equal(canTry(b, "0xa", 1000 + BACKOFF_BASE_SEC), true);
  assert.equal(canTry(b, "0xb", 1000), true, "other owners are not affected");
  assert.equal(backOff(b, "0xa", 2000).until, 2000 + 2 * BACKOFF_BASE_SEC);
  for (let i = 0; i < 20; i++) backOff(b, "0xa", 3000);
  assert.equal(b.get("0xa")!.until, 3000 + BACKOFF_MAX_SEC);
  settle(b, "0xa", "moved", 4000);
  assert.equal(canTry(b, "0xa", 4000), true);
});

test("an owner with a sent transaction is not retried until the receipt is read", () => {
  const b: Backoff = new Map();
  markSent(b, "0xa", "0xh", 100);
  assert.equal(canTry(b, "0xa", 100_000), false, "pending blocks retries however long it waits");
  settle(b, "0xa", outcomeOf(null, "0xheld", 100, 200), 200);
  assert.equal(canTry(b, "0xa", 100_000), false, "still pending");
  settle(b, "0xa", outcomeOf({ status: "0x0", logs: [] }, "0xheld", 100, 300), 300);
  assert.equal(canTry(b, "0xa", 301), false, "a reverted transaction backs off");
  assert.equal(canTry(b, "0xa", 300 + BACKOFF_BASE_SEC), true);
});

test("receipt outcomes: reverted, held (RefillHeld log), moved, lost", () => {
  const held = "0xHELD";
  assert.equal(outcomeOf({ status: "0x0", logs: [] }, held, 0, 1), "reverted");
  assert.equal(outcomeOf({ status: "0x1", logs: [{ topics: ["0xheld", "0x1"] }] }, held, 0, 1), "held");
  assert.equal(outcomeOf({ status: "0x1", logs: [{ topics: ["0xother"] }] }, held, 0, 1), "moved");
  assert.equal(outcomeOf(null, held, 0, PENDING_GIVE_UP_SEC - 1), "pending");
  assert.equal(outcomeOf(null, held, 0, PENDING_GIVE_UP_SEC), "lost");
  const b: Backoff = new Map();
  markSent(b, "0xa", "0xh", 0);
  settle(b, "0xa", "held", 10);
  assert.equal(canTry(b, "0xa", 11), false, "a hold that happened on chain backs off too");
});

test("the tip must cover gas with margin; no price means no send", () => {
  // 700k gas at 0.02 gwei = 1.4e-5 ETH; at $3,000 that is $0.042, x1.5 = $0.063 < $0.10
  assert.equal(worthIt(700_000n, 20_000_000n, 3000_00000000n).ok, true);
  // at 0.1 gwei it is $0.21: not worth it
  assert.equal(worthIt(700_000n, 100_000_000n, 3000_00000000n).ok, false);
  assert.equal(worthIt(700_000n, 20_000_000n, null).ok, false);
});

test("flags", () => {
  assert.deepEqual(parseArgs(["--dry-run", "--once"]), { dryRun: true, once: true, interval: 300, margin: 1.5 });
  assert.equal(parseArgs(["--interval=5"]).interval, 30);
});
