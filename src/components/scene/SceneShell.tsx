"use client";

import { usePathname } from "next/navigation";

/* Holds the fixed night scene; on every page but the home page the scene is dimmed so the panel reads first. */
export function SceneShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <div className="sc" data-dim={path === "/" ? "0" : "1"} aria-hidden="true">
      <div className="sc-zoom">{children}</div>
      <div className="sc-dim" />
    </div>
  );
}
