"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { encodeFunctionData, hashTypedData } from "viem";
import { CHAIN, explorerTx } from "@/config/brand";
import { CHAIN_FACTS, CONTRACTS, VAULTS, keeperLive } from "@/config/contracts";
import { ERC20_ABI, KEEPER_ABI, VAULT_ABI } from "@/lib/abi";
import { explain, precheck, read, waitForReceipt } from "@/lib/client";
import { readWallet, type WalletRead } from "@/lib/reads";
import { RULE_TYPES, fmtUsdg, plan, shapeProblem, toUnits, typedData, type Rule } from "@/lib/rule";
import { NOT_SAVINGS } from "@/lib/copy";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

type Step = "sign" | "usdg" | "shares" | "publish" | "revoke" | "run";
type Done = Partial<Record<Step, string>>;

const field = "grid gap-1.5";
const lab = "sk-label";

/*
 * The /new flow. Nothing is sent without a click, every write is pre-checked with eth_call and priced from the chain first
 * (lib/client prepareTx), and approvals are exact amounts the visitor types, never unlimited.
 */
export function NewStocking({ initialKeep, initialLow }: { initialKeep?: string; initialLow?: string } = {}) {
  const live = keeperLive();
  const { address, onChain, switchNetwork, signTypedData, sendTransaction } = useWallet();
  const { open } = useWalletModal();
  const [vault, setVault] = useState<string>(VAULTS[0].address);
  const [keep, setKeep] = useState(initialKeep ?? "500");
  const [low, setLow] = useState(initialLow ?? (initialKeep ? String(Math.max(0, Number(initialKeep) - Math.max(50, Math.round(Number(initialKeep) / 2)))) : "400"));
  const [cap, setCap] = useState("2000");
  const [daysValid, setDaysValid] = useState("90");
  const [usdgApprove, setUsdgApprove] = useState("5000");
  const [shareApprove, setShareApprove] = useState("5000");
  const [w, setW] = useState<WalletRead | null>(null);
  const [nonce, setNonce] = useState<bigint | null>(null);
  const [sig, setSig] = useState<{ rule: Rule; signature: string } | null>(null);
  const [busy, setBusy] = useState<Step | null>(null);
  const [done, setDone] = useState<Done>({});
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const refresh = useCallback(async () => {
    if (!address) return;
    try {
      const r = await readWallet(address);
      setW(r);
      setNonce(r.nonce);
      setNow(Math.floor(Date.now() / 1000));
    } catch {
      setErr("The chain could not be read right now. Try again in a moment.");
    }
  }, [address]);
  useEffect(() => {
    // first read after mount; state is set once the chain answers
    const t = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(t);
  }, [refresh]);

  const rule = useMemo((): Rule | null => {
    const k = toUnits(keep);
    const l = toUnits(low);
    const c = toUnits(cap);
    const d = Number(daysValid);
    if (k === null || l === null || c === null || !Number.isFinite(d) || d <= 0 || d > 3650 || !address) return null;
    return {
      owner: address as `0x${string}`,
      asset: CHAIN_FACTS.usdg as `0x${string}`,
      vault: vault as `0x${string}`,
      keepAmount: k,
      lowWater: l,
      maxMovePerDay: c,
      expiry: BigInt(now + Math.round(d * 86_400)),
      nonce: nonce ?? 0n,
    };
  }, [keep, low, cap, daysValid, vault, address, nonce, now]);

  const shape = rule ? shapeProblem(rule, now) : "Fill in every field with a USDG amount (up to 6 decimals) and a number of days.";
  const pos = w?.positions.find((p) => p.vault === vault) ?? null;
  const preview = rule && w ? plan(rule, { wallet: w.usdg ?? 0n, usedToday: w.usedToday ?? 0n, usdgAllowance: live ? (w.usdgAllowance ?? 0n) : 2n ** 255n, redeemable: live ? (pos?.redeemableByKeeper ?? 0n) : (pos?.assets ?? 0n) }) : null;

  const blocked = !live ? "StockingKeeper is not deployed yet. Owner action needed: deploy it, then signing and sending turn on here." : !address ? "Connect a wallet to sign." : !onChain ? `Switch the wallet to ${CHAIN.name} (chain ${CHAIN.id}).` : null;

  const send = async (step: Step, to: string, data: `0x${string}`) => {
    if (!address) return;
    setErr(null);
    setBusy(step);
    try {
      await precheck(address, to, data);
      const hash = await sendTransaction({ to, data });
      setDone((d) => ({ ...d, [step]: hash }));
      const r = await waitForReceipt(hash);
      if (!r.ok) throw new Error("The transaction was included but reverted. Nothing moved.");
      await refresh();
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(null);
    }
  };

  const doSign = async () => {
    if (!rule || shape || blocked) return;
    setErr(null);
    setBusy("sign");
    try {
      const signature = await signTypedData(typedData(rule, CONTRACTS.keeper, CHAIN.id));
      setSig({ rule, signature });
      // a new signature is a new rule: it still has to be published before it can run
      setDone((d) => ({ ...d, sign: "signed", publish: undefined, run: undefined }));
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(null);
    }
  };

  const doUsdg = () => {
    const amt = toUnits(usdgApprove);
    if (amt === null) return setErr("Enter the USDG approval as a number.");
    void send("usdg", CHAIN_FACTS.usdg, encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [CONTRACTS.keeper as `0x${string}`, amt] }));
  };

  const doShares = async () => {
    const amt = toUnits(shareApprove);
    if (amt === null) return setErr("Enter the refill approval as a number.");
    try {
      // shares needed to withdraw that much USDG at today's price, plus 1% for the share price moving
      const shares = amt === 0n ? 0n : ((await read<bigint>({ to: vault, abi: VAULT_ABI, fn: "previewWithdraw", args: [amt] })) * 101n) / 100n;
      void send("shares", vault, encodeFunctionData({ abi: VAULT_ABI, functionName: "approve", args: [CONTRACTS.keeper as `0x${string}`, shares] }));
    } catch (e) {
      setErr(explain(e));
    }
  };

  // Only the rule whose hash is publishedRule(owner) on chain can run; publishing moves the nonce on, so older rules die.
  const sigHash = useMemo(
    () => (sig && live ? hashTypedData({ types: RULE_TYPES, primaryType: "Rule", domain: { name: "StockingKeeper", version: "1", chainId: BigInt(CHAIN.id), verifyingContract: CONTRACTS.keeper as `0x${string}` }, message: sig.rule }).toLowerCase() : null),
    [sig, live],
  );
  const sigActive = Boolean(sigHash && w?.publishedRule && w.publishedRule.toLowerCase() === sigHash);
  const sigStale = Boolean(sig && nonce !== null && sig.rule.nonce !== nonce && !sigActive);

  const doPublish = () => {
    if (!sig) return;
    void send("publish", CONTRACTS.keeper, encodeFunctionData({ abi: KEEPER_ABI, functionName: "publish", args: [sig.rule, sig.signature] } as never));
  };
  const doRun = () => {
    if (!sig) return;
    void send("run", CONTRACTS.keeper, encodeFunctionData({ abi: KEEPER_ABI, functionName: "rebalance", args: [sig.rule, sig.signature] } as never));
  };
  const doRevoke = () => void send("revoke", CONTRACTS.keeper, encodeFunctionData({ abi: KEEPER_ABI, functionName: "revoke", args: [] } as never));

  const btn = ({ step, label, onClick, disabled }: { step: Step; label: string; onClick: () => void; disabled?: boolean }) => (
    <button type="button" className="sk-btn sk-btn-solid" disabled={Boolean(blocked) || busy !== null || disabled} onClick={onClick} data-testid={`btn-${step}`}>
      {busy === step ? "Waiting for the wallet…" : label}
    </button>
  );
  const hash = (step: Step) =>
    done[step] && done[step] !== "signed" ? (
      <a className="sk-u font-mono text-[12px]" href={explorerTx(done[step]!)} target="_blank" rel="noreferrer" data-testid={`tx-${step}`}>
        {done[step]!.slice(0, 10)}…
      </a>
    ) : done[step] === "signed" ? (
      <span className="sk-ok text-[13px]" data-testid="signed">
        Signed
      </span>
    ) : null;

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1.1fr_0.9fr]" data-testid="new-stocking">
      <div className="grid grid-cols-1 gap-8">
        {blocked ? (
          <div className="sk-note" role="status" data-testid="new-blocked">
            <p>{blocked}</p>
            {!address && live ? (
              <button type="button" className="sk-btn mt-3" onClick={open}>
                Connect wallet
              </button>
            ) : null}
            {address && live && !onChain ? (
              <button type="button" className="sk-btn mt-3" onClick={() => void switchNetwork()}>
                Switch network
              </button>
            ) : null}
            {!live && !address ? (
              <button type="button" className="sk-btn mt-3" onClick={open}>
                Connect to preview with your balances
              </button>
            ) : null}
          </div>
        ) : null}

        <fieldset className="sk-box grid grid-cols-1 gap-5 p-6">
          <legend className="sk-label px-1">1. The rule</legend>
          <div className={field}>
            <label className={lab} htmlFor="f-vault">
              Vault
            </label>
            <select id="f-vault" className="sk-input" value={vault} onChange={(e) => setVault(e.target.value)} data-testid="f-vault">
              {VAULTS.map((v) => (
                <option key={v.address} value={v.address}>
                  {v.name} ({v.symbol})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div className={field}>
              <label className={lab} htmlFor="f-keep">
                Keep line, USDG
              </label>
              <input id="f-keep" className="sk-input" inputMode="decimal" value={keep} onChange={(e) => setKeep(e.target.value)} data-testid="f-keep" />
            </div>
            <div className={field}>
              <label className={lab} htmlFor="f-low">
                Low line, USDG
              </label>
              <input id="f-low" className="sk-input" inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} data-testid="f-low" />
            </div>
            <div className={field}>
              <label className={lab} htmlFor="f-cap">
                Daily cap, USDG
              </label>
              <input id="f-cap" className="sk-input" inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} data-testid="f-cap" />
            </div>
          </div>
          <div className={field}>
            <label className={lab} htmlFor="f-days">
              Valid for, days
            </label>
            <input id="f-days" className="sk-input sm:max-w-[200px]" inputMode="numeric" value={daysValid} onChange={(e) => setDaysValid(e.target.value)} />
          </div>
          {shape ? (
            <p className="text-[13.5px] sk-bad" data-testid="shape-problem">
              {shape}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-4">
            {btn({ step: "sign", label: "Sign the rule (no gas)", onClick: () => void doSign(), disabled: Boolean(shape) })}
            {hash("sign")}
          </div>
        </fieldset>

        <fieldset className="sk-box grid grid-cols-1 gap-5 p-6">
          <legend className="sk-label px-1">2. Exact approvals</legend>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className={field}>
              <label className={lab} htmlFor="f-ua">
                USDG it may move into the vault
              </label>
              <input id="f-ua" className="sk-input" inputMode="decimal" value={usdgApprove} onChange={(e) => setUsdgApprove(e.target.value)} />
              <p className="text-[12px] text-[var(--color-muted)]">Now: {w?.usdgAllowance != null ? `${fmtUsdg(w.usdgAllowance)} USDG` : live ? "connect to read" : "after deploy"}</p>
            </div>
            <div className={field}>
              <label className={lab} htmlFor="f-sa">
                USDG worth of shares it may bring back
              </label>
              <input id="f-sa" className="sk-input" inputMode="decimal" value={shareApprove} onChange={(e) => setShareApprove(e.target.value)} />
              <p className="text-[12px] text-[var(--color-muted)]">Converted to shares at today&apos;s price, plus 1%.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {btn({ step: "usdg", label: "Approve USDG", onClick: doUsdg })}
            {hash("usdg")}
            {btn({ step: "shares", label: "Approve shares", onClick: () => void doShares() })}
            {hash("shares")}
          </div>
          <p className="text-[12.5px] text-[var(--color-muted)]">Setting either one to 0 later stops that direction at once.</p>
        </fieldset>

        <fieldset className="sk-box grid grid-cols-1 gap-5 p-6">
          <legend className="sk-label px-1">3. Publish, run, or take it down</legend>
          <p className="text-[13.5px] text-[var(--color-muted)]">Publishing makes the signed rule your one active rule and puts it in a contract event so any keeper can find it (about 70,000 to 90,000 gas). Only the last rule you published can run: publishing a new one (to edit the lines) ends the old one, and a signed rule that was never published cannot run. Running the first move yourself pays the 0.10 USDG tip back to you.</p>
          {sigStale ? (
            <p className="sk-note text-[13px]" data-testid="sig-stale">
              This signature is from an older rule (your nonce has moved on since). Sign again to publish.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-4">
            {btn({ step: "publish", label: sigActive ? "Published" : "Publish the rule", onClick: doPublish, disabled: !sig || sigActive || sigStale })}
            {hash("publish")}
            {btn({ step: "run", label: "Run a move now", onClick: doRun, disabled: !sigActive || !preview || preview.direction === 0 })}
            {hash("run")}
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t border-[var(--color-line)] pt-5">
            <button type="button" className="sk-btn" disabled={Boolean(blocked) || busy !== null} onClick={doRevoke} data-testid="btn-revoke">
              {busy === "revoke" ? "Waiting for the wallet…" : "Revoke every rule I signed"}
            </button>
            {hash("revoke")}
          </div>
          {address && done.publish ? (
            <Link className="sk-u text-[13.5px]" href={`/stocking/${address.toLowerCase()}`}>
              See this stocking and its history
            </Link>
          ) : null}
        </fieldset>
        {err ? (
          <p className="sk-note sk-bad" role="alert" data-testid="new-error">
            {err}
          </p>
        ) : null}
      </div>

      <aside className="grid content-start gap-6 lg:sticky lg:top-6">
        <div className="sk-box p-6" data-testid="new-preview">
          <p className="sk-label">With your wallet right now</p>
          {w ? (
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[14px]">
              <dt className="text-[var(--color-muted)]">USDG in the wallet</dt>
              <dd className="tabular-nums" data-testid="new-usdg">{w.usdg === null ? "unread" : fmtUsdg(w.usdg)}</dd>
              <dt className="text-[var(--color-muted)]">In this vault</dt>
              <dd className="tabular-nums">{pos?.assets == null ? "unread" : fmtUsdg(pos.assets)}</dd>
              {live ? (
                <>
                  <dt className="text-[var(--color-muted)]">Moved today</dt>
                  <dd className="tabular-nums">{w.usedToday === null ? "unread" : fmtUsdg(w.usedToday)}</dd>
                </>
              ) : null}
            </dl>
          ) : (
            <p className="mt-3 text-[13.5px] text-[var(--color-muted)]">Connect a wallet to see what this rule would do with your real balances.</p>
          )}
          {preview ? (
            <p className="mt-4 font-display text-[19px]" data-testid="new-plan">
              {preview.direction === 0 ? preview.why : `${preview.why} ${fmtUsdg(preview.amount)} USDG.`}
            </p>
          ) : null}
          {!live && preview ? <p className="mt-2 text-[12px] text-[var(--color-muted)]">Computed in your browser with the contract&apos;s own rules, assuming approvals that cover the move.</p> : null}
        </div>
        <p className="sk-note">{NOT_SAVINGS}</p>
      </aside>
    </div>
  );
}
