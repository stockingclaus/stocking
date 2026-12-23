import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_MOVE, fmtUsdg, plan, shapeProblem, toUnits } from "./rule";

const U = 1_000_000n;
const rule = { keepAmount: 500n * U, lowWater: 400n * U, maxMovePerDay: 5_000n * U };
const max = 2n ** 255n;

test("the order's worked example: 1,300 -> 800 into the vault; 350 -> 150 back", () => {
  assert.deepEqual(plan(rule, { wallet: 1_300n * U, usedToday: 0n, usdgAllowance: max, redeemable: 0n }).amount, 800n * U);
  const back = plan(rule, { wallet: 350n * U, usedToday: 0n, usdgAllowance: max, redeemable: 10_000n * U });
  assert.equal(back.direction, 2);
  assert.equal(back.amount, 150n * U);
});

test("inside the band, dust, used-up cap and small approvals do nothing", () => {
  assert.equal(plan(rule, { wallet: 450n * U, usedToday: 0n, usdgAllowance: max, redeemable: max }).direction, 0);
  assert.equal(plan(rule, { wallet: 500n * U + MIN_MOVE - 1n, usedToday: 0n, usdgAllowance: max, redeemable: max }).direction, 0);
  assert.equal(plan(rule, { wallet: 2_000n * U, usedToday: 4_990n * U, usdgAllowance: max, redeemable: max }).direction, 0);
  assert.equal(plan(rule, { wallet: 2_000n * U, usedToday: 0n, usdgAllowance: 10n * U, redeemable: max }).direction, 0);
  assert.equal(plan(rule, { wallet: 2_000n * U, usedToday: 0n, usdgAllowance: max, redeemable: max, retired: true }).direction, 0);
});

test("caps apply in both directions", () => {
  assert.equal(plan({ ...rule, maxMovePerDay: 300n * U }, { wallet: 1_500n * U, usedToday: 0n, usdgAllowance: max, redeemable: 0n }).amount, 300n * U);
  assert.equal(plan(rule, { wallet: 0n, usedToday: 0n, usdgAllowance: 0n, redeemable: 120n * U }).amount, 120n * U - 1n);
});

test("shape checks match the contract", () => {
  const now = 1_000;
  assert.equal(shapeProblem({ ...rule, expiry: 2_000n }, now), null);
  assert.match(shapeProblem({ ...rule, lowWater: 600n * U, expiry: 2_000n }, now) ?? "", /at or below/);
  assert.match(shapeProblem({ ...rule, lowWater: 460n * U, expiry: 2_000n }, now) ?? "", /50 USDG/);
  assert.match(shapeProblem({ ...rule, maxMovePerDay: 10n * U, expiry: 2_000n }, now) ?? "", /daily cap/);
  assert.match(shapeProblem({ ...rule, expiry: 10n }, now) ?? "", /future/);
});

test("units parse and print", () => {
  assert.equal(toUnits("500"), 500n * U);
  assert.equal(toUnits("1,300.5"), 1_300_500_000n);
  assert.equal(toUnits("0.1234567"), null);
  assert.equal(toUnits("-1"), null);
  assert.equal(fmtUsdg(1_234_567_890n), "1,234.56");
});
