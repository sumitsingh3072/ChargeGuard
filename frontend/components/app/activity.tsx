"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { LogIcon } from "@/components/app/log-icon";
import { Loading } from "@/components/shared/loading";
import { Page } from "@/components/shared/page";
import { Panel } from "@/components/shared/panel";
import { Segmented } from "@/components/shared/segmented";
import { Button } from "@/components/ui/button";
import { type LogEntry, readOnce, useBlock, useLast } from "@/lib/api";
import { dayName, type LogKind, money } from "@/lib/data";
import { cn } from "@/lib/utils";

const kinds: Record<string, LogKind[] | undefined> = { All: undefined, Replies: ["sent"], Results: ["won", "lost"], Changes: ["edit", "proof"] };
const filters = Object.keys(kinds).map((name) => ({ id: name, name }));

function Entry({ entry: x }: { entry: LogEntry }) {
  const d = x.dispute;
  const row = "flex min-h-16 items-center gap-3.5 rounded-2xl px-3 py-3 max-sm:items-start sm:gap-4 sm:px-4";
  const body = (
    <>
      <LogIcon kind={x.kind} className="size-10" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{x.text}</span>
        <span className="block text-sm text-muted-foreground">{d ? `${d.customer}, ${money(d)}` : "Store"}</span>
        <span className="block text-sm text-muted-foreground sm:hidden">{x.who}</span>
      </span>
      <span className="shrink-0 text-right text-sm text-muted-foreground"><span className="block font-medium text-foreground max-sm:hidden">{x.who}</span>{x.time}</span>
      <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground max-sm:hidden", !d && "invisible")} />
    </>
  );
  return d ? <Link href={`/disputes/${d.id}`} prefetch={false} className={cn(row, "transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring")}>{body}</Link> : <div className={row}>{body}</div>;
}

export function ActivityScreen() {
  const [filter, setFilter] = useState("All");
  const [older, setOlder] = useState<{ filter: string; items: LogEntry[]; after: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const ask = kinds[filter] ? { kinds: kinds[filter] } : {};
  const { data, error } = useBlock("activity", ask);
  const list = useLast(data);
  const extra = older?.filter === filter ? older : null;
  const after = extra ? extra.after : list?.after;
  const days = new Map<string, LogEntry[]>();
  for (const x of new Map([...(list?.items ?? []), ...(extra?.items ?? [])].map((x) => [x.id, x])).values()) days.set(dayName(x.at), [...(days.get(dayName(x.at)) ?? []), x]);

  const loadOlder = async () => {
    setBusy(true);
    try {
      const next = await readOnce("activity", { ...ask, after });
      setOlder({ filter, items: [...(extra?.items ?? []), ...next.items], after: next.after });
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Page title="Activity" action={<Segmented label="Show" value={filter} onChange={setFilter} items={filters} className="max-sm:w-auto" />}>
      {!list && <Loading error={error} />}
      {list && !days.size && <p className="text-muted-foreground">Nothing here yet.</p>}
      <div className="space-y-8">
        {[...days].map(([day, entries]) => (
          <section key={day} className="grid gap-3 lg:grid-cols-[160px_1fr] lg:gap-6">
            <h2 className="font-semibold lg:sticky lg:top-4 lg:self-start lg:pt-6">{day}</h2>
            <Panel as="div" className="p-2">{entries.map((x) => <Entry key={x.id} entry={x} />)}</Panel>
          </section>
        ))}
      </div>
      {after && <Button variant="secondary" busy={busy} className="mt-8" onClick={loadOlder}>Show older</Button>}
    </Page>
  );
}
