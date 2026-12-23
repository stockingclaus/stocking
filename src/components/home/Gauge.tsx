"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { explorerAddress, isAddress, shortAddress } from "@/config/brand";
import { SAMPLE_WALLETS, TEAM_RULE_OWNER, VAULTS, keeperLive } from "@/config/contracts";
import { EXAMPLE, checkStocking, type CheckResult } from "@/lib/check";
import { rpcCall } from "@/lib/client";
import { U, afterBalance, clampLine, frac, scaleMax, short, stepFor } from "@/lib/gauge";
import { fmtUsdg, plan } from "@/lib/rule";
import { ArrowRight, ArrowUpRight } from "@/components/site/Icons";
import { tick } from "@/lib/sound";

/*
 * The STOCKING gauge: one real wallet drawn as a stocking, filled to its live USDG balance, with the keep line and the low
 * line of a rule. Dragging a line (or arrow keys on its tab) recomputes, in the browser, the move StockingKeeper would make
 * (lib/rule plan(), the contract's own arithmetic). With a published rule the contract itself is asked by eth_call.
 */

const W = 400;
const H = 450;
const Y_TOP = 84;
const Y_BOT = 436;
const y = (f: number) => Y_BOT - f * (Y_BOT - Y_TOP);
const BODY = "M96 70 V352 C96 410 128 436 182 436 H262 C290 436 306 418 306 394 C306 368 290 350 262 350 H198 V70 Z";
const DIR = ["nothing", "deposit into the vault", "refill from the vault", "held by the vault"];
const BIG = 2n ** 255n;

type Line = "keep" | "low";

