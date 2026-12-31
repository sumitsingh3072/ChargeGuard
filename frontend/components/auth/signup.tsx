"use client";

import { useState } from "react";
import { Aside, AuthFrame } from "@/components/auth/frame";
import { SetupSteps } from "@/components/auth/setup-steps";
import { GoogleButton } from "@/components/auth/google";
import { Trouble, useAuth } from "@/components/auth/use-auth";
import { Field } from "@/components/shared/field";
import { useOpenDemo } from "@/components/shared/open-demo";
import { Button } from "@/components/ui/button";
import { useForm } from "@/hooks/use-form";
import { isEmail } from "@/lib/utils";

export function SignupScreen() {
  const { form, field } = useForm({ name: "", email: "", password: "" });
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useAuth();
  const demo = useOpenDemo();
  const errors = {
    name: form.name.trim() ? undefined : "Enter your name",
    email: isEmail(form.email) ? undefined : "Enter an email like name@store.com",
    password: form.password.length >= 8 ? undefined : "Use 8 characters or more",
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!errors.name && !errors.email && !errors.password) void run({ type: "sign_up", name: form.name.trim(), email: form.email.trim(), password: form.password });
  };
  const wrong = (key: keyof typeof errors) => (tried ? errors[key] ?? error?.fields[key] : undefined);
  return (
    <AuthFrame title="Create your account" aside={<SetupSteps />}>
      <GoogleButton />
      <form onSubmit={submit} noValidate className="space-y-5">
        <Field label="Your name" autoComplete="name" {...field("name")} error={wrong("name")} />
        <Field label="Email" type="email" autoComplete="email" {...field("email")} error={wrong("email")} />
        <Field label="Password" type="password" autoComplete="new-password" {...field("password")} hint="8 characters or more" error={wrong("password")} />
        <Trouble error={error} />
        <Button type="submit" size="lg" busy={busy} className="w-full">Create account</Button>
      </form>
      <Aside to="/login" action="Log in">Have an account?</Aside>
      <Aside to={demo.open} action={demo.busy ? "Opening the demo store" : "Open the demo store"}>Just looking?</Aside>
    </AuthFrame>
  );
}
