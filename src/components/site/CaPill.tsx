"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CheckIcon, CopyIcon } from "@/components/site/Icons";

/* The token address, copyable. Before launch it says TBA and copies nothing. */
export function CaPill({ testid = "ca-pill" }: { testid?: string }) {
  const [done, setDone] = useState(false);
  const live = TOKEN.isLive;
  return (
    <div className="flex w-full min-w-0 items-center gap-3 rounded-full border-[1.5px] border-[rgb(17_91_167/0.85)] bg-[rgb(1_25_62/0.45)] py-2.5 pl-5 pr-3" data-testid={testid}>
      <span className="qs-label shrink-0">{BRAND.symbol} CA</span>
      <span className="min-w-0 flex-1 font-mono text-[13px] [overflow-wrap:anywhere]">{live ? BRAND.ca : "TBA — not launched yet"}</span>
      {live ? (
        <>
          <button
            type="button"
            className="qs-iconbtn"
            aria-label="Copy token address"
            data-testid="ca-copy"
            onClick={() => {
              navigator.clipboard?.writeText(BRAND.ca).then(() => {
                setDone(true);
                setTimeout(() => setDone(false), 1500);
              });
            }}
          >
            {done ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          </button>
          <a className="qs-label sk-link px-2" href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer">
            Explorer
          </a>
        </>
      ) : null}
    </div>
  );
}
