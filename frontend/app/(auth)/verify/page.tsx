import type { Metadata } from "next";
import { VerifyScreen } from "@/components/auth/verify";

export const metadata: Metadata = { title: "Check your email" };

export default function Page() {
  return <VerifyScreen />;
}
