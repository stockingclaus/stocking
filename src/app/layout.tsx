import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { JsonLd } from "@/components/site/JsonLd";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Motion } from "@/components/site/Motion";
import { NightScene } from "@/components/scene/NightScene";
import { SceneShell } from "@/components/scene/SceneShell";
import { MOTION_BOOT } from "@/lib/motionBoot";
import { WalletModalProvider } from "@/components/wallet/WalletButton";
import { WalletProvider } from "@/components/wallet/WalletProvider";
import { BRAND, DOMAIN_LIVE } from "@/config/brand";
import { ASSETS } from "@/config/assets";
import { HOME_DESCRIPTION, HOME_TITLE, siteLd } from "@/lib/seo";

// Self-hosted, SIL Open Font License (src/fonts/OFL-*.txt). Mono stays the system ui-monospace stack.
const sans = localFont({ src: [{ path: "../fonts/quicksand-latin-wght.woff2", weight: "300 700", style: "normal" }], variable: "--font-quicksand", display: "swap" });
const display = localFont({ src: [{ path: "../fonts/instrument-serif-latin-400.woff2", weight: "400", style: "normal" }], variable: "--font-instrument", display: "swap" });
const gold = localFont({ src: [{ path: "../fonts/young-serif-latin-400.woff2", weight: "400", style: "normal" }], variable: "--font-young", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(BRAND.url),
  title: { default: HOME_TITLE, template: `%s | ${BRAND.name}` },
  description: HOME_DESCRIPTION,
  applicationName: BRAND.name,
  icons: { icon: [{ url: "/favicon.ico?v=5a5b8349", sizes: "48x48" }, { url: "/icon.png", type: "image/png", sizes: "192x192" }], apple: "/apple-icon.png" },
  openGraph: { images: [{ url: `/opengraph-image.jpg?v=${ASSETS.ogVersion}`, width: 1200, height: 630 }] },
  ...(DOMAIN_LIVE ? {} : { robots: { index: false, follow: true } }),
};

export const viewport: Viewport = { themeColor: "#01193e", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${gold.variable}`} suppressHydrationWarning>
      <head>
        {/* Motion gate before first paint (skipped under reduced motion); see components/site/Motion.tsx */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body>
        <a className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded focus:bg-[var(--color-cream)] focus:px-4 focus:py-2 focus:text-[var(--color-black)]" href="#main">
          Skip to content
        </a>
        <JsonLd data={siteLd} />
        <WalletProvider>
          <WalletModalProvider>
            <SceneShell>
              <NightScene />
            </SceneShell>
            <SiteHeader />
            <main id="main" className="relative z-[2]">
              {children}
            </main>
            <SiteFooter />
            <Motion />
          </WalletModalProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
