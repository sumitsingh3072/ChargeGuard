"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loading } from "@/components/shared/loading";
import { Page } from "@/components/shared/page";
import { Panel } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type Blocks, tryAct, useBlock, useLast } from "@/lib/api";
import { shortDay } from "@/lib/data";
import { cn, count } from "@/lib/utils";

type Policy = Blocks["policies"][number];

function Editor({ policy }: { policy: Policy }) {
  const saved = policy.text ?? "";
  const uses = policy.uses ?? 0;
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState(saved);
  const changed = text.trim() !== saved;
  const save = async () => {
    setBusy(true);
    if (await tryAct({ type: "save_policies", policies: [{ id: policy.id, text }] })) toast.success("Policy saved");
    setBusy(false);
  };
  return (
    <Panel className="flex flex-col p-6 sm:min-h-[520px] sm:p-10">
      <label htmlFor="policy" className="text-3xl font-semibold tracking-[-0.03em]">{policy.name}</label>
      <p className="mt-2 text-[15px] text-muted-foreground">{uses ? `Used as proof in ${count(uses, "dispute")}` : "Not used as proof yet"}</p>
      <Textarea id="policy" maxLength={10000} placeholder="Paste the text from your website here" value={text} onChange={(e) => setText(e.target.value)} className="-mx-3 mt-6 min-h-64 w-auto flex-1 resize-none rounded-2xl border-0 bg-transparent p-3 text-[17px]! leading-[1.7] dark:bg-transparent" />
      <div className="sticky bottom-0 -mx-2 mt-6 flex flex-wrap items-center justify-between gap-3 bg-card px-2 py-3 max-md:bottom-16">
        <p className="text-sm text-muted-foreground">{changed ? "Replies already sent keep the old text." : policy.updated ? `Last changed ${shortDay(policy.updated)}` : "Not added yet"}</p>
        <div className="flex gap-2">
          {changed && <Button variant="ghost" onClick={() => setText(saved)}>Discard</Button>}
          <Button disabled={!changed || !text.trim()} busy={busy} onClick={save}>Save</Button>
        </div>
      </div>
    </Panel>
  );
}

export function PoliciesScreen() {
  const [active, setActive] = useState("refunds");
  const { data, error } = useBlock("policies", { open: active });
  const policies = useLast(data);
  if (!policies) return <Page title="Policies"><Loading error={error} /></Page>;
  // The text comes with the policy that is open. The others only bring their names.
  const policy = data?.find((p) => p.id === active);
  return (
    <Page title="Policies">
      <div className="grid items-start gap-4 lg:grid-cols-[280px_1fr]">
        <nav aria-label="Policies" className="flex gap-1.5 overflow-x-auto p-0.5 no-scrollbar max-lg:-mx-4 max-lg:px-4 sm:max-lg:-mx-7 sm:max-lg:px-7 lg:flex-col">
          {policies.map((p) => (
            <button key={p.id} type="button" aria-pressed={p.id === active} onClick={() => setActive(p.id)} className={cn("min-h-11 shrink-0 rounded-2xl px-4 py-2.5 text-left text-[15px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring lg:py-3.5", p.id === active ? "bg-brand-strong text-brand-ink" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              {p.name}
            </button>
          ))}
        </nav>
        {/* Starts again whenever the saved text changes. */}
        {policy ? <Editor key={active + policy.text} policy={policy} /> : <Loading error={error} className="sm:min-h-[520px]" />}
      </div>
    </Page>
  );
}
