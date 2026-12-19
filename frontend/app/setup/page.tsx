import type { Metadata } from "next";
import { SetupScreen } from "@/components/auth/setup";
import { MotionProvider } from "@/components/shared/motion-provider";

export const metadata: Metadata = { title: "Set up your store" };

export default function Page() {
  return <MotionProvider><SetupScreen /></MotionProvider>;
}
