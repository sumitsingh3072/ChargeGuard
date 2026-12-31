import type { Metadata } from "next";
import { GoogleBack } from "@/components/auth/google";

export const metadata: Metadata = { title: "Signing in", robots: { index: false }, referrer: "no-referrer" };

export default function Page() {
  return <GoogleBack />;
}
