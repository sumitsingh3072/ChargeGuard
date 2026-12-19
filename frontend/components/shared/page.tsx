import { cn } from "@/lib/utils";

export const pageWidth = "mx-auto w-full max-w-6xl px-4 sm:px-7";

/** Width, title and spacing shared by the signed-in screens. */
export function Page({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={cn(pageWidth, "pt-4 pb-28 md:pb-16")}>
      <div className="flex flex-wrap items-center justify-between gap-4 pb-7">
        <h1 className="text-[clamp(1.9rem,3.2vw,2.6rem)] leading-tight font-semibold tracking-[-0.035em]">{title}</h1>
        {action}
      </div>
      {children}
    </div>
  );
}

/** Title and explanation on the left, content on the right. Stacks on phones. */
export function SplitSection({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 lg:grid-cols-[260px_1fr] lg:gap-10">
      <div>
        <h2 className="text-xl font-semibold tracking-[-0.02em]">{title}</h2>
        <p className="mt-1.5 max-w-[34ch] text-[15px] text-muted-foreground">{text}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
