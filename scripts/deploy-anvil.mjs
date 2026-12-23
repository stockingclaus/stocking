#!/usr/bin/env node
// Local chain only: on an anvil node forking Robinhood Chain (anvil --chain-id 4663 --fork-url …), deploys StockingKeeper with the
// real USDG, the real Vault V2 factory and the two listed vaults, lister = anvil's public dev account 0. Prints JSON
// (address, tx, block, gas). Refuses any RPC that is not on localhost.
//   node scripts/deploy-anvil.mjs http://127.0.0.1:7421
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const url = process.argv[2] ?? "http://127.0.0.1:7421";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
const KEY0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // printed by anvil itself
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const account = privateKeyToAccount(KEY0);
const pub = createPublicClient({ chain, transport: http(url) });
const wallet = createWalletClient({ chain, transport: http(url), account });
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/keeper-abi.json", import.meta.url)));
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const FACTORY = "0x0FBad98595b0186dA120E41f77C102beb49f803c";
const VAULTS = ["0xBeEff033F34C046626B8D0A041844C5d1A5409dd", "0xBEEff039907422219Fb367e525954DDC092854d9"];

const hash = await wallet.deployContract({ abi, bytecode: art.StockingKeeper, args: [USDG, FACTORY, account.address, VAULTS] });
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error("deploy failed");
console.log(JSON.stringify({ keeper: r.contractAddress.toLowerCase(), deployTx: hash, deployBlock: Number(r.blockNumber), deployGas: Number(r.gasUsed), lister: account.address }));
