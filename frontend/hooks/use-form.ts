"use client";

import { useState } from "react";

/** Keeps the values of a small form. Spread `field("name")` on a `Field` to connect it. */
export function useForm<T extends Record<string, string>>(start: T) {
  const [form, setForm] = useState(start);
  const field = (key: keyof T) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm((all) => ({ ...all, [key]: e.target.value })),
  });
  return { form, field };
}
