"use client";

import { Copy, FileText } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Approve } from "@/components/app/approve";
import { Exhibit } from "@/components/app/exhibit";
import { LogIcon } from "@/components/app/log-icon";
import { OrderForm } from "@/components/app/order-form";
import { ProofList } from "@/components/app/proof";
import { ReplyBox, useDraft } from "@/components/app/reply-box";
import { Back } from "@/components/shared/back";
import { BrandTile } from "@/components/shared/brand";
import { Loading } from "@/components/shared/loading";
import { Initials } from "@/components/shared/initials";
import { Modal } from "@/components/shared/modal";
import { Page, pageWidth } from "@/components/shared/page";
import { Panel, PanelTitle } from "@/components/shared/panel";
import { SkyPanel } from "@/components/shared/sky";
import { StepBar } from "@/components/shared/step-bar";
import { Button } from "@/components/ui/button";
import { type Case, type LogEntry, markSent, tryAct, useBlock, useLast, usePoll } from "@/lib/api";
import { dayName, flagNames, money } from "@/lib/data";
import { cn } from "@/lib/utils";

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast("Reply copied");
  } catch {
    toast.error("Couldn’t copy. Select the text and copy it by hand.");
  }
};

/** Everything the bank receives, as it will read it. While the case is open it shows what is typed now. */
function Packet({ dispute: d, draft, open, onClose }: { dispute: Case; draft: string; open: boolean; onClose: () => void }) {
  const { data, error } = useBlock("dispute", open ? { id: d.id, with: ["packet"] } : null);
  const packet = useLast(data)?.packet;
  return (
    <Modal open={open} onClose={onClose} paper top={<p className="font-semibold">{packet?.store}</p>} title={packet?.title ?? `Reply to the dispute on order #${d.number}`} text={packet?.subtitle} className="sm:max-w-2xl sm:p-14">
      {packet ? (
        <>
          <p className="text-[17px] leading-relaxed whitespace-pre-line">{(d.stage === "open" ? draft : packet.reply) || "No reply written yet."}</p>
          {packet.exhibits?.map((x, i) => (
            <section key={x.id} className="mt-4 border-t border-black/10 pt-7">
              <h3 className="mb-4 text-lg font-semibold">{String.fromCharCode(65 + i)}. {x.name}</h3>
              <Exhibit proof={x} />
            </section>
          ))}
        </>
      ) : <Loading error={error} className="bg-neutral-100" />}
    </Modal>
  );
}

