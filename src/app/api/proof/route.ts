import { BRAND, CHAIN } from "@/config/brand";
import { CHAIN_FACTS, CONTRACTS, DEPLOYED, EVIDENCE_TXS, PARAMS, POWERS, VAULTS, keeperLive } from "@/config/contracts";
import bytecode from "@/lib/contracts/bytecode.json";
import { allowPublic, tooMany } from "@/lib/guard";
import { LIMITS, NOT_SAVINGS } from "@/lib/copy";
import { readChain } from "@/lib/server/vaults";
import { readIndex } from "@/lib/server/indexer";
import { publicError } from "@/lib/server/public-error";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

/* GET /api/proof: everything the site claims, with the address or number that backs it. Nothing here is typed in by hand. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 400))) return tooMany();
  const [chain, index] = await Promise.all([readChain().catch((e) => publicError("proof-chain", e)), keeperLive() ? readIndex().catch((e) => publicError("proof-index", e)) : Promise.resolve(null)]);
  const counts = index && typeof index === "object"
    ? {
        rulesPublished: index.events.filter((e) => e.kind === "published").length,
        owners: new Set(index.events.filter((e) => e.kind === "published").map((e) => ("owner" in e ? e.owner : ""))).size,
        deposits: index.events.filter((e) => e.kind === "rebalanced" && e.direction === 1).length,
        refills: index.events.filter((e) => e.kind === "rebalanced" && e.direction === 2).length,
        holds: index.events.filter((e) => e.kind === "held").length,
        indexComplete: index.complete,
        indexCursor: index.cursor,
      }
    : null;
  return ok(
    {
      project: BRAND.name,
      chain: { name: CHAIN.name, id: CHAIN.id },
      notSavings: NOT_SAVINGS,
      contract: {
        name: "StockingKeeper",
        deployed: keeperLive(),
        address: CONTRACTS.keeper || null,
        deployBlock: DEPLOYED.deployBlock || null,
        deployTx: DEPLOYED.deployTx || null,
        lister: DEPLOYED.lister || null,
        creationCodeSha256: (bytecode as { creationSha256: string }).creationSha256,
        params: { tipUsdg: PARAMS.tipUsdg, minMoveUsdg: PARAMS.minMoveUsdg, listDelayHours: PARAMS.listDelayHours, maxVaults: PARAMS.maxVaults },
        powers: POWERS,
      },
      inputs: { usdg: CHAIN_FACTS.usdg, vaultFactory: CHAIN_FACTS.vaultFactory, vaults: VAULTS.map((v) => ({ address: v.address, name: v.name })) },
      liveRead: typeof chain === "object" ? chain : { error: chain },
      onChainCounts: counts,
      evidenceTxs: EVIDENCE_TXS,
      limits: LIMITS,
      token: { symbol: BRAND.symbol, ca: BRAND.ca, features: "Concept" },
    },
    30,
  );
}
