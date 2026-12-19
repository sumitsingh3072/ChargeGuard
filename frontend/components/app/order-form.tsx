"use client";

import { useState } from "react";
import { Field } from "@/components/shared/field";
import { Panel, PanelTitle } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { useForm } from "@/hooks/use-form";
import { act, ApiError, type Case } from "@/lib/api";


/** Asks for what a connected store would have told us. */
export function OrderForm({ dispute: d }: { dispute: Case }) {
  const { form, field } = useForm({ item: "", date: "", courier: "", tracking: "" });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  const errors = {
    item: form.item.trim() ? undefined : "Say what they bought",
    date: !form.date ? "Pick the date of the sale" : form.date > d.opened.slice(0, 10) ? "This is after the dispute was opened" : undefined,
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (errors.item || errors.date) return;
    setBusy(true);
    setFailed(undefined);
    try {
      await act({ type: "add_order", dispute: d.id, item: form.item.trim(), date: form.date, courier: form.courier.trim(), tracking: form.tracking.trim() });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setFailed((e as ApiError).message);
      setBusy(false);
    }
  };
  return (
    <Panel className="p-5 sm:p-8">
      <PanelTitle>Tell us about this order</PanelTitle>
      <p className="mt-2 max-w-[56ch] text-muted-foreground">We couldn’t find this order in a connected store, so we need this from you. The reply is written from what you enter.</p>
      <form noValidate className="mt-7 grid gap-5 sm:grid-cols-2" onSubmit={submit}>
        <Field label="What did they buy?" placeholder="a brass table lamp" {...field("item")} error={tried ? errors.item : undefined} />
        <Field label="Date of the sale" type="date" max={d.opened.slice(0, 10)} {...field("date")} error={tried ? errors.date : undefined} />
        <Field label="Courier" placeholder="Optional" {...field("courier")} />
        <Field label="Tracking number" placeholder="Optional" {...field("tracking")} autoComplete="off" />
        <div className="sm:col-span-2">
          {failed && <p role="alert" className="mb-3 text-sm text-destructive">{failed}</p>}
          <Button type="submit" size="lg" busy={busy} className="max-sm:w-full">Write my reply</Button>
          <p className="mt-3 text-sm text-muted-foreground">You can change the reply and add photos, bills or chats after this.</p>
        </div>
      </form>
    </Panel>
  );
}
