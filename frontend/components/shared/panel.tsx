import { cn } from "@/lib/utils";

/** The bordered card most content sits in. */
export function Panel({ as: Tag = "section", className, ...props }: React.HTMLAttributes<HTMLElement> & { as?: "section" | "div" | "ul" }) {
  return <Tag className={cn("min-w-0 rounded-[24px] border bg-card", className)} {...props} />;
}

/** Title at the top of a panel. Pass `htmlFor` when it names a text box. */
export function PanelTitle({ htmlFor, className, children }: { htmlFor?: string; className?: string; children: React.ReactNode }) {
  const style = cn("text-2xl font-semibold tracking-[-0.02em]", className);
  return htmlFor ? <label htmlFor={htmlFor} className={style}>{children}</label> : <h2 className={style}>{children}</h2>;
}
