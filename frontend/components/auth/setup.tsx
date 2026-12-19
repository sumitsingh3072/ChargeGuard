"use client";

import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConnectForm } from "@/components/connect-form";
import { Back } from "@/components/shared/back";
import { Dot, Note } from "@/components/shared/badges";
import { BrandIcon, BrandTile, AlertMessage } from "@/components/shared/brand";
import { Field } from "@/components/shared/field";
import { Initials } from "@/components/shared/initials";
import { Loading } from "@/components/shared/loading";
import { LogoLink } from "@/components/shared/logo";
import { SkyGlow, SkyPanel } from "@/components/shared/sky";
import { StepBar } from "@/components/shared/step-bar";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type Answer, tryAct, useBlock, useMe, usePoll } from "@/lib/api";
import { type Brand, gateways } from "@/lib/brands";
import { money } from "@/lib/data";
import { isStore, storeKinds } from "@/lib/orders";
import { services } from "@/lib/services";
import { cn, count } from "@/lib/utils";

function Tile({ icon, name, text, on, disabled, onClick }: { icon: React.ReactNode; name: string; text: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" disabled={disabled} aria-pressed={on} onClick={onClick} className={cn("flex h-full w-full items-center gap-4 rounded-[22px] border bg-card p-4 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5", on ? "border-brand bg-brand-soft" : "hover:bg-muted", disabled && !on && "opacity-50")}>
        {icon}
        <span className="min-w-0 flex-1"><span className="block text-[17px] font-semibold">{name}</span><span className="block text-sm text-muted-foreground">{text}</span></span>
        {on && <Dot tone="brand" className="size-7 bg-brand-strong text-brand-ink" />}
      </button>
    </li>
  );
}

interface PickerProps {
  items: Brand[];
  /** Name of the list, for the way back to it. */
  all: string;
  on: Brand[];
  next: () => void;
  /** Adds a choice for owners without any of these. */
  none?: { on: boolean; toggle: () => void };
}

/** Choose services from a list and connect them one at a time. */
function Picker({ items, all, on, next, none }: PickerProps) {
  const [orders, setOrders] = useState<number>();
  const [picked, setPicked] = useState<Brand | null>(null);
  if (picked) {
    return (
      <div>
        <div className="mb-6"><Back to={() => setPicked(null)}>{all}</Back></div>
        <div className="mb-6 flex items-center gap-4"><BrandTile name={picked} className="size-14 rounded-2xl" /><div><p className="text-xl font-semibold">{picked}</p><p className="text-muted-foreground">{services[picked].does}</p></div></div>
        <ConnectForm name={picked} onDone={(answer) => { if (answer.orders) setOrders(answer.orders); setPicked(null); }} />
      </div>
    );
  }
  const textOf = (name: Brand) => (!on.includes(name) ? services[name].does : name === "Spreadsheet" && orders ? `${count(orders, "order")} added` : "Connected");
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((name) => <Tile key={name} icon={<BrandTile name={name} className="size-12 rounded-2xl" />} name={name} text={textOf(name)} on={on.includes(name)} disabled={on.includes(name)} onClick={() => setPicked(name)} />)}
        {none && <Tile icon={<span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-(--pop) text-(--pop-ink)"><MessageCircle className="size-6" /></span>} name="No online store" text="I sell on WhatsApp, Instagram or in person" on={none.on} disabled={on.length > 0} onClick={none.toggle} />}
      </ul>
      {none?.on && <Note tone="quiet" className="mt-5">That’s fine. For each dispute we’ll ask you what was sold and how it was sent, then write the reply from that.</Note>}
      <Button size="lg" disabled={!on.length && !none?.on} className="mt-8 max-sm:w-full" onClick={next}>Continue <ArrowRight /></Button>
    </>
  );
}

const wanted = [{ id: "refunds", name: "Refunds and returns" }, { id: "shipping", name: "Shipping" }, { id: "cancellations", name: "Cancellations" }];

