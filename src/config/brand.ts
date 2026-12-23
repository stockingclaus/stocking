// Single place to change project identity. Everything on the site reads from here.
// To publish the real token contract address, replace the value of CA below. The header pill, the footer, the token page
// and every explorer link derive from it. Anything that is not a 0x + 40 hex address is treated as "not launched yet".

/** Contract address of $STOCKING on Robinhood Chain. "TBA" until the token exists: anything that is not 0x + 40 hex reads as not launched. */
const CA: string = "0x7045cab4127c62627db0835b535b54bcd6008ddc";

/**
 * True once the domain serves this site. While false, pages carry noindex.
 */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "STOCKING";
/** Short name for the nav and tight spaces. */
const SHORT = "STOCKING";
const SLUG = "stocking";
/** Shown upper case everywhere. The only place the ticker is written. */
const TICKER = "STOCKING";
const DOMAIN = "stockingclaus.xyz";
/** X account of the project (without @). Empty hides the X links, twitter:site and sameAs. */
const X_HANDLE: string = "stockingclaus_";
/** Public Telegram group of the project (the part after t.me/). Empty hides its links and the sameAs entry. */
const TELEGRAM: string = "stockingclaus";

export const BRAND = {
  name: NAME,
  short: SHORT,
  slug: SLUG,
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  /** Token name, shown with the brand spelling. */
  tokenName: "STOCKING",
  slogan:
    "Hang a stocking on your Robinhood Chain wallet. STOCKING keeps the amount you choose ready to spend and moves the rest into a lending vault you picked, by rules you signed once.",
  tagline: "One signed rule: a keep line, a low line, a daily cap and a vault from a short list fixed at deploy. Any keeper may run it; the contract alone sets the amount.",
  category: "Signed keep-and-stock rule for USDG",
  chainName: "Robinhood Chain",
  description: `${NAME} keeps the USDG amount you choose in your Robinhood Chain wallet and moves the rest into an existing lending vault you picked, following one EIP-712 rule you signed. Anyone can run the rebalance; the StockingKeeper contract only does what the rule allows and never holds a balance. Not a savings product: vaults can hold withdrawals when utilisation is high, and a share can be worth less after fees.`,
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  telegram: TELEGRAM ? `https://t.me/${TELEGRAM}` : "",
  /** Public source repository (footer link, sameAs, llms.txt source line). An empty value hides all of them. */
  github: "https://github.com/stockingclaus/stocking" as string,
  ca: CA,
} as const;

/** True once BRAND.github points at an actual repository (owner/name), not empty or the bare host. */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Public endpoints are the default. An operator can point the site at a private RPC with ROBINHOOD_RPC_URL
// (server) / NEXT_PUBLIC_ROBINHOOD_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.mainnet.chain.robinhood.com";

export const CHAIN = {
  id: 4663,
  hex: "0x1237",
  name: "Robinhood Chain",
  nativeSymbol: "ETH",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC,
  /** Second public endpoint, used for reads only when the first one fails. */
  fallbackRpc: "https://robinhood-rpc.publicnode.com",
  /** Third read endpoint for server code (some networks intercept the official host). */
  spareRpc: "https://robinhood.drpc.org",
  explorer: "https://robinhoodchain.blockscout.com",
} as const;

/** wallet_addEthereumChain parameters, used when the wallet does not know the chain yet (error 4902). */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: "Ether", symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

/** RPC for server code: the private endpoint when set, else the public one. */
export function serverRpc() {
  return process.env.ROBINHOOD_RPC_URL || process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC;
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
  get explorerUrl() {
    return isAddress(BRAND.ca) ? explorerToken(BRAND.ca) : null;
  },
};

export function explorerAddress(address: string) {
  return `${CHAIN.explorer}/address/${address}`;
}
export function explorerToken(address: string) {
  return `${CHAIN.explorer}/token/${address}`;
}
export function explorerTx(hash: string) {
  return `${CHAIN.explorer}/tx/${hash}`;
}
export function shortAddress(address: string, head = 6, tail = 4) {
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/**
 * Chart links: DEXTools only. Robinhood Chain is listed there under the chain slug "robinhood".
 */
export const DEXTOOLS_CHAIN = "robinhood";
export function chartUrl(address: string): string | null {
  return isAddress(address) ? `https://www.dextools.io/app/en/${DEXTOOLS_CHAIN}/pair-explorer/${address.toLowerCase()}` : null;
}

/**
 * $STOCKING launches on Pons (ponsfamily.com); until CA is an address, links open the Pons launchpad. STOCKING never needs the
 * token: signing a rule is free and every rebalance pays its own fixed tip in USDG.
 */
export const LAUNCHPAD = {
  name: "Pons",
  home: "https://ponsfamily.com/launchpad",
  tokenUrl: (address: string) => `https://ponsfamily.com/launchpad/${address.toLowerCase()}`,
} as const;

export function buyUrl(): string {
  return isAddress(BRAND.ca) ? LAUNCHPAD.tokenUrl(BRAND.ca) : LAUNCHPAD.home;
}
