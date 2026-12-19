import { FileSpreadsheet, Mail } from "lucide-react";
import { type Brand, markOf } from "@/lib/brands";
import { cn } from "@/lib/utils";

export function BrandIcon({ name, className, mono }: { name: Brand; className?: string; mono?: boolean }) {
  const mark = markOf(name);
  if (!mark) return <FileSpreadsheet aria-hidden className={cn("size-5", className)} style={mono ? undefined : { color: "#12714a" }} />;
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={cn("size-5", className)} fill="currentColor" style={mono ? undefined : { color: `#${mark.hex}` }}>
      <path d={mark.path} />
    </svg>
  );
}

/** White tile behind a brand mark, so dark marks stay readable in dark mode. */
export function BrandTile({ name, className }: { name: Brand; className?: string }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl bg-white shadow-[0_0_0_1px_rgb(18_20_26/0.08)]", className)}>
      <BrandIcon name={name} className={name === "WooCommerce" ? "size-[72%]" : "size-[52%]"} />
    </span>
  );
}

/** An alert as it looks when it arrives. */
export function AlertMessage({ by, title, text, className }: { by: "WhatsApp" | "email"; title: string; text: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl bg-card/90 p-3.5 text-left text-card-foreground shadow-[0_16px_40px_-16px_rgb(20_40_90/0.4)] backdrop-blur", className)}>
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", by === "email" ? "bg-primary text-primary-foreground" : "bg-[#25d366] text-white")}>{by === "email" ? <Mail className="size-5" /> : <BrandIcon name="WhatsApp" mono />}</span>
      <div className="min-w-0">
        <p className="truncate text-[15px] font-semibold">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}