function ReasonChoice({ dispute: d }: { dispute: Case }) {
  const [picked, setPicked] = useState<string>();
  const pick = async (reason: string) => {
    setPicked(reason);
    await tryAct({ type: "set_reason", dispute: d.id, reason });
    setPicked(undefined);
  };
  return (
    <Panel className="p-5 sm:p-8">
      <PanelTitle>What is this about?</PanelTitle>
      <p className="mt-2 text-muted-foreground">Pick the closest match. It decides which proof gets collected.</p>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {d.reasons?.map(({ name, hint }) => (
          <li key={name}>
            <button type="button" disabled={!!picked} onClick={() => pick(name)} className="h-full disabled:opacity-50 w-full rounded-2xl bg-muted p-5 text-left transition-colors outline-none hover:bg-brand-strong hover:text-brand-ink focus-visible:ring-2 focus-visible:ring-ring">
              <span className="block text-[17px] font-semibold">{name}</span>
              <span className="mt-1 block text-[15px] opacity-70">{hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** What happened and what to do about it, for cases that left the normal path. */
function Problem({ dispute: d, draft }: { dispute: Case; draft: string }) {
  const [busy, setBusy] = useState(false);
  const large = d.proof?.some((p) => p.size > d.limits.file_mb * 1024 * 1024);
  const fix = async () => {
    setBusy(true);
    const answer = await tryAct({ type: "shrink_files", dispute: d.id });
    if (answer?.status === "failed") toast.error(answer.message);
    else if (answer) toast.success(answer.size ? `File is now ${(answer.size / 1_000_000).toFixed(1)} MB` : "Ready to try again", { description: "Slide to approve and send it." });
    setBusy(false);
  };
  return (
    <section className="rounded-[24px] bg-urgent-soft p-5 sm:p-8">
      <h2 className="text-xl font-semibold tracking-[-0.02em] text-urgent">{flagNames[d.flag!]}</h2>
      <p className="mt-1.5 max-w-[60ch]">{d.note}</p>
      {d.flag === "failed" && (
        <>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button busy={busy} onClick={fix}>{large ? "Make the file smaller" : "Try again"}</Button>
            <Button variant="ghost" onClick={() => copy(draft)}><Copy /> Copy reply</Button>
          </div>
          <p className="mt-4 text-[15px]">
            Or send it yourself on {d.gateway}’s site, then{" "}
            <button type="button" className="font-semibold underline underline-offset-4" onClick={() => markSent(d.id)}>mark it as sent</button>.
          </p>
        </>
      )}
    </section>
  );
}

function Progress({ dispute: d }: { dispute: Case }) {
  const at = d.stage === "open" ? 1 : d.stage === "bank" ? 2 : 3;
  const steps = ["Opened", at === 1 ? "Your reply" : d.note?.includes("no reply") ? "No reply" : "Replied", d.outcome ?? "Bank decides"];
  return (
    <ol className="grid grid-cols-3 gap-2">
      {steps.map((name, i) => (
        <li key={i} aria-current={i === at ? "step" : undefined} className={cn("text-sm", i > at ? "opacity-70" : "font-semibold")}>
          <StepBar share={i < at ? 1 : i === at ? 0.45 : 0} className="mb-2.5" /> {name}
        </li>
      ))}
    </ol>
  );
}

function History({ entries }: { entries: LogEntry[] }) {
  return (
    <Panel className="p-6">
      <h2 className="mb-5 text-lg font-semibold">What happened</h2>
      <ol className="space-y-5">
        <AnimatePresence initial={false}>
          {entries.map((x) => (
            <m.li key={x.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex gap-3">
              <LogIcon kind={x.kind} />
              <div className="min-w-0 text-[15px]"><p className="font-medium">{x.text}</p><p className="text-sm text-muted-foreground">{x.who}, {dayName(x.at)} {x.time}</p></div>
            </m.li>
          ))}
        </AnimatePresence>
      </ol>
    </Panel>
  );
}

/** Lines that fill in while the reply is being written. */
const Writing = () => (
  <div role="status" aria-label="Writing your reply" className="min-h-40 space-y-3 rounded-2xl bg-muted p-6">
    {[100, 94, 97, 60].map((w, i) => <div key={i} className="h-3.5 animate-pulse rounded-full bg-foreground/10" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />)}
    <p className="pt-2 text-sm text-muted-foreground">Writing your reply from the proof</p>
  </div>
);

/** What has to happen before a reply can be approved. */
const blocked: Partial<Record<string, string>> = {
  failed: "Fix the problem first, then approve the reply again.",
  unclear: "Pick the reason first. Your reply is written right after.",
  order: "Add the order details first. Your reply is written right after.",
};

const resultText = (d: Case) => (d.working ? `We’re passing this to ${d.gateway} now.` : undefined) ?? d.note ?? (d.stage === "bank" ? "We’ll message you when they decide or ask for more." : d.outcome === "Won" ? `You kept ${money(d)}.` : d.outcome === "Lost" ? `${money(d)} went back to the customer.` : "This case was closed without a decision.");

/** Stays at the bottom of the screen on phones and tablets while there is something to approve. */
const docked = "max-lg:fixed max-lg:mb-0! max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:rounded-b-none max-lg:border-x-0 max-lg:border-b-0 max-lg:px-4 max-lg:pt-2 max-lg:pb-[calc(1rem+env(safe-area-inset-bottom))] max-lg:shadow-[0_-16px_40px_-24px_rgb(20_40_90/0.5)]";

export function CaseScreen({ id }: { id: string }) {
  const { data: d, error } = useBlock("dispute", { id, with: ["draft", "proof", "history", "reasons"] });
  const draft = useDraft(d);
  const [packet, setPacket] = useState(false);
  usePoll(!!d?.working);

  if (error?.code === "not_found") {
    return (
      <Page title="We can’t find that dispute">
        <p className="mb-6 text-muted-foreground">It may belong to another store. You can look it up by customer or order number with search.</p>
        <Button asChild><Link href="/dashboard">Back to disputes</Link></Button>
      </Page>
    );
  }
  if (!d) return <div className={cn(pageWidth, "space-y-4 pt-2 pb-16")}><Back to="/dashboard">Disputes</Back><Loading error={error} className="min-h-96" /></div>;

  const open = d.stage === "open";
  const stop = d.flag && blocked[d.flag];
  const writing = d.working === "draft";
  const canSend = open && !stop && !writing;

  return (
    <div className={cn(pageWidth, "space-y-4 pt-2 lg:pb-16", canSend ? "pb-44" : "pb-16")}>
      <Back to="/dashboard">Disputes</Back>

      <SkyPanel as="header" shape="corners" className="p-5 sm:p-8">
        <div className="flex items-center gap-3">
          <Initials name={d.customer} onSky className="size-11" />
          <div className="min-w-0"><p className="truncate font-semibold">{d.customer}</p><p className="truncate text-[15px] opacity-85">Order #{d.number}</p></div>
          <BrandTile name={d.gateway} className="ml-auto size-11" />
        </div>
        <h1 className="mt-10 max-w-[18ch] text-[clamp(2rem,5vw,3.75rem)] leading-[1.02] font-semibold tracking-[-0.04em] text-balance">“{d.claim}”</h1>
        <p className="mt-4 mb-10 flex flex-wrap gap-x-5 gap-y-1 text-lg"><span className="font-semibold tabular-nums">{money(d)}</span><span>{d.reason}</span><span>{open ? `Reply by ${d.when}` : d.when}</span></p>
        <Progress dispute={d} />
      </SkyPanel>

      {d.flag && d.flag !== "order" && <Problem dispute={d} draft={draft.text} />}

      <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="min-w-0 space-y-4">
          {d.flag === "unclear" ? <ReasonChoice dispute={d} /> : d.flag === "order" ? <OrderForm dispute={d} /> : (
            <>
              <Panel className="p-5 sm:p-8">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <PanelTitle htmlFor="reply">{open ? "Your reply" : "Reply"}</PanelTitle>
                  <Button variant="secondary" size="sm" onClick={() => setPacket(true)}><FileText /> {open ? "See what the bank gets" : "Open the full file"}</Button>
                </div>
                {writing ? <Writing /> : <ReplyBox id="reply" dispute={d} draft={draft} className="min-h-40 sm:p-6 sm:text-[17px]!" />}
                {canSend && <p className="mt-3 text-sm text-muted-foreground">ChargeGuard wrote this from the proof below. Change anything you like.</p>}
              </Panel>
              <Panel className="p-5 sm:p-8">
                <PanelTitle className="mb-2">Proof</PanelTitle>
                <ProofList dispute={d} />
              </Panel>
            </>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-4">
          <Panel aria-label="Decision" className={cn("p-6", canSend && docked)}>
            {!open ? (
              <>
                <p className={cn("text-3xl font-semibold tracking-[-0.03em]", d.outcome === "Won" && "text-good", d.outcome === "Lost" && "text-urgent")}>{d.working === "send" ? "Sending" : d.outcome ?? "With the bank"}</p>
                <p className="mt-2 text-[15px] text-muted-foreground">{resultText(d)}</p>
              </>
            ) : stop ? <p className="text-[15px] text-muted-foreground">{stop}</p> : writing ? <p className="text-[15px] text-muted-foreground">You can approve the reply as soon as it’s written.</p> : <Approve key={`${d.id}-${d.stage}`} dispute={d} draft={draft.text} />}
          </Panel>
          <History entries={d.history ?? []} />
        </div>
      </div>
      <Packet dispute={d} draft={draft.text} open={packet} onClose={() => setPacket(false)} />
    </div>
  );
}
