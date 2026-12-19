"use client";

import { LazyMotion, MotionConfig } from "motion/react";

const features = () => import("@/components/shared/motion-features").then((file) => file.default);

/** Loads the animation code after the page is usable. Components under it use `m` from motion/react-m. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <LazyMotion features={features} strict><MotionConfig reducedMotion="user">{children}</MotionConfig></LazyMotion>;
}