export function Gauge({ preset = null, typeIn = false, onRead }: { preset?: bigint | null; typeIn?: boolean; onRead?: (addr: string) => void } = {}) {
  const live = keeperLive();
  const first = (TEAM_RULE_OWNER || SAMPLE_WALLETS[0]).toLowerCase();
  const [input, setInput] = useState(first);
  const [addr, setAddr] = useState(first);
  const [res, setRes] = useState<CheckResult | null>(null);
  const [block, setBlock] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [keep, setKeep] = useState(EXAMPLE.keepAmount);
  const [low, setLow] = useState(EXAMPLE.lowWater);
  const [cap, setCap] = useState(EXAMPLE.maxMovePerDay);
  const [max, setMax] = useState(1_000n * U);
  const [drag, setDrag] = useState<Line | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [typing, setTyping] = useState(false);

  const load = useCallback(async (a: string) => {
    setErr(null);
    if (!isAddress(a)) {
      setErr("Enter a wallet address: 0x followed by 40 hex characters.");
      return;
    }
    setBusy(true);
    try {
      const [r, b] = await Promise.all([checkStocking(a), rpcCall<string>("eth_blockNumber", []).catch(() => null)]);
      const k = r.rule ? BigInt(r.rule.rule.keepAmount) : EXAMPLE.keepAmount;
      const l = r.rule ? BigInt(r.rule.rule.lowWater) : EXAMPLE.lowWater;
      setKeep(k);
      setLow(l);
      setCap(r.rule ? BigInt(r.rule.rule.maxMovePerDay) : EXAMPLE.maxMovePerDay);
      setMax(scaleMax(r.wallet.usdg ?? 0n, k, l));
      setRes(r);
      setAddr(a.toLowerCase());
      setBlock(b ? Number(BigInt(b)) : null);
      onRead?.(a.toLowerCase());
    } catch {
      setErr("The chain could not be read right now. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, [onRead]);

  useEffect(() => {
    // The question types the wallet address into the input by itself, then sends it (skipped under reduced motion).
    const still = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!typeIn || still) {
      const t = setTimeout(() => void load(first), 0);
      return () => clearTimeout(t);
    }
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      i += 1;
      setInput(first.slice(0, i));
      tick();
      if (i < first.length) timer = setTimeout(step, 26 + Math.random() * 30);
      else {
        setTyping(false);
        void load(first);
      }
    };
    timer = setTimeout(() => {
      setTyping(true);
      setInput("");
      step();
    }, 450);
    return () => clearTimeout(timer);
  }, [load, first, typeIn]);

  // A keep amount chosen before the panel opened: keep line there, low line half a gap under it.
  useEffect(() => {
    if (preset === null || !res) return;
    const t = setTimeout(() => {
      const low = preset - (preset / 2n > 50n * U ? preset / 2n : 50n * U);
      const l = low < 0n ? 0n : low;
      setKeep(preset);
      setLow(l);
      setMax(scaleMax(res.wallet.usdg ?? 0n, preset, l));
    }, 0);
    return () => clearTimeout(t);
  }, [preset, res]);

  const wallet = res?.wallet.usdg ?? 0n;
  const ruleKeep = res?.rule ? BigInt(res.rule.rule.keepAmount) : EXAMPLE.keepAmount;
  const ruleLow = res?.rule ? BigInt(res.rule.rule.lowWater) : EXAMPLE.lowWater;
  const moved = keep !== ruleKeep || low !== ruleLow;
  const ruleVault = res?.rule ? VAULTS.find((v) => v.address === res.rule!.rule.vault.toLowerCase()) : null;

  const p = useMemo(() => {
    if (!res) return null;
    const w = res.wallet;
    const pos = ruleVault ? w.positions.find((x) => x.vault === ruleVault.address) : null;
    const best = w.positions.reduce((a, x) => ((x.assets ?? 0n) > a ? (x.assets ?? 0n) : a), 0n);
    const onRule = live && res.rule;
    return plan(
      { keepAmount: keep, lowWater: low, maxMovePerDay: cap },
      {
        wallet: w.usdg ?? 0n,
        usedToday: w.usedToday ?? 0n,
        usdgAllowance: onRule ? (w.usdgAllowance ?? 0n) : BIG,
        redeemable: onRule ? (pos?.redeemableByKeeper ?? 0n) : best,
      },
    );
  }, [res, keep, low, cap, live, ruleVault]);
  const after = p ? afterBalance(wallet, p) : wallet;
  const step = stepFor(max);

  const valueAt = (clientY: number) => {
    const r = svg.current!.getBoundingClientRect();
    const uy = ((clientY - r.top) * H) / r.height;
    const f = Math.max(0, Math.min(1, (Y_BOT - uy) / (Y_BOT - Y_TOP)));
    return BigInt(Math.round(f * Number(max / U))) * U;
  };
  const set = (which: Line, v: bigint) => {
    if (which === "keep") setKeep(clampLine("keep", v, low, max, step));
    else setLow(clampLine("low", v, keep, max, step));
  };
  const onKey = (which: Line) => (e: React.KeyboardEvent) => {
    const cur = which === "keep" ? keep : low;
    const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? step : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -step : e.key === "PageUp" ? step * 10n : e.key === "PageDown" ? -step * 10n : 0n;
    if (!d) return;
    e.preventDefault();
    set(which, cur + d);
  };
  const startDrag = (which: Line) => (e: React.PointerEvent) => {
    e.preventDefault();
    svg.current?.setPointerCapture(e.pointerId);
    setDrag(which);
  };

  const fill = res ? frac(wallet, max) : 0;
  const yKeep = y(frac(keep, max));
  const yLow = y(frac(low, max));
  const yAfter = y(frac(after, max));
  const ticks = [0, 1, 2, 3, 4, 5].map((k) => k / 5);

  const word = !p ? "Reading…" : p.direction === 1 ? "Deposit" : p.direction === 2 ? "Refill" : "Nothing to do";
  const wordClass = p?.direction === 1 ? "" : p?.direction === 2 ? "refill" : "none";
  const sample = !TEAM_RULE_OWNER && SAMPLE_WALLETS.includes(addr as `0x${string}`);

  return (
    <div data-testid="stocking-check">
      {/* the question and the input that fills itself */}
      <form
        className="sk-ask"
        onSubmit={(e) => {
          e.preventDefault();
          void load(input.trim());
        }}
      >
        <label className="sr-only" htmlFor="check-addr">
          Wallet address
        </label>
        <input id="check-addr" className="font-mono" placeholder="0x… any Robinhood Chain wallet" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} autoComplete="off" data-testid="check-input" />
        {typing ? <span className="sk-caret mr-3" aria-hidden="true" /> : null}
        <button type="submit" className={`sk-send ${busy || typing ? "busy" : ""}`} disabled={busy} aria-label={live ? "Ask the contract" : "Read this wallet"} data-testid="check-run">
          <ArrowUpRight size={14} />
        </button>
      </form>
      {err ? (
        <p className="mt-3 text-center text-[14px] sk-bad" role="alert">
          {err}
        </p>
      ) : null}
      {!TEAM_RULE_OWNER ? (
        <p className="mx-auto mt-3 max-w-[576px] text-center text-[13px] text-[var(--color-muted)]">
          Other real wallets:{" "}
          {SAMPLE_WALLETS.filter((w) => w !== addr).map((w, i) => (
            <span key={w}>
              {i ? ", " : ""}
              <button
                type="button"
                className="sk-u font-mono"
                onClick={() => {
                  setInput(w);
                  void load(w);
                }}
              >
                {shortAddress(w)}
              </button>
            </span>
          ))}
          . The answer shows what the chain says now, not what will happen.
        </p>
      ) : null}

      <div className="sk-instrument mt-8 grid grid-cols-1 gap-2 pt-6 sm:grid-cols-[minmax(0,320px)_minmax(0,1fr)] sm:gap-8" aria-live="polite">
        <div className="min-w-0">
          <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className={`sk-gauge mx-auto block h-auto w-full max-w-[340px] ${drag ? "dragging" : ""}`}
            role="group"
            aria-label="Stocking gauge: wallet balance, keep line and low line"
            onPointerMove={(e) => {
              if (drag) set(drag, valueAt(e.clientY));
            }}
            onPointerUp={() => setDrag(null)}
            onPointerCancel={() => setDrag(null)}
            data-testid="gauge"
          >
            <defs>
              <clipPath id="stocking-body">
                <path d={BODY} />
              </clipPath>
              <linearGradient id="gauge-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#4377ba" />
                <stop offset="1" stopColor="#12448a" />
              </linearGradient>
            </defs>
            {/* the string and the hook */}
            <path d="M0 6 Q200 20 400 6" fill="none" stroke="#fbd279" strokeOpacity="0.8" strokeWidth="2" />
            <path d="M147 13 V24 C147 31 140 34 134 30" fill="none" stroke="#faf0ad" strokeWidth="2.5" strokeLinecap="round" />
            {ticks.map((t) => (
              <g key={t}>
                <line x1="72" x2="84" y1={y(t)} y2={y(t)} stroke="rgb(253 252 250 / 0.3)" strokeWidth="1.5" />
                <text x="66" y={y(t) + 5} textAnchor="end" fontSize="15" fill="#bfcfff" className="tnum">
                  {short((max * BigInt(Math.round(t * 5))) / 5n)}
                </text>
              </g>
            ))}
            <path d={BODY} fill="#01193e" />
            <g clipPath="url(#stocking-body)">
              <rect className="fill" x="90" y="0" width="230" height={H} fill="url(#gauge-fill)" style={{ transform: `translateY(${y(fill)}px)` }} />
            </g>
            <path d={BODY} fill="none" stroke="#fdfcfa" strokeWidth="3" strokeLinejoin="round" />
            {res && fill > 0.14 ? (
              <text x="106" y={y(fill) + 22} fontSize="15" fontWeight="700" fill="#fdfcfa" className="tnum">
                {fmtUsdg(wallet, 0)} now
              </text>
            ) : null}
            <rect x="78" y="34" width="138" height="36" rx="12" fill="#fdfcfa" />
            <g className="after" style={{ transform: `translateY(${yAfter}px)`, opacity: p && p.direction !== 0 ? 1 : 0 }}>
              <line x1="96" x2="306" y1="0" y2="0" stroke="#fdfcfa" strokeWidth="1.5" strokeDasharray="3 4" />
              <text x="104" y="-7" fontSize="14" fill="#fdfcfa">
                after the move
              </text>
            </g>
            {(["keep", "low"] as Line[]).map((which) => {
              const ly = which === "keep" ? yKeep : yLow;
              const v = which === "keep" ? keep : low;
              const color = which === "keep" ? "#fbd279" : "#f45804";
              const tabY = which === "keep" ? ly - 28 : ly + 2;
              return (
                <g key={which}>
                  <line x1="80" x2="320" y1={ly} y2={ly} stroke={color} strokeWidth={which === "keep" ? 3 : 2.5} strokeDasharray={which === "low" ? "7 5" : undefined} />
                  <line x1="80" x2="320" y1={ly} y2={ly} stroke="transparent" strokeWidth="20" className="handle" onPointerDown={startDrag(which)} />
                  <g
                    className="handle"
                    tabIndex={0}
                    role="slider"
                    aria-label={which === "keep" ? "Keep line, USDG" : "Low line, USDG"}
                    aria-valuemin={0}
                    aria-valuemax={Number(max / U)}
                    aria-valuenow={Number(v / U)}
                    aria-valuetext={`${fmtUsdg(v, 0)} USDG`}
                    onPointerDown={startDrag(which)}
                    onKeyDown={onKey(which)}
                    data-testid={`line-${which}`}
                  >
                    <rect className="tab" x="318" y={tabY} width="82" height="26" rx="13" fill={color} />
                    <text x="359" y={tabY + 18} textAnchor="middle" fontSize="14" fontWeight="700" fill={which === "keep" ? "#01193e" : "#fdfcfa"} className="tnum">
                      {which === "keep" ? "Keep" : "Low"} {short(v)}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
          <p className="mt-2 text-center text-[13px] text-[var(--color-muted)]">Drag the gold keep line or the dashed low line.</p>
        </div>

        <div className="grid min-w-0 content-start gap-5">
          <div>
            <p className="sk-label">
              Wallet{" "}
              <a className="sk-u font-mono text-[13px] text-[var(--color-ink)]" href={explorerAddress(addr)} target="_blank" rel="noreferrer">
                {shortAddress(addr)}
              </a>
            </p>
            {sample ? <p className="text-[13px] text-[var(--color-muted)]">A real wallet picked from recent USDG transfers. Not ours, no rule.</p> : null}
            <p className="mt-2 text-[30px] font-bold leading-none tnum" data-testid="check-usdg">
              {res ? (res.wallet.usdg === null ? "unread" : `${fmtUsdg(res.wallet.usdg)}`) : <span className="sk-skel">0,000.00</span>} <span className="text-[16px] font-semibold text-[var(--color-muted)]">USDG</span>
            </p>
            <p className="mt-1 text-[13px] text-[var(--color-muted)]">
              {res?.wallet.positions.filter((x) => (x.assets ?? 0n) > 0n).map((x) => `${fmtUsdg(x.assets!)} in ${x.name}`).join(" · ") || (res ? "No shares in the listed vaults." : "")}
              {block ? `${res ? " " : ""}Read at block ${block.toLocaleString("en-US")}.` : ""}
            </p>
          </div>

          <div className="border-t border-[var(--color-line)] pt-5">
            <p className="sk-label">{moved ? "With the lines where you put them" : res?.rule ? "With this wallet's published rule" : "With the example rule"}, the move right now</p>
            <p className={`sk-move-word mt-2 ${wordClass}`} data-testid="gauge-move">
              {word}
            </p>
            {p && p.direction !== 0 ? (
              <p className="mt-2 text-[17px]">
                <span className="font-bold tnum">{fmtUsdg(p.amount)} USDG</span> {p.direction === 1 ? `into ${ruleVault?.name ?? "the vault"}, shares in this wallet's name` : `back from ${ruleVault?.name ?? "the vault"}`}
              </p>
            ) : null}
            {p ? <p className="mt-1 text-[14px] text-[var(--color-muted)]">{p.why}{p.direction !== 0 ? " 0.10 USDG of it pays whoever runs the move." : ""}</p> : null}
            <dl className="mt-4 grid grid-cols-3 gap-3 text-[14px]">
              {[
                ["Keep line", keep, "#fbd279"],
                ["Low line", low, "#ff7a3c"],
                ["Daily cap", cap, "#bfcfff"],
              ].map(([k, v, c]) => (
                <div key={k as string}>
                  <dt className="sk-label" style={{ color: c as string }}>
                    {k as string}
                  </dt>
                  <dd className="tnum font-semibold">{fmtUsdg(v as bigint, 0)}</dd>
                </div>
              ))}
            </dl>
            {moved ? (
              <button
                type="button"
                className="sk-u mt-3 text-[14px]"
                onClick={() => {
                  setKeep(ruleKeep);
                  setLow(ruleLow);
                }}
              >
                Put the lines back
              </button>
            ) : null}
          </div>

          {res?.onChain ? (
            <div className="border-t border-[var(--color-line)] pt-4 text-[14px]" data-testid="check-onchain">
              <p>
                The contract, asked by eth_call for the published rule (keep {fmtUsdg(ruleKeep, 0)}, low {fmtUsdg(ruleLow, 0)}, vault {res.vaultName}):{" "}
                <strong>{res.onChain.ok ? (res.onChain.direction === 0 ? "No move now." : `Yes: ${DIR[res.onChain.direction]}, ${fmtUsdg(res.onChain.amount)} USDG.`) : `No move now. ${res.onChain.reason}`}</strong>
              </p>
              <Link className="sk-u mt-1 inline-block text-[13.5px]" href={`/stocking/${addr}`}>
                Rule and history of this stocking
              </Link>
            </div>
          ) : res ? (
            <p className="border-t border-[var(--color-line)] pt-4 text-[13.5px] text-[var(--color-muted)]" data-testid="check-example">
              {res.note}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function GaugeCta() {
  return (
    <Link href="/new" className="sk-btn sk-btn-solid" data-testid="hero-new">
      Hang a stocking on your wallet <ArrowRight size={14} />
    </Link>
  );
}
