"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BrandTile } from "@/components/shared/brand";
import { Initials } from "@/components/shared/initials";
import { Command, CommandDialog, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useBlock, useLast } from "@/lib/api";
import { money } from "@/lib/data";

/** Finds a dispute by customer, order or reason. */
export default function Search({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  // Waits for a short pause in typing.
  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);
  const { data } = useBlock("disputes", open ? { search, limit: 8 } : null);
  const disputes = useLast(data)?.items;
  const router = useRouter();
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search disputes" description="Find a dispute by customer, order or reason">
      <Command shouldFilter={false}>
        <CommandInput value={text} onValueChange={setText} maxLength={80} placeholder="Customer, order or reason" />
        <CommandList>
          {disputes && <CommandEmpty>No match.</CommandEmpty>}
          {disputes?.map((d) => (
            <CommandItem key={d.id} value={d.id} onSelect={() => { onOpenChange(false); router.push(`/disputes/${d.id}`); }}>
              <Initials name={d.customer} className="size-8 text-xs" />
              <span className="min-w-0 truncate">{d.customer}</span> <span className="text-muted-foreground">#{d.number}</span>
              <span className="ml-auto tabular-nums">{money(d)}</span> <BrandTile name={d.gateway} className="size-7 rounded-lg" />
            </CommandItem>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