function PolicyStep({ from, next }: { from?: Brand; next: () => void }) {
  const [text, setText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"read" | "save">();
  const filled = wanted.filter((p) => text[p.id]?.trim());

  const read = async () => {
    setBusy("read");
    const answer = await tryAct({ type: "copy_policies", service: from });
    if (answer?.texts) setText(Object.fromEntries(answer.texts.map((p) => [p.id, p.text])));
    setBusy(undefined);
  };
  const save = async () => {
    setBusy("save");
    if (await tryAct({ type: "save_policies", policies: Object.entries(text).filter(([, t]) => t.trim()).map(([id, t]) => ({ id, text: t })) })) next();
    else setBusy(undefined);
  };

  return (
    <div className="space-y-4">
      {from && <Button variant="secondary" size="lg" busy={busy === "read"} className="w-full font-medium" onClick={read}>{busy === "read" ? "Reading your store" : <><BrandIcon name={from} /> Copy them from my store</>}</Button>}
      {wanted.map((p) => (
        <div key={p.id} className="rounded-[22px] border bg-card p-5">
          <label htmlFor={p.id} className="flex items-center justify-between font-semibold">{p.name}{text[p.id]?.trim() && <Check className="size-5 text-good" strokeWidth={3} />}</label>
          <Textarea id={p.id} value={text[p.id] ?? ""} maxLength={10000} onChange={(e) => setText({ ...text, [p.id]: e.target.value })} placeholder="Paste the text here" className="mt-3 max-h-40 min-h-20 resize-none rounded-xl border-0 bg-muted p-3 text-base! sm:text-[15px]!" />
        </div>
      ))}
      <div className="flex flex-wrap gap-2 pt-4">
        <Button size="lg" disabled={!filled.length} busy={busy === "save"} className="max-sm:w-full" onClick={save}>Continue <ArrowRight /></Button>
        <Button size="lg" variant="quiet" className="font-medium max-sm:w-full" onClick={next}>Do this later</Button>
      </div>
    </div>
  );
}

function AlertStep({ next }: { next: () => void }) {
  const email = useBlock("settings", {}).data?.profile.email;
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Answer>();
  const bad = !!phone && phone.replace(/\D/g, "").length < 10;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSent((await tryAct({ type: "send_test_alert", channel: "email", ...(phone && { phone }) })) ?? undefined);
    setBusy(false);
  };
  return (
    <div className="space-y-6">
      <form className="space-y-5" noValidate onSubmit={submit}>
        <p className="rounded-2xl bg-muted p-4 text-[15px]">Alerts go to <span className="font-semibold break-all">{email}</span></p>
        <Field label="WhatsApp number" type="tel" autoComplete="tel" placeholder="Optional" value={phone} onChange={(e) => { setPhone(e.target.value); setSent(undefined); }} error={bad ? "Include the country code and the full number" : undefined} hint="WhatsApp alerts are coming soon. We’ll start sending them here when they’re ready." />
        {!sent && (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="lg" busy={busy} disabled={bad} className="max-sm:w-full">Send a test alert</Button>
            <Button size="lg" type="button" variant="quiet" className="font-medium max-sm:w-full" onClick={next}>Skip the test</Button>
          </div>
        )}
      </form>
      {sent && (
        <m.div initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}>
          {sent.status === "shown" && <SkyPanel shape="corners" className="px-5 py-10 sm:px-10"><AlertMessage by="email" title="ChargeGuard test" text={sent.text ?? ""} /></SkyPanel>}
          <p className="mt-6 mb-4 text-lg font-semibold">{sent.status === "shown" ? "Alerts will look like this" : "Did it reach your inbox?"}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" className="max-sm:w-full" onClick={next}>{sent.status === "shown" ? "Continue" : "Yes, it arrived"}</Button>
            {sent.status === "sent" && <Button size="lg" variant="quiet" className="font-medium max-sm:w-full" onClick={() => setSent(undefined)}>No, send it again</Button>}
          </div>
          {sent.status === "shown" && <p className="mt-4 text-sm text-muted-foreground">Email isn’t switched on for this site yet, so nothing was sent.</p>}
        </m.div>
      )}
    </div>
  );
}

