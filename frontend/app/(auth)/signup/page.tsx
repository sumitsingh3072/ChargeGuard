import type { Metadata } from "next";
import { SignupScreen } from "@/components/auth/signup";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return <SignupScreen />;
}
