import type { Metadata } from "next";
import { PoliciesScreen } from "@/components/app/policies";

export const metadata: Metadata = { title: "Policies" };

export default function Page() {
  return <PoliciesScreen />;
}
