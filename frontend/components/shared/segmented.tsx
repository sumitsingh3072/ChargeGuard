"use client";

import * as m from "motion/react-m";
import { useId } from "react";
import { cn } from "@/lib/utils";

interface Props<T extends string> {
  items: { id: T; name: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  /** Says what the buttons switch between. */
  label: string;
  /** `bar` sits in a grey track. `loose` wraps freely and marks the choice in blue. */
  look?: "bar" | "loose";
  className?: string;
}

/** A row of choices with a marker that slides to the one picked. */
export function Segmented<T extends string>({ items, value, onChange, label, look = "bar", className }: Props<T>) {
  const id = useId();
  const bar = look === "bar";
  return (
    <div role="group" aria-label={label} className={cn("flex", bar ? "rounded-full bg-muted p-1 max-sm:w-full max-sm:justify-between" : "flex-wrap gap-1", className)}>
      {items.map((item) => {
        const on = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(item.id)}
            className={cn(
              "relative rounded-full font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              bar ? "h-9 px-2 text-[13px] min-[380px]:px-2.5 min-[380px]:text-sm sm:px-4 sm:text-[15px]" : "h-10 px-4 text-[15px]",
              on ? (bar ? "text-foreground" : "text-brand-ink") : "text-muted-foreground hover:text-foreground",
            )}
          >
            {on && <m.span layoutId={id} className={cn("absolute inset-0 rounded-full", bar ? "bg-card shadow-sm dark:bg-accent" : "bg-brand-strong")} transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
            <span className="relative">{item.name}{item.count !== undefined && <span className="ml-1.5 tabular-nums opacity-60">{item.count}</span>}</span>
          </button>
        );
      })}
    </div>
  );
}
