"use client";

import { KeyRound } from "lucide-react";
import { useState } from "react";
import { Aside, AuthFrame } from "@/components/auth/frame";
import { codeProps, Trouble, useAuth, usePendingEmail } from "@/components/auth/use-auth";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import { useForm } from "@/hooks/use-form";
import { isEmail } from "@/lib/utils";

const picture = (
  <span className="grid size-48 -rotate-6 place-items-center rounded-[44px] bg-card/90 text-card-foreground shadow-[0_40px_80px_-30px_rgb(0_0_0/0.5)] backdrop-blur"><KeyRound className="size-20" strokeWidth={1.5} /></span>
);

export function ResetScreen() {
  const [sent, setSent] = useState(false);
  const [email, setEmail] = usePendingEmail();
  const { form, field } = useForm({ code: "", password: "" });
  const [problem, setProblem] = useState<string>();
  const { busy, error, run } = useAuth();

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEmail(email)) return setProblem("Enter an email like name@store.com");
    void run({ type: "ask_reset", email: email.trim() }, () => setSent(true));
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password.length < 8) return setProblem("Use 8 characters or more");
    setProblem(undefined);
    void run({ type: "set_password", email: email.trim(), code: form.code.trim(), password: form.password });
  };

  if (sent) {
    return (
      <AuthFrame title="Check your email" text={<>If <span className="font-medium break-all text-foreground">{email}</span> has an account, a code is on its way.</>} aside={picture}>
        <form onSubmit={save} noValidate className="space-y-5">
          <Field key="code" {...codeProps} {...field("code")} error={error?.fields.code} />
          <Field key="new" label="New password" type="password" autoComplete="new-password" {...field("password")} hint="8 characters or more" error={problem ?? error?.fields.password} />
          <Trouble error={error} />
          <Button type="submit" size="lg" busy={busy} disabled={form.code.trim().length < 6} className="w-full">Save password</Button>
        </form>
        <Aside to={() => setSent(false)} action="Use a different email or ask again">Nothing there?</Aside>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Reset your password" text="We’ll email you a code to choose a new one." aside={picture}>
      <form onSubmit={ask} noValidate className="space-y-5">
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setProblem(undefined); }} error={problem} />
        <Trouble error={error} />
        <Button type="submit" size="lg" busy={busy} className="w-full">Send the code</Button>
      </form>
      <Aside to="/login" action="Log in">Remembered it?</Aside>
    </AuthFrame>
  );
}
