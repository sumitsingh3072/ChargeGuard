"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useIntent } from "@/hooks/use-intent";
import { ApiError, auth, wakeUp } from "@/lib/api";

/** Opens a private sample store that lasts a day. */
export function useOpenDemo() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  useIntent(wakeUp);
  const open = async () => {
    setBusy(true);
    try {
      router.push((await auth({ type: "open_demo" })).next ?? "/dashboard");
    } catch (e) {
      toast.error((e as ApiError).message);
      setBusy(false);
    }
  };
  return { busy, open };
}

export function OpenDemo() {
  const { busy, open } = useOpenDemo();
  return <Button variant="glass" size="lg" busy={busy} onClick={open}>{busy ? "Opening" : "Open the demo store"}</Button>;
}
