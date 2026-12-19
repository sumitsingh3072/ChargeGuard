"use client";

import { Package } from "lucide-react";
import { useRef, type RefObject } from "react";
import { BrandTile } from "@/components/shared/brand";
import { Logo } from "@/components/shared/logo";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { gateways } from "@/lib/brands";
import { storeKinds } from "@/lib/orders";
import { cn } from "@/lib/utils";

function Node({ innerRef, label, children, big }: { innerRef: RefObject<HTMLDivElement | null>; label: string; children: React.ReactNode; big?: boolean }) {
  return (
    <div className="flex w-[84px] flex-col items-center gap-2 sm:w-24">
      <div ref={innerRef} className={cn("relative z-10 grid place-items-center bg-card", big ? "size-20 rounded-[26px] shadow-[0_18px_40px_-12px_rgb(0_0_0/0.45)] sm:size-28 sm:rounded-[34px]" : "rounded-2xl")}>
        {children}
      </div>
      <span className="text-center text-sm font-medium">{label}</span>
    </div>
  );
}

const tile = "size-12 rounded-2xl sm:size-14";
const curves = [46, 16, -16, -46];

/** Gateways on one side, order sources on the other, all feeding ChargeGuard. */
export function Connections() {
  const box = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const left = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const right = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const beam = { containerRef: box, toRef: hub, pathColor: "currentColor", pathOpacity: 0.14, pathWidth: 2, gradientStartColor: "var(--chart-1)", gradientStopColor: "var(--chart-2)", duration: 4 };
  return (
    <div ref={box} className="relative mx-auto flex w-full max-w-4xl items-center justify-between py-6">
      <div className="flex flex-col gap-6">
        {gateways.map((g, i) => <Node key={g} innerRef={left[i]} label={g}><BrandTile name={g} className={tile} /></Node>)}
      </div>
      <Node innerRef={hub} label="ChargeGuard" big><Logo className="size-full" /></Node>
      <div className="flex flex-col gap-6">
        {storeKinds.map((s, i) => <Node key={s} innerRef={right[i]} label={s}><BrandTile name={s} className={tile} /></Node>)}
        <Node innerRef={right[3]} label="Courier"><span className={cn("grid place-items-center bg-(--pop) text-(--pop-ink)", tile)}><Package /></span></Node>
      </div>
      {left.map((r, i) => <AnimatedBeam key={gateways[i]} {...beam} fromRef={r} curvature={curves[i]} delay={i * 0.7} />)}
      {right.map((r, i) => <AnimatedBeam key={i} {...beam} fromRef={r} curvature={curves[i]} reverse delay={0.4 + i * 0.7} />)}
    </div>
  );
}
