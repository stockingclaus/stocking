"use client";

import { useCallback, useEffect, useState } from "react";
import { encodeFunctionData } from "viem";
import { explorerAddress, explorerTx, shortAddress } from "@/config/brand";
import { CONTRACTS, VAULTS, keeperLive } from "@/config/contracts";
import { KEEPER_ABI } from "@/lib/abi";
import { explain, precheck, waitForReceipt } from "@/lib/client";
import { currentRule, toRuleArgs, type KeeperEvent } from "@/lib/events";
import { readWallet, type WalletRead } from "@/lib/reads";
import { fmtUsdg } from "@/lib/rule";
import { useWallet } from "@/components/wallet/WalletProvider";
import { StockingCheck } from "@/components/stocking/StockingCheck";

type Api = { deployed: boolean; events: KeeperEvent[]; index: { from: number; cursor: number; head: number; complete: boolean; readAt: number } | null };

const vaultName = (a: string) => VAULTS.find((v) => v.address === a.toLowerCase())?.symbol ?? shortAddress(a);

export function StockingView({ addr }: { addr: string }) {
  const live = keeperLive();
  const { address, onChain, sendTransaction } = useWallet();
  const [w, setW] = useState<WalletRead | null>(null);
  const [api, setApi] = useState<Api | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const [wr, r] = await Promise.all([readWallet(addr), fetch(`/api/stocking?a=${addr}`, { cache: "no-store" }).then((x) => x.json() as Promise<Api>)]);
      setW(wr);
      setApi(r);
      setNow(Math.floor(Date.now() / 1000));
    } catch {
      setErr("The chain could not be read right now. Try again in a moment.");
    }
  }, [addr]);
  useEffect(() => {
    // first read after mount; state is set once the chain answers
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const rule = api && w ? currentRule(api.events, addr, w.publishedRule, now) : null;
  const run = async () => {
    if (!rule || !address) return;
    setErr(null);
    setBusy(true);
    try {
      const data = encodeFunctionData({ abi: KEEPER_ABI, functionName: "rebalance", args: [toRuleArgs(rule.rule), rule.signature as `0x${string}`] } as never);
      await precheck(address, CONTRACTS.keeper, data);
      const h = await sendTransaction({ to: CONTRACTS.keeper, data });
      setSent(h);
      const r = await waitForReceipt(h);
      if (!r.ok) throw new Error("The transaction was included but reverted. Nothing moved.");
      await load();
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const history = (api?.events ?? []).filter((e) => e.kind !== "vault" && e.kind !== "lister-renounced").slice().reverse();

  return (
    <div className="grid min-w-0 grid-cols-1 gap-10" data-testid="stocking-view">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="sk-box p-6">
          <p className="sk-label">Balances now</p>
          {w ? (
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[14px]">
              <dt className="text-[var(--color-muted)]">USDG in the wallet</dt>
              <dd className="tabular-nums" data-testid="view-usdg">{w.usdg === null ? "unread" : fmtUsdg(w.usdg)}</dd>
              {w.positions.map((p) => (
                <div key={p.vault} className="contents">
                  <dt className="text-[var(--color-muted)]">In {p.name}</dt>
                  <dd className="tabular-nums">{p.assets === null ? "unread" : fmtUsdg(p.assets)}</dd>
                </div>
              ))}
              {live ? (
                <>
                  <dt className="text-[var(--color-muted)]">USDG approval to STOCKING</dt>
                  <dd className="tabular-nums">{w.usdgAllowance === null ? "unread" : fmtUsdg(w.usdgAllowance)}</dd>
                  <dt className="text-[var(--color-muted)]">Moved today (UTC)</dt>
                  <dd className="tabular-nums">{w.usedToday === null ? "unread" : fmtUsdg(w.usedToday)}</dd>
                </>
              ) : null}
            </dl>
          ) : (
            <p className="sk-skel mt-3">reading</p>
          )}
          <a className="sk-u mt-4 inline-block font-mono text-[12px] [overflow-wrap:anywhere]" href={explorerAddress(addr)} target="_blank" rel="noreferrer">
            {addr}
          </a>
        </div>
        <div className="sk-box p-6" data-testid="view-rule">
          <p className="sk-label">Current rule</p>
          {!live ? (
            <p className="mt-3 text-[14px]">StockingKeeper is not deployed yet, so no wallet has a rule on chain.</p>
          ) : rule ? (
            <>
              <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[14px]">
                <dt className="text-[var(--color-muted)]">Vault</dt>
                <dd>{vaultName(rule.rule.vault)}</dd>
                <dt className="text-[var(--color-muted)]">Keep line</dt>
                <dd className="tabular-nums">{fmtUsdg(BigInt(rule.rule.keepAmount))} USDG</dd>
                <dt className="text-[var(--color-muted)]">Low line</dt>
                <dd className="tabular-nums">{fmtUsdg(BigInt(rule.rule.lowWater))} USDG</dd>
                <dt className="text-[var(--color-muted)]">Daily cap</dt>
                <dd className="tabular-nums">{fmtUsdg(BigInt(rule.rule.maxMovePerDay))} USDG</dd>
                <dt className="text-[var(--color-muted)]">Expires</dt>
                <dd>{new Date(Number(rule.rule.expiry) * 1000).toISOString().slice(0, 10)}</dd>
              </dl>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button type="button" className="sk-btn sk-btn-solid" disabled={!address || !onChain || busy} onClick={() => void run()} data-testid="view-run">
                  {busy ? "Waiting for the wallet…" : "Run this rule now"}
                </button>
                {sent ? (
                  <a className="sk-u font-mono text-[12px]" href={explorerTx(sent)} target="_blank" rel="noreferrer">
                    {sent.slice(0, 10)}…
                  </a>
                ) : null}
              </div>
              <p className="mt-2 text-[12px] text-[var(--color-muted)]">Anyone can run it; the contract picks the direction and amount and pays the caller 0.10 USDG from the moved amount.</p>
            </>
          ) : api ? (
            <p className="mt-3 text-[14px]">No published rule that the contract still accepts (none published, revoked, or expired).</p>
          ) : (
            <p className="sk-skel mt-3">reading</p>
          )}
        </div>
      </div>

      <div>
        <p className="sk-label mb-3">Would it rebalance now?</p>
        <StockingCheck initial={addr} compact />
      </div>

      <div>
        <h2 className="sk-h2">History</h2>
        {history.length ? (
          <div className="mt-5 overflow-x-auto">
            <table className="sk-table" data-testid="history">
              <thead>
                <tr>
                  <th>Block</th>
                  <th>What</th>
                  <th>Amount</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {history.map((e) => (
                  <tr key={`${e.tx}-${e.kind}`}>
                    <td className="tabular-nums">{e.block.toLocaleString("en-US")}</td>
                    <td>
                      {e.kind === "published"
                        ? "Rule published"
                        : e.kind === "revoked"
                          ? "All rules revoked"
                          : e.kind === "rebalanced"
                            ? e.direction === 1
                              ? `Deposit into ${vaultName(e.vault)}`
                              : `Refill from ${vaultName(e.vault)}`
                            : e.kind === "held"
                              ? `Refill held by ${vaultName(e.vault)}`
                              : ""}
                    </td>
                    <td className="tabular-nums">{e.kind === "rebalanced" ? `${fmtUsdg(BigInt(e.amount))} USDG (tip ${fmtUsdg(BigInt(e.tip))})` : e.kind === "held" ? `${fmtUsdg(BigInt(e.wanted))} USDG wanted` : ""}</td>
                    <td>
                      <a className="sk-u font-mono text-[12px]" href={explorerTx(e.tx)} target="_blank" rel="noreferrer">
                        {e.tx.slice(0, 10)}…
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="sk-body mt-4" data-testid="history-empty">
            {live ? "No events for this wallet yet." : "Nothing yet: StockingKeeper is not deployed."}
          </p>
        )}
        {api?.index && !api.index.complete ? <p className="mt-3 text-[12.5px] text-[var(--color-muted)]">The site&apos;s event index is still catching up (block {api.index.cursor.toLocaleString("en-US")} of {api.index.head.toLocaleString("en-US")}). Reload to continue.</p> : null}
      </div>
      {err ? (
        <p className="sk-note sk-bad" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
