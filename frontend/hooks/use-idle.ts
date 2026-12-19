"use client";

import { useEffect } from "react";

/** Runs once the page has settled. Used to fetch code for panels that open on a click. */
export function useIdle(run: () => void) {
  useEffect(() => {
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(() => run(), { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(run, 1200);
    return () => clearTimeout(id);
    // Meant to run one time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
