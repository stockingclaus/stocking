import { BRAND, CHAIN, explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CHAIN_FACTS, CONTRACTS, DEPLOYED, EVIDENCE_TXS, POWERS, VAULTS, keeperLive, listerText } from "@/config/contracts";
import bytecode from "@/lib/contracts/bytecode.json";
import { rpcBatch } from "@/lib/feeds/rpc";
import { readIndex } from "@/lib/server/indexer";
import { publicError } from "@/lib/server/public-error";
import { fmtUsdg } from "@/lib/rule";
import { pageMeta } from "@/lib/seo";
import { Block } from "@/components/site/PageHero";
import { PanelPage } from "@/components/site/Panel";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/evidence",
  title: `Evidence | ${BRAND.name}`,
  description: "Every address STOCKING reads, the StockingKeeper build hash, the team's transactions with gas read from their receipts, and every move and hold counted from the contract's events.",
});

type Receipt = { status: string; gasUsed: string; effectiveGasPrice: string; blockNumber: string } | null;

async function receipts(): Promise<Receipt[]> {
  if (!EVIDENCE_TXS.length) return [];
  try {
    return await rpcBatch<Receipt>(EVIDENCE_TXS.map((t) => ({ method: "eth_getTransactionReceipt", params: [t.hash] })));
  } catch (e) {
    publicError("evidence-receipts", e);
    return EVIDENCE_TXS.map(() => null);
  }
}

