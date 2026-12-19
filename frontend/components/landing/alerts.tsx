"use client";

import { useInView } from "motion/react";
import { useRef } from "react";
import { AlertMessage } from "@/components/shared/brand";
import { AnimatedList } from "@/components/ui/animated-list";
import { money, samples } from "@/lib/data";

/** Alerts arriving one after another. */
export function Alerts() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  return (
    <div ref={ref} className="h-[300px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_72%,transparent)]">
      {inView && (
        <AnimatedList delay={1300} className="gap-3">
          {[...samples.slice(0, 5)].reverse().map((d) => (
            <AlertMessage by="WhatsApp" key={d.id} title={`New dispute for ${money(d)}`} text={`${d.customer}. Reply by ${d.when}.`} className="w-full" />
          ))}
        </AnimatedList>
      )}
    </div>
  );
}
