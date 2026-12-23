# STOCKING

STOCKING is for people who keep USDG in a Robinhood Chain wallet and want a fixed amount ready to spend without leaving the rest idle. You sign one rule in your wallet: a keep line, a low line, a daily cap and a lending vault from a short list fixed at deploy. A contract that anyone can call then moves the excess above your keep line into that vault, with the shares minted to you, and brings USDG back up to the keep line when you spend below your low line.

Hang a stocking on your Robinhood Chain wallet. STOCKING keeps the amount you choose ready to spend and moves the rest into a lending vault you picked, by rules you signed once. One signed rule: a keep line, a low line, a daily cap and a vault from a short list fixed at deploy. Any keeper may run it; the contract alone sets the amount.

## Read this before anything else

This repository is the working code behind https://stockingclaus.xyz.

- **What runs today.** The site reads the listed USDG vaults on Robinhood Chain at one block (assets, idle USDG, free liquidity in the vault's liquidity market, share value, fees, owner, curator, gates and their delays) and reads any wallet's USDG and vault positions without a wallet connected. The "New stocking" flow (sign, exact approvals, publish, run, revoke) and the per-wallet history page are built and pass a browser run against a local fork of the chain.
- **The contract.** `StockingKeeper` is written and tested (unit, hostile, fuzz, invariant, and fork tests against the real USDG vaults) and deployed on Robinhood Chain at `0x0a951bb1e2369407cc66f16347097c169f6bd80a` (block 144,011,256), with the zero address as lister: the vault list (steakUSDG and groveUSDG) is frozen and nobody can add or retire a vault. The site counts only the rules, moves and holds that its events show; until the team's first rules run, it shows none.
- **Not a savings product.** A lending vault lends your USDG to borrowers. A share can be worth less after fees, bad debt can lower what shares are worth, and when utilisation is high a refill can wait. The contract records such a wait on chain (`RefillHeld`) instead of hiding it.
- **Planned, not built.** Permit2 approvals, several rules per wallet, notifications, more vaults (the deployed list is frozen, so only through a new contract that users opt into). Token features are Concept.
- **What nothing here claims.** No promise that funds cannot be lost, no promised payout, no promised value for $STOCKING. STOCKING is not affiliated with Morpho (whose open-source Vault V2 contracts the listed vaults use) or with any vault curator.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/new`, `/stocking/[a]`, `/vaults`, `/method`, `/evidence`, `/roadmap`, `/token`) and API routes (`/api/chain`, `/api/stocking`, `/api/proof`, `/api/health`, `/api/rpc`). |
| `src/components/` | Interface components, including the wallet dialog and the hero canvas. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (StockingKeeper address, the locked vault list, constants, powers) and `assets.ts` (brand images). |
| `src/lib/` | Chain reads, the rule logic (mirrors the contract's decision), the RPC relay with its allow list and rate limits, and the event decoder. |
| `contracts/` | `src/StockingKeeper.sol` and Foundry tests (`test/`). |
| `keeper/` | A Node script anyone can run to execute the active published rules. It sends only deposits and refills, never a hold, and backs off per wallet after a hold or a reverted transaction. |
| `scripts/` | Contract artifacts, `verify-deployment`, the explorer verification kit, local fork deploy and browser end-to-end runs. |
| `public/` | Brand images and wallet logos. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test --no-match-contract Fork
```

The fork tests read the real USDG vaults and need a Robinhood Chain RPC: `forge test --match-contract Fork --fork-url <rpc>`.

### What was checked for this snapshot

22 Dec 2026 (UTC), Node.js 25, forge 1.5.1, solc 0.8.30 (cancun, optimizer 500 runs):

- `npm run typecheck`: exit 0. `npm test`: 54 pass, 0 fail (rule logic, active-rule lookup, relay allow list, rate limits, transaction fees, error redaction, keeper logic: active rule only, no transaction for a hold, per-owner backoff, receipt outcomes).
- `next build`: 21 routes.
- `forge test --no-match-contract Fork`: 38 passed (36 unit and hostile tests including 2 fuzz tests and the replaced-rule, unpublished-rule and revoke cases, 2 invariants: the contract holds no USDG and no shares after any call, and no wallet moves more than its daily cap).
- Fork tests on a copy of mainnet state: 4 passed (deposit and refill on both listed vaults). Gas measured there (call only): deposit 701,193 (steakUSDG) and 224,127 (groveUSDG), refill 90,542 and 87,762. Deploy on a local fork: 2,227,807 gas. publish: 89,599 for a wallet's first rule, about 70,600 after that (unit gas report).
- Browser run on a local fork with an injected test wallet: 27 checks passed (sign, approve, publish, deposit, spend, one-click check, refill, history, refusal in plain words, edit the rule and confirm the replaced rule can neither run nor be published again, revoke, evidence counts).
- Keeper script on the same local fork (`scripts/keeper-e2e.mts`): 6 checks passed (sends a deposit for the active rule and reads its receipt, sends nothing when there is nothing to do, runs the replacement rule after an edit, finds no rule after revoke).
- Browser run against mainnet reads before the contract was deployed: 26 checks passed (live vault figures, one-click wallet read, writes switched off, wallet dialog with a disabled Phantom entry, add network, account menu, disconnect, mobile menu, no sideways scroll or clipped text from 360 to 1440 pixels before and after connecting).
- Mainnet: StockingKeeper deployed in transaction `0x3f4a6177fa0a8874712320cc21e2f0e0a31c3053dba36d020ef80db0057a300f` (block 144,011,256). `npm run verify-deployment` against it: all 18 checks passed (creation code sha256 `302ba64b566370eab1aa9c3d57ab017c1f46e1ae5c1e121860d4557e573a6bda`, constructor arguments, zero lister, constants, domain separator, runtime code).
- Checked again on 23 Dec 2026, on the files as published here: typecheck clean, `npm test` 54 pass, `next build` succeeds, `forge test --no-match-contract Fork` 38 passed, `npm run verify-deployment` all 18 checks passed.
- Not run yet: any rule, publish or rebalance on mainnet.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7420. With no configuration the site reads Robinhood Chain through its public RPC and keeps rate limits in memory. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` the WalletConnect option shows "Not configured on this site yet"; browser wallets still work.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| StockingKeeper | `0x0a951bb1e2369407cc66f16347097c169f6bd80a` | https://robinhoodchain.blockscout.com/address/0x0a951bb1e2369407cc66f16347097c169f6bd80a |

StockingKeeper checks a signed rule (EIP-712, or ERC-1271 for contract wallets), decides the direction and amount from the owner's balance, the rule and today's cap, and moves USDG between the owner's wallet and the owner's vault shares. Each move pays the caller a fixed 0.10 USDG from the moved amount; moves under 50 USDG do not happen. Only the owner's active rule runs: the last one published through `publish(rule, signature)`, which needs the owner's current nonce and moves it on. Publishing a new rule (an edit) therefore ends the old one, a rule that was signed but never published cannot run, and `revoke()` clears the active rule and moves the nonce on again. It has no owner, no pause, no upgrade and no fee switch, and it holds no funds after a call. The code has a lister role (propose a vault addable after 48 hours, retire a vault), and StockingKeeper was deployed with the zero address as lister: the vault list (steakUSDG and groveUSDG) is frozen and nobody can propose, add or retire a vault, ever. `lister()` on chain answers the zero address. A vault that turns bad can only be avoided by each user revoking their rule or publishing one that names the other vault.

## Verify a deployment

```
npm run verify-deployment -- --keeper 0x0a951bb1e2369407cc66f16347097c169f6bd80a --tx 0x3f4a6177fa0a8874712320cc21e2f0e0a31c3053dba36d020ef80db0057a300f
```

The script checks the chain id, that the creation transaction carries this repository's creation code (sha256 printed), that the constructor arguments are USDG, the Vault V2 factory and the two listed vaults, that the constants answer 0.10 USDG / 50 USDG / 48 hours, and that the deployed runtime equals what that creation code produces. It prints PASS or FAIL per check.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- Robinhood Chain JSON-RPC only (the configured RPC first, then public endpoints). Vault figures are read in one batch at one block, shown with that block and its time, and cached for 60 seconds. They are read data, not a promise.
- StockingKeeper events are read with `eth_getLogs` in windows from the deploy block; a cold server catches up over a few requests and says how far it has read.
- The browser reads through the site's `/api/rpc` relay (an allow list of methods and contracts, with rate limits) and falls back to the public RPC.
- Chainlink USDG/USD is read only for display. The keeper reads Chainlink ETH/USD to decide whether the tip covers gas.
- When a source does not answer, the page says "unread" or "could not be read right now"; nothing is filled in.

## Token

$STOCKING is the STOCKING token on Robinhood Chain. It launched on Pons. Contract address: `0x7045cab4127c62627db0835b535b54bcd6008ddc`, the only one, also shown on https://stockingclaus.xyz/token. It has no promised value. Token features (no keeper tip for holders, several rules per wallet) are Concept; StockingKeeper's code does not read the token.

## Deploy your own

1. Import the repository into a Next.js host (or build the `Dockerfile`, which serves on port 7420 with a health check on `/api/health`).
2. Optional environment variables (names and formats only):

| Variable | What it is for | Format |
|---|---|---|
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `ROBINHOOD_RPC_URL` | Server-side reads | https URL |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Browser fallback RPC (inlined at build) | https URL |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared store for rate limits and the event index | REST URL and token |
| `REDIS_URL` | Alternative store | `redis://` or `rediss://` URL |
| `STORE_KEY_PREFIX` | Key prefix in a shared Redis | text, default `stocking:` |
| `TRUST_PROXY_HEADERS` | Trust `x-forwarded-for` behind your own proxy | `1` |

3. After the deploy: `/` answers 200, `/api/health` returns `ok: true`, `/api/chain` returns JSON with a block number.
4. Contract: deploy `StockingKeeper(asset, vaultFactory, lister, initialVaults)` with USDG `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`, the Vault V2 factory `0x0FBad98595b0186dA120E41f77C102beb49f803c`, the zero address as lister (`0x0000000000000000000000000000000000000000`, the list is then frozen) and the vault list. Put the address, block and transaction into `src/config/contracts.ts` (`DEPLOYED`) and run `npm run verify-deployment`.
5. Keeper: `npm run keeper -- --dry-run --once` reads and reports; to send, set `STOCKING_KEEPER_KEY_PATH` to a file holding the sender key (chmod 600). Optional: `STOCKING_RPC_URL`, `STOCKING_KEEPER_ADDRESS`, `STOCKING_FROM_BLOCK`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the keeper script, the API routes and transaction building are in scope; wallets, RPC providers, explorers, the vaults themselves and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Self-hosted fonts (Quicksand, Instrument Serif, Young Serif) are under the SIL Open Font License, with the license text next to each font in `src/fonts/`. Wallet logos in `public/wallets/` belong to their projects and are used only to identify the wallet. The STOCKING name, logo and artwork belong to the project and are not licensed for reuse as a brand.
