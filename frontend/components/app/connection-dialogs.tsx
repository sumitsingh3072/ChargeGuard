"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { Task } from "@/components/app/connections";
import { ConnectForm } from "@/components/connect-form";
import { BrandTile } from "@/components/shared/brand";
import { Modal } from "@/components/shared/modal";
import { Button } from "@/components/ui/button";
import { type Connection, tryAct } from "@/lib/api";
import type { Brand } from "@/lib/brands";
import { isStore } from "@/lib/orders";
import { services } from "@/lib/services";
import { count } from "@/lib/utils";

function lossOf(name: Brand, connected: Brand[]) {
  if (name === "WhatsApp") return "Alerts will only go to your email.";
  if (!isStore(name)) return `We won’t see new ${name} disputes, so you could miss a reply date.`;
  return connected.filter(isStore).length > 1 ? `New disputes won’t use orders from ${name}.` : "You’ll need to type in the order details for each new dispute.";
}

/** The connect and disconnect pop-ups. */
export default function ConnectionDialogs({ task, connections, onClose }: { task: Task | null; connections: Connection[]; onClose: () => void }) {
  const connected = connections.map((c) => c.service);
  // Keeps the last content in place while the pop-up closes.
  const [last, setLast] = useState(task);
  if (task && task !== last) setLast(task);
  const [busy, setBusy] = useState(false);
  if (!last) return null;
  const { kind, name } = last;
  const remove = async () => {
    setBusy(true);
    if (await tryAct({ type: "disconnect", service: name })) { toast(`${name} disconnected`); onClose(); }
    setBusy(false);
  };

  const webhook = connections.find((c) => c.service === name)?.webhook;
  if (kind === "webhook") {
    return (
      <Modal open={!!task} onClose={onClose} title="Get updates at once" text="Without this we check every hour. In the Razorpay dashboard open Account and settings, Webhooks, add a new one with these two values, and tick every payment.dispute event.">
        {webhook && ([["Webhook URL", webhook.url], ["Secret", webhook.secret]] as const).map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-muted p-4">
            <p className="flex items-center justify-between gap-3 text-sm font-medium">{label} <Button variant="quiet" size="sm" onClick={() => navigator.clipboard.writeText(value).then(() => toast(`${label} copied`), () => toast.error("Couldn’t copy. Select it and copy it by hand."))}>Copy</Button></p>
            <p className="mt-1 text-[15px] break-all">{value}</p>
          </div>
        ))}
      </Modal>
    );
  }
  if (kind === "remove") {
    return (
      <Modal open={!!task} onClose={onClose} title={`Disconnect ${name}?`} text={lossOf(name, connected)}>
        <div className="flex flex-wrap gap-2">
          <Button variant="destructive" busy={busy} onClick={remove}>Disconnect</Button>
          <Button variant="ghost" onClick={onClose}>Keep it</Button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal open={!!task} onClose={onClose} top={<BrandTile name={name} className="size-12 rounded-2xl" />} title={name === "Spreadsheet" ? "Upload your orders" : `Connect ${name}`} text={services[name].does}>
      <ConnectForm name={name} onDone={(answer) => { toast.success(answer.orders ? `${count(answer.orders, "order")} added` : `${name} connected`); onClose(); }} />
    </Modal>
  );
}
