"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface Month { month: string; won: number; lost: number }

/** Disputes won and lost each month, stacked. Hover, tap or tab to a month for its numbers. */
export function ResultsChart({ months, className }: { months: Month[]; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const most = Math.max(1, ...months.map((m) => m.won + m.lost));
  return (
    <ul className={cn("grid auto-cols-fr grid-flow-col", className)} onMouseLeave={() => setAt(null)}>
      {months.map((m, i) => (
        <li key={m.month} className="relative flex">
          <button
            type="button"
            aria-label={`${m.month}: ${m.won} won, ${m.lost} lost`}
            onMouseEnter={() => setAt(i)}
            onFocus={() => setAt(i)}
            onBlur={() => setAt(null)}
            onClick={() => setAt(i)}
            className={cn("flex w-full cursor-default flex-col rounded-xl px-[13%] pt-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", at === i && "bg-muted")}
          >
            <span className="flex w-full flex-1 flex-col justify-end gap-0.5">
              {m.lost > 0 && <span className="rounded-[6px] bg-chart-2" style={{ height: `${(m.lost / most) * 100}%` }} />}
              {m.won > 0 && <span className="rounded-[6px] bg-chart-1" style={{ height: `${(m.won / most) * 100}%` }} />}
            </span>
            <span className="py-2 text-center text-[13px] text-muted-foreground">{m.month}</span>
          </button>
          {at === i && (
            <div aria-hidden className={cn("pointer-events-none absolute bottom-full z-10 mb-1 w-28 rounded-xl border bg-popover p-3 text-sm shadow-lg", i < 2 ? "left-0" : i > months.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2")}>
              <p className="mb-1.5 font-semibold">{m.month}</p>
              {([["Won", m.won, "bg-chart-1"], ["Lost", m.lost, "bg-chart-2"]] as const).map(([name, n, color]) => (
                <p key={name} className="flex items-center gap-2 text-muted-foreground"><span className={cn("size-2 rounded-full", color)} /> {name} <span className="ml-auto font-medium text-foreground tabular-nums">{n}</span></p>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
