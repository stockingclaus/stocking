import { BRAND } from "@/config/brand";
import { keeperLive } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";
import { Block } from "@/components/site/PageHero";
import { PanelPage } from "@/components/site/Panel";

export const metadata = pageMeta({ path: "/roadmap", title: `Roadmap | ${BRAND.name}`, description: "What STOCKING does today and what is planned, each labelled." });

const STAGE1 = [
  { t: "StockingKeeper", d: keeperLive() ? "Deployed on Robinhood Chain. Address, creation-code hash and gas on /evidence." : "Written and tested (unit, hostile, fuzz, invariant and fork tests against the real USDG vaults). Not deployed yet." },
  { t: "Signed rules", d: "Sign an EIP-712 rule on /new, set exact approvals, publish it. Revoke any time." },
  { t: "Permissionless rebalance", d: "Anyone can run a move with a signed rule; the contract picks direction and amount. Holds are recorded as RefillHeld." },
  { t: "History per stocking", d: "/stocking/<address>: the rule, every move and hold, read from the contract's events." },
  { t: "One-click check, no wallet", d: "\"Would this stocking rebalance now?\" runs rebalance as eth_call against a real published rule." },
  { t: "Keeper script", d: "A Node script anyone can run. Ours is not running yet." },
];

const DONE_WHEN = "Stage 1 is done when at least 5 real rules are published, at least 20 real rebalances have run in both directions, and every liquidity hold that happened is listed on /evidence as it happened.";

const PLANNED = [
  { t: "Permit2 approvals", d: "One signature instead of separate approval transactions (Permit2 is on Robinhood Chain). Planned." },
  { t: "Several stockings per wallet", d: "One rule per vault, each with its own lines. Planned." },
  { t: "Notifications", d: "A message when a refill is held or a rule nears its expiry. Planned." },
  { t: "More vaults", d: "The deployed list is frozen (no lister), so another vault would need a new StockingKeeper deployment that users opt into by signing a new rule. Planned, case by case." },
];

function List({ items, label }: { items: { t: string; d: string }[]; label: string }) {
  return (
    <ul className="sk-ruled">
      {items.map((i) => (
        <li key={i.t} className="grid grid-cols-1 gap-2 py-5 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)_auto] md:gap-8" data-reveal>
          <h3 className="sk-h3">{i.t}</h3>
          <p className="sk-body">{i.d}</p>
          <p className="text-[14px] text-[var(--color-muted)] md:text-right">{label}</p>
        </li>
      ))}
    </ul>
  );
}

export default function RoadmapPage() {
  return (
    <PanelPage chip="Roadmap" width="mid" title="What is built, and what is planned?" lede="Each item says which it is. Planned means planned: not built, no date.">
      <Block title="Stage 1: signed rules on Robinhood Chain">
        <List items={STAGE1} label={keeperLive() ? "Live" : "Built, not deployed"} />
        <p className="sk-note mt-6 max-w-[860px]">{DONE_WHEN}</p>
      </Block>
      <Block title="Stage 2: planned">
        <List items={PLANNED} label="Planned, no date" />
      </Block>
    </PanelPage>
  );
}
