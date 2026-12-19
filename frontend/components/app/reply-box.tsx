"use client";

import { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { type Case, saveDraft } from "@/lib/api";
import { cn } from "@/lib/utils";

/** What is being typed in a reply. Follows the saved reply whenever nothing new has been typed. */
export function useDraft(d?: Case | null) {
  const [typed, setTyped] = useState<{ id: string; text: string } | null>(null);
  const mine = typed && typed.id === d?.id ? typed : null;
  const id = d?.id ?? "";
  return {
    text: mine?.text ?? d?.draft ?? "",
    type: (text: string) => setTyped({ id, text }),
    save: async () => {
      if (!mine || mine.text === d?.draft) return setTyped(null);
      await saveDraft(id, mine.text);
      // Keeps anything typed while it was saving.
      setTyped((now) => (now?.text === mine.text ? null : now));
    },
  };
}
export type Draft = ReturnType<typeof useDraft>;

/** The reply to the bank. Saves when the owner leaves the box. */
export function ReplyBox({ id, dispute: d, draft, className }: { id: string; dispute: Case; draft: Draft; className?: string }) {
  const open = d.stage === "open";
  const over = draft.text.length - d.limits.text;
  return (
    <>
      <Textarea
        id={id}
        value={draft.text}
        readOnly={!open}
        aria-invalid={open && over > 0}
        onChange={(e) => draft.type(e.target.value)}
        onBlur={() => open && draft.save()}
        className={cn("min-h-32 resize-none rounded-2xl border-0 bg-muted p-4 text-base! leading-relaxed", className)}
      />
      {open && over > 0 && <p role="alert" className="mt-2 text-sm text-urgent">{d.gateway} takes {d.limits.text} characters at most. Take out {over}.</p>}
    </>
  );
}
