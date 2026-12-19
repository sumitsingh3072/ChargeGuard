import type { Metadata } from "next";
import { ResetScreen } from "@/components/auth/reset";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return <ResetScreen />;
}
