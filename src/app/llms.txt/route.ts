import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { CHAIN_FACTS, CONTRACTS, DEPLOYED, PARAMS, POWERS, VAULTS, keeperLive, listerText } from "@/config/contracts";
import { LIMITS, NOT_SAVINGS } from "@/lib/copy";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan}`,
    "",
    `Chain: ${CHAIN.name} (chain id ${CHAIN.id}). Asset: USDG ${CHAIN_FACTS.usdg} (6 decimals).`,
    keeperLive() ? `Contract: StockingKeeper ${CONTRACTS.keeper}.` : "Contract: StockingKeeper, written and tested, not deployed yet.",
    "",
    "## How it works",
    "- The owner signs one EIP-712 Rule(owner, asset, vault, keepAmount, lowWater, maxMovePerDay, expiry, nonce). Domain: StockingKeeper, version 1.",
    `- Anyone may call rebalance(rule, signature). Above the keep line the excess is deposited into the vault with shares minted to the owner; below the low line USDG is withdrawn back up to the keep line. Both directions together are capped by maxMovePerDay per UTC day. Moves under ${PARAMS.minMoveUsdg} USDG do not happen. The caller receives a fixed ${PARAMS.tipUsdg.toFixed(2)} USDG tip from the moved amount.`,
    "- When a vault cannot pay a refill, the call records RefillHeld and moves nothing.",
    "- Only the owner's active rule can run: the one whose hash is publishedRule(owner), set by publish(rule, signature). Publishing needs the owner's current nonce and moves it on, so publishing a new rule (an edit) ends the old one, and a signed rule that was never published cannot run.",
    "- revoke() moves the nonce on and clears the published rule, which kills every rule signed before. Approvals are exact and can be set to 0.",
    `- Vault list fixed at deploy (${VAULTS.map((v) => `${v.symbol} ${v.address}`).join(", ")}); each checked against the Vault V2 factory ${CHAIN_FACTS.vaultFactory}. ${listerText(keeperLive(), DEPLOYED.lister)} The vaults are built on Morpho's open-source Vault V2 contracts; ${BRAND.name} is not affiliated with Morpho or the curators.`,
    "",
    "## Powers",
    ...POWERS.map((p) => `- ${p}`),
    "",
    "## Limits",
    `- ${NOT_SAVINGS}`,
    ...LIMITS.map((l) => `- ${l}`),
    "",
    "## Pages",
    `- ${BRAND.url}/new : sign a rule, set exact approvals, publish`,
    `- ${BRAND.url}/stocking/<address> : one wallet's rule, balances and history`,
    `- ${BRAND.url}/vaults : the vault list (frozen at deploy), read live, with each vault's roles and delays`,
    `- ${BRAND.url}/method : the rule, the two directions, powers, limits`,
    `- ${BRAND.url}/evidence : addresses, build hash, counts of moves and holds, team transactions`,
    `- ${BRAND.url}/roadmap : built and planned, labelled`,
    `- ${BRAND.url}/api/proof , /api/chain , /api/stocking?a= , /api/health : JSON`,
    "",
    "## Token",
    TOKEN.isLive ? `${BRAND.symbol}: ${BRAND.ca}` : `${BRAND.symbol}: not launched. Any token using the name before this file shows an address is not ours.`,
    "Every feature works without the token. Token features are Concept.",
    ...(hasGithub ? ["", `Source: ${BRAND.github}`] : []),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
