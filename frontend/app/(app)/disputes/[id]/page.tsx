import type { Metadata } from "next";
import { CaseScreen } from "@/components/app/case";

export const metadata: Metadata = { title: "Dispute" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CaseScreen id={(await params).id} />;
}
