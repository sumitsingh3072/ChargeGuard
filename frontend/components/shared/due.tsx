import { type Dispute, dueText, isUrgent } from "@/lib/data";
import { cn } from "@/lib/utils";

/** Ring that empties as the deadline gets closer. */
function DueRing({ days }: { days: number }) {
  const turn = 2 * Math.PI * 9;
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("size-[1.3em] shrink-0 -rotate-90", days <= 3 ? "text-urgent" : "text-brand")}>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="3.5" />
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${Math.min(1, days / 14) * turn} ${turn}`} />
    </svg>
  );
}

/** Time left to reply, with its ring. Without a deadline it shows what happened instead. */
export function Due({ dispute: d, className }: { dispute: Dispute; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", isUrgent(d) ? "font-medium text-urgent" : "text-muted-foreground", className)}>
      {d.daysLeft !== undefined && <DueRing days={d.daysLeft} />} {dueText(d)}
    </span>
  );
}
