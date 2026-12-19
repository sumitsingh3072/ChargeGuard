"use client";

import { FileUp, RefreshCw, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";
import { Dot, Note, Pill } from "@/components/shared/badges";
import { BrandTile } from "@/components/shared/brand";
import { Loading } from "@/components/shared/loading";
import { Page, SplitSection } from "@/components/shared/page";
import { Panel } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { useIdle } from "@/hooks/use-idle";
import { type Connection, tryAct, useBlock, useMe } from "@/lib/api";
import { type Brand, gateways } from "@/lib/brands";
import { isStore, storeKinds } from "@/lib/orders";
import { services } from "@/lib/services";
import { cn, count } from "@/lib/utils";

const loadDialogs = () => import("@/components/app/connection-dialogs");
const ConnectionDialogs = dynamic(loadDialogs, { ssr: false });

const groups: { title: string; text: string; items: Brand[] }[] = [
  { title: "Payments", text: "Where disputes come from.", items: gateways },
  { title: "Store", text: "Where orders and invoices come from.", items: [...storeKinds] },
  { title: "Alerts", text: "How we reach you.", items: ["WhatsApp"] },
];

/** What the owner is doing to which service. */
export type Task = { kind: "add" | "remove" | "webhook"; name: Brand };

function statusOf(name: Brand, c?: Connection) {
  if (!c) return services[name].does;
  if (c.error) return c.error;
  if (c.orders_file) return `${count(c.orders_file.orders ?? 0, "order")} from ${c.orders_file.name ?? "your file"}`;
  const active = c.active_disputes ? count(c.active_disputes, "active dispute") : services[name].does;
  return c.sample ? `${active}, sample data` : active;
}

function Row({ name, connection: c, onTask }: { name: Brand; connection?: Connection; onTask: (task: Task) => void }) {
  const [testing, setTesting] = useState(false);
  const file = name === "Spreadsheet";
  const failing = c?.state === "failing";
  const add = () => onTask({ kind: "add", name });

  const test = async () => {
    setTesting(true);
    const answer = name === "WhatsApp" ? await tryAct({ type: "send_test_alert", channel: "whatsapp" }) : await tryAct({ type: "test_connection", service: name });
    setTesting(false);
    if (answer?.status === "failing") toast.error(answer.message);
    else if (answer?.status === "shown") toast("This is how an alert reads", { description: answer.text });
    else if (answer) toast.success(`${name} is working`);
  };

  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-3 border-b p-4 last:border-0 sm:gap-x-4 sm:p-5">
      <BrandTile name={name} className="size-12 rounded-2xl" />
      <div className="min-w-0 flex-1">
        <h3 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold">
          {name}
          {c && (failing ? <Dot label="Not working" icon={X} tone="urgent" className="size-5" /> : <Dot label="Connected" className="size-5" />)}
          {!c && !services[name].live && <Pill tone="quiet">Coming soon</Pill>}
        </h3>
        <p className={cn("text-[15px] break-words", failing ? "text-urgent" : "text-muted-foreground")}>{statusOf(name, c)}</p>
        {c?.webhook && <button type="button" onClick={() => onTask({ kind: "webhook", name })} className="mt-1 text-sm font-medium underline underline-offset-4">Get updates the moment they happen</button>}
      </div>
      {c ? (
        <div className="flex gap-1 max-sm:w-full max-sm:pl-16">
          {file || failing ? <Button variant="secondary" size="sm" onClick={add}>{file ? <><FileUp /> New file</> : "New keys"}</Button> : <Button variant="secondary" size="sm" busy={testing} onClick={test}>{!testing && <RefreshCw />} Test</Button>}
          <Button variant="quiet" size="sm" onClick={() => onTask({ kind: "remove", name })}>Disconnect</Button>
        </div>
      ) : (
        <Button size="sm" variant={services[name].live ? "default" : "secondary"} className="px-5" onClick={add}>{file ? "Upload" : services[name].live ? "Connect" : "Try it"}</Button>
      )}
    </li>
  );
}

export function ConnectionsScreen() {
  const { data, error } = useBlock("connections", { with: ["active_disputes", "orders_file", "webhook"] });
  const demo = useMe().data?.demo;
  const [task, setTask] = useState<Task | null>(null);
  const [used, setUsed] = useState(false);
  useIdle(loadDialogs);
  const start = (next: Task) => { setUsed(true); setTask(next); };
  if (!data) return <Page title="Connections"><Loading error={error} /></Page>;
  const noStore = !data.some((c) => isStore(c.service));
  return (
    <Page title="Connections">
      <div className="space-y-10">
        {groups.filter((g) => demo || g.title !== "Alerts").map((g) => (
          <SplitSection key={g.title} title={g.title} text={g.text}>
            <Panel as="ul" className="overflow-hidden">{g.items.map((name) => <Row key={name} name={name} connection={data.find((c) => c.service === name)} onTask={start} />)}</Panel>
            {g.title === "Store" && noStore && <Note tone="brand" className="mt-3">No store connected. You can still reply to every dispute. We’ll ask you for the order details each time.</Note>}
          </SplitSection>
        ))}
      </div>
      {used && <ConnectionDialogs task={task} connections={data} onClose={() => setTask(null)} />}
    </Page>
  );
}
