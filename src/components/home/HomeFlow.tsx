"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Gauge } from "@/components/home/Gauge";
import { Panel, PanelHead } from "@/components/site/Panel";
import { StoryScene } from "@/components/scene/StoryScene";
import { NewStocking } from "@/components/stocking/NewStocking";
import { bell } from "@/lib/sound";
import { U } from "@/lib/gauge";

export type StoryFacts = {
  vault: string;
  /** Lines already written from the live read (or the honest "could not be read" line). */
  lines: string[];
  note: string;
};

type Stage = "all" | "hero" | "story" | "panel";

/* The four answers to "How much should stay in your wallet?": a keep line in USDG, or your own. */
const CHOICES: { label: string; keep: bigint | null; icon: string }[] = [
  { label: "100 USDG", keep: 100n * U, icon: "100" },
  { label: "500 USDG", keep: 500n * U, icon: "500" },
  { label: "1,000 USDG", keep: 1_000n * U, icon: "1000" },
  { label: "Custom", keep: null, icon: "custom" },
];

/*
 * The home page as one story: the title over the night scene with a round Enter button; Enter dives into
 * the scene, live narration lines appear one by one, then a question with four icon answers; the answer opens the navy
 * glass panel over the scene with the working gauge, the rule editor and the vault table.
 * Without JavaScript, under reduced motion or in a hidden tab the stage stays "all": every part is on the page at once.
 */
export function HomeFlow({ facts, title, sub, after }: { facts: StoryFacts; title: [string, string]; sub: string; after: React.ReactNode }) {
  const [stage, setStage] = useState<Stage>("all");
  const [line, setLine] = useState(0);
  const [preset, setPreset] = useState<bigint | null>(null);
  const [typeIn, setTypeIn] = useState(false);
  const [editorKey, setEditorKey] = useState("0");
  const panel = useRef<HTMLDivElement>(null);
  const total = facts.lines.length + 1; // the lines, then the question

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || document.visibilityState === "hidden") return;
    const t = setTimeout(() => setStage("hero"), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("diving", stage === "story");
    return () => root.classList.remove("diving");
  }, [stage]);

  const enter = useCallback(() => {
    bell();
    setLine(0);
    setStage("story");
    window.scrollTo({ top: 0 });
  }, []);

  const openPanel = useCallback((keep: bigint | null) => {
    bell();
    setPreset(keep);
    setTypeIn(true);
    setEditorKey(keep === null ? "custom" : String(keep / U));
    setStage("panel");
    setTimeout(() => {
      panel.current?.scrollIntoView({ block: "start" });
      if (keep === null) document.querySelector<HTMLElement>('[data-testid="line-keep"]')?.focus({ preventScroll: true });
    }, 60);
  }, []);

  // Narration: each line stays for a moment, then the next; the question waits for an answer.
  useEffect(() => {
    if (stage !== "story" || line >= total - 1) return;
    const t = setTimeout(() => setLine((l) => l + 1), line === 0 ? 3200 : 3000);
    return () => clearTimeout(t);
  }, [stage, line, total]);

  // On the title screen a scroll down or the arrow key is the same as Enter.
  useEffect(() => {
    if (stage !== "hero") return;
    const wheel = (e: WheelEvent) => {
      if (e.deltaY > 12) enter();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        enter();
      }
    };
    let y0 = 0;
    const ts = (e: TouchEvent) => (y0 = e.touches[0]?.clientY ?? 0);
    const tm = (e: TouchEvent) => {
      if (y0 - (e.touches[0]?.clientY ?? y0) > 40) enter();
    };
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("keydown", key);
    window.addEventListener("touchstart", ts, { passive: true });
    window.addEventListener("touchmove", tm, { passive: true });
    return () => {
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("touchstart", ts);
      window.removeEventListener("touchmove", tm);
    };
  }, [stage, enter]);

  const story = stage === "story";
  return (
    <div className="hf" data-stage={stage} data-testid="home-flow">
      {/* 1. Title over the night scene */}
      <section className="hf-hero" aria-labelledby="hf-title">
        <h1 id="hf-title" className="sk-display">
          {title[0]}
          <br />
          {title[1]}
        </h1>
        <p className="hf-sub">{sub}</p>
        <a
          href="#story"
          className="sk-enter mt-6"
          data-testid="enter"
          onClick={(e) => {
            if (stage === "all") return;
            e.preventDefault();
            enter();
          }}
        >
          Enter
        </a>
        <a
          href="#gauge"
          className="sk-quiet hf-skip"
          data-testid="skip"
          onClick={(e) => {
            if (stage === "all") return;
            e.preventDefault();
            openPanel(null);
          }}
        >
          Skip to the gauge
        </a>
      </section>

      {/* 2. The dive: narration lines with live values, then the question */}
      <section id="story" className="hf-story st" aria-label="What the chain says right now" aria-live={story ? "polite" : undefined}>
        <StoryScene />
        <div className="hf-lines">
          {facts.lines.map((l, i) => (
            <p key={l} className={`sk-narration hf-line ${!story || line === i ? "on" : ""}`} data-testid={`story-line-${i}`}>
              {l}
              {i === facts.lines.length - 1 ? <span className="hf-note">{facts.note}</span> : null}
            </p>
          ))}
          <div className={`hf-line hf-ask ${!story || line === total - 1 ? "on" : ""}`}>
            <p className="sk-narration">How much should stay in your wallet?</p>
            <ul className="hf-choices" data-testid="choices">
              {CHOICES.map((c, i) => (
                <li key={c.label} style={{ ["--i" as string]: i }}>
                  <a
                    href="#gauge"
                    onClick={(e) => {
                      if (stage === "all") return;
                      e.preventDefault();
                      openPanel(c.keep);
                    }}
                    data-testid={`choice-${i}`}
                  >
                    <img src={`/scene/icons/${c.icon}.webp`} alt="" width={64} height={64} />
                    <span>{c.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {story ? (
          <button type="button" className="hf-next" onClick={() => setLine((l) => Math.min(total - 1, l + 1))} aria-label="Next line" hidden={line >= total - 1}>
            Next
          </button>
        ) : null}
      </section>

      {/* 3. The panel over the scene: the gauge, the rule editor, the vaults */}
      <section className="hf-panel sk-wrap" ref={panel} id="gauge">
        <Panel chip="Gauge" width="wide" key={stage === "panel" ? "open" : "rest"}>
          <PanelHead title="Whose wallet should we read?" lede="A real Robinhood Chain wallet, its USDG read live, and the move one signed rule would make with it. Drag the lines to try your own." />
          <div className="sk-panel-body">
            <Gauge preset={preset} typeIn={typeIn} />
            <section className="sk-sec mt-10" id="sign">
              <h2 className="sk-h2">Sign this rule</h2>
              <p className="sk-body mb-6 max-w-[720px]">The same lines as a real EIP-712 rule for your own wallet: sign it, set exact approvals, publish. Nothing is sent without a click, and every step says what it does first.</p>
              <NewStocking key={editorKey} initialKeep={preset === null ? undefined : String(preset / U)} />
            </section>
            {after}
          </div>
        </Panel>
      </section>
    </div>
  );
}
