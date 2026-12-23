import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";
import { PanelPage } from "@/components/site/Panel";
import { NewStocking } from "@/components/stocking/NewStocking";

export const metadata = pageMeta({
  path: "/new",
  title: `New stocking | ${BRAND.name}`,
  description: "Sign a STOCKING rule for your Robinhood Chain wallet: a keep line, a low line, a daily cap and a vault from the fixed list. Exact approvals, revocable any time.",
});

type Props = { searchParams: Promise<{ keep?: string; low?: string }> };

const amount = (v?: string) => (v && /^\d{1,9}$/.test(v) ? v : undefined);

export default async function NewPage({ searchParams }: Props) {
  const q = await searchParams;
  return (
    <PanelPage
      chip="Rule"
      width="mid"
      pill={{ href: "/#gauge", label: "Read wallet" }}
      title="Which rule should your wallet sign?"
      lede="Four steps: sign the rule, approve the exact USDG it may move into the vault, approve the shares it may bring back, publish. Each one shows what it does before your wallet opens."
    >
      <div className="pt-2">
        <NewStocking initialKeep={amount(q.keep)} initialLow={amount(q.low)} />
      </div>
    </PanelPage>
  );
}
