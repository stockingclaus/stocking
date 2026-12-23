import Link from "next/link";
import { BRAND } from "@/config/brand";
import { Mark } from "@/components/site/Mark";
import { ShareButton } from "@/components/site/ShareButton";
import { PlusIcon } from "@/components/site/Icons";

/*
 * The navy glass panel every page's content lives in: a top bar with the product name and a small chip on
 * the left, Share and a white pill on the right; then the emblem, the page's question in bold, and the answer below.
 */
export function Panel({
  chip,
  width = "narrow",
  bar = true,
  pill = { href: "/new", label: "New stocking" },
  className = "",
  id,
  children,
}: {
  chip: string;
  width?: "narrow" | "mid" | "wide";
  bar?: boolean;
  pill?: { href: string; label: string } | null;
  className?: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className={`sk-panel ${width === "narrow" ? "" : width} rise ${className}`} data-testid="panel">
      {bar ? (
        <div className="sk-panel-bar">
          <div className="flex min-w-0 items-center gap-2">
            <span className="sk-panel-name">{BRAND.name}</span>
            <span className="sk-chip">{chip}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ShareButton />
            {pill ? (
              <Link href={pill.href} className="sk-pill white" data-testid="panel-pill">
                <span className="max-[419px]:hidden">{pill.label}</span>
                <span className="min-[420px]:hidden">{pill.label.split(" ")[0]}</span>
                <PlusIcon size={13} />
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
      {children}
    </div>
  );
}

/* The head of a panel: the emblem, the page's question (the page's h1), one line under it. */
export function PanelHead({ title, lede, children }: { title: React.ReactNode; lede?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="sk-panel-head">
      <Mark size={64} />
      <h1 className="sk-h1 max-w-[640px]">{title}</h1>
      {lede ? <p className="sk-lead max-w-[560px]">{lede}</p> : null}
      {children ? <div className="mt-2 w-full">{children}</div> : null}
    </div>
  );
}

/* One page in the shared frame: the panel over the scene, below the header. */
export function PanelPage({ chip, width = "narrow", title, lede, head, pill, children }: { chip: string; width?: "narrow" | "mid" | "wide"; title: React.ReactNode; lede?: React.ReactNode; head?: React.ReactNode; pill?: { href: string; label: string } | null; children?: React.ReactNode }) {
  return (
    <div className="sk-wrap relative z-[2] pt-[84px] md:pt-[96px]">
      <Panel chip={chip} width={width} pill={pill}>
        <PanelHead title={title} lede={lede}>
          {head}
        </PanelHead>
        {children ? <div className="sk-panel-body">{children}</div> : null}
      </Panel>
    </div>
  );
}
