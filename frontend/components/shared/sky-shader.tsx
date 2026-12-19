"use client";

import { GrainGradient } from "@paper-design/shaders-react";
import { useReducedMotion } from "motion/react";
import { useTheme } from "next-themes";

const skies = {
  light: { back: "#8fc0fb", colors: ["#c9e1ff", "#fff1e2", "#ffb88a"], intensity: 0.28 },
  dark: { back: "#0b1531", colors: ["#16306b", "#2c57b8", "#d9744a"], intensity: 0.35 },
};

/** The moving part of `Sky`, kept in its own file so pages can load without it. */
export default function SkyShader({ shape }: { shape: "wave" | "corners" }) {
  const dark = useTheme().resolvedTheme === "dark";
  const still = useReducedMotion();
  const { back, colors, intensity } = skies[dark ? "dark" : "light"];
  return (
    <GrainGradient
      key={String(dark)}
      className="size-full animate-in duration-700 fade-in"
      colorBack={back}
      colors={colors}
      softness={0.9}
      intensity={intensity}
      noise={0.22}
      shape={shape}
      scale={1.3}
      speed={still ? 0 : 0.6}
      // The picture is soft, so one drawn pixel per screen pixel is plenty and spares the battery.
      minPixelRatio={1}
      maxPixelCount={1_600_000}
    />
  );
}
