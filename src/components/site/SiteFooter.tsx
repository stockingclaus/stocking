import Link from "next/link";
import { BRAND, hasGithub } from "@/config/brand";

/* One quiet line of underlined links under the panel. */
export function SiteFooter() {
  const links: { href: string; label: string; ext?: boolean }[] = [
    { href: "/new", label: "New stocking" },
    { href: "/vaults", label: "Vaults" },
    { href: "/method", label: "Method" },
    { href: "/evidence", label: "Evidence" },
    { href: "/token", label: BRAND.symbol },
    { href: "/roadmap", label: "Roadmap" },
    { href: "/api/proof", label: "/api/proof" },
    { href: "/llms.txt", label: "llms.txt" },
    ...(BRAND.hasX ? [{ href: BRAND.x, label: `X ${BRAND.xHandle}`, ext: true }] : []),
    ...(BRAND.telegram ? [{ href: BRAND.telegram, label: "Telegram", ext: true }] : []),
    ...(hasGithub ? [{ href: BRAND.github, label: "Source", ext: true }] : []),
  ];
  return (
    <footer className="sk-footer" data-testid="footer">
      <nav aria-label="Footer">
        {links.map((l) =>
          l.ext ? (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer">
              {l.label}
            </a>
          ) : (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ),
        )}
      </nav>
      <p className="mx-auto mt-5 max-w-[620px] text-[13.5px] text-[var(--color-muted)]">{BRAND.slogan}</p>
      {BRAND.hasX ? null : <p className="mt-2 text-[12.5px] text-[var(--color-faint)]">X account: not set yet.</p>}
    </footer>
  );
}
