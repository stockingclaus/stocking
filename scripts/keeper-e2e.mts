// Local end-to-end of the keeper script against anvil (after e2e-setup.mts), reverted at the end.
//  1. the test wallet approves, signs and publishes rule A (keep 500): the keeper sends one deposit and reads a good receipt;
//  2. the wallet publishes rule B (keep 1,000) to replace A: the keeper skips A (not the active hash) and runs B (a refill);
//  3. the wallet revokes: the keeper finds no active rule.
//   npx tsx scripts/keeper-e2e.mts e2e.json <key-file>
// The key file must hold a local anvil dev key (never a real one); the keeper reads it through STOCKING_KEEPER_KEY_PATH.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, encodeFunctionData, http, parseAbi, type Abi } from "viem";
import keeperAbi from "../src/lib/contracts/keeper-abi.json" with { type: "json" };
import { typedData, type Rule } from "../src/lib/rule.ts";

const url = "http://127.0.0.1:7421";
const E = JSON.parse(readFileSync(process.argv[2], "utf8")) as { keeper: `0x${string}`; deployBlock: number; wallet: `0x${string}` };
const keyFile = process.argv[3];
const ABI = keeperAbi as Abi;
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const STEAK = "0xBeEff033F34C046626B8D0A041844C5d1A5409dd";
const ERC20 = parseAbi(["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const pub = createPublicClient({ chain, transport: http(url) });
const rpc = (method: string, params: unknown[] = []) => pub.request({ method: method as never, params: params as never }) as Promise<unknown>;

let fails = 0;
const ok = (name: string, cond: boolean, detail = "") => {
  if (!cond) fails++;
  console.log(cond ? "PASS" : "FAIL", name, detail);
};
const send = async (to: string, data: `0x${string}`) => {
  const hash = (await rpc("eth_sendTransaction", [{ from: E.wallet, to, data }])) as `0x${string}`;
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`tx to ${to} reverted`);
};
const usdgOf = async (a: string) => (await pub.readContract({ address: USDG, abi: ERC20, functionName: "balanceOf", args: [a as `0x${string}`] })) as bigint;
const keeperRun = () =>
  execFileSync("npx", ["tsx", fileURLToPath(new URL("../keeper/keeper.mts", import.meta.url)), "--once", "--margin=0"], {
    encoding: "utf8",
    env: { ...process.env, STOCKING_RPC_URL: url, STOCKING_KEEPER_ADDRESS: E.keeper, STOCKING_FROM_BLOCK: String(E.deployBlock), STOCKING_KEEPER_KEY_PATH: keyFile },
  });
const publishRule = async (keep: bigint, low: bigint) => {
  const nonce = (await pub.readContract({ address: E.keeper, abi: ABI, functionName: "nonces", args: [E.wallet] })) as bigint;
  const block = await pub.getBlock();
  const rule: Rule = { owner: E.wallet, asset: USDG, vault: STEAK, keepAmount: keep, lowWater: low, maxMovePerDay: 5_000_000_000n, expiry: block.timestamp + 86_400n, nonce };
  const signature = (await rpc("eth_signTypedData_v4", [E.wallet, JSON.stringify(typedData(rule, E.keeper, 4663))])) as `0x${string}`;
  await send(E.keeper, encodeFunctionData({ abi: ABI, functionName: "publish", args: [rule, signature] }));
  return rule;
};

const snapshot = await rpc("evm_snapshot");
try {
  await send(USDG, encodeFunctionData({ abi: ERC20, functionName: "approve", args: [E.keeper, 5_000_000_000n] }));
  await send(STEAK, encodeFunctionData({ abi: ERC20, functionName: "approve", args: [E.keeper, 10n ** 30n] }));
  await publishRule(500_000_000n, 400_000_000n);
  let out = keeperRun();
  ok("keeper sends the deposit for the active rule and reads a good receipt", /sent 0x/.test(out) && / moved/.test(out), out.split("\n").filter((l) => /owner|sent|moved|held|revert/.test(l)).join(" | "));
  ok("wallet is at the keep line after the keeper's deposit", (await usdgOf(E.wallet)) === 500_000_000n, String(await usdgOf(E.wallet)));
  out = keeperRun();
  ok("next round: nothing to do, nothing sent", !/sent 0x/.test(out), out.split("\n").filter((l) => /0x15d3/i.test(l)).join(" | "));
  await publishRule(1_000_000_000n, 900_000_000n);
  out = keeperRun();
  ok("after the replacement the keeper runs the new rule (refill toward 1,000)", /would refill/.test(out) && / moved/.test(out), out.split("\n").filter((l) => /0x15d3/i.test(l)).join(" | "));
  ok("wallet refilled by the new rule, not held at the old keep line", (await usdgOf(E.wallet)) === 999_900_000n, String(await usdgOf(E.wallet)));
  await send(E.keeper, encodeFunctionData({ abi: ABI, functionName: "revoke", args: [] }));
  out = keeperRun();
  ok("after revoke the keeper has no active rule", /0 current/.test(out), out.split("\n").filter((l) => /current/.test(l)).join(" | "));
} finally {
  await rpc("evm_revert", [snapshot]);
}
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