/** Brings in what is already open. Sample disputes are there at once, real ones arrive as they are read. */
function Importing() {
  const router = useRouter();
  const { data } = useBlock("disputes", { stage: "open" });
  const [done, setDone] = useState(false);
  const started = useRef(false);
  usePoll(!done);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void tryAct({ type: "finish_setup" }).then((answer) => setTimeout(() => setDone(true), answer?.status === "working" ? 7000 : 1200));
  }, []);
  const open = data?.items ?? [];
  return (
    <>
      <ul className="space-y-2" aria-live="polite">
        {open.map((d, i) => (
          <m.li key={d.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.12 }} className="flex items-center gap-3.5 rounded-2xl border bg-card p-3.5">
            <Initials name={d.customer} />
            <span className="min-w-0 flex-1 truncate font-medium">{d.customer}</span>
            <span className="font-semibold tabular-nums">{money(d)}</span><BrandTile name={d.gateway} className="size-8 rounded-lg" />
          </m.li>
        ))}
      </ul>
      {done && !open.length && <p className="text-muted-foreground">No open disputes right now. New ones will show up on their own.</p>}
      <Button size="lg" busy={!done} className="mt-8 max-sm:w-full" onClick={() => router.push("/dashboard")}>{done ? <>{open.length ? "Open my disputes" : "Go to my dashboard"} <ArrowRight /></> : "Looking for open disputes"}</Button>
    </>
  );
}

const titles = [
  ["Where do you take payments?", "Connect at least one. You can add more later."],
  ["Where do you sell?", "Orders and addresses are your best proof, so we collect them from here."],
  ["What are your policies?", "Banks trust a reply more when it quotes your own rules."],
  ["Where should alerts go?", "A missed reply date is a lost payment, so we remind you in time."],
];

export function SetupScreen() {
  const [step, setStep] = useState(0);
  const { data: me, error } = useMe();
  const pay = (me?.connected ?? []).filter((name) => gateways.includes(name));
  const shops = (me?.connected ?? []).filter(isStore);
  const [none, setNone] = useState(false);
  const next = () => {
    setStep(step + 1);
    window.scrollTo({ top: 0 });
  };
  const [title, text] = titles[step] ?? ["You’re all set", "Any dispute that’s already open comes in now."];

  return (
    <div className="relative isolate min-h-dvh px-5 pt-5 pb-20 sm:px-10">
      <SkyGlow />
      <header className="flex items-center justify-between"><LogoLink /> <ThemeToggle /></header>
      <main className="mx-auto mt-10 max-w-xl sm:mt-16">
        <div role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={4} aria-valuenow={step} className="flex gap-2 text-brand-strong">
          {titles.map(([name], i) => <StepBar key={name} share={i < step ? 1 : i === step ? 0.35 : 0} className="flex-1" />)}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <m.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
            <div className="flex h-16 items-center">{step > 0 && step < 4 && <Back to={() => setStep(step - 1)}>Back</Back>}</div>
            <h1 className="text-[clamp(2.1rem,5vw,3.25rem)] leading-[1.04] font-semibold tracking-[-0.04em] text-balance">{title}</h1>
            <p className="mt-4 mb-9 text-lg text-balance text-muted-foreground">{text}</p>
            {!me && <Loading error={error} />}
            {me && step === 0 && <Picker items={gateways} all="All gateways" on={pay} next={next} />}
            {me && step === 1 && <Picker items={[...storeKinds]} all="All options" on={shops} next={next} none={{ on: none && !shops.length, toggle: () => setNone(!none) }} />}
            {step === 2 && <PolicyStep from={shops.find((s) => s !== "Spreadsheet")} next={next} />}
            {step === 3 && <AlertStep next={next} />}
            {step === 4 && <Importing />}
          </m.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
