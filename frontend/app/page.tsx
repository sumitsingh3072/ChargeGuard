import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { OpenDemo } from "@/components/shared/open-demo";
import { Alerts } from "@/components/landing/alerts";
import { Connections } from "@/components/landing/connections";
import { DeadlineWeek } from "@/components/landing/deadline-week";
import { HeroDemo } from "@/components/landing/hero-demo";
import { ReasonPicker } from "@/components/landing/reason-picker";
import { Logo, LogoLink } from "@/components/shared/logo";
import { MotionProvider } from "@/components/shared/motion-provider";
import { RevealText } from "@/components/shared/reveal-text";
import { SkyPanel } from "@/components/shared/sky";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const cell = "flex min-w-0 flex-col justify-between gap-8 rounded-[28px] p-6 sm:p-8";
const bigSky = "rounded-[28px] text-center sm:rounded-[36px]";

const Intro = ({ title, text }: { title: string; text: string }) => (
  <div>
    <h3 className="text-2xl font-semibold tracking-[-0.02em]">{title}</h3>
    <p className="mt-2 max-w-[46ch] text-[17px] leading-normal opacity-75">{text}</p>
  </div>
);

const SignUp = () => <Button asChild variant="sky" size="lg"><Link href="/signup">Create an account <ArrowRight /></Link></Button>;

export default function Home() {
  return (
    <MotionProvider>
      <div className="overflow-x-clip">
        <header className="fixed inset-x-0 top-5 z-50 flex justify-center px-4">
          <div className="flex h-14 w-full max-w-3xl items-center justify-between rounded-full bg-background/75 pr-2 pl-4 shadow-[0_10px_40px_-12px_rgb(20_40_90/0.3),0_0_0_1px_rgb(255_255_255/0.5)_inset] backdrop-blur-xl dark:shadow-[0_10px_40px_-12px_rgb(0_0_0/0.8),0_0_0_1px_rgb(255_255_255/0.08)_inset]">
            <LogoLink />
            <nav aria-label="Main" className="flex items-center gap-1 text-[15px] font-medium text-muted-foreground max-md:hidden">
              <a href="#connections" className="rounded-full px-3.5 py-2 transition-colors hover:text-foreground">Connections</a>
              <a href="#features" className="rounded-full px-3.5 py-2 transition-colors hover:text-foreground">Features</a>
            </nav>
            <div className="flex items-center gap-1">
              <ThemeToggle />
              <Button asChild size="sm" className="text-[15px]"><Link href="/login">Log in</Link></Button>
            </div>
          </div>
        </header>

        <main>
          <section className="p-2 sm:p-3">
            <SkyPanel className={cn(bigSky, "px-3 pt-32 pb-3 sm:px-8 sm:pt-40 sm:pb-14")}>
              <RevealText as="h1" className="mx-auto max-w-[15ch] text-[clamp(2.75rem,7vw,5.75rem)] leading-[0.98] font-semibold tracking-[-0.045em] text-balance">Every dispute, answered on time.</RevealText>
              <p className="mx-auto mt-6 max-w-[44ch] text-lg leading-normal text-balance opacity-85 sm:text-xl">ChargeGuard collects the proof and writes the reply. You read it, and slide to send.</p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <SignUp />
                <OpenDemo />
              </div>
              <div className="mx-auto mt-12 max-w-5xl text-card-foreground sm:mt-16"><HeroDemo /></div>
            </SkyPanel>
          </section>

          <section id="connections" className="mx-auto max-w-6xl scroll-mt-24 px-4 pt-24 pb-20 sm:px-8 sm:pt-36 sm:pb-28">
            <div className="mx-auto mb-10 max-w-2xl text-center sm:mb-16">
              <h2 className="text-[clamp(2.1rem,4.6vw,3.75rem)] leading-[1.02] font-semibold tracking-[-0.04em] text-balance">Plugs into the tools you already sell with</h2>
              <p className="mx-auto mt-5 max-w-[48ch] text-lg text-balance text-muted-foreground">Disputes come in from your payment gateways. Orders come from your store or a spreadsheet. No online store? Type them in.</p>
            </div>
            <Connections />
          </section>

          <section id="features" className="mx-auto grid max-w-6xl scroll-mt-24 gap-3 px-4 pb-24 sm:gap-4 sm:px-8 sm:pb-36 lg:grid-cols-5">
            <article className={cn(cell, "bg-muted lg:col-span-3 dark:bg-card")}>
              <Intro title="The right proof for each reason" text="A missing parcel needs different proof from a double charge. Pick a reason to see what gets collected." />
              <ReasonPicker />
            </article>
            <SkyPanel as="article" shape="corners" className={cn(cell, "lg:col-span-2")}>
              <Intro title="You hear about it first" text="A WhatsApp message arrives with the amount and the reply date." />
              <Alerts />
            </SkyPanel>
            <article className={cn(cell, "bg-muted lg:col-span-5 dark:bg-card")}>
              <Intro title="The nearest deadline is always on top" text="Miss the reply date and you lose by default, so every gateway shares one calendar." />
              <DeadlineWeek />
            </article>
          </section>

          <section className="p-2 sm:p-3">
            <SkyPanel className={cn(bigSky, "px-6 py-24 sm:py-36")}>
              <h2 className="mx-auto max-w-[17ch] text-[clamp(2.3rem,5.4vw,4.5rem)] leading-none font-semibold tracking-[-0.045em] text-balance">Nothing is sent until you say so.</h2>
              <p className="mx-auto mt-6 mb-9 max-w-[44ch] text-lg opacity-85">Change any line, add a file or accept the loss. Every reply is logged with who approved it.</p>
              <SignUp />
            </SkyPanel>
          </section>
        </main>

        <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-10 text-[15px] text-muted-foreground sm:px-8">
          <span className="flex items-center gap-2.5 font-semibold text-foreground"><Logo /> ChargeGuard</span>
          <span>Customers and orders shown are samples.</span>
        </footer>
      </div>
    </MotionProvider>
  );
}
