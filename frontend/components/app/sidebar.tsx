"use client";

import { ChevronsUpDown, LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { links } from "@/components/app/links";
import { CountBadge } from "@/components/shared/badges";
import { BrandTile } from "@/components/shared/brand";
import { LogoLink } from "@/components/shared/logo";
import { logOut, useMe } from "@/lib/api";
import { cn } from "@/lib/utils";

const menuItem = "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] outline-none hover:bg-muted focus-visible:bg-muted [&_svg]:size-4";

/** Store name with a small menu. The browser handles opening, closing and Escape. */
function StoreMenu() {
  const { data: me } = useMe();
  const name = me?.store ?? "";
  const menu = useRef<HTMLDivElement>(null);
  const close = () => menu.current?.hidePopover();
  return (
    <div className="p-3">
      <button type="button" popoverTarget="store-menu" className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring">
        <span className="grid size-9 place-items-center rounded-xl bg-(--pop) font-semibold text-(--pop-ink)">{name.slice(0, 1).toUpperCase() || "·"}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{name}</span><span className="block text-[13px] text-muted-foreground">{me?.demo ? "Demo store" : me?.name}</span></span>
        <ChevronsUpDown className="size-4 text-muted-foreground" />
      </button>
      <div ref={menu} id="store-menu" popover="auto" className="top-auto right-auto bottom-20 left-3 m-0 w-58 rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-lg">
        <Link href="/settings" onClick={close} className={menuItem}><Settings /> Store settings</Link>
        <button type="button" onClick={logOut} className={cn(menuItem, "w-full")}><LogOut /> {me?.demo ? "Leave the demo" : "Log out"}</button>
      </div>
    </div>
  );
}

export function AppSidebar({ open }: { open: boolean }) {
  const path = usePathname();
  const { data: me } = useMe();
  return (
    <aside inert={!open} className={cn("sticky top-0 flex h-dvh w-64 shrink-0 flex-col self-start transition-[margin] duration-200 ease-out max-md:hidden", !open && "-ml-64")}>
      <LogoLink className="mx-4 mt-4 mb-3 shrink-0" />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 no-scrollbar">
        <nav aria-label="Sidebar">
          <ul className="space-y-1">
            {links.map(({ href, name, icon: Icon }) => {
              const active = path === href || (href === "/dashboard" && path.startsWith("/disputes"));
              return (
                <li key={href}>
                  <Link href={href} aria-current={active ? "page" : undefined} className={cn("flex h-10 items-center gap-2.5 rounded-xl px-3 text-[15px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", active ? "bg-brand-soft text-brand-text" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground")}>
                    <Icon className="size-4" /> {name}
                    {href === "/dashboard" && <CountBadge n={me?.open_count ?? 0} className="ml-auto" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <h2 className="mt-7 mb-2 px-3 text-[13px] font-medium text-muted-foreground">Connected</h2>
        <ul className="px-3">
          {(me?.connected ?? []).filter((name) => name !== "WhatsApp").map((name) => (
            <li key={name} className="flex h-11 items-center gap-3 text-[15px]"><BrandTile name={name} className="size-7 rounded-lg" /> {name} <span aria-hidden className="ml-auto size-2 rounded-full bg-good" /></li>
          ))}
        </ul>
      </div>
      <StoreMenu />
    </aside>
  );
}
