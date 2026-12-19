"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { links } from "@/components/app/links";
import { CountBadge } from "@/components/shared/badges";
import { useMe } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Phone navigation. Hidden on a single dispute, where the approve slider takes its place. */
export function TabBar() {
  const path = usePathname();
  const todo = useMe().data?.open_count ?? 0;
  if (path.startsWith("/disputes/")) return null;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <ul className="grid grid-cols-5 px-1">
        {links.map(({ href, name, icon: Icon }) => {
          const active = path === href;
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", active ? "text-brand-text" : "text-muted-foreground")}>
                <span className={cn("relative grid h-7 w-12 place-items-center rounded-full transition-colors", active && "bg-brand-soft")}>
                  <Icon className="size-5" />
                  {href === "/dashboard" && <CountBadge n={todo} className="absolute -top-1 left-7" />}
                </span>
                {name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
