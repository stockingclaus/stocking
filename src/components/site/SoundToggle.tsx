"use client";

import { useEffect, useState } from "react";
import { bell, setSound, soundOn } from "@/lib/sound";
import { SoundOffIcon, SoundOnIcon } from "@/components/site/Icons";

export function SoundToggle({ className = "" }: { className?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOn(soundOn()), 0);
    const h = (e: Event) => setOn(Boolean((e as CustomEvent).detail));
    window.addEventListener("stocking-sound", h);
    return () => {
      clearTimeout(t);
      window.removeEventListener("stocking-sound", h);
    };
  }, []);
  return (
    <button
      type="button"
      className={`sk-round ${className}`}
      aria-pressed={on}
      aria-label={on ? "Sound on. Turn it off" : "Sound off. Turn it on"}
      data-testid="sound"
      onClick={() => {
        setSound(!on);
        setOn(!on);
        if (!on) setTimeout(bell, 30);
      }}
    >
      {on ? <SoundOnIcon size={18} /> : <SoundOffIcon size={18} />}
    </button>
  );
}
