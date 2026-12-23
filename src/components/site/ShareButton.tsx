"use client";

import { useState } from "react";
import { ShareIcon } from "@/components/site/Icons";

/* "Share" in the panel's top bar: copies the address of the page being looked at. */
export function ShareButton({ url }: { url?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="sk-pill"
      data-testid="panel-share"
      onClick={() => {
        const u = url ?? window.location.href;
        navigator.clipboard?.writeText(u).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      <span className="max-[359px]:hidden">{done ? "Copied" : "Share"}</span>
      <ShareIcon size={13} />
    </button>
  );
}
