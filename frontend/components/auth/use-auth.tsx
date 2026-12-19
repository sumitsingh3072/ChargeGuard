"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, auth } from "@/lib/api";

const KEY = "cg-email";

/** The email a code was sent to, kept while the owner moves between these pages. */
export function usePendingEmail() {
  const [email, setEmail] = useState("");
  useEffect(() => setEmail(sessionStorage.getItem(KEY) ?? ""), []);
  return [email, setEmail] as const;
}

/** Sends one sign-in step and goes where the answer points. */
export function useAuth() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  const run = async (body: Parameters<typeof auth>[0], onCode?: () => void) => {
    setBusy(true);
    setError(undefined);
    try {
      const answer = await auth(body);
      if (body.email) sessionStorage.setItem(KEY, body.email);
      if (answer.next) return router.push(answer.next);
      if (onCode) onCode();
      else router.push("/verify");
      setBusy(false);
    } catch (e) {
      setError(e as ApiError);
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

/** Says what went wrong when it doesn't belong to one field. */
export const Trouble = ({ error }: { error?: ApiError }) => error && !Object.keys(error.fields).length ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : null;

export const codeProps = { label: "Code from the email", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 10 } as const;
