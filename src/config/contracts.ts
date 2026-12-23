import { isAddress } from "@/config/brand";

/*
 * StockingKeeper on Robinhood Chain. The address, deploy block and deploy transaction live here (one place); every page,
 * /api/proof and llms.txt read them. Until the address is set, pages say "not deployed yet" and every write stays disabled.
 * Vault reads (balances, liquidity, share price) work without the keeper.
 *
 * Constructor parameters as deployed (reasons in README.md, section Contracts):
 *   asset          USDG                0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168
 *   vaultFactory   Vault V2 factory    0x0FBad98595b0186dA120E41f77C102beb49f803c
 *   lister         0x0000000000000000000000000000000000000000: the vault list is frozen at deploy
 *   initialVaults  [steakUSDG 0xBeEff033F34C046626B8D0A041844C5d1A5409dd, groveUSDG 0xBEEff039907422219Fb367e525954DDC092854d9]
 */
export const DEPLOYED = {
  keeper: "0x0a951bb1e2369407cc66f16347097c169f6bd80a" as string,
  deployBlock: 144011256,
  deployTx: "0x3f4a6177fa0a8874712320cc21e2f0e0a31c3053dba36d020ef80db0057a300f" as string,
  lister: "0x0000000000000000000000000000000000000000" as string,
};

/** Facts read from the chain on 22 Dec 2026. */
export const CHAIN_FACTS = {
  usdg: "0x5fc5360d0400a0fd4f2af552add042d716f1d168",
  usdgDecimals: 6,
  vaultFactory: "0x0fbad98595b0186da120e41f77c102beb49f803c",
  morphoBlue: "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010",
  permit2: "0x000000000022d473030f116ddee9f6b43ac78ba3",
  feedUsdgUsd: "0x61b7e5650328764b076a108eff5fa7282a1b9ad2",
  feedEthUsd: "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9",
  readOn: "22 Dec 2026, block 143,810,146",
} as const;

export type VaultEntry = {
  address: `0x${string}`;
  /** Name as the vault itself reports it (name()), read on chain. */
  name: string;
  symbol: string;
  /** Market the vault's liquidity adapter supplies to, when it has one (read on chain). */
  liquidityMarket: `0x${string}` | null;
  note: string;
};

/** The list passed to the constructor. Deployed with lister = address(0): frozen, nobody can add or retire a vault. */
export const VAULTS: VaultEntry[] = [
  {
    address: "0xbeeff033f34c046626b8d0a041844c5d1a5409dd",
    name: "Steakhouse USDG",
    symbol: "steakUSDG",
    liquidityMarket: "0xc845da65a020ddca5f132efa8fea79676d8edfdea504226a4c01e7a9e34cddd6",
    note: "The largest USDG vault on Robinhood Chain at review time. Most of its USDG is lent out across many markets; what can leave at once is the idle USDG plus what its liquidity market has free.",
  },
  {
    address: "0xbeeff039907422219fb367e525954ddc092854d9",
    name: "Grove x Steakhouse USDG",
    symbol: "groveUSDG",
    liquidityMarket: null,
    note: "A smaller USDG vault. At review time all of its USDG sat idle in the vault (nothing lent out); its curator can allocate it later within caps.",
  },
];

export const PARAMS = {
  tipUsdg: 0.1,
  tipUnits: 100_000n,
  minMoveUsdg: 50,
  minMoveUnits: 50_000_000n,
  listDelayHours: 48,
  maxVaults: 16,
} as const;

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const localKeeper = LOCAL_RPC ? (process.env.NEXT_PUBLIC_STOCKING_LOCAL_KEEPER ?? "") : "";

export const CONTRACTS = {
  keeper: (isAddress(localKeeper) ? localKeeper : DEPLOYED.keeper).toLowerCase() as `0x${string}` | "",
  deployBlock: isAddress(localKeeper) ? Number(process.env.NEXT_PUBLIC_STOCKING_LOCAL_BLOCK ?? 0) : DEPLOYED.deployBlock,
};

export const keeperLive = () => isAddress(CONTRACTS.keeper);

const ZERO_ADDRESS = /^0x0{40}$/i;

/**
 * The lister sentence, in the tense the deployment allows: future until StockingKeeper is deployed, then read from
 * DEPLOYED.lister (the value the owner copies from the deploy transaction and checks with lister() on chain).
 */
export function listerText(deployed: boolean, lister: string): string {
  if (!deployed) return "StockingKeeper will be deployed with the zero address as its lister, so the vault list will be frozen at deploy: nobody will be able to propose, add or retire a vault. A vault that turns bad can only be avoided by each user revoking their rule or publishing one that names the other vault.";
  if (ZERO_ADDRESS.test(lister)) return "Nobody holds the lister role: StockingKeeper was deployed with the zero address as lister, so the vault list is frozen. Nobody can propose, add or retire a vault, ever. A vault that turns bad can only be avoided by each user revoking their rule or publishing one that names the other vault.";
  if (isAddress(lister)) return `StockingKeeper was deployed with ${lister} as lister: that address can propose a vault (added after a public ${PARAMS.listDelayHours}-hour wait) and retire one.`;
  return "The lister set at deploy is not recorded on this site yet; read lister() on StockingKeeper in the explorer.";
}

/** True when the deployed lister is known to be the zero address (the vault list is frozen). */
export const listFrozen = () => keeperLive() && ZERO_ADDRESS.test(DEPLOYED.lister);

/** What each role can do, exactly as the contract enforces it. Used on /method, /evidence, /api/proof and llms.txt. */
export const POWERS: string[] = [
  "You (the owner of a rule) sign one EIP-712 rule: vault, keep line, low line, daily cap, expiry. You choose how much USDG the contract may pull (an exact approval) and whether it may redeem your vault shares (a share approval). Only the last rule you published can run (publishing a new one ends the old one); calling revoke() kills every rule you signed; setting either approval to zero stops that direction at once.",
  "Anyone (a keeper) can call rebalance with your signed rule. The contract decides the direction and the amount from your wallet balance, your rule and the day's cap. A keeper cannot pick the amount, the vault or the recipient. Each move that moves funds pays the caller a fixed 0.10 USDG from the moved amount.",
  listerText(keeperLive(), DEPLOYED.lister),
  "StockingKeeper has no owner, no pause, no upgrade and no fee switch. The tip (0.10 USDG) and the minimum move (50 USDG) are constants in the code.",
  "The vault's own roles (owner, curator, allocators) act on the vault, not on STOCKING: they decide where the USDG is lent and can set fees within the vault's caps. /vaults shows who they are and what the chain says about their delays.",
  "USDG's issuer can pause the token or freeze an address. Then no rebalance moves anything for that wallet.",
];

/** Team transactions shown on /evidence once they exist: hash + what it proves. Gas is read from each receipt, never typed. */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [];

/** The team's own published rule used for the one-click check ("Would this stocking rebalance now?"). Set after deploy. */
export const TEAM_RULE_OWNER = "" as string;

/**
 * Real Robinhood Chain wallets the home gauge can open with until TEAM_RULE_OWNER exists: externally owned addresses that
 * received USDG in the blocks before 143,890,894 (22 Dec 2026), picked from the chain's own Transfer logs. They are not ours
 * and have no STOCKING rule; their balance is read live every time, so it may have changed since.
 */
export const SAMPLE_WALLETS: `0x${string}`[] = [
  "0x8887953942f2b38c62176c61f903e8c6b8626b2e",
  "0xc114046eb096ac4da2fbf932a83b75b574b49aa6",
  "0x0b5748af9a52e09cd7bb2d66b2318b3b22c21295",
];
