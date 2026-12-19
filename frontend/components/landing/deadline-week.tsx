"use client";

import { useInView } from "motion/react";
import * as m from "motion/react-m";
import { useRef } from "react";
import { Initials } from "@/components/shared/initials";
import { money, samples } from "@/lib/data";
import { cn } from "@/lib/utils";

const week = ["Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Mon"];

/** The next seven days with the replies due on each. */
export function DeadlineWeek() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  return (
    <div ref={ref}>
      <div className="grid gap-1.5 sm:grid-cols-7 sm:gap-2">
        {week.map((w, i) => {
          const d = samples.find((x) => x.daysLeft === i);
          const hot = d && i <= 3;
          return (
            <div key={w} className={cn("flex min-h-14 items-center justify-between gap-3 rounded-2xl p-2 sm:h-44 sm:flex-col sm:items-stretch", i === 0 ? "bg-brand-soft" : "bg-foreground/[0.03]")}>
              <p className="px-1.5 pt-1 text-sm text-muted-foreground"><span className="font-semibold text-foreground">{15 + i}</span> {i === 0 ? "Today" : w}</p>
              {d && (
                <m.div
                  initial={{ opacity: 0, y: 24, scale: 0.9 }}
                  animate={inView ? { opacity: 1, y: 0, scale: 1 } : undefined}
                  transition={{ type: "spring", stiffness: 260, damping: 22, delay: 0.15 * i }}
                  className={cn("rounded-xl p-2.5 max-sm:flex max-sm:items-center max-sm:gap-2.5 max-sm:py-1.5 max-sm:pr-3.5 max-sm:pl-1.5", hot ? "bg-(--pop) text-(--pop-ink)" : "bg-(--calm) text-(--calm-ink)")}
                >
                  <Initials name={d.customer} onSky className="size-7 text-[11px]" />
                  <p className="text-[15px] leading-tight sm:mt-2 font-semibold">{money(d)}</p>
                </m.div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
