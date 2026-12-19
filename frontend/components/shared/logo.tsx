import Link from "next/link";
import { useId } from "react";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={cn("size-7", className)}>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <path d="M21.5 11.2a7.5 7.5 0 1 0 0 9.6" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="22.2" cy="16" r="2.1" fill="#fff" />
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="var(--logo-a)" />
          <stop offset="1" stopColor="var(--logo-b)" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Logo and name together, linking home by default. */
export function LogoLink({ href = "/", className }: { href?: string; className?: string }) {
  return <Link href={href} className={cn("flex h-10 items-center gap-2.5 text-[17px] font-semibold tracking-tight", className)}><Logo /> ChargeGuard</Link>;
}
