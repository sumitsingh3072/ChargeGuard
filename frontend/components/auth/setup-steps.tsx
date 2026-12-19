import { BellRing, CreditCard, ScrollText, Store } from "lucide-react";

const steps = [
  { icon: CreditCard, name: "Connect your payments" },
  { icon: Store, name: "Add your orders" },
  { icon: ScrollText, name: "Add your policies" },
  { icon: BellRing, name: "Turn on alerts" },
];

/** What comes after signing up. */
export function SetupSteps() {
  return (
    <div className="w-full max-w-md">
      <p className="mb-6 text-4xl leading-tight font-semibold tracking-[-0.04em]">Four steps and you’re covered</p>
      <ol className="overflow-hidden rounded-[26px] bg-card/90 px-6 text-card-foreground shadow-[0_30px_60px_-30px_rgb(0_0_0/0.45)] backdrop-blur">
        {steps.map(({ icon: Icon, name }) => (
          <li key={name} className="flex h-20 items-center gap-4 border-b text-lg font-medium last:border-0"><span className="grid size-11 place-items-center rounded-2xl bg-brand-strong text-brand-ink"><Icon className="size-5" /></span>{name}</li>
        ))}
      </ol>
    </div>
  );
}
