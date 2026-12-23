import { BRAND, CHAIN, explorerAddress, shortAddress } from "@/config/brand";
import { VAULTS, keeperLive, listFrozen } from "@/config/contracts";
import { NOT_SAVINGS, READ_NOT_PROMISE } from "@/lib/copy";
import { readChain, type ChainRead, type VaultRead } from "@/lib/server/vaults";
import { publicError } from "@/lib/server/public-error";
import { fmtUsdg } from "@/lib/rule";
import { pageMeta } from "@/lib/seo";
import { Block } from "@/components/site/PageHero";
import { PanelPage } from "@/components/site/Panel";
import { VaultTable, delay as days, utcTime } from "@/components/site/VaultTable";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/vaults",
  title: `Vaults | ${BRAND.name}`,
  description: "The USDG vaults (list frozen at deploy) a STOCKING rule can use on Robinhood Chain, read live: assets, what can leave at once, share price, fees, who controls each vault and their delays.",
});

const u = (x: string | null, d = 0) => (x === null ? "unread" : `${fmtUsdg(BigInt(x), d)} USDG`);
const pct = (wad: string | null) => (wad === null ? "unread" : `${(Number(BigInt(wad)) / 1e16).toFixed(2)}%`);
const gate = (g: string | null) => (g === null ? "unread" : /^0x0{40}$/i.test(g) ? "open (no gate)" : shortAddress(g));

export default async function VaultsPage() {
  let c: ChainRead | null = null;
  try {
    c = await readChain();
  } catch (e) {
    publicError("vaults-page", e);
  }
  return (
    <PanelPage
      chip="Vaults"
      width="wide"
      title="Which vaults can a rule use?"
      lede={`${keeperLive() ? (listFrozen() ? "Two lending vaults, fixed at deploy with no lister: nobody can add or retire one." : "The lending vaults listed at deploy.") : "Two lending vaults. StockingKeeper will be deployed with no lister, so this list will be fixed at deploy: nobody will be able to add or retire one later."} Every figure below is read from ${CHAIN.name}.`}
    >
      <section className="pb-6">
        <p className="sk-note mb-6" data-testid="not-savings-top">{NOT_SAVINGS}</p>
        {c ? null : <p className="sk-note mb-6">The chain could not be read right now. The list below is the one fixed in the contract; reload for live figures.</p>}
        <VaultTable c={c} />
      </section>
      {VAULTS.map((v, i) => (
        <Block key={v.address} title={v.name}>
          <VaultCard entry={v} read={c?.vaults[i] ?? null} />
          {c && i === 0 ? (
            <p className="mt-4 text-[14px] text-[var(--color-muted)]" data-testid="read-at">
              Block {c.block.toLocaleString("en-US")}, {utcTime(c.time)}. {READ_NOT_PROMISE}
            </p>
          ) : null}
        </Block>
      ))}
      <Block title="Before you pick one">
        <div className="sk-body grid max-w-[860px] gap-4">
          <p className="sk-note">{NOT_SAVINGS}</p>
          <p>
            These are lending vaults built on Morpho&apos;s open-source Vault V2 contracts, each run by its own curator. STOCKING is not affiliated with Morpho or with the curators, does not choose their markets and cannot change their settings. A share price that went up in the past says nothing about the future.
          </p>
          <p>&ldquo;Can leave at once&rdquo; is shared with every other depositor of the vault: someone else can withdraw it first. When it runs short, a refill is held and recorded, and the next run tries again.</p>
        </div>
      </Block>
    </PanelPage>
  );
}

function VaultCard({ entry, read }: { entry: (typeof VAULTS)[number]; read: VaultRead | null }) {
  const liquid = read && read.idle !== null ? (BigInt(read.idle) + BigInt(read.marketFree ?? "0")).toString() : null;
  const rows: [string, React.ReactNode][] = read
    ? [
        ["Total assets", u(read.totalAssets)],
        ["Idle in the vault", u(read.idle)],
        ["Free in its liquidity market", entry.liquidityMarket ? u(read.marketFree) : "no liquidity market set"],
        ["Can leave at once", u(liquid)],
        ["Liquidity market utilisation", read.marketUtilisationBps === null ? "n/a" : `${(read.marketUtilisationBps / 100).toFixed(1)}%`],
        ["Value of 1 share", read.sharePrice === null ? "unread" : `${(Number(BigInt(read.sharePrice)) / 1e6).toFixed(6)} USDG`],
        ["Performance fee", pct(read.performanceFee)],
        ["Management fee (yearly)", read.managementFee === null ? "unread" : `${((Number(BigInt(read.managementFee)) * 31_536_000) / 1e16).toFixed(2)}%`],
        ["Owner", read.owner ? <a className="sk-u font-mono" href={explorerAddress(read.owner)} target="_blank" rel="noreferrer">{shortAddress(read.owner)}</a> : "unread"],
        ["Curator", read.curator ? <a className="sk-u font-mono" href={explorerAddress(read.curator)} target="_blank" rel="noreferrer">{shortAddress(read.curator)}</a> : "unread"],
        ["Withdraw gate (send assets)", gate(read.sendAssetsGate)],
        ["Deposit gate (receive assets)", gate(read.receiveAssetsGate)],
        ["Delay to add a lending adapter", days(read.timelocks.addAdapter)],
        ["Delay to change the performance fee", days(read.timelocks.setPerformanceFee)],
        ["Delay to set a withdraw gate", days(read.timelocks.setSendAssetsGate)],
        ["In STOCKING", read.retired === null ? "listed at deploy (contract not deployed yet)" : read.retired ? "retired: refills only" : "listed"],
      ]
    : [];
  return (
    <article data-testid="vault-card">
      <p className="text-[15px]">
        <span className="text-[var(--color-muted)]">{entry.symbol}</span>{" "}
        <a className="sk-u font-mono text-[13.5px] [overflow-wrap:anywhere]" href={explorerAddress(entry.address)} target="_blank" rel="noreferrer">
          {entry.address}
        </a>
      </p>
      <p className="sk-body mt-3 max-w-[720px]">{entry.note}</p>
      {read ? (
        <dl className="mt-6 grid gap-x-10 text-[15px] sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-[var(--color-line)] py-2">
              <dt className="text-[var(--color-muted)]">{k}</dt>
              <dd className="text-right tnum">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </article>
  );
}
