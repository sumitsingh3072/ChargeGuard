"use client";

import { LoaderCircle, RotateCcw } from "lucide-react";
import { AnimatePresence, useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dot } from "@/components/shared/badges";
import { BrandTile } from "@/components/shared/brand";
import { DoorPhoto } from "@/components/shared/door-photo";
import { Due } from "@/components/shared/due";
import { Initials } from "@/components/shared/initials";
import { RevealText } from "@/components/shared/reveal-text";
import SlideToConfirm from "@/components/ui/slide-to-confirm";
import { money, samples } from "@/lib/data";
import { cn, wait } from "@/lib/utils";

const d = samples[0];
const TIMES = [700, 900, 800, 1000, 800, 2600];

/** One case playing itself out. The visitor finishes it by sliding to approve. */
export function HeroDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.2 });
  const reduce = useReducedMotion();
  // 0 to 4: proof found so far. 5: writing. 6: ready to approve.
  const [step, setStep] = useState(0);
  const [sent, setSent] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (reduce) {
      setStep(6);
      return;
    }
    if (!inView || step >= 6) return;
    const t = setTimeout(() => setStep((s) => s + 1), TIMES[step]);
    return () => clearTimeout(t);
  }, [inView, step, reduce]);

  const replay = useCallback(() => {
    setSent(false);
    setStep(0);
    setRun((r) => r + 1);
  }, []);

  return (
    <div
      ref={ref}
      className="overflow-hidden rounded-[22px] bg-white/55 p-1.5 text-left shadow-[0_40px_90px_-30px_rgb(20_40_90/0.45),0_0_0_1px_rgb(255_255_255/0.6)_inset] backdrop-blur-xl dark:bg-white/10 dark:shadow-[0_40px_90px_-30px_rgb(0_0_0/0.8),0_0_0_1px_rgb(255_255_255/0.12)_inset] sm:rounded-[28px] sm:p-2"
    >
      <div className="grid grid-cols-1 overflow-hidden rounded-2xl bg-card sm:rounded-[21px] md:grid-cols-[1.02fr_1fr]">
        <section aria-label="Proof" className="border-b p-5 sm:p-7 md:border-r md:border-b-0">
          <div className="flex items-center gap-3">
            <Initials name={d.customer} className="size-11" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{d.customer}</p>
              <p className="truncate text-sm text-muted-foreground">“{d.claim}”</p>
            </div>
            <div className="text-right">
              <p className="text-xl font-semibold tracking-tight tabular-nums">{money(d)}</p>
              <Due dispute={d} className="text-sm" />
            </div>
          </div>

          <div className="relative mt-6 h-44 overflow-hidden rounded-xl bg-muted sm:h-56">
            <m.div
              className="size-full"
              initial={false}
              animate={step >= 3 ? { opacity: 1, scale: 1, filter: "blur(0px)" } : { opacity: 0.25, scale: 1.08, filter: "blur(14px)" }}
              transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
            >
              <DoorPhoto />
            </m.div>
            <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
              {step >= 3 ? "Delivered 2 Dec, 14:12" : "Asking the courier"}
            </span>
          </div>

          <ul className="mt-3">
            {d.proof.map((item, i) => {
              const found = step > i;
              return (
                <li key={item.name} className="flex h-11 items-center gap-3 border-b text-[15px] last:border-0">
                  <Dot tone={found ? "good" : "quiet"} icon={found ? undefined : LoaderCircle} className={cn("size-5 transition-colors duration-300", found ? "bg-good text-background" : "text-muted-foreground", step === i && "[&_svg]:animate-spin")} />
                  <span className={cn("transition-colors duration-300", !found && "text-muted-foreground")}>{item.name}</span>
                  <span className="ml-auto text-sm text-muted-foreground">{item.source}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Reply" className="flex min-h-[420px] flex-col p-5 sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandTile name="Razorpay" />
              <div>
                <p className="font-semibold">Reply to the bank</p>
                <p className="text-sm text-muted-foreground">Order #{d.number}</p>
              </div>
            </div>
            {(sent || step >= 6) && !reduce && (
              <button type="button" onClick={replay} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                <RotateCcw className="size-3.5" /> Replay
              </button>
            )}
          </div>

          <div className="mt-6 flex-1 text-lg leading-[1.6] sm:text-[21px] sm:leading-[1.5] sm:tracking-[-0.01em]">
            {step < 5 ? (
              <div className="space-y-3" role="status" aria-label="Collecting proof">
                {[100, 94, 97, 88, 60].map((w, i) => (
                  <div key={i} className="h-3.5 animate-pulse rounded-full bg-muted" style={{ width: `${w}%`, animationDelay: `${i * 120}ms` }} />
                ))}
              </div>
            ) : <RevealText key={run} gap={24}>{d.draft}</RevealText>}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {step >= 6 ? (
              <m.div key="act" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }} className="pt-6">
                <SlideToConfirm
                  key={run}
                  className="max-w-none"
                  label="Slide to approve"
                  confirmingLabel="Sending to the bank"
                  doneLabel="Sent to the bank"
                  resetAfter={null}
                  onConfirm={() => wait(1100).then(() => setSent(true))}
                />
                <p className="mt-3 text-center text-sm text-muted-foreground">{sent ? "Logged with your name and the time." : "Go on, try it. This is a demo."}</p>
              </m.div>
            ) : (
              <m.p key="wait" exit={{ opacity: 0 }} className="pt-6 text-sm text-muted-foreground">
                {step < 5 ? `Found ${step} of 4 pieces of proof` : "Writing the reply"}
              </m.p>
            )}
          </AnimatePresence>
        </section>
      </div>
    </div>
  );
}
