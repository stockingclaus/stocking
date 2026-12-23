import type { Metadata } from "next";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { ASSETS } from "@/config/assets";

/** Share image version: bump when src/app/opengraph-image.jpg changes. */
export const OG_V = ASSETS.ogVersion;
export const OG_ALT = `${BRAND.name}: keep what you spend, stock the rest. One signed rule for USDG on Robinhood Chain.`;

export const HOME_TITLE = `${BRAND.name} | Keep USDG ready, stock the rest in a vault you picked`;
export const HOME_DESCRIPTION = BRAND.description;

export function pageMeta({ path, title, description, noindex = false }: { path: string; title: string; description: string; noindex?: boolean }): Metadata {
  const url = `${BRAND.url}${path === "/" ? "" : path}`;
  const images = [{ url: `/opengraph-image.jpg?v=${OG_V}`, width: 1200, height: 630, alt: OG_ALT }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: BRAND.name, title, description, locale: "en_US", images },
    twitter: {
      card: "summary_large_image",
      ...(BRAND.hasX ? { site: BRAND.xHandle, creator: BRAND.xHandle } : {}),
      title,
      description,
      images: [{ url: `/opengraph-image.jpg?v=${OG_V}`, alt: OG_ALT }],
    },
    robots: noindex ? { index: false, follow: true } : undefined,
  };
}

export const siteLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: BRAND.name,
  url: BRAND.url,
  description: HOME_DESCRIPTION,
  ...(BRAND.hasX || BRAND.telegram || hasGithub ? { sameAs: [...(BRAND.hasX ? [BRAND.x] : []), ...(BRAND.telegram ? [BRAND.telegram] : []), ...(hasGithub ? [BRAND.github] : [])] } : {}),
  about: { "@type": "Thing", name: `A signed keep-and-stock rule for USDG on ${CHAIN.name}` },
};

export function faqLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
}

/** JSON-LD as an inline script body; "<" escaped so text can never close the tag. */
export const ldJson = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
