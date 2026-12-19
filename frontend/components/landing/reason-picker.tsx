"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";
import { Dot } from "@/components/shared/badges";
import { Segmented } from "@/components/shared/segmented";

const reasons: Record<string, [string, string][]> = {
  "Not received": [["Tracking history", "Courier"], ["Door photo or signature", "Courier"], ["Invoice and address", "Your store"], ["Shipping policy", "Your policies"]],
  "Not as described": [["Product page", "Your store"], ["Customer messages", "Your upload"], ["Photo of the packed item", "Your upload"], ["Return policy", "Your policies"]],
  "Not authorised": [["Payment verification", "Gateway"], ["Earlier orders", "Your store"], ["Matching address", "Your store"], ["Tracking history", "Courier"]],
  "Charged twice": [["Both payment records", "Gateway"], ["Both invoices", "Your store"], ["Tracking for each order", "Courier"]],
};

const names = Object.keys(reasons).map((name) => ({ id: name, name }));

/** Pick a reason to see which proof is collected for it. */
export function ReasonPicker() {
  const [active, setActive] = useState(names[0].id);
  return (
    <div className="flex h-full flex-col">
      <Segmented look="loose" label="Reason" value={active} onChange={setActive} items={names} className="-mx-1" />
      <div className="relative mt-5 min-h-[216px]">
        <AnimatePresence mode="popLayout" initial={false}>
          <m.ul key={active} exit={{ opacity: 0, filter: "blur(4px)" }} transition={{ duration: 0.15 }}>
            {reasons[active].map(([name, from], i) => (
              <m.li
                key={name}
                initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ delay: i * 0.05, duration: 0.3 }}
                className="flex h-[54px] items-center gap-3 border-b last:border-0"
              >
                <Dot />
                <span className="font-medium">{name}</span>
                <span className="ml-auto text-sm text-muted-foreground">{from}</span>
              </m.li>
            ))}
          </m.ul>
        </AnimatePresence>
      </div>
    </div>
  );
}
