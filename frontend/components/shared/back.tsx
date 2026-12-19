import { ArrowLeft } from "lucide-react";
import Link from "next/link";

const style = "inline-flex h-10 items-center gap-2 rounded-full text-[15px] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** Goes back a level, to a page or to the step before. */
export function Back({ to, children }: { to: string | (() => void); children: React.ReactNode }) {
  const body = <><ArrowLeft className="size-4" /> {children}</>;
  return typeof to === "string" ? <Link href={to} className={style}>{body}</Link> : <button type="button" onClick={to} className={style}>{body}</button>;
}
