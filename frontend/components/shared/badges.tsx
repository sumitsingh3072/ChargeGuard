import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const tones = {
  good: "bg-good-soft text-good",
  urgent: "bg-urgent-soft text-urgent",
  brand: "bg-brand-soft text-brand-text",
  quiet: "bg-muted text-foreground",
};
export type Tone = keyof typeof tones;

/** Short status, such as Ready or Lost. */
export function Pill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold", tones[tone])}>{children}</span>;
}

/** A boxed message inside a page. */
export function Note({ tone, title, className, children }: { tone: Tone; title?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("rounded-2xl p-4 text-[15px]", tones[tone], tone === "urgent" && "text-foreground", className)}>
      {title && <p className="mb-1 font-semibold text-urgent">{title}</p>}
      {children}
    </div>
  );
}

/** Round tick. Pass another icon or tone for other states. */
export function Dot({ tone = "good", icon: Icon = Check, label, className }: { tone?: Tone; icon?: typeof Check; label?: string; className?: string }) {
  return <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", tones[tone], className)}><Icon aria-hidden={!label} aria-label={label} className="size-[58%]" strokeWidth={3.25} /></span>;
}

/** Counter on a navigation item. */
export function CountBadge({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return <span className={cn("grid h-5 min-w-5 place-items-center rounded-full bg-(--pop) px-1.5 text-[11px] leading-none font-bold text-(--pop-ink) tabular-nums", className)}>{n}<span className="sr-only"> need a reply</span></span>;
}
