import { ArrowDownLeft, BellRing, Check, FileCheck, Pencil, Trophy, X } from "lucide-react";
import { Dot, type Tone } from "@/components/shared/badges";
import type { LogKind } from "@/lib/data";
import { cn } from "@/lib/utils";

const look: Record<LogKind, [typeof Check, Tone, string?]> = {
  new: [ArrowDownLeft, "brand"],
  proof: [FileCheck, "quiet"],
  edit: [Pencil, "quiet"],
  sent: [Check, "brand", "bg-brand-strong text-brand-ink"],
  won: [Trophy, "good"],
  lost: [X, "urgent"],
  warn: [BellRing, "urgent"],
};

export function LogIcon({ kind, className }: { kind: LogKind; className?: string }) {
  const [icon, tone, style] = look[kind];
  return <Dot icon={icon} tone={tone} className={cn("size-9 [&_svg]:size-4 [&_svg]:stroke-[2.25]", style, className)} />;
}
