"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Aside, AuthFrame } from "@/components/auth/frame";
import { SetupSteps } from "@/components/auth/setup-steps";
import { codeProps, Trouble, useAuth, usePendingEmail } from "@/components/auth/use-auth";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";

export function VerifyScreen() {
  const [email] = usePendingEmail();
  const [code, setCode] = useState("");
  const { busy, error, setError, run } = useAuth();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length >= 6) void run({ type: "confirm_email", email, code });
  };
  return (
    <AuthFrame title="Check your email" text={email ? <>We sent a code to <span className="font-medium break-all text-foreground">{email}</span>. Enter it to carry on.</> : "Enter the code we sent you."} aside={<SetupSteps />}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <Field {...codeProps} value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setError(undefined); }} error={error?.fields.code} />
        <Trouble error={error} />
        <Button type="submit" size="lg" busy={busy} disabled={code.length < 6 || !email} className="w-full">Confirm email</Button>
      </form>
      <Aside to={() => run({ type: "resend_email", email }, () => toast.success("Sent again"))} action="Send it again">Nothing there?</Aside>
      <Aside to="/login" action="Log in">Already have an account?</Aside>
      <Aside to="/signup" action="Change it">Wrong address?</Aside>
    </AuthFrame>
  );
}
