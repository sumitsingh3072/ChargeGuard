"use client";

import { PanelLeft, Search as SearchIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { AppSidebar } from "@/components/app/sidebar";
import { TabBar } from "@/components/app/tab-bar";
import { LogoLink } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useIdle } from "@/hooks/use-idle";
import { useFresh } from "@/lib/api";
import { cn } from "@/lib/utils";

const loadSearch = () => import("@/components/app/search");
const Search = dynamic(loadSearch, { ssr: false });

/** Sidebar, search and top bar around every signed-in screen. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [sidebar, setSidebar] = useState(true);
  // Stays undefined until the first search, so its code is only used when needed.
  const [search, setSearch] = useState<boolean>();
  useIdle(loadSearch);
  useFresh();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || (e.key !== "k" && e.key !== "b")) return;
      e.preventDefault();
      if (e.key === "k") setSearch((on) => !on);
      else setSidebar((on) => !on);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh md:bg-sidebar">
      <AppSidebar open={sidebar} />
      <main className={cn("min-w-0 flex-1 bg-background transition-[margin] duration-200 md:my-2 md:mr-2 md:rounded-[28px] md:shadow-sm", !sidebar && "md:ml-2")}>
        <header className="flex h-16 items-center gap-2 px-4 sm:px-7">
          <Button variant="ghost" size="icon" aria-label="Show or hide the sidebar" aria-expanded={sidebar} className="aria-expanded:not-hover:bg-transparent max-md:hidden" onClick={() => setSidebar(!sidebar)}><PanelLeft /></Button>
          <LogoLink href="/dashboard" className="mr-auto md:hidden" />
          <Button variant="ghost" size="icon" aria-label="Search" className="md:hidden [&_svg]:size-[18px]!" onClick={() => setSearch(true)}><SearchIcon /></Button>
          <button type="button" onClick={() => setSearch(true)} className="ml-auto flex h-10 w-full max-w-72 items-center gap-2.5 rounded-full bg-muted px-4 text-[15px] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:hidden">
            <SearchIcon className="size-4" /> Search <span className="ml-auto flex gap-1"><Kbd>Ctrl</Kbd><Kbd>K</Kbd></span>
          </button>
          <ThemeToggle />
        </header>
        {children}
      </main>
      <TabBar />
      {search !== undefined && <Search open={search} onOpenChange={setSearch} />}
    </div>
  );
}
