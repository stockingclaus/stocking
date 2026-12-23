"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { BRAND } from "@/config/brand";
import { NAV } from "@/config/nav";
import { NavWallet } from "@/components/wallet/WalletButton";
import { CloseIcon } from "@/components/site/Icons";
import { SoundToggle } from "@/components/site/SoundToggle";
import { useFocusTrap } from "@/components/site/useFocusTrap";

/*
 * Header: a small text slot on the left (here it opens the menu), the wordmark in the centre, the
 * round sound button on the right, followed by the wallet. It sits over the scene and scrolls away with the page.
 */
export function SiteHeader() {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  return (
    <>
      <header className="sk-header">
        <button type="button" className="slot" aria-expanded={menu} onClick={() => setMenu(true)} data-testid="menu-open">
          Menu
        </button>
        <Link href="/" aria-label={`${BRAND.name} home`} className="sk-wordmark" data-testid="wordmark">
          {BRAND.name}
        </Link>
        <div className="right">
          <SoundToggle className="sound" />
          <NavWallet label="Connect" />
        </div>
      </header>
      {menu ? <Menu path={path} onClose={() => setMenu(false)} /> : null}
    </>
  );
}

function Menu({ path, onClose }: { path: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, true, onClose);
  return (
    <div className="sk-mobilemenu" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="sk-panel" role="dialog" aria-modal="true" aria-label="Menu" data-testid="mobile-menu">
        <div className="sk-panel-bar">
          <div className="flex items-center gap-2">
            <span className="sk-panel-name">{BRAND.name}</span>
            <span className="sk-chip">Menu</span>
          </div>
          <div className="flex items-center gap-2">
            <SoundToggle className="min-[480px]:hidden !h-8 !w-8" />
            <button type="button" className="sk-burger" aria-label="Close menu" onClick={onClose}>
              <CloseIcon size={16} />
            </button>
          </div>
        </div>
        <nav aria-label="Main" className="grid gap-1 px-6 pb-8 pt-5">
          {[{ href: "/", label: "Home" }, { href: "/new", label: "New stocking" }, ...NAV].map((n) => (
            <Link key={n.href} href={n.href} className="big" aria-current={path === n.href ? "page" : undefined} onClick={onClose}>
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
