"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { type ApiError, refresh } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Stands in for a part that is still loading, or says why it didn't load. */
export function Loading({ error, className }: { error?: ApiError; className?: string }) {
  const [slow, setSlow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  const again = async () => {
    setBusy(true);
    await refresh();
    setBusy(false);
  };
  return (
    <div role="status" className={cn("grid min-h-64 place-items-center rounded-[24px] bg-muted p-8 text-center", !error && "animate-pulse", className)}>
      {error ? (
        <div>
          <p className="mb-5 max-w-[40ch] text-muted-foreground">{error.message}</p>
          <Button busy={busy} onClick={again}>Try again</Button>
        </div>
      ) : <p className={cn("text-[15px] text-muted-foreground", !slow && "sr-only")}>{slow ? "The server was asleep. It’s waking up now." : "Loading"}</p>}
    </div>
  );
}
