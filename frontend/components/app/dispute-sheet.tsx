"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Approve } from "@/components/app/approve";
import { ProofList } from "@/components/app/proof";
import { ReplyBox, useDraft } from "@/components/app/reply-box";
import { Note } from "@/components/shared/badges";
import { BrandTile } from "@/components/shared/brand";
import { DoorPhoto } from "@/components/shared/door-photo";
import { Loading } from "@/components/shared/loading";
import { Initials } from "@/components/shared/initials";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useBlock } from "@/lib/api";
import { type Dispute, flagNames, money } from "@/lib/data";

const closedText = (d: Dispute) =>
  d.working ? `Going to ${d.gateway} now.` : d.note ?? (d.stage === "bank" ? "The bank is reviewing your reply." : d.outcome === "Won" ? "You kept this payment." : d.outcome === "Lost" ? "The payment went back to the customer." : "This case was closed without a decision.");

/** Cases that need more than a reply, and what their button says. They go to their own page. */
const elsewhere: Partial<Record<string, string>> = { unclear: "Pick the reason", order: "Add order details", failed: "Fix it" };

/** Quick review from the dashboard. */
export default function DisputeSheet({ dispute: row, onClose }: { dispute: Dispute | null; onClose: () => void }) {
  const { data, error } = useBlock("dispute", row && { id: row.id, with: ["draft", "proof"] });
  // The row is there at once. The reply and proof follow.
  const d = data ?? row;
  const draft = useDraft(data);
  const fix = d?.flag && elsewhere[d.flag];

  return (
    <Sheet open={!!row} onOpenChange={(on) => !on && onClose()}>
      <SheetContent onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }} className="w-full! gap-0 overflow-y-auto p-0 text-base outline-none sm:max-w-[540px]! sm:rounded-l-[28px]">
        {d && (
          <div className="flex min-h-full flex-col">
            <div className="flex items-center gap-3 p-5 pr-16 sm:p-8 sm:pr-16">
              <Initials name={d.customer} className="size-12 text-base" />
              <div className="min-w-0">
                <SheetTitle className="truncate text-lg font-semibold">{d.customer}</SheetTitle>
                <SheetDescription className="truncate text-[15px]">Order #{d.number}</SheetDescription>
              </div>
              <Button asChild variant="secondary" size="sm" className="ml-auto"><Link href={`/disputes/${d.id}`}>Full case <ArrowUpRight /></Link></Button>
            </div>

            <div className="flex items-end justify-between gap-4 px-5 sm:px-8">
              <div>
                <p className="text-5xl font-semibold tracking-[-0.04em] tabular-nums">{money(d)}</p>
                <p className="mt-2 text-[15px] text-muted-foreground">{d.reason}.{data && ` “${data.claim}”`}</p>
              </div>
              <BrandTile name={d.gateway} className="size-11" />
            </div>

            {d.flag && <Note tone="urgent" title={flagNames[d.flag]} className="mx-5 mt-6 sm:mx-8">{d.note}</Note>}

            {!data && <Loading error={error} className="mx-5 mt-6 flex-1 sm:mx-8" />}
            {data && !fix && d.working !== "draft" && (
              <>
                <section className="mt-6 px-5 sm:px-8">
                  <label htmlFor="draft" className="mb-2 block font-semibold">{d.stage === "open" ? "Your reply" : "Reply"}</label>
                  <ReplyBox id="draft" dispute={data} draft={draft} />
                </section>
                {data.sample && data.proof?.some((p) => /door photo/i.test(p.name)) && <div className="mx-5 mt-6 h-44 shrink-0 overflow-hidden rounded-2xl sm:mx-8"><DoorPhoto /></div>}
                <section className="mt-6 flex-1 px-5 pb-6 sm:px-8">
                  <h3 className="mb-1 font-semibold">Proof</h3>
                  <ProofList dispute={data} />
                </section>
              </>
            )}

            <div className="sticky bottom-0 mt-auto border-t bg-popover/90 px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] backdrop-blur-lg sm:px-8">
              {fix ? <Button asChild size="lg" className="w-full"><Link href={`/disputes/${d.id}`}>{fix}</Link></Button>
                : d.working === "draft" ? <p className="text-[15px] text-muted-foreground">Your reply is being written. This takes a few seconds.</p>
                : d.stage === "open" ? data && <Approve key={d.id} dispute={data} draft={draft.text} onDone={onClose} />
                : <p className="text-[15px] text-muted-foreground">{closedText(d)}</p>}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
