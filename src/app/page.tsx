import Link from "next/link";
import { PARAMS, VAULTS, keeperLive, listFrozen } from "@/config/contracts";
import { HomeFlow, type StoryFacts } from "@/components/home/HomeFlow";
import { MiniGauge } from "@/components/home/MiniGauge";
import { VaultTable } from "@/components/site/VaultTable";
import { ArrowRight } from "@/components/site/Icons";
import { NOT_SAVINGS } from "@/lib/copy";
import { fmtUsdg } from "@/lib/rule";
import { readChain, type ChainRead } from "@/lib/server/vaults";
import { publicError } from "@/lib/server/public-error";
import { HOME_TITLE, HOME_DESCRIPTION, pageMeta } from "@/lib/seo";

export const revalidate = 60;
export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

async function chain(): Promise<ChainRead | null> {
  try {
    return await readChain();
  } catch (e) {
    publicError("home-chain", e);
    return null;
  }
}

/* The narration lines, written from the live read of the first vault, or saying plainly that it could not be read. */
function storyFacts(c: ChainRead | null): StoryFacts {
  const v = VAULTS[0];
  const r = c?.vaults[0] ?? null;
  const free = r && r.idle !== null ? BigInt(r.idle) + BigInt(r.marketFree ?? "0") : null;
  const lines =
    r && r.totalAssets !== null
      ? [`Right now, ${v.symbol} holds ${fmtUsdg(BigInt(r.totalAssets), 0)} USDG.`, free !== null ? `${fmtUsdg(free, 0)} of it can be withdrawn this minute.` : "What can be withdrawn this minute could not be read right now."]
      : [`Right now, ${v.symbol} could not be read.`, "Reload in a minute for live figures."];
  const note = c ? `Read from Robinhood Chain at block ${c.block.toLocaleString("en-US")}, shared with every other depositor. ${NOT_SAVINGS}` : NOT_SAVINGS;
  return { vault: v.symbol, lines, note };
}

/* The contract's branches, written plainly. The glyph on each row is the same gauge, drawn small. */
const RULE: { when: string; then: string; g: { fill: number; arrow?: "in" | "out" | "held" } }[] = [
  {
    when: "The wallet holds more than the keep line",
    then: `The excess goes into your vault and the shares are minted to you, capped by the day's room and by the USDG you approved. ${PARAMS.tipUsdg.toFixed(2)} USDG of it pays whoever ran the move.`,
    g: { fill: 0.82, arrow: "in" },
  },
  { when: "It sits between the low line and the keep line", then: "Nothing moves. This is where a stocking spends most of its time.", g: { fill: 0.48 } },
  {
    when: "It drops below the low line",
    then: "USDG comes back from the vault up to the keep line, capped by the day's room and by the shares you let the contract redeem.",
    g: { fill: 0.22, arrow: "out" },
  },
  {
    when: "The vault cannot pay right now",
    then: "Nothing moves and the contract records RefillHeld on chain. The next run tries again; nothing is hidden.",
    g: { fill: 0.22, arrow: "held" },
  },
  { when: `A move would be under ${PARAMS.minMoveUsdg} USDG`, then: `It does not happen, so the tip is never more than 0.2% of a move.`, g: { fill: 0.58 } },
];

export default async function Home() {
  const c = await chain();
  const live = keeperLive();
  const after = (
    <>
      <section className="sk-sec" id="vaults">
        <h2 className="sk-h2">The {VAULTS.length} vaults a rule can name</h2>
        <p className="sk-note mb-6" data-testid="home-not-savings">
          {NOT_SAVINGS}
        </p>
        <VaultTable c={c} />
        <p className="sk-body mt-4 max-w-[760px]">
          Lending vaults on Robinhood Chain built on Morpho&apos;s open-source Vault V2 contracts, each run by its own curator. STOCKING is not affiliated with either.{" "}
          {live ? (listFrozen() ? "The list was fixed at deploy." : "The list was set at deploy.") : "The list will be fixed when StockingKeeper is deployed."}{" "}
          <Link href="/vaults" className="sk-u">
            Fees, gates and delays of each
          </Link>
          .
        </p>
      </section>
      <section className="sk-sec">
        <h2 className="sk-h2">The rule, as the contract runs it</h2>
        <p className="sk-body max-w-[720px]">You sign it once: a vault, a keep line, a low line, a daily cap and an expiry. Anyone may run it; the contract alone decides the direction and the amount, and holds nothing afterwards.</p>
        <ul className="sk-ruled mt-6" data-testid="rule-rows">
          {RULE.map((r) => (
            <li key={r.when} className="grid grid-cols-[64px_minmax(0,1fr)] gap-5 py-5 sm:grid-cols-[64px_minmax(0,260px)_minmax(0,1fr)] sm:gap-8">
              <MiniGauge fill={r.g.fill} arrow={r.g.arrow} />
              <p className="text-[17px] font-bold leading-snug">{r.when}</p>
              <p className="col-span-2 text-[15.5px] leading-relaxed text-[var(--color-muted)] sm:col-span-1">{r.then}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="sk-sec">
        <h2 className="sk-h2">What nobody can do with your stocking</h2>
        <ul className="sk-body grid list-disc gap-3 pl-5">
          <li>Change the amount, the vault or the recipient of a move. A keeper chooses only when to run it.</li>
          <li>Pause, upgrade or take a fee from StockingKeeper. It has no owner, and the tip and smallest move are constants.</li>
          <li>{live ? (listFrozen() ? "Add or retire a vault. The list was set once, at deploy, with no lister." : "Change the vault list without the lister named on /evidence.") : "Add or retire a vault. The list will be set once, at deploy, with no lister."}</li>
          <li>Move you out of a vault that turns bad, not even STOCKING. You do that yourself: revoke your rule or publish one naming the other vault, and redeem your shares from the vault directly.</li>
          <li className="text-[var(--color-muted)]">
            The vault&apos;s curator and USDG&apos;s issuer keep their own powers, listed on{" "}
            <Link className="sk-u" href="/method#powers">
              the method page
            </Link>
            .
          </li>
        </ul>
        <Link href="/method" className="sk-arrow-link mt-6">
          How the rule works <ArrowRight size={14} />
        </Link>
      </section>
    </>
  );
  return <HomeFlow facts={storyFacts(c)} title={["Keep enough", "in the stocking"]} sub="Choose how much USDG stays in your wallet. One signed rule moves the rest into a vault and brings it back when you run low." after={after} />;
}
