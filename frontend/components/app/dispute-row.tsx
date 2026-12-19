"use client";

import { Check } from "lucide-react";
import * as m from "motion/react-m";
import { forwardRef, memo } from "react";
import { Pill } from "@/components/shared/badges";
import { Due } from "@/components/shared/due";
import { Initials } from "@/components/shared/initials";
import { type Dispute, flagNames, money } from "@/lib/data";

function Status({ dispute: d }: { dispute: Dispute }) {
  if (d.stage === "closed") return <Pill tone={d.outcome === "Won" ? "good" : d.outcome === "Lost" ? "urgent" : "quiet"}>{d.outcome}</Pill>;
  if (d.stage === "bank") return <span className="text-[15px] text-muted-foreground">{d.working ? "Sending" : "In review"}</span>;
  if (d.working) return <span className="text-[15px] text-muted-foreground">Writing the reply</span>;
  if (d.flag) return <Pill tone="urgent">{flagNames[d.flag]}</Pill>;
  if (d.missing) return <span className="text-[15px] text-muted-foreground">{d.missing} proof missing</span>;
  return <Pill tone="good"><Check aria-hidden className="size-3.5" strokeWidth={3} /> Ready</Pill>;
}

interface Props {
  dispute: Dispute;
  onOpen: (id: string) => void;
}

/** One line in the dispute list. Only redraws when its own dispute changes. */
export const DisputeRow = memo(forwardRef<HTMLLIElement, Props>(function DisputeRow({ dispute: d, onOpen }, ref) {
  const flag = d.stage === "open" && d.flag;
  return (
    <m.li ref={ref} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.22 }}>
      <button type="button" onClick={() => onOpen(d.id)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 rounded-2xl px-3 py-3.5 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring md:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_120px]">
        <Initials name={d.customer} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{d.customer}</span>
          {flag && <span className="block truncate text-sm font-medium text-urgent md:hidden">{flagNames[flag]}</span>}
          <span className={`block truncate text-sm text-muted-foreground ${flag ? "max-md:hidden" : ""}`}>{d.reason}</span>
        </span>
        <Due dispute={d} className="text-[15px] max-md:hidden" />
        <span className="max-md:hidden"><Status dispute={d} /></span>
        <span className="text-right">
          <span className="block text-[17px] font-semibold tabular-nums">{money(d)}</span>
          <span className="block text-sm text-muted-foreground max-md:hidden">{d.gateway}</span>
          <Due dispute={d} className="text-sm md:hidden [&_svg]:hidden" />
        </span>
      </button>
    </m.li>
  );
}));
