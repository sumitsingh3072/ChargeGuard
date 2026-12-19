"use client";

import { Minus } from "lucide-react";
import { useState } from "react";
import { Dot } from "@/components/shared/badges";
import { Field } from "@/components/shared/field";
import { FileDrop } from "@/components/shared/file-drop";
import { Button } from "@/components/ui/button";
import { act, type Answer, ApiError, type SheetCheck, uploadOrders, useMe } from "@/lib/api";
import type { Brand } from "@/lib/brands";
import { columns, sampleSheet } from "@/lib/orders";
import { demoKeys, services } from "@/lib/services";
import { cn, count } from "@/lib/utils";

interface Props { name: Brand; onDone: (answer: Answer) => void }

/** Connects one service. The details are checked with the service before they are saved. */
export function ConnectForm(props: Props) {
  if (props.name === "Spreadsheet") return <SheetForm onDone={props.onDone} />;
  return services[props.name].live ? <KeyForm {...props} /> : <SampleForm {...props} />;
}

function useConnect(name: Brand, onDone: Props["onDone"]) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  const connect = async (details: { keys?: Record<string, string>; file?: string }) => {
    setBusy(true);
    setError(undefined);
    try {
      onDone(await act({ type: "connect", service: name, ...details }));
    } catch (e) {
      setError(e as ApiError);
    }
    setBusy(false);
  };
  return { busy, error, setError, connect };
}

const Trouble = ({ error }: { error?: ApiError }) => error && !Object.keys(error.fields).length ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : null;

/** For services that only have sample data so far. */
function SampleForm({ name, onDone }: Props) {
  const { busy, error, connect } = useConnect(name, onDone);
  return (
    <div className="space-y-5">
      <p className="text-[15px] text-muted-foreground">{name} isn’t ready for real accounts yet. Until then you can connect it with sample data and see how it works.</p>
      <Trouble error={error} />
      <Button size="lg" busy={busy} className="max-sm:w-full" onClick={() => connect({ keys: demoKeys(name) })}>Use sample data</Button>
    </div>
  );
}

function KeyForm({ name, onDone }: Props) {
  const { fields, where } = services[name];
  const demo = useMe().data?.demo;
  const [values, setValues] = useState<Record<string, string>>({});
  const { busy, error, setError, connect } = useConnect(name, onDone);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void connect({ keys: Object.fromEntries(fields.map((f) => [f.key, values[f.key] ?? ""])) });
  };
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {fields.map(({ key, label }, i) => (
        <Field
          key={key}
          label={label}
          type={/secret/.test(key) ? "password" : "text"}
          value={values[key] ?? ""}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => { setError(undefined); setValues({ ...values, [key]: e.target.value }); }}
          hint={i === fields.length - 1 ? where : undefined}
          error={error?.fields[key]}
        />
      ))}
      <Trouble error={error} />
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="submit" size="lg" busy={busy} className="max-sm:w-full">{busy ? "Checking" : `Connect ${name}`}</Button>
        <Button variant="quiet" type="button" className="max-sm:w-full" onClick={() => { setValues(demoKeys(name)); setError(undefined); }}>Fill in demo details</Button>
      </div>
      <p className="text-sm text-muted-foreground">{demo ? "The demo store only takes demo details." : "Only test keys are accepted, so no real money is involved. They are stored encrypted."}</p>
    </form>
  );
}

/** Checks an orders file and says what was found in it before it is used. */
function SheetForm({ onDone }: { onDone: Props["onDone"] }) {
  const [check, setCheck] = useState<SheetCheck | null>(null);
  const [reading, setReading] = useState(false);
  const { busy, error, setError, connect } = useConnect("Spreadsheet", onDone);

  const take = async (file: File) => {
    setReading(true);
    setError(undefined);
    setCheck(null);
    try {
      setCheck(await uploadOrders(file));
    } catch (e) {
      setError(e as ApiError);
    }
    setReading(false);
  };

  return (
    <div className="space-y-5">
      <FileDrop small={!!check} title={reading ? "Reading the file" : check ? check.name : "Choose your orders file"} hint={check ? "Choose a different file" : "CSV, from any store, Excel or Google Sheets"} accept=".csv,.tsv,.txt,text/csv" onFile={take} />
      <Trouble error={error} />

      {check && (
        <div aria-live="polite">
          <p className="font-semibold">{count(check.orders, "order")} found</p>
          <ul className="mt-2">
            {columns.map((c) => {
              const found = check.found.includes(c.name);
              return (
                <li key={c.name} className="flex min-h-10 items-center gap-3 text-[15px]">
                  <Dot className="size-5" icon={found ? undefined : Minus} tone={found ? "good" : c.needed ? "urgent" : "quiet"} /> {c.name}
                  {!found && <span className={cn("ml-auto text-sm", c.needed ? "text-urgent" : "text-muted-foreground")}>{c.needed ? "Column missing" : "Not in this file"}</span>}
                </li>
              );
            })}
          </ul>
          {!check.ok && <p role="alert" className="mt-3 text-sm text-urgent">{!check.orders ? "There are no orders in this file." : check.orders > 10_000 ? "Use a file with 10,000 orders or fewer." : "Add the missing column, then choose the file again."}</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {check && <Button size="lg" disabled={!check.ok} busy={busy} className="max-sm:w-full" onClick={() => connect({ file: check.file! })}>Use this file</Button>}
        <Button variant="quiet" className="max-sm:w-full" onClick={() => take(sampleSheet())}>Use a sample file</Button>
      </div>
      <p className="text-sm text-muted-foreground">We keep the orders, not the file. Upload it again when you have new ones.</p>
    </div>
  );
}
