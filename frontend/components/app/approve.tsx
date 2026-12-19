"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Due } from "@/components/shared/due";
import SlideToConfirm from "@/components/ui/slide-to-confirm";
import { acceptLoss, type Case, sendReply } from "@/lib/api";
import { money } from "@/lib/data";
import { cn } from "@/lib/utils";

/** Deadline, slide to approve and accept the loss. */
export function Approve({ dispute: d, draft, onDone }: { dispute: Case; draft: string; onDone?: () => void }) {
  const router = useRouter();
  const [confirmLoss, setConfirmLoss] = useState(false);
  const gaps = d.missing;
  const text = draft.trim();
  const stopped = !text ? "Write a reply first" : text.length > d.limits.text ? "Make the reply shorter" : d.daysLeft !== undefined && d.daysLeft < 0 ? "The reply date has passed" : undefined;

  const approve = async () => {
    await sendReply(d, text, () => router.push(`/disputes/${d.id}`));
    // Leaves the tick on screen for a moment first.
    if (onDone) setTimeout(onDone, 700);
  };

  return (
    <div>
      <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
        {!confirmLoss && <Due dispute={d} className="text-[15px] font-medium" />}
        <button
          type="button"
          className={cn("h-11 rounded-full text-[15px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", confirmLoss ? "w-full bg-urgent-soft px-3 text-urgent" : "text-muted-foreground hover:text-foreground")}
          onBlur={() => setConfirmLoss(false)}
          onClick={() => {
            if (!confirmLoss) return setConfirmLoss(true);
            void acceptLoss(d).then((ok) => ok && onDone?.());
          }}
        >
          {confirmLoss ? `Give up ${money(d)}? Press again` : "Accept the loss"}
        </button>
      </div>
      <SlideToConfirm
        className="max-w-none"
        disabled={!!stopped}
        label={stopped ?? (gaps ? `Slide to send, ${gaps} proof missing` : "Slide to approve")}
        confirmingLabel="Sending"
        doneLabel="Approved"
        resetAfter={null}
        onConfirm={approve}
      />
    </div>
  );
}
