// Local end-to-end only. Needs anvil forking Robinhood Chain on 127.0.0.1:7421 (chain id 4663).
//  1. deploys StockingKeeper against the real USDG and vaults (scripts/deploy-anvil.mjs);
//  2. gives the test wallet (anvil dev account 4) 1,300 USDG, moved from an address that holds USDG on mainnet (impersonated on
//     the local fork only), and 10 ETH for gas;
//  3. prints JSON for e2e-browser.mjs.
//   npx tsx scripts/e2e-setup.mts > e2e.json
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createPublicClient, encodeFunctionData, http, parseAbi } from "viem";

const url = "http://127.0.0.1:7421";
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const pub = createPublicClient({ chain, transport: http(url) });
if ((await pub.getChainId()) !== 4663) throw new Error("expected chain id 4663");
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const HOLDER = "0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010"; // the lending core, which holds USDG on mainnet
const WALLET = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";
const ERC20 = parseAbi(["function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const rpc = (method: string, params: unknown[]) => pub.request({ method: method as never, params: params as never });

const d = JSON.parse(execFileSync("node", [fileURLToPath(new URL("./deploy-anvil.mjs", import.meta.url)), url], { encoding: "utf8" }).trim().split("\n").pop()!);
await rpc("anvil_setBalance", [WALLET, "0x8ac7230489e80000"]);
await rpc("anvil_setBalance", [HOLDER, "0x8ac7230489e80000"]);
await rpc("anvil_impersonateAccount", [HOLDER]);
const before = (await pub.readContract({ address: USDG, abi: ERC20, functionName: "balanceOf", args: [WALLET] })) as bigint;
const want = 1_300_000_000n;
if (before < want) {
  const tx = (await rpc("eth_sendTransaction", [{ from: HOLDER, to: USDG, data: encodeFunctionData({ abi: ERC20, functionName: "transfer", args: [WALLET, want - before] }) }])) as `0x${string}`;
  const r = await pub.waitForTransactionReceipt({ hash: tx });
  if (r.status !== "success") throw new Error("funding failed");
}
await rpc("anvil_stopImpersonatingAccount", [HOLDER]);
const after = (await pub.readContract({ address: USDG, abi: ERC20, functionName: "balanceOf", args: [WALLET] })) as bigint;
console.log(JSON.stringify({ ...d, wallet: WALLET, usdg: after.toString() }));
