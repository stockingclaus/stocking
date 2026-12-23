import { test } from "node:test";
import assert from "node:assert/strict";
import { U, afterBalance, clampLine, frac, niceCeil, scaleMax, short, stepFor } from "./gauge";
import { MIN_MOVE, plan } from "./rule";

test("niceCeil rounds up to 1, 2, 2.5 or 5 times a power of ten", () => {
  assert.equal(niceCeil(1_300n * U), 2_000n * U);
  assert.equal(niceCeil(2_100n * U), 2_500n * U);
  assert.equal(niceCeil(2_600n * U), 5_000n * U);
  assert.equal(niceCeil(5_000n * U), 5_000n * U);
  assert.equal(niceCeil(5_001n * U), 10_000n * U);
  assert.equal(niceCeil(1n), 1n * U);
});

test("the scale leaves headroom and never drops below 1,000 USDG", () => {
  assert.equal(scaleMax(0n, 500n * U, 400n * U), 1_000n * U);
  assert.equal(scaleMax(1_578n * U, 500n * U, 400n * U), 2_500n * U); // 1,578 x 1.3 = 2,051
  assert.ok(scaleMax(80_000_000n * U, 500n * U, 0n) >= 80_000_000n * U);
});

test("the step is about 1/200 of the scale", () => {
  assert.equal(stepFor(1_000n * U), 5n * U);
  assert.equal(stepFor(2_500n * U), 25n * U);
  assert.equal(stepFor(100n * U), 1n * U);
});

test("the keep line stays 50 USDG over the low line, the low line 50 under the keep line", () => {
  const max = 2_000n * U;
  const step = 10n * U;
  assert.equal(clampLine("keep", 420n * U, 400n * U, max, step), 400n * U + MIN_MOVE);
  assert.equal(clampLine("low", 480n * U, 500n * U, max, step), 500n * U - MIN_MOVE);
  assert.equal(clampLine("keep", 9_999n * U, 400n * U, max, step), max);
  assert.equal(clampLine("low", -5n * U, 500n * U, max, step), 0n);
  assert.equal(clampLine("keep", 734n * U, 400n * U, max, step), 730n * U);
});

test("after a deposit the wallet sits at the keep line; after a refill at the keep line minus the tip", () => {
  const rule = { keepAmount: 500n * U, lowWater: 400n * U, maxMovePerDay: 2_000n * U };
  const big = 2n ** 255n;
  const dep = plan(rule, { wallet: 1_300n * U, usedToday: 0n, usdgAllowance: big, redeemable: 0n });
  assert.equal(afterBalance(1_300n * U, dep), 500n * U);
  const ref = plan(rule, { wallet: 350n * U, usedToday: 0n, usdgAllowance: big, redeemable: 10_000n * U });
  assert.equal(afterBalance(350n * U, ref), 500n * U - 100_000n);
  const none = plan(rule, { wallet: 450n * U, usedToday: 0n, usdgAllowance: big, redeemable: 0n });
  assert.equal(afterBalance(450n * U, none), 450n * U);
});

test("frac is clamped and short labels read like a scale", () => {
  assert.equal(frac(3_000n * U, 2_000n * U), 1);
  assert.equal(frac(500n * U, 2_000n * U), 0.25);
  assert.equal(short(750n * U), "750");
  assert.equal(short(1_500n * U), "1.5k");
  assert.equal(short(2_500_000n * U), "2.5M");
});
