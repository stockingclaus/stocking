"use client";

import Link from "next/link";
import { useState } from "react";
import { isAddress, shortAddress, explorerAddress } from "@/config/brand";
import { TEAM_RULE_OWNER, keeperLive } from "@/config/contracts";
import { useWallet } from "@/components/wallet/WalletProvider";
import { checkStocking, type CheckResult } from "@/lib/check";
import { fmtUsdg } from "@/lib/rule";

const DIR = ["nothing", "deposit into the vault", "refill from the vault", "held by the vault"];

/* The hero's one-click action: no wallet needed. Prefilled with the team's own rule once it exists. */
export function StockingCheck({ compact = false, initial = "" }: { compact?: boolean; initial?: string }) {
  const { address } = useWallet();
  const [typed, setAddr] = useState<string | null>(null);
  const addr = typed ?? (initial || TEAM_RULE_OWNER || address || "");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<CheckResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setErr(null);
    setRes(null);
    if (!isAddress(addr.trim())) {
      setErr("Enter a wallet address: 0x followed by 40 hex characters.");
      return;
    }
    setBusy(true);
    try {
      setRes(await checkStocking(addr.trim()));
    } catch {
      setErr("The chain could not be read right now. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={compact ? "" : "max-w-[520px]"} data-testid="stocking-check">
      <form
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <label className="sr-only" htmlFor="check-addr">
          Wallet address
        </label>
        <input id="check-addr" className="sk-input font-mono text-[13px]" placeholder="0x… any Robinhood Chain wallet" value={addr} onChange={(e) => setAddr(e.target.value)} spellCheck={false} autoComplete="off" data-testid="check-input" />
        <button type="submit" className="sk-btn sk-btn-solid shrink-0" disabled={busy} data-testid="check-run">
          {busy ? "Reading…" : keeperLive() ? "Would it rebalance now?" : "Read this wallet"}
        </button>
      </form>
      {err ? <p className="mt-3 text-[13px] sk-bad" role="alert">{err}</p> : null}
      {res ? <Result r={res} addr={addr.trim()} /> : null}
    </div>
  );
}

function Result({ r, addr }: { r: CheckResult; addr: string }) {
  const u = (x: bigint | null) => (x === null ? "unread" : `${fmtUsdg(x)} USDG`);
  return (
    <div className="sk-box mt-4 p-4 text-[13.5px]" data-testid="check-result" aria-live="polite">
      <p className="sk-label">
        Wallet{" "}
        <a className="sk-u normal-case" href={explorerAddress(addr)} target="_blank" rel="noreferrer">
          {shortAddress(addr)}
        </a>
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-[var(--color-muted)]">USDG in the wallet</dt>
        <dd className="text-right tabular-nums" data-testid="check-usdg">{u(r.wallet.usdg)}</dd>
        {r.wallet.positions.map((p) => (
          <div key={p.vault} className="contents">
            <dt className="text-[var(--color-muted)]">In {p.name}</dt>
            <dd className="text-right tabular-nums">{u(p.assets)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11.5px] text-[var(--color-muted)]">Read at the latest block. It shows what the chain says now, not what will happen.</p>
      {r.onChain ? (
        <div className="mt-3 border-t border-[var(--color-line)] pt-3" data-testid="check-onchain">
          <p>
            Rule: keep {fmtUsdg(BigInt(r.rule!.rule.keepAmount), 0)}, low {fmtUsdg(BigInt(r.rule!.rule.lowWater), 0)}, cap {fmtUsdg(BigInt(r.rule!.rule.maxMovePerDay), 0)} a day, vault {r.vaultName}.
          </p>
          {r.onChain.ok ? (
            <p className="mt-2 font-display text-[19px]">
              {r.onChain.direction === 0 ? "No move now." : `Yes: ${DIR[r.onChain.direction]}, ${fmtUsdg(r.onChain.amount)} USDG.`}
            </p>
          ) : (
            <p className="mt-2 font-display text-[19px]">No move now. {r.onChain.reason}</p>
          )}
          <p className="mt-2 text-[12px] text-[var(--color-muted)]">{r.note}</p>
          <Link className="sk-u mt-2 inline-block text-[12.5px]" href={`/stocking/${addr.toLowerCase()}`}>
            Rule and history of this stocking
          </Link>
        </div>
      ) : (
        <div className="mt-3 border-t border-[var(--color-line)] pt-3" data-testid="check-example">
          <p className="text-[12px] text-[var(--color-muted)]">{r.note}</p>
          <p className="mt-2 font-display text-[19px]">{r.example!.direction === 0 ? r.example!.why : `${r.example!.why} ${fmtUsdg(r.example!.amount)} USDG.`}</p>
          <Link className="sk-u mt-2 inline-block text-[12.5px]" href="/new">
            Write your own rule
          </Link>
        </div>
      )}
    </div>
  );
}
