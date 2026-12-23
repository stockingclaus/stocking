import { test } from "node:test";
import assert from "node:assert/strict";
import { currentRule, type KeeperEvent } from "./events";

const H = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const pub = (owner: string, block: number, keep: string, expiry = 999): KeeperEvent => ({
  kind: "published",
  block,
  tx: `0x${block}`,
  owner,
  ruleHash: H(block),
  signature: "0x",
  rule: { owner, asset: "0x", vault: "0x", keepAmount: keep, lowWater: "0", maxMovePerDay: "0", expiry: String(expiry), nonce: "0" },
});

test("the active rule is the one whose hash is on chain, not simply the newest in the index", () => {
  const ev = [pub("0xa", 1, "500"), pub("0xa", 2, "440")];
  assert.equal(currentRule(ev, "0xA", H(2), 10)?.rule.keepAmount, "440");
  // the chain still points at the first rule (the second was seen in a log the chain later dropped)
  assert.equal(currentRule(ev, "0xa", H(1), 10)?.rule.keepAmount, "500");
});

test("revoked (zero hash), unknown and expired rules give no active rule", () => {
  const ev = [pub("0xa", 1, "500"), pub("0xb", 2, "500", 5)];
  assert.equal(currentRule(ev, "0xa", H(0), 10), null);
  assert.equal(currentRule(ev, "0xa", null, 10), null);
  assert.equal(currentRule(ev, "0xa", H(7), 10), null);
  assert.equal(currentRule(ev, "0xb", H(2), 10), null);
});
