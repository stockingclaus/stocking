import { notFound } from "next/navigation";
import { BRAND, isAddress, shortAddress } from "@/config/brand";
import { pageMeta } from "@/lib/seo";
import { PanelPage } from "@/components/site/Panel";
import { StockingView } from "@/components/stocking/StockingView";

type Props = { params: Promise<{ a: string }> };

export async function generateMetadata({ params }: Props) {
  const { a } = await params;
  if (!isAddress(a)) return {};
  return pageMeta({ path: `/stocking/${a.toLowerCase()}`, title: `Stocking ${shortAddress(a)} | ${BRAND.name}`, description: "The signed rule of one Robinhood Chain wallet, its balances and every move and hold, read from the chain.", noindex: true });
}

export default async function StockingPage({ params }: Props) {
  const { a } = await params;
  if (!isAddress(a)) notFound();
  const addr = a.toLowerCase();
  return (
    <PanelPage chip="Stocking" width="mid" title={<>What is in the stocking of <span className="font-mono text-[0.8em] [overflow-wrap:anywhere]">{shortAddress(addr, 8, 6)}</span>?</>} lede="The rule this wallet signed, what it holds now, and every move and hold, read from the chain.">
      <StockingView addr={addr} />
    </PanelPage>
  );
}
