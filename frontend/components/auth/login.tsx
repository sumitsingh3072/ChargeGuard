"use client";

import Link from "next/link";
import { Aside, AuthFrame } from "@/components/auth/frame";
import { GoogleButton } from "@/components/auth/google";
import { Trouble, useAuth } from "@/components/auth/use-auth";
import { Due } from "@/components/shared/due";
import { Field } from "@/components/shared/field";
import { Initials } from "@/components/shared/initials";
import { useOpenDemo } from "@/components/shared/open-demo";
import { Button } from "@/components/ui/button";
import { useForm } from "@/hooks/use-form";
import { money, samples } from "@/lib/data";
import { isEmail } from "@/lib/utils";

const next = samples.slice(0, 3);

/** What the app looks like on a busy day. Always the same samples. */
function Waiting() {
  return (
    <div className="w-full max-w-md">
      <p className="mb-6 text-4xl leading-tight font-semibold tracking-[-0.04em] text-balance">Waiting for you</p>
      <ul className="space-y-3">
        {next.map((d) => (
          <li key={d.id} className="flex items-center gap-3.5 rounded-[22px] bg-card/90 p-4 text-card-foreground shadow-[0_24px_50px_-24px_rgb(0_0_0/0.4)] backdrop-blur">
            <Initials name={d.customer} className="size-11" />
            <div className="min-w-0 flex-1"><p className="truncate font-semibold">{d.customer}</p><p className="truncate text-sm text-muted-foreground">{d.reason}</p></div>
            <div className="text-right"><p className="font-semibold tabular-nums">{money(d)}</p><Due dispute={d} className="text-sm" /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LoginScreen() {
  const { form, field } = useForm({ email: "", password: "" });
  const { busy, error, run } = useAuth();
  const demo = useOpenDemo();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isEmail(form.email) && form.password) void run({ type: "log_in", email: form.email.trim(), password: form.password });
  };

  return (
    <AuthFrame title="Welcome back" aside={<Waiting />}>
      <GoogleButton />
      <form onSubmit={submit} noValidate className="space-y-5">
        <Field label="Email" type="email" autoComplete="email" {...field("email")} />
        <Field label="Password" type="password" autoComplete="current-password" {...field("password")} aside={<Link href="/reset" className="text-muted-foreground hover:text-foreground">Forgot it?</Link>} error={error?.code === "wrong" ? "That email and password don’t match. Try again or reset your password." : undefined} />
        {error?.code !== "wrong" && <Trouble error={error} />}
        <Button type="submit" size="lg" busy={busy} className="w-full">Log in</Button>
      </form>
      <Aside to="/signup" action="Create an account">New here?</Aside>
      <Aside to={demo.open} action={demo.busy ? "Opening the demo store" : "Open the demo store"}>Just looking?</Aside>
    </AuthFrame>
  );
}
