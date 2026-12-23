import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPLOYED, POWERS, keeperLive, listFrozen, listerText } from "@/config/contracts";

test("before deploy the lister sentence is in the future tense", () => {
  const t = listerText(false, "");
  assert.match(t, /will be deployed with the zero address/);
  assert.doesNotMatch(t, /\bis deployed\b|\bwas deployed\b/);
});

test("after deploy the sentence follows the recorded lister", () => {
  assert.match(listerText(true, "0x" + "0".repeat(40)), /was deployed with the zero address as lister/);
  const other = "0x" + "a".repeat(40);
  const t = listerText(true, other);
  assert.match(t, new RegExp(other));
  assert.doesNotMatch(t, /frozen/);
  assert.match(listerText(true, ""), /not recorded/);
});

test("the recorded deployment is live with the zero lister, so the vault list reads as frozen", () => {
  assert.match(DEPLOYED.keeper, /^0x[0-9a-f]{40}$/);
  assert.match(DEPLOYED.deployTx, /^0x[0-9a-f]{64}$/);
  assert.ok(DEPLOYED.deployBlock > 0);
  assert.equal(keeperLive(), true);
  assert.equal(listFrozen(), true);
  assert.match(POWERS.join(" "), /was deployed with the zero address as lister/);
  assert.doesNotMatch(POWERS.join(" "), /will be deployed/);
});
