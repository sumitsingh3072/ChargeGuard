import type { Metadata } from "next";
import { ConnectionsScreen } from "@/components/app/connections";

export const metadata: Metadata = { title: "Connections" };

export default function Page() {
  return <ConnectionsScreen />;
}
