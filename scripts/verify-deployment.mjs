#!/usr/bin/env node
// Checks a StockingKeeper deployment against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --keeper 0x… --tx 0x… [--lister 0x…]
// 1. chain id is 4663;
// 2. the creation transaction's input is this repository's compiled StockingKeeper creation code (src/lib/contracts/bytecode.json,
//    sha256 printed) followed by constructor arguments, and its receipt created exactly --keeper;
// 3. the arguments are the mainnet USDG, the Vault V2 factory and the two listed vaults (and the zero address as lister, or --lister when given), and the
//    contract's own getters answer the same, including the fixed tip, minimum move and 48-hour wait;
// 4. the deployed runtime code equals what this creation code produces (eth_call of the same creation input at the latest block).
// RPC: VERIFY_RPC_URL if set (any URL), otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS.
// Exit code 0 only when every check passes.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeAbiParameters, decodeFunctionResult, encodeAbiParameters, encodeFunctionData, getContractAddress, keccak256, toHex } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error("RPC refused the request");
      return r.result;
    }
  : rhRpc;
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/keeper-abi.json", import.meta.url)));
const WANT = {
  usdg: "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
  factory: "0x0fbad98595b0186da120e41f77c102beb49f803c",
  vaults: ["0xbeeff033f34c046626b8d0a041844c5d1a5409dd", "0xbeeff039907422219fb367e525954ddc092854d9"],
  tip: 100_000n,
  minMove: 50_000_000n,
  delay: 172_800n,
};

const keeper = (args.keeper ?? "").toLowerCase();
const txh = (args.tx ?? "").toLowerCase();
if (!/^0x[0-9a-f]{40}$/.test(keeper) || !/^0x[0-9a-f]{64}$/.test(txh)) {
  console.error("usage: node scripts/verify-deployment.mjs --keeper 0x… --tx 0x… [--lister 0x…]");
  process.exit(2);
}
let fails = 0;
const check = (name, cond, detail = "") => {
  if (!cond) fails++;
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
};
const read = async (fn) => decodeFunctionResult({ abi, functionName: fn, data: await rpc("eth_call", [{ to: keeper, data: encodeFunctionData({ abi, functionName: fn }) }, "latest"]) });

const creation = art.StockingKeeper.toLowerCase();
console.log(`creation code sha256 ${createHash("sha256").update(Buffer.from(creation.slice(2), "hex")).digest("hex")} (expected ${art.creationSha256})`);
check("chain id is 4663", Number(BigInt(await rpc("eth_chainId", []))) === 4663);
const tx = await rpc("eth_getTransactionByHash", [txh]);
const rc = await rpc("eth_getTransactionReceipt", [txh]);
check("creation transaction found and succeeded", Boolean(tx && rc && rc.status === "0x1"));
check("it created exactly --keeper", rc?.contractAddress?.toLowerCase() === keeper, rc?.contractAddress ?? "none");
const input = (tx?.input ?? "").toLowerCase();
check("its input starts with this repository's creation code", input.startsWith(creation));
let decoded = null;
try {
  decoded = decodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "address" }, { type: "address[]" }], `0x${input.slice(creation.length)}`);
} catch {
  // reported below
}
check("constructor arguments decode", Boolean(decoded));
if (decoded) {
  const [asset, factory, lister, vaults] = decoded;
  check("asset argument is USDG", asset.toLowerCase() === WANT.usdg, asset);
  check("vaultFactory argument is the Vault V2 factory", factory.toLowerCase() === WANT.factory, factory);
  check("initial vaults are the two listed vaults", vaults.map((v) => v.toLowerCase()).join() === WANT.vaults.join(), vaults.join(","));
  // Deployed with lister = address(0), so the vault list is frozen. --lister overrides on purpose.
  const wantLister = (args.lister ?? "0x0000000000000000000000000000000000000000").toLowerCase();
  check(args.lister ? "lister argument is --lister" : "lister argument is the zero address (vault list frozen)", lister.toLowerCase() === wantLister, lister);
  check("asset() answers USDG", (await read("asset")).toLowerCase() === WANT.usdg);
  check("vaultFactory() answers the factory", (await read("vaultFactory")).toLowerCase() === WANT.factory);
  check("vaults() answers the two vaults", (await read("vaults")).map((v) => v.toLowerCase()).join() === WANT.vaults.join());
  check("TIP() is 0.10 USDG", (await read("TIP")) === WANT.tip);
  check("MIN_MOVE() is 50 USDG", (await read("MIN_MOVE")) === WANT.minMove);
  check("LIST_DELAY() is 48 hours", (await read("LIST_DELAY")) === WANT.delay);
  const l = (await read("lister")).toLowerCase();
  check("lister() answers the argument (or zero once renounced)", l === lister.toLowerCase() || /^0x0{40}$/.test(l), l);
}
// The runtime carries one address-dependent immutable: the EIP-712 domain separator (it includes the contract's own address).
// The creation input is replayed with eth_call from the deployer, whose next contract address is known, and that one value is
// swapped for the deployed contract's before the byte-for-byte comparison.
const domain = (addr) =>
  keccak256(
    encodeAbiParameters(
      [{ type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint256" }, { type: "address" }],
      [keccak256(toHex("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")), keccak256(toHex("StockingKeeper")), keccak256(toHex("1")), 4663n, addr],
    ),
  ).slice(2);
const code = (await rpc("eth_getCode", [keeper, "latest"])).toLowerCase();
const from = tx?.from ?? "0x0000000000000000000000000000000000000000";
const nonce = BigInt(await rpc("eth_getTransactionCount", [from, "latest"]));
const replayAt = getContractAddress({ from, nonce });
const replayed = (await rpc("eth_call", [{ from, data: input }, "latest"])).toLowerCase();
check("domainSeparator() is the one for this address on chain 4663", (await read("domainSeparator")).slice(2).toLowerCase() === domain(keeper));
const expected = replayed.split(domain(replayAt)).join(domain(keeper));
check("deployed runtime equals what this creation input produces (domain separator swapped for the deployed address)", code.length > 2 && code === expected, `${(code.length - 2) / 2} bytes`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
process.exit(fails ? 1 : 0);
