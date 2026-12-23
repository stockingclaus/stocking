import { BRAND, LAUNCHPAD, TOKEN, buyUrl } from "@/config/brand";
import { keeperLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";
import { Block } from "@/components/site/PageHero";
import { PanelPage } from "@/components/site/Panel";
import { CaPill } from "@/components/site/CaPill";

export const metadata = pageMeta({ path: "/token", title: `${BRAND.symbol} | ${BRAND.name}`, description: `${BRAND.symbol}, the ${BRAND.name} token, launching on ${LAUNCHPAD.name}: address, status and token features (Concept).` });

const CONCEPT = [
  { t: "No keeper tip for holders", d: "A rule owner holding a set amount of the token would not pay the 0.10 USDG tip. Needs a new contract version; StockingKeeper's code does not read the token." },
  { t: "More than one rule per wallet", d: "Several stockings per wallet (for example one per vault) for holders. Not built; today one signed rule is current per wallet." },
];

export default function TokenPage() {
  return (
    <PanelPage
        chip="Token"
        width="mid"
        title={`What is ${BRAND.symbol}, the ${BRAND.name} token?`}
        lede={TOKEN.isLive ? `Launched on ${LAUNCHPAD.name}. The only address is the one below.` : `It launches on ${LAUNCHPAD.name}; the address is not out yet. Any token using the name before this page shows an address is not ours.`}
        head={
          <div className="mx-auto grid max-w-[560px] justify-items-center gap-5">
            <CaPill testid="token-ca" />
            <a className="sk-btn" href={buyUrl()} target="_blank" rel="noreferrer" data-testid="token-trade">
              {TOKEN.isLive ? `Trade on ${LAUNCHPAD.name}` : `${LAUNCHPAD.name} launchpad`}
            </a>
          </div>
        }
      >
      <Block title="Everything works without the token">
        <p className="sk-body max-w-[720px]">
          {keeperLive()
            ? `Signing a rule, publishing it, running a rebalance, revoking, reading the vaults and the evidence: none of it needs ${BRAND.symbol}. StockingKeeper does not know the token exists.`
            : `StockingKeeper is not deployed yet. Once it is, signing a rule, publishing it, running a rebalance and revoking will need none of ${BRAND.symbol}: the contract does not read the token. Reading the vaults and the evidence needs no token today.`}
        </p>
      </Block>
      <Block title="Token features (Concept)">
        <ul className="sk-ruled">
          {CONCEPT.map((c) => (
            <li key={c.t} className="grid grid-cols-1 gap-2 py-5 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)_auto] md:gap-8" data-reveal>
              <h3 className="sk-h3">{c.t}</h3>
              <p className="sk-body">{c.d}</p>
              <p className="text-[14px] text-[var(--color-muted)] md:text-right">Concept, not built</p>
            </li>
          ))}
        </ul>
      </Block>
      <Block title="What the token is not">
        <ul className="sk-body grid max-w-[720px] list-disc gap-2 pl-6">
          <li>No promise of value or price.</li>
          <li>No role in StockingKeeper today: no fee goes to it and no rule depends on it.</li>
          <li>
            {TOKEN.isLive ? (
              <>
                Launched on{" "}
                <a className="sk-u" href={buyUrl()} target="_blank" rel="noreferrer">
                  {LAUNCHPAD.name}
                </a>
                . The address is shown here and in llms.txt; we never send it first by direct message.
              </>
            ) : (
              <>
                Launch venue:{" "}
                <a className="sk-u" href={buyUrl()} target="_blank" rel="noreferrer">
                  {LAUNCHPAD.name}
                </a>
                . The address appears here and in llms.txt at launch; we never send it first by direct message.
              </>
            )}
          </li>
        </ul>
      </Block>
    </PanelPage>
  );
}
