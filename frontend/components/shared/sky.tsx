"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const SkyShader = dynamic(() => import("@/components/shared/sky-shader"), { ssr: false });

type Shape = "wave" | "corners";

/** Slow-moving clouds: dawn blue and peach in light mode, night blue and ember in dark mode. Starts as a still gradient. */
export function Sky({ className, shape = "wave" }: { className?: string; shape?: Shape }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      setNear(true);
      watch.disconnect();
    }, { rootMargin: "200px" });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  return <div ref={box} aria-hidden className={cn("absolute inset-0 overflow-hidden bg-(image:--sky)", className)}>{near && <SkyShader shape={shape} />}</div>;
}

/** A rounded card with the sky behind its content. */
export function SkyPanel({ as: Tag = "div", shape, className, children, ...props }: React.HTMLAttributes<HTMLElement> & { as?: "div" | "section" | "article" | "header"; shape?: Shape }) {
  return (
    <Tag className={cn("relative isolate overflow-hidden rounded-[24px] text-(--sky-ink) dark:text-white", className)} {...props}>
      <Sky className="-z-10" shape={shape} />
      {children}
    </Tag>
  );
}

/** Dawn light behind the top of a plain page. Fades into the background. */
export function SkyGlow({ className }: { className?: string }) {
  return <div aria-hidden className={cn("absolute inset-x-0 top-0 -z-10 h-80 [mask-image:linear-gradient(to_bottom,black,transparent)]", className)}><Sky /></div>;
}
