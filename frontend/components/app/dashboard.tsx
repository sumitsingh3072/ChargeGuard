"use client";

import { ArrowRight } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { DisputeRow } from "@/components/app/dispute-row";
import { ResultsChart } from "@/components/app/results-chart";
import { Loading } from "@/components/shared/loading";
import { Initials } from "@/components/shared/initials";
import { Page } from "@/components/shared/page";
import { Panel } from "@/components/shared/panel";
import { Segmented } from "@/components/shared/segmented";
import { SkyPanel } from "@/components/shared/sky";
import { Button } from "@/components/ui/button";
import { useIdle } from "@/hooks/use-idle";
import { type Blocks, readOnce, useBlock, useLast, usePoll } from "@/lib/api";
import { type Dispute, dueText, money, type Stage } from "@/lib/data";
import { count } from "@/lib/utils";

const loadSheet = () => import("@/components/app/dispute-sheet");
const DisputeSheet = dynamic(loadSheet, { ssr: false });

const tabs: { id: Stage; name: string }[] = [
  { id: "open", name: "Needs a reply" },
  { id: "bank", name: "With the bank" },
  { id: "closed", name: "Closed" },
];

const state = (d: Dispute) =>
  d.working ? "The reply is being written." : d.note ?? (d.missing ? `${count(d.missing, "piece", "pieces")} of proof ${d.missing === 1 ? "is" : "are"} missing.` : `All ${d.needed} pieces of proof found. The reply is written.`);
const action = (d: Dispute) => (d.flag === "order" ? "Add order details" : d.flag === "unclear" ? "Pick the reason" : "Review reply");

function NextReply({ dispute: d, onOpen }: { dispute?: Dispute; onOpen: (id: string) => void }) {
  return (
    <SkyPanel as="section" shape="corners" aria-label="Next reply" className="flex min-h-[270px] flex-col justify-between p-5 sm:min-h-[300px] sm:p-7">
      <AnimatePresence mode="wait" initial={false}>
        {d ? (
          <m.div key={d.id} initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -12, filter: "blur(6px)" }} transition={{ duration: 0.3 }} className="flex flex-1 flex-col justify-between gap-8">
            <div className="flex items-center gap-3">
              <Initials name={d.customer} onSky className="size-11" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{d.customer}</p>
                <p className="truncate text-[15px] opacity-80"><span className="sm:hidden">Order #{d.number}</span><span className="max-sm:hidden">{d.reason}</span></p>
              </div>
              <span className="ml-auto shrink-0 rounded-full bg-white/85 px-3.5 py-1.5 text-sm font-semibold text-[#7a2f08]">{dueText(d)}</span>
            </div>
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="text-[clamp(3.2rem,6vw,5rem)] leading-none font-semibold tracking-[-0.05em] tabular-nums">{money(d)}</p>
                <p className="mt-3 text-[15px] opacity-85"><span className="sm:hidden">{d.reason}. </span>{state(d)}</p>
              </div>
              <Button variant="sky" size="lg" className="max-sm:w-full" onClick={() => onOpen(d.id)}>{action(d)} <ArrowRight /></Button>
            </div>
          </m.div>
        ) : (
          <m.div key="clear" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="m-auto text-center">
            <p className="text-4xl font-semibold tracking-[-0.04em]">All clear</p>
            <p className="mt-2 opacity-85">We’ll message you when a new dispute arrives.</p>
          </m.div>
        )}
      </AnimatePresence>
    </SkyPanel>
  );
}

const monthName = (month: string, length: "short" | "long") => new Intl.DateTimeFormat("en-GB", { month: length, timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

function Results({ results }: { results: Blocks["results"] }) {
  const months = results.map((r) => ({ ...r, month: monthName(r.month, "short") })).reverse();
  const since = monthName(results[results.length - 1].month, "long");
  const won = months.reduce((n, r) => n + r.won, 0);
  const lost = months.reduce((n, r) => n + r.lost, 0);
  return (
    <Panel aria-label={`Results since ${since}`} className="flex flex-col p-5 max-lg:order-last sm:p-7">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-5xl font-semibold tracking-[-0.04em] tabular-nums">{won + lost ? `${Math.round((won / (won + lost)) * 100)}%` : "–"}</p>
          <p className="mt-1.5 text-[15px] text-muted-foreground">{won + lost ? `of disputes won since ${since}` : "No decisions yet"}</p>
        </div>
        <ul className="space-y-1 text-sm">
          <li className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-chart-1" />{won} won</li>
          <li className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-chart-2" />{lost} lost</li>
        </ul>
      </div>
      <ResultsChart months={months} className="mt-6 min-h-[150px] flex-1" />
    </Panel>
  );
}

const WITH = ["counts", "totals"];

export function Dashboard() {
  const [tab, setTab] = useState<Stage>("open");
  const [openId, setOpenId] = useState<string | null>(null);
  // Stays mounted after the first open, so closing can animate.
  const [used, setUsed] = useState(false);
  // Rows after the first 50, with the list they belong to.
  const [more, setMore] = useState<{ tab: Stage; items: Dispute[]; after: number | null } | null>(null);
  useIdle(loadSheet);

  const { data: waiting, error } = useBlock("disputes", { stage: "open", with: WITH });
  const { data: other } = useBlock("disputes", tab === "open" ? null : { stage: tab, with: WITH });
  const { data: results, error: resultsError } = useBlock("results", { months: 6 });
  const list = useLast(tab === "open" ? waiting : other);
  const open = waiting?.items;
  const extra = more?.tab === tab ? more : null;
  const rows = list ? [...list.items, ...(extra?.items.filter((d) => !list.items.some((x) => x.id === d.id)) ?? [])] : [];
  const after = extra ? extra.after : list?.after;
  usePoll(rows.some((d) => d.working) || !!open?.some((d) => d.working));
  const show = useCallback((id: string) => { setUsed(true); setOpenId(id); }, []);

  const loadMore = async () => {
    try {
      const next = await readOnce("disputes", { stage: tab, after });
      setMore({ tab, items: [...(extra?.items ?? []), ...next.items], after: next.after });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (!open || !list) return <Page title="Disputes"><Loading error={error} className="min-h-[420px]" /></Page>;
  const soon = open.filter((d) => d.daysLeft !== undefined && d.daysLeft >= 0 && d.daysLeft <= 7).length;

  return (
    <Page title={soon ? `${count(soon, "reply", "replies")} due this week` : "Nothing due this week"}>
      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <NextReply dispute={open[0]} onOpen={show} />
        {results ? <Results results={results} /> : <Loading error={resultsError} className="max-lg:order-last" />}

        <Panel aria-label="Disputes" className="p-2 sm:p-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 p-2 sm:p-3">
            <Segmented label="Show disputes" value={tab} onChange={setTab} items={tabs.map((t) => ({ ...t, count: list.counts?.[t.id] }))} />
            <p className="px-1 text-[15px] font-semibold">{list.totals?.map(money).join(" and ")}</p>
          </div>
          <ul>
            <AnimatePresence mode="popLayout" initial={false}>
              {rows.map((d) => <DisputeRow key={d.id} dispute={d} onOpen={show} />)}
            </AnimatePresence>
            {rows.length === 0 && <li className="p-10 text-center text-muted-foreground">Nothing here right now.</li>}
          </ul>
          {!!after && <Button variant="quiet" className="m-2" onClick={loadMore}>Show more</Button>}
        </Panel>
      </div>
      {used && <DisputeSheet dispute={[...rows, ...open].find((d) => d.id === openId) ?? null} onClose={() => setOpenId(null)} />}
    </Page>
  );
}
