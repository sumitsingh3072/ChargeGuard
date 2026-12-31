"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AuthFrame } from "@/components/auth/frame";
import { SetupSteps } from "@/components/auth/setup-steps";
import { Button } from "@/components/ui/button";
import { ApiError, auth } from "@/lib/api";

const Mark = () => (
  <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
    <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h5.9c-.3 1.4-1 2.5-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8.1z" />
    <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.6H2.1v2.8C3.9 20.5 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.8 14.1c-.2-.7-.4-1.4-.4-2.1s.1-1.4.4-2.1V7.1H2.1C1.4 8.6 1 10.2 1 12s.4 3.4 1.1 4.9l3.7-2.8z" />
    <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2C17.5 2.1 15 1 12 1 7.7 1 3.9 3.5 2.1 7.1l3.7 2.8c.9-2.7 3.3-4.5 6.2-4.5z" />
  </svg>
);

/** One button for signing up and logging in: Google knows which it is. */
export function GoogleButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    // The browser's back button can bring this page back as it was left.
    const back = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    addEventListener("pageshow", back);
    return () => removeEventListener("pageshow", back);
  }, []);
  const go = async () => {
    setBusy(true);
    setError("");
    try {
      const { url } = await auth({ type: "google" });
      if (url) return location.assign(url);
    } catch (e) {
      setError((e as ApiError).message);
    }
    setBusy(false);
  };
  return (
    <div className="mb-6">
      <Button type="button" variant="outline" size="lg" busy={busy} onClick={go} className="w-full">{!busy && <Mark />}Continue with Google</Button>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <div className="mt-6 flex items-center gap-4 text-sm text-muted-foreground"><span className="h-px flex-1 bg-current opacity-20" />or with email<span className="h-px flex-1 bg-current opacity-20" /></div>
    </div>
  );
}

/** Where Google sends people back to. The code in the address works once, and only in the browser that asked. */
export function GoogleBack() {
  const router = useRouter();
  const sent = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const verifier = new URLSearchParams(location.search).get("neon_auth_session_verifier");
    history.replaceState(null, "", location.pathname);
    if (!verifier) return setError("Signing in with Google was stopped before it finished.");
    auth({ type: "google_back", verifier }).then((a) => router.replace(a.next ?? "/dashboard"), (e: ApiError) => setError(e.message));
  }, [router]);
  return (
    <AuthFrame title={error ? "That didn’t work" : "Signing you in"} aside={<SetupSteps />}>
      {error ? (
        <>
          <p role="alert" className="mb-6 text-[17px] text-muted-foreground">{error}</p>
          <Button asChild size="lg" className="w-full"><Link href="/login">Back to log in</Link></Button>
        </>
      ) : <p role="status" className="text-[17px] text-muted-foreground">One moment.</p>}
    </AuthFrame>
  );
}
