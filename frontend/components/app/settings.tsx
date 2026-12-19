"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/field";
import { Loading } from "@/components/shared/loading";
import { Page, SplitSection } from "@/components/shared/page";
import { Panel } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useForm } from "@/hooks/use-form";
import { logOut, type Settings, tryAct, useBlock, useMe } from "@/lib/api";
import { cn, isEmail } from "@/lib/utils";

type Profile = Settings["profile"];

function StoreForm({ profile }: { profile: Profile }) {
  const [busy, setBusy] = useState(false);
  const { form, field } = useForm(profile);
  const changed = JSON.stringify(form) !== JSON.stringify(profile);
  const errors = { store: form.store.trim() ? undefined : "Your store needs a name", name: form.name.trim() ? undefined : "Enter your name", email: isEmail(form.email) ? undefined : "Check this email address" };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (errors.store || errors.name || errors.email) return;
    setBusy(true);
    if (await tryAct({ type: "save_settings", profile: form })) toast.success("Details saved");
    setBusy(false);
  };
  return (
    <form className="space-y-5" noValidate onSubmit={submit}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Store name" {...field("store")} error={errors.store} />
        <Field label="Your name" {...field("name")} autoComplete="name" error={errors.name} />
        <Field label="Email for alerts" type="email" {...field("email")} autoComplete="email" error={errors.email} />
        <Field label="WhatsApp number" type="tel" {...field("phone")} autoComplete="tel" />
      </div>
      <Button type="submit" disabled={!changed} busy={busy}>Save</Button>
    </form>
  );
}

type Alert = keyof Settings["alerts"];

const alertGroups: { title: string; rows: { key: Alert; name: string; text?: string }[] }[] = [
  { title: "Send to", rows: [{ key: "whatsapp", name: "WhatsApp" }, { key: "email", name: "Email" }] },
  {
    title: "When",
    rows: [
      { key: "opened", name: "A dispute opens", text: "With the amount and reply date" },
      { key: "three_days", name: "Three days before the reply date", text: "Only if you haven’t replied" },
      { key: "one_day", name: "One day before the reply date", text: "Only if you haven’t replied" },
      { key: "result", name: "The bank decides or asks for more", text: "Won, lost or more proof needed" },
    ],
  },
];

function AlertsForm({ alerts: saved, demo }: { alerts: Settings["alerts"]; demo?: boolean }) {
  // Switches move at once. They go back if saving fails.
  const [alerts, setAlerts] = useState(saved);
  const [testing, setTesting] = useState(false);
  const change = async (key: Alert, on: boolean) => {
    setAlerts((now) => ({ ...now, [key]: on }));
    if (!(await tryAct({ type: "save_settings", alerts: { [key]: on } }))) setAlerts((now) => ({ ...now, [key]: !on }));
  };
  const test = async () => {
    setTesting(true);
    const answer = await tryAct({ type: "send_test_alert", channel: "email" });
    if (answer?.status === "sent") toast.success(`Test alert sent to ${answer.to}`);
    else if (answer) toast("This is how an alert reads", { description: answer.text });
    setTesting(false);
  };
  return (
    <div className="space-y-8">
      {alertGroups.map((g) => (
        <div key={g.title}>
          <h3 className="text-sm font-semibold text-muted-foreground">{g.title}</h3>
          <ul className="divide-y">
            {g.rows.filter((r) => demo || r.key !== "whatsapp").map(({ key, name, text }) => (
              <li key={key}>
                <label className="flex min-h-16 cursor-pointer items-center justify-between gap-6 py-3">
                  <span><span className="block font-medium">{name}</span>{text && <span className="block text-sm text-muted-foreground">{text}</span>}</span>
                  <Switch checked={alerts[key]} onChange={(on) => change(key, on)} />
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Button variant="secondary" busy={testing} onClick={test}>Send a test alert</Button>
    </div>
  );
}

const themes = [{ id: "light", name: "Light", icon: Sun }, { id: "dark", name: "Dark", icon: Moon }, { id: "system", name: "Same as device", icon: Monitor }];

function ThemePicker() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const { theme, setTheme } = useTheme();
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {themes.map(({ id, name, icon: Icon }) => {
        // The saved theme is only known in the browser.
        const on = ready && theme === id;
        return (
          <button key={id} type="button" aria-pressed={on} onClick={() => setTheme(id)} className={cn("flex min-h-14 items-center gap-3 rounded-2xl px-5 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-28 sm:flex-col sm:items-start sm:justify-between sm:py-5", on ? "bg-brand-strong text-brand-ink" : "bg-muted hover:bg-accent")}>
            <Icon className="size-5" /> {name}
          </button>
        );
      })}
    </div>
  );
}

function Account({ demo }: { demo?: boolean }) {
  const [busy, setBusy] = useState(false);
  const reset = async () => {
    setBusy(true);
    if (await tryAct({ type: "reset_demo" })) toast.success("Demo store is back to the start");
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap gap-2">
      {demo ? <Button variant="secondary" busy={busy} onClick={reset}>Reset the demo store</Button> : <Button asChild variant="secondary"><Link href="/reset">Change password</Link></Button>}
      <Button variant="ghost" onClick={logOut}>{demo ? "Leave the demo" : "Log out"}</Button>
    </div>
  );
}

export function SettingsScreen() {
  const { data, error } = useBlock("settings", {});
  const demo = useMe().data?.demo;
  if (!data) return <Page title="Settings"><Loading error={error} /></Page>;
  // The keys fill the forms again when the saved details change, such as after a reset.
  const sections = [
    { title: "Store", text: "Your store name appears on every reply to the bank.", body: <StoreForm key={JSON.stringify(data.profile)} profile={data.profile} /> },
    { title: "Alerts", text: "Miss a reply date and the money is gone, so we suggest keeping these on.", body: <AlertsForm key={JSON.stringify(data.alerts)} alerts={data.alerts} demo={demo} /> },
    { title: "Appearance", text: "Only changes how ChargeGuard looks for you.", body: <ThemePicker /> },
    { title: "Account", text: demo ? "This is a private demo store with sample disputes. It is deleted after a day." : "Your sign-in details.", body: <Account demo={demo} /> },
  ];
  return (
    <Page title="Settings">
      <div className="space-y-12">
        {sections.map((s) => <SplitSection key={s.title} title={s.title} text={s.text}><Panel as="div" className="p-5 sm:p-8">{s.body}</Panel></SplitSection>)}
      </div>
    </Page>
  );
}
