"use client";

import { useEffect } from "react";

const signs = ["pointerdown", "keydown", "focusin", "pointerover"] as const;

/** Runs once, when someone first uses the page or points at a button. Just loading the page doesn't count. */
export function useIntent(run: () => void) {
  useEffect(() => {
    const stop = () => signs.forEach((s) => removeEventListener(s, on));
    const on = (e: Event) => {
      if (e.type === "pointerover" && !(e.target instanceof Element && e.target.closest("button, input"))) return;
      stop();
      run();
    };
    signs.forEach((s) => addEventListener(s, on, { passive: true }));
    return stop;
    // Meant to run one time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
