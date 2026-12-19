import Link from "next/link";
import { LogoLink } from "@/components/shared/logo";
import { SkyGlow, SkyPanel } from "@/components/shared/sky";
import { ThemeToggle } from "@/components/shared/theme-toggle";

/** Form on the left, sky with one picture on the right. */
export function AuthFrame({ title, text, children, aside }: { title: string; text?: React.ReactNode; children: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <main className="relative isolate flex flex-col px-5 py-5 sm:px-10">
        <SkyGlow className="lg:hidden" />
        <div className="flex items-center justify-between"><LogoLink /> <ThemeToggle /></div>
        <div className="m-auto w-full max-w-[400px] py-14">
          <h1 className="text-[clamp(2.25rem,4vw,3rem)] leading-[1.04] font-semibold tracking-[-0.04em] text-balance">{title}</h1>
          {text && <p className="mt-4 text-[17px] text-muted-foreground">{text}</p>}
          <div className="mt-9">{children}</div>
        </div>
      </main>
      <aside className="p-3 pl-0 max-lg:hidden"><SkyPanel className="grid h-full place-items-center rounded-[36px] p-10">{aside}</SkyPanel></aside>
    </div>
  );
}

/** A question under the form with a link or button that answers it. */
export function Aside({ children, to, action }: { children?: string; to: string | (() => void); action: string }) {
  const style = "font-medium text-foreground underline underline-offset-4";
  return (
    <p className="mt-3 text-[15px] text-muted-foreground first-of-type:mt-7">
      {children} {typeof to === "string" ? <Link href={to} className={style}>{action}</Link> : <button type="button" onClick={to} className={style}>{action}</button>}
    </p>
  );
}
