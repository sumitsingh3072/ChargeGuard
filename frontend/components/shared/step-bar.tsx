import { cn } from "@/lib/utils";

/** One section of a progress bar, filled up to `share` (0 to 1). */
export function StepBar({ share, className }: { share: number; className?: string }) {
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-current/15", className)}>
      <span className="block h-full origin-left rounded-full bg-current transition-transform duration-600 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: `scaleX(${share})` }} />
    </span>
  );
}