export default async function EvidencePage() {
  const live = keeperLive();
  const [rec, idx] = await Promise.all([receipts(), live ? readIndex().catch((e) => (publicError("evidence-index", e), null)) : Promise.resolve(null)]);
  const ev = idx?.events ?? [];
  const deposits = ev.filter((e) => e.kind === "rebalanced" && e.direction === 1);
  const refills = ev.filter((e) => e.kind === "rebalanced" && e.direction === 2);
  const holds = ev.filter((e) => e.kind === "held");
  const rules = ev.filter((e) => e.kind === "published");
  const rows = [
    { name: "USDG", addr: CHAIN_FACTS.usdg, why: "The only asset a rule can name (6 decimals). Its issuer can pause it or freeze addresses." },
    { name: "Vault V2 factory", addr: CHAIN_FACTS.vaultFactory, why: "StockingKeeper asks it isVaultV2(vault) before a vault is listed, at deploy and on every later addition." },
    ...VAULTS.map((v) => ({ name: `${v.name} (${v.symbol})`, addr: v.address as string, why: v.note })),
    { name: "Lending core", addr: CHAIN_FACTS.morphoBlue, why: "Where the vaults' lending markets live; read for the liquidity figures on /vaults. Morpho's open-source contracts; STOCKING is not affiliated." },
    { name: "Chainlink USDG/USD", addr: CHAIN_FACTS.feedUsdgUsd, why: "Read only to show the dollar value next to USDG amounts; no rule uses it." },
  ];
  return (
    <PanelPage chip="Evidence" width="wide" title="What has actually happened on chain?" lede="Nothing on this page is typed in by hand except the addresses, and each one links to the explorer. Counts come from the contract's own events.">
      <Block title="StockingKeeper">
        <dl className="grid max-w-[920px] gap-x-6 gap-y-3 text-[15px] md:grid-cols-[200px_minmax(0,1fr)]" data-testid="keeper-facts">
          <dt className="sk-label">Status</dt>
          <dd data-testid="keeper-status">{live ? "Deployed" : "Not deployed yet. The rest of this page fills in after the owner deploys it."}</dd>
          <dt className="sk-label">Address</dt>
          <dd className="font-mono [overflow-wrap:anywhere]">
            {live ? (
              <a className="sk-u" href={explorerAddress(CONTRACTS.keeper)} target="_blank" rel="noreferrer">
                {CONTRACTS.keeper}
              </a>
            ) : (
              "TBA"
            )}
          </dd>
          {DEPLOYED.deployTx ? (
            <>
              <dt className="sk-label">Deploy transaction</dt>
              <dd className="font-mono [overflow-wrap:anywhere]">
                <a className="sk-u" href={explorerTx(DEPLOYED.deployTx)} target="_blank" rel="noreferrer">
                  {DEPLOYED.deployTx}
                </a>{" "}
                (block {DEPLOYED.deployBlock.toLocaleString("en-US")})
              </dd>
            </>
          ) : null}
          <dt className="sk-label">Creation code sha256</dt>
          <dd className="font-mono text-[12.5px] [overflow-wrap:anywhere]" data-testid="creation-sha">
            {bytecode.creationSha256}
          </dd>
          <dt className="sk-label">Lister</dt>
          <dd className="[overflow-wrap:anywhere]">
            {live && DEPLOYED.lister && !/^0x0{40}$/i.test(DEPLOYED.lister) ? (
              <a className="sk-u font-mono" href={explorerAddress(DEPLOYED.lister)} target="_blank" rel="noreferrer">
                {DEPLOYED.lister}
              </a>
            ) : (
              listerText(live, DEPLOYED.lister)
            )}
          </dd>
          <dt className="sk-label">Owner / pause / upgrade</dt>
          <dd>None in the code.</dd>
        </dl>
        <p className="sk-body mt-4 max-w-[920px]">Check the hash yourself: build the contract from the public source with the settings in contracts/foundry.toml, hash the creation code, compare. The verify-deployment script does that and also compares the bytecode on chain.</p>
      </Block>
      <Block title="Rules, moves and holds">
        {live && idx ? (
          <>
            <dl className="sk-ruled max-w-[520px]" data-testid="counts">
              {[
                { k: "Rules published", v: rules.length },
                { k: "Deposits", v: deposits.length },
                { k: "Refills", v: refills.length },
                { k: "Refills held by a vault", v: holds.length },
              ].map((c) => (
                <div key={c.k} className="flex items-baseline justify-between gap-6 py-3">
                  <dt>{c.k}</dt>
                  <dd className="tnum font-display text-[20px] font-medium">{c.v}</dd>
                </div>
              ))}
            </dl>
            <p className="sk-body mt-3 text-[12.5px]">
              Read from StockingKeeper&apos;s events from block {idx.from.toLocaleString("en-US")} to {idx.cursor.toLocaleString("en-US")}
              {idx.complete ? " (up to the chain head)." : `; the index is still catching up to block ${idx.head.toLocaleString("en-US")}. Reload to continue.`}
            </p>
            {holds.length ? (
              <table className="sk-table mt-6">
                <thead>
                  <tr>
                    <th>Hold</th>
                    <th>Wallet</th>
                    <th>Wanted</th>
                  </tr>
                </thead>
                <tbody>
                  {holds.map((h) => (
                    <tr key={h.tx + h.block}>
                      <td>
                        <a className="sk-u font-mono" href={explorerTx(h.tx)} target="_blank" rel="noreferrer">
                          {shortAddress(h.tx, 8, 6)}
                        </a>
                      </td>
                      <td className="font-mono">{"owner" in h ? shortAddress(h.owner) : ""}</td>
                      <td>{h.kind === "held" ? `${fmtUsdg(BigInt(h.wanted))} USDG` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="sk-body mt-4">No refill has been held by a vault so far. Every hold that happens is listed here with its transaction.</p>
            )}
          </>
        ) : (
          <p className="sk-body" data-testid="counts-empty">
            {live ? "The event index could not be read right now." : "Not deployed yet, so there are no rules, moves or holds to count. None is shown in the meantime."}
          </p>
        )}
      </Block>
      <Block title="Team transactions">
        {EVIDENCE_TXS.length ? (
          <table className="sk-table">
            <thead>
              <tr>
                <th>Transaction</th>
                <th>What it shows</th>
                <th>Gas used</th>
                <th>Fee (ETH)</th>
              </tr>
            </thead>
            <tbody>
              {EVIDENCE_TXS.map((t, i) => {
                const r = rec[i];
                return (
                  <tr key={t.hash}>
                    <td>
                      <a className="sk-u font-mono" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">
                        {shortAddress(t.hash, 8, 6)}
                      </a>
                    </td>
                    <td>{t.what}</td>
                    <td className="tabular-nums">{r ? BigInt(r.gasUsed).toLocaleString("en-US") : "unread"}</td>
                    <td className="tabular-nums">{r ? (Number(BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice)) / 1e18).toFixed(8) : "unread"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="sk-body max-w-[860px]" data-testid="txs-empty">
            None yet. The team runs real rules in both directions and lists each transaction here; gas and fee are then read from the receipts on {CHAIN.name}, never typed in.
          </p>
        )}
      </Block>
      <Block title="Addresses STOCKING reads">
        <ul className="sk-ruled" data-testid="addresses">
          {rows.map((r) => (
            <li key={r.name} className="grid grid-cols-1 gap-1 py-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-6">
              <p className="font-display text-[17px] font-medium">{r.name}</p>
              <div className="min-w-0">
                <a className="sk-u font-mono text-[13px] [overflow-wrap:anywhere]" href={explorerAddress(r.addr)} target="_blank" rel="noreferrer">
                  {r.addr}
                </a>
                <p className="sk-body mt-1 text-[13.5px]">{r.why}</p>
              </div>
            </li>
          ))}
        </ul>
      </Block>
      <Block title="Who can do what">
        <ul className="sk-body grid max-w-[860px] list-disc gap-3 pl-6">
          {POWERS.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <p className="sk-note mt-6 max-w-[860px]">A clean record here shows what happened, not what will.</p>
      </Block>
    </PanelPage>
  );
}
