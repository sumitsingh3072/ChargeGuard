import { AppShell } from "@/components/app/shell";
import { MotionProvider } from "@/components/shared/motion-provider";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <MotionProvider><AppShell>{children}</AppShell></MotionProvider>;
}
